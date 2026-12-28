#!/usr/bin/env node
/**
 * One-time Firebase Admin SDK migration script to audit and invalidate
 * legacy stub-password credentials created by the removed Google Sign-In
 * password fallback (users with `hasPasswordSet !== true`).
 *
 * Usage:
 *   GOOGLE_APPLICATION_CREDENTIALS=/path/to/serviceAccount.json \
 *     node scripts/invalidate-legacy-google-passwords.mjs           # dry-run (default)
 *
 *   GOOGLE_APPLICATION_CREDENTIALS=/path/to/serviceAccount.json \
 *     node scripts/invalidate-legacy-google-passwords.mjs --apply   # apply changes
 */

import crypto from 'node:crypto';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

export const generateHighEntropyPassword = () =>
  crypto.randomBytes(48).toString('base64url');

/**
 * Audits Firestore `users` documents and invalidates Firebase Auth `password`
 * credentials for legacy Google-created accounts (`hasPasswordSet !== true`).
 *
 * - Groups all `users` documents by normalized email because a single user can
 *   have multiple team documents. If ANY document for an email has
 *   `hasPasswordSet === true`, that email is treated as having an explicit
 *   user-chosen password and is skipped.
 * - For remaining candidate emails with a Firebase Auth `password` provider:
 *   - If `google.com` is already linked, unlinks the `password` provider.
 *   - Otherwise, rotates the password to a 48-byte CSPRNG random value so the
 *     legacy deterministic stub password can never be used.
 *   - Revokes refresh tokens for updated accounts.
 */
export async function invalidateLegacyGooglePasswords({
  db,
  auth,
  dryRun = true,
  logger = console,
}) {
  const usersSnap = await db.collection('users').get();

  // Map normalized email -> { originalEmail, hasPasswordSet }
  const emailRecords = new Map();
  for (const docSnap of usersSnap.docs) {
    const data = docSnap.data() || {};
    const rawEmail = typeof data.email === 'string' ? data.email.trim() : '';
    if (!rawEmail) continue;

    const key = rawEmail.toLowerCase();
    const existing = emailRecords.get(key) || {
      email: rawEmail,
      hasPasswordSet: false,
    };
    if (data.hasPasswordSet === true) {
      existing.hasPasswordSet = true;
    }
    emailRecords.set(key, existing);
  }

  const summary = {
    totalEmails: emailRecords.size,
    skippedExplicitPassword: 0,
    skippedNoAuthUser: 0,
    skippedNoPasswordProvider: 0,
    unlinkedPasswordProvider: 0,
    rotatedRandomPassword: 0,
    errors: [],
    dryRun,
  };

  for (const { email, hasPasswordSet } of emailRecords.values()) {
    if (hasPasswordSet) {
      summary.skippedExplicitPassword += 1;
      continue;
    }

    let userRecord;
    try {
      userRecord = await auth.getUserByEmail(email);
    } catch (err) {
      if (err?.code === 'auth/user-not-found') {
        summary.skippedNoAuthUser += 1;
        continue;
      }
      summary.errors.push({ email, error: err?.message || String(err) });
      continue;
    }

    const providers = (userRecord.providerData || []).map((p) => p.providerId);
    const hasPasswordProvider = providers.includes('password');
    const hasGoogleProvider = providers.includes('google.com');

    if (!hasPasswordProvider) {
      summary.skippedNoPasswordProvider += 1;
      continue;
    }

    try {
      if (hasGoogleProvider) {
        if (!dryRun) {
          await auth.updateUser(userRecord.uid, {
            providersToUnlink: ['password'],
          });
          await auth.revokeRefreshTokens(userRecord.uid);
        }
        summary.unlinkedPasswordProvider += 1;
        logger.log(
          `[${dryRun ? 'DRY-RUN' : 'APPLIED'}] Unlinked password provider for ${email} (uid=${userRecord.uid})`
        );
      } else {
        if (!dryRun) {
          await auth.updateUser(userRecord.uid, {
            password: generateHighEntropyPassword(),
          });
          await auth.revokeRefreshTokens(userRecord.uid);
        }
        summary.rotatedRandomPassword += 1;
        logger.log(
          `[${dryRun ? 'DRY-RUN' : 'APPLIED'}] Rotated legacy stub password to high-entropy random value for ${email} (uid=${userRecord.uid})`
        );
      }
    } catch (err) {
      summary.errors.push({ email, uid: userRecord.uid, error: err?.message || String(err) });
    }
  }

  return summary;
}

async function main() {
  const apply = process.argv.includes('--apply');
  const dryRun = !apply;

  let admin;
  try {
    const mod = await import('firebase-admin');
    admin = mod.default || mod;
  } catch (err) {
    console.error(
      'firebase-admin is required to run this migration script. Install it in a separate admin environment before running.'
    );
    process.exit(1);
  }

  if (!admin.apps.length) {
    admin.initializeApp({
      credential: admin.credential.applicationDefault(),
    });
  }

  const summary = await invalidateLegacyGooglePasswords({
    db: admin.firestore(),
    auth: admin.auth(),
    dryRun,
  });

  console.log('\nMigration summary:', JSON.stringify(summary, null, 2));
  if (summary.errors.length > 0) {
    process.exitCode = 1;
  }
}

const isDirectExecution =
  process.argv[1] &&
  path.resolve(process.argv[1]) === path.resolve(fileURLToPath(import.meta.url));

if (isDirectExecution) {
  main().catch((err) => {
    console.error('Migration failed:', err);
    process.exit(1);
  });
}
