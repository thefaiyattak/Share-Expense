import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import module from 'node:module';
import { fileURLToPath } from 'node:url';
import { invalidateLegacyGooglePasswords } from '../scripts/invalidate-legacy-google-passwords.mjs';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const repoRoot = path.resolve(__dirname, '..');

// Shared mock call tracker & configurable behaviors for Firebase SDK modules
const state = {
  calls: {
    googleCredential: [],
    signInWithCredential: [],
    signInWithEmailAndPassword: [],
    createUserWithEmailAndPassword: [],
    where: [],
    setDoc: [],
    storageSetItem: [],
  },
  authCurrentUser: null,
  signInWithCredentialResult: null,
  firestoreDocs: [],
};

function resetState() {
  for (const key of Object.keys(state.calls)) {
    state.calls[key] = [];
  }
  state.authCurrentUser = null;
  state.signInWithCredentialResult = {
    user: {
      uid: 'uid-google-123',
      email: 'verified@example.com',
      displayName: 'Verified User',
    },
  };
  state.firestoreDocs = [];
}

globalThis.__AUTH_TEST_STATE__ = state;

// Register ESM hooks so Node 22 can import src/services/authService.ts directly
// with mocked Firebase / React Native dependencies and zero npm install.
module.registerHooks({
  resolve(specifier, context, nextResolve) {
    const mockedSpecifiers = new Set([
      'firebase/auth',
      'firebase/firestore',
      'firebase/storage',
      '@react-native-async-storage/async-storage',
      './firebase',
      './notificationService',
      '../models/types',
    ]);
    if (mockedSpecifiers.has(specifier)) {
      return {
        shortCircuit: true,
        url: `mock:///${encodeURIComponent(specifier)}`,
      };
    }
    return nextResolve(specifier, context);
  },
  load(url, context, nextLoad) {
    if (!url.startsWith('mock:///')) {
      return nextLoad(url, context);
    }
    const specifier = decodeURIComponent(url.slice('mock:///'.length));

    if (specifier === 'firebase/auth') {
      return {
        shortCircuit: true,
        format: 'module',
        source: `
          const st = globalThis.__AUTH_TEST_STATE__;
          export const GoogleAuthProvider = {
            credential(idToken) {
              st.calls.googleCredential.push(idToken);
              return { providerId: 'google.com', idToken };
            },
          };
          export async function signInWithCredential(auth, credential) {
            st.calls.signInWithCredential.push({ auth, credential });
            st.authCurrentUser = st.signInWithCredentialResult.user;
            return st.signInWithCredentialResult;
          }
          export async function signInWithEmailAndPassword(...args) {
            st.calls.signInWithEmailAndPassword.push(args);
            throw new Error('signInWithEmailAndPassword should not be called');
          }
          export async function createUserWithEmailAndPassword(...args) {
            st.calls.createUserWithEmailAndPassword.push(args);
            throw new Error('createUserWithEmailAndPassword should not be called');
          }
          export const signOut = async () => {};
          export const sendPasswordResetEmail = async () => {};
          export const sendEmailVerification = async () => {};
          export const updatePassword = async () => {};
          export const reauthenticateWithCredential = async () => {};
          export const EmailAuthProvider = { credential: () => ({}) };
          export const verifyBeforeUpdateEmail = async () => {};
        `,
      };
    }

    if (specifier === 'firebase/firestore') {
      return {
        shortCircuit: true,
        format: 'module',
        source: `
          const st = globalThis.__AUTH_TEST_STATE__;
          export const doc = (_db, col, id) => ({ col, id });
          export const setDoc = async (ref, data) => {
            st.calls.setDoc.push({ ref, data });
          };
          export const getDoc = async () => ({ exists: () => false, data: () => null });
          export const updateDoc = async () => {};
          export const deleteDoc = async () => {};
          export const collection = (_db, name) => ({ name });
          export const query = (...args) => ({ args });
          export const where = (field, op, value) => {
            st.calls.where.push({ field, op, value });
            return { field, op, value };
          };
          export const limit = (n) => ({ limit: n });
          export const getDocs = async () => ({
            empty: st.firestoreDocs.length === 0,
            docs: st.firestoreDocs.map((d) => ({
              id: d.id,
              data: () => ({ ...d }),
            })),
          });
          export const onSnapshot = () => () => {};
          export const arrayUnion = (v) => v;
          export const arrayRemove = (v) => v;
        `,
      };
    }

    if (specifier === 'firebase/storage') {
      return {
        shortCircuit: true,
        format: 'module',
        source: `
          export const ref = () => ({});
          export const uploadBytes = async () => {};
          export const getDownloadURL = async () => '';
        `,
      };
    }

    if (specifier === '@react-native-async-storage/async-storage') {
      return {
        shortCircuit: true,
        format: 'module',
        source: `
          const st = globalThis.__AUTH_TEST_STATE__;
          export default {
            async setItem(key, value) {
              st.calls.storageSetItem.push({ key, value });
            },
            async getItem() { return null; },
            async removeItem() {},
          };
        `,
      };
    }

    if (specifier === './firebase') {
      return {
        shortCircuit: true,
        format: 'module',
        source: `
          const st = globalThis.__AUTH_TEST_STATE__;
          export const auth = {
            get currentUser() { return st.authCurrentUser; },
            onAuthStateChanged: () => () => {},
          };
          export const db = {};
          export const storage = {};
        `,
      };
    }

    if (specifier === './notificationService') {
      return {
        shortCircuit: true,
        format: 'module',
        source: `export const notificationService = { notify: async () => {} };`,
      };
    }

    if (specifier === '../models/types') {
      return {
        shortCircuit: true,
        format: 'module',
        source: `export const AppUser = undefined; export const Team = undefined; export const UserRole = undefined;`,
      };
    }

    return nextLoad(url, context);
  },
});

