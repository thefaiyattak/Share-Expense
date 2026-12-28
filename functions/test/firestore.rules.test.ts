import { describe, it, beforeAll, afterAll, beforeEach } from 'vitest';
import {
  initializeTestEnvironment,
  assertSucceeds,
  assertFails,
  type RulesTestEnvironment,
} from '@firebase/rules-unit-testing';
import { doc, getDoc, setDoc, updateDoc, deleteField } from 'firebase/firestore';
import * as fs from 'fs';
import * as path from 'path';

const PROJECT_ID = 'share-expense-rules-test';
const RULES_PATH = path.resolve(__dirname, '../../firestore.rules');

let testEnv: RulesTestEnvironment;

beforeAll(async () => {
  const rules = fs.readFileSync(RULES_PATH, 'utf8');
  testEnv = await initializeTestEnvironment({
    projectId: PROJECT_ID,
    firestore: {
      rules,
      host: '127.0.0.1',
      port: 8080,
    },
  });
});

afterAll(async () => {
  if (testEnv) {
    await testEnv.cleanup();
  }
});

beforeEach(async () => {
  await testEnv.clearFirestore();
});

describe('Firestore security rules: private pushConfig isolation', () => {
  it('allows owner to write and read users/{uid}/private/pushConfig', async () => {
    const aliceDb = testEnv.authenticatedContext('alice').firestore();
    const pushConfigRef = doc(aliceDb, 'users', 'alice', 'private', 'pushConfig');

    await assertSucceeds(
      setDoc(pushConfigRef, {
        pushToken: 'ExponentPushToken[alice-secret-token]',
        notifSettings: { masterEnabled: true, newExpense: true },
      })
    );

    await assertSucceeds(getDoc(pushConfigRef));
  });

  it('denies peer users from reading or writing another user private pushConfig', async () => {
    await testEnv.withSecurityRulesDisabled(async (ctx) => {
      await setDoc(doc(ctx.firestore(), 'users', 'alice', 'private', 'pushConfig'), {
        pushToken: 'ExponentPushToken[alice-secret-token]',
        notifSettings: { masterEnabled: true },
      });
    });

    const bobDb = testEnv.authenticatedContext('bob').firestore();
    const aliceConfigRef = doc(bobDb, 'users', 'alice', 'private', 'pushConfig');

    await assertFails(getDoc(aliceConfigRef));
    await assertFails(
      setDoc(aliceConfigRef, {
        pushToken: 'ExponentPushToken[hijacked-token]',
      })
    );
  });

  it('denies unauthenticated access to users/{uid}/private/pushConfig', async () => {
    await testEnv.withSecurityRulesDisabled(async (ctx) => {
      await setDoc(doc(ctx.firestore(), 'users', 'alice', 'private', 'pushConfig'), {
        pushToken: 'ExponentPushToken[alice-secret-token]',
      });
    });

    const anonDb = testEnv.unauthenticatedContext().firestore();
    const aliceConfigRef = doc(anonDb, 'users', 'alice', 'private', 'pushConfig');

    await assertFails(getDoc(aliceConfigRef));
    await assertFails(setDoc(aliceConfigRef, { pushToken: 'ExponentPushToken[anon]' }));
  });
});

describe('Firestore security rules: shared users pushToken restriction', () => {
  it('denies creating or modifying pushToken on shared users documents', async () => {
    const aliceDb = testEnv.authenticatedContext('alice').firestore();
    const sharedUserRef = doc(aliceDb, 'users', 'alice_TEAM1');

    await assertFails(
      setDoc(sharedUserRef, {
        name: 'Alice',
        teamId: 'TEAM1',
        pushToken: 'ExponentPushToken[leaked]',
      })
    );

    await assertSucceeds(
      setDoc(sharedUserRef, {
        name: 'Alice',
        teamId: 'TEAM1',
      })
    );

    await assertFails(
      updateDoc(sharedUserRef, {
        pushToken: 'ExponentPushToken[leaked]',
      })
    );
  });

  it('allows removing legacy pushToken from shared users documents during migration', async () => {
    await testEnv.withSecurityRulesDisabled(async (ctx) => {
      await setDoc(doc(ctx.firestore(), 'users', 'alice_TEAM1'), {
        name: 'Alice',
        teamId: 'TEAM1',
        walletBalance: 100,
        pushToken: 'ExponentPushToken[legacy-token]',
      });
    });

    const aliceDb = testEnv.authenticatedContext('alice').firestore();
    const sharedUserRef = doc(aliceDb, 'users', 'alice_TEAM1');

    // Updating unrelated fields on a legacy doc remains allowed
    await assertSucceeds(
      updateDoc(sharedUserRef, {
        walletBalance: 200,
      })
    );

    // Deleting the legacy pushToken field is allowed
    await assertSucceeds(
      updateDoc(sharedUserRef, {
        pushToken: deleteField(),
      })
    );
  });
});

describe('Firestore security rules: notifications senderUid integrity', () => {
  it('allows creating a notification when senderUid matches request.auth.uid and denies spoofing', async () => {
    const aliceDb = testEnv.authenticatedContext('alice').firestore();

    await assertSucceeds(
      setDoc(doc(aliceDb, 'notifications', 'notif-valid'), {
        teamId: 'TEAM1',
        senderUid: 'alice',
        title: 'New Expense',
        desc: 'Lunch Rs. 300',
        notifType: 'newExpense',
      })
    );

    await assertFails(
      setDoc(doc(aliceDb, 'notifications', 'notif-spoofed'), {
        teamId: 'TEAM1',
        senderUid: 'bob',
        title: 'Spoofed Expense',
        desc: 'Impersonating Bob',
        notifType: 'newExpense',
      })
    );
  });
});
