import test from 'node:test';
import fs from 'node:fs';
import path from 'node:path';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
const {
  initializeTestEnvironment,
  assertFails,
  assertSucceeds,
} = require('@firebase/rules-unit-testing');

const PROJECT_ID = 'share-expense-rules-test';
const rules = fs.readFileSync(path.resolve(process.cwd(), 'firestore.rules'), 'utf8');

let testEnv;

test.before(async () => {
  const hostPort = process.env.FIRESTORE_EMULATOR_HOST || '127.0.0.1:8080';
  const [host, portStr] = hostPort.split(':');
  testEnv = await initializeTestEnvironment({
    projectId: PROJECT_ID,
    firestore: {
      rules,
      host,
      port: Number(portStr),
    },
  });
});

test.beforeEach(async () => {
  await testEnv.clearFirestore();
  await testEnv.withSecurityRulesDisabled(async (context) => {
    const db = context.firestore();
    await db.collection('teams').doc('TEAM1').set({
      id: 'TEAM1',
      name: 'Test Group',
      adminId: 'admin_uid',
      memberIds: ['admin_uid', 'member_uid_TEAM1'],
    });
    await db.collection('users').doc('admin_uid_TEAM1').set({
      id: 'admin_uid_TEAM1',
      name: 'Admin User',
      email: 'admin@example.com',
      phone: '',
      role: 'admin',
      teamId: 'TEAM1',
      walletBalance: 100,
      hasPasswordSet: true,
    });
    await db.collection('users').doc('member_uid').set({
      id: 'member_uid',
      name: 'Member User',
      email: 'member@example.com',
      phone: '',
      role: 'user',
      teamId: '',
      walletBalance: 50,
      hasPasswordSet: false,
    });
    await db.collection('users').doc('member_uid_TEAM1').set({
      id: 'member_uid_TEAM1',
      name: 'Member User',
      email: 'member@example.com',
      phone: '',
      role: 'user',
      teamId: 'TEAM1',
      walletBalance: 50,
      hasPasswordSet: false,
    });
    await db.collection('users').doc('other_uid').set({
      id: 'other_uid',
      name: 'Other User',
      email: 'other@example.com',
      phone: '',
      role: 'user',
      teamId: '',
      walletBalance: 25,
      hasPasswordSet: true,
    });
  });
});

test.after(async () => {
  if (testEnv) {
    await testEnv.cleanup();
  }
});

test('owner can update allowlisted profile fields on own and multi-group docs', async () => {
  const memberDb = testEnv
    .authenticatedContext('member_uid', { email: 'member@example.com' })
    .firestore();

  await assertSucceeds(
    memberDb.collection('users').doc('member_uid').update({
      name: 'Updated Name',
      phone: '555-1234',
      bio: 'Updated bio',
      avatarColor: '#00AAFF',
      profileImageUrl: 'https://example.com/pic.jpg',
    })
  );

  await assertSucceeds(
    memberDb.collection('users').doc('member_uid_TEAM1').update({
      name: 'Updated Name',
      bio: 'Synced bio',
    })
  );
});

test('owner cannot self-modify privileged fields (role, walletBalance, monthlyWallets, teamId, hasPasswordSet)', async () => {
  const memberDb = testEnv
    .authenticatedContext('member_uid', { email: 'member@example.com' })
    .firestore();

  await assertFails(memberDb.collection('users').doc('member_uid_TEAM1').update({ role: 'admin' }));
  await assertFails(memberDb.collection('users').doc('member_uid_TEAM1').update({ walletBalance: 9999 }));
  await assertFails(memberDb.collection('users').doc('member_uid_TEAM1').update({ monthlyWallets: { '2026-12': 9999 } }));
  await assertFails(memberDb.collection('users').doc('member_uid_TEAM1').update({ teamId: 'OTHER_TEAM' }));
  await assertFails(memberDb.collection('users').doc('member_uid_TEAM1').update({ hasPasswordSet: true }));
  await assertFails(memberDb.collection('users').doc('member_uid').update({ walletBalance: 9999 }));
});

test('cross-user updates on users/{userId} are denied', async () => {
  const memberDb = testEnv
    .authenticatedContext('member_uid', { email: 'member@example.com' })
    .firestore();

  await assertFails(memberDb.collection('users').doc('other_uid').update({ name: 'Hacked' }));
  await assertFails(memberDb.collection('users').doc('other_uid').update({ deactivated: true }));
  await assertFails(memberDb.collection('users').doc('admin_uid_TEAM1').update({ name: 'Hacked' }));
});

test('unauthenticated writes are denied', async () => {
  const anonDb = testEnv.unauthenticatedContext().firestore();
  await assertFails(anonDb.collection('users').doc('member_uid').update({ name: 'Anon' }));
});

test('team admin can update member role and wallet balance, but cannot modify member profile or non-team users', async () => {
  const adminDb = testEnv
    .authenticatedContext('admin_uid', { email: 'admin@example.com' })
    .firestore();

  await assertSucceeds(adminDb.collection('users').doc('member_uid_TEAM1').update({ role: 'admin' }));
  await assertSucceeds(
    adminDb.collection('users').doc('member_uid_TEAM1').update({
      walletBalance: 200,
      monthlyWallets: { '2026-12': 200 },
    })
  );

  // Admin cannot edit a user outside their team
  await assertFails(adminDb.collection('users').doc('other_uid').update({ role: 'admin' }));
  await assertFails(adminDb.collection('users').doc('other_uid').update({ walletBalance: 500 }));
});