const { authService } = await import(
  path.join(repoRoot, 'src/services/authService.ts')
);

test('signInWithGoogle rejects missing, empty, and whitespace-only idToken without calling Firebase auth', async () => {
  for (const badToken of [undefined, null, '', '   ']) {
    resetState();
    await assert.rejects(
      () => authService.signInWithGoogle('victim@example.com', 'Victim', badToken),
      /valid Google ID token/i
    );
    assert.equal(state.calls.googleCredential.length, 0);
    assert.equal(state.calls.signInWithCredential.length, 0);
    assert.equal(state.calls.signInWithEmailAndPassword.length, 0);
    assert.equal(state.calls.createUserWithEmailAndPassword.length, 0);
  }
});

test('signInWithGoogle authenticates with GoogleAuthProvider.credential(idToken) and never calls email/password APIs', async () => {
  resetState();
  const idToken = 'valid-google-oauth-id-token';

  const result = await authService.signInWithGoogle(
    'spoofed@attacker.example',
    'Caller Name',
    idToken
  );

  assert.deepEqual(state.calls.googleCredential, [idToken]);
  assert.equal(state.calls.signInWithCredential.length, 1);
  assert.deepEqual(state.calls.signInWithCredential[0].credential, {
    providerId: 'google.com',
    idToken,
  });
  assert.equal(state.calls.signInWithEmailAndPassword.length, 0);
  assert.equal(state.calls.createUserWithEmailAndPassword.length, 0);

  // Must trust cred.user.email from Firebase Auth, not caller-supplied email
  assert.equal(result.isNew, true);
  assert.equal(result.user?.email, 'verified@example.com');
  assert.equal(result.user?.name, 'Verified User');
  assert.equal(state.calls.where[0]?.value, 'verified@example.com');
  assert.equal(state.calls.setDoc.length, 1);
  assert.equal(state.calls.setDoc[0].data.email, 'verified@example.com');
  assert.equal(
    state.calls.storageSetItem[0]?.key,
    '@last_active_user_doc_id_verified@example.com'
  );
});

test('signInWithGoogle returns existing user profile using verified email when Firestore user exists', async () => {
  resetState();
  state.firestoreDocs = [
    {
      id: 'uid-google-123_TEAM1',
      name: 'Verified User',
      email: 'verified@example.com',
      phone: '',
      role: 'user',
      teamId: 'TEAM1',
      walletBalance: 500,
      currency: 'PKR',
    },
  ];

  const result = await authService.signInWithGoogle(
    'spoofed@attacker.example',
    'Caller Name',
    'valid-google-oauth-id-token'
  );

  assert.equal(result.isNew, false);
  assert.equal(result.user?.id, 'uid-google-123_TEAM1');
  assert.equal(result.user?.email, 'verified@example.com');
  assert.equal(state.calls.signInWithEmailAndPassword.length, 0);
  assert.equal(state.calls.createUserWithEmailAndPassword.length, 0);
});

test('signInWithGoogle rejects when verified Firebase credential has no email', async () => {
  resetState();
  state.signInWithCredentialResult = {
    user: { uid: 'uid-no-email', email: null, displayName: 'No Email' },
  };

  await assert.rejects(
    () => authService.signInWithGoogle('caller@example.com', 'Caller', 'valid-token'),
    /verified email/i
  );
  assert.equal(state.calls.signInWithEmailAndPassword.length, 0);
  assert.equal(state.calls.createUserWithEmailAndPassword.length, 0);
});

test('LoginScreen.tsx passes idToken, fails closed when missing, and removes handleGoogleSignIn', () => {
  const loginScreenSrc = fs.readFileSync(
    path.join(repoRoot, 'src/screens/auth/LoginScreen.tsx'),
    'utf8'
  );

  assert.doesNotMatch(loginScreenSrc, /const\s+handleGoogleSignIn\s*=/);
  assert.match(loginScreenSrc, /const\s+idToken\s*=\s*userInfo\.data\?\.idToken/);
  assert.match(loginScreenSrc, /if\s*\(\s*!idToken\s*\)/);
  assert.match(
    loginScreenSrc,
    /authService\.signInWithGoogle\(\s*email\s*,\s*name\s*,\s*idToken\s*\)/
  );

  const authServiceSrc = fs.readFileSync(
    path.join(repoRoot, 'src/services/authService.ts'),
    'utf8'
  );
  assert.doesNotMatch(authServiceSrc, /GoogleAuthStub_/);
  assert.doesNotMatch(authServiceSrc, /SuperSecretPass/);
});

test('invalidateLegacyGooglePasswords unlinks/rotates legacy stub-password accounts and preserves explicit password users', async () => {
  const docs = [
    // Explicit password user (multi-team: one doc has hasPasswordSet: true)
    { data: () => ({ email: 'explicit@example.com', hasPasswordSet: false }) },
    { data: () => ({ email: 'explicit@example.com', hasPasswordSet: true }) },
    // Legacy Google user already linked with google.com + password
    { data: () => ({ email: 'linked@example.com' }) },
    // Legacy Google user with only password provider
    { data: () => ({ email: 'stubonly@example.com' }) },
    // Google-only user (already clean)
    { data: () => ({ email: 'googleonly@example.com' }) },
  ];

  const authUsers = {
    'explicit@example.com': {
      uid: 'uid-explicit',
      providerData: [{ providerId: 'password' }],
    },
    'linked@example.com': {
      uid: 'uid-linked',
      providerData: [{ providerId: 'google.com' }, { providerId: 'password' }],
    },
    'stubonly@example.com': {
      uid: 'uid-stubonly',
      providerData: [{ providerId: 'password' }],
    },
    'googleonly@example.com': {
      uid: 'uid-googleonly',
      providerData: [{ providerId: 'google.com' }],
    },
  };

  const updates = [];
  const revocations = [];
  const fakeDb = {
    collection: () => ({
      get: async () => ({ docs }),
    }),
  };
  const fakeAuth = {
    getUserByEmail: async (email) => authUsers[email],
    updateUser: async (uid, payload) => updates.push({ uid, payload }),
    revokeRefreshTokens: async (uid) => revocations.push(uid),
  };
  const silentLogger = { log: () => {} };

  // Dry run should not mutate Firebase Auth
  const drySummary = await invalidateLegacyGooglePasswords({
    db: fakeDb,
    auth: fakeAuth,
    dryRun: true,
    logger: silentLogger,
  });
  assert.equal(drySummary.skippedExplicitPassword, 1);
  assert.equal(drySummary.skippedNoPasswordProvider, 1);
  assert.equal(drySummary.unlinkedPasswordProvider, 1);
  assert.equal(drySummary.rotatedRandomPassword, 1);
  assert.equal(updates.length, 0);
  assert.equal(revocations.length, 0);

  // Apply mode should unlink password for linked user and rotate random password for stub-only user
  const applySummary = await invalidateLegacyGooglePasswords({
    db: fakeDb,
    auth: fakeAuth,
    dryRun: false,
    logger: silentLogger,
  });
  assert.equal(applySummary.unlinkedPasswordProvider, 1);
  assert.equal(applySummary.rotatedRandomPassword, 1);
  assert.equal(applySummary.errors.length, 0);

  assert.equal(updates.length, 2);
  assert.deepEqual(updates[0], {
    uid: 'uid-linked',
    payload: { providersToUnlink: ['password'] },
  });
  assert.equal(updates[1].uid, 'uid-stubonly');
  assert.equal(typeof updates[1].payload.password, 'string');
  assert.ok(updates[1].payload.password.length >= 60);
  assert.deepEqual(revocations, ['uid-linked', 'uid-stubonly']);
});
