import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import vm from 'node:vm';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
const ts = require('typescript');

const authServicePath = path.resolve(process.cwd(), 'src/services/authService.ts');
const authServiceSource = fs.readFileSync(authServicePath, 'utf8');
const transpiled = ts.transpileModule(authServiceSource, {
  compilerOptions: {
    module: ts.ModuleKind.CommonJS,
    target: ts.ScriptTarget.ES2020,
    esModuleInterop: true,
  },
}).outputText;

function createHarness({ currentUser = null, docs = {} } = {}) {
  const calls = {
    updateDoc: [],
    setDoc: [],
    getDoc: [],
    getDocs: [],
    reauthenticateWithCredential: [],
    updatePassword: [],
    signOut: [],
    sendEmailVerification: [],
    storageSet: [],
  };

  const mockAuth = {
    currentUser,
    onAuthStateChanged: () => () => {},
  };

  const mockDb = { __type: 'db' };
  const mockStorage = { __type: 'storage' };

  const makeSnap = (id, data) => ({
    id,
    exists: () => data !== undefined,
    data: () => (data ? { ...data } : undefined),
  });

  const mocks = {
    'firebase/auth': {
      signInWithEmailAndPassword: async () => { throw new Error('not mocked'); },
      createUserWithEmailAndPassword: async () => { throw new Error('not mocked'); },
      signOut: async (a) => {
        calls.signOut.push(a);
      },
      sendPasswordResetEmail: async () => {},
      sendEmailVerification: async (u) => {
        calls.sendEmailVerification.push(u);
      },
      updatePassword: async (u, nextPass) => {
        calls.updatePassword.push({ user: u, nextPass });
      },
      reauthenticateWithCredential: async (u, cred) => {
        calls.reauthenticateWithCredential.push({ user: u, cred });
      },
      EmailAuthProvider: {
        credential: (email, password) => ({ providerId: 'password', email, password }),
      },
      GoogleAuthProvider: {
        credential: (idToken) => ({ providerId: 'google.com', idToken }),
      },
      verifyBeforeUpdateEmail: async () => {},
      signInWithCredential: async () => { throw new Error('not mocked'); },
    },
    'firebase/firestore': {
      doc: (_db, col, id) => {
        if (typeof col === 'object' && col.__collection) {
          return { collection: col.__collection, id: 'auto_notif_id' };
        }
        return { collection: col, id };
      },
      collection: (_db, name) => ({ __collection: name }),
      where: (field, op, value) => ({ field, op, value }),
      limit: (n) => ({ limit: n }),
      query: (colRef, ...constraints) => ({ colRef, constraints }),
      getDoc: async (ref) => {
        calls.getDoc.push(ref);
        const key = `${ref.collection}/${ref.id}`;
        return makeSnap(ref.id, docs[key]);
      },
      getDocs: async (q) => {
        calls.getDocs.push(q);
        const colName = q.colRef.__collection;
        const emailConstraint = q.constraints.find((c) => c.field === 'email');
        const matched = Object.entries(docs)
          .filter(([k, v]) => {
            if (!k.startsWith(`${colName}/`)) return false;
            if (emailConstraint) return v?.email === emailConstraint.value;
            return true;
          })
          .map(([k, v]) => makeSnap(k.split('/')[1], v));
        return { empty: matched.length === 0, docs: matched };
      },
      updateDoc: async (ref, payload) => {
        calls.updateDoc.push({ ref, payload: { ...payload } });
      },
      setDoc: async (ref, payload) => {
        calls.setDoc.push({ ref, payload: { ...payload } });
      },
      deleteDoc: async () => {},
      onSnapshot: () => () => {},
      arrayUnion: (...args) => args,
      arrayRemove: (...args) => args,
    },
    'firebase/storage': {
      ref: () => ({}),
      uploadBytes: async () => {},
      getDownloadURL: async () => '',
    },
    './firebase': {
      auth: mockAuth,
      db: mockDb,
      storage: mockStorage,
    },
    '@react-native-async-storage/async-storage': {
      getItem: async () => null,
      setItem: async (k, v) => {
        calls.storageSet.push({ k, v });
      },
      removeItem: async () => {},
    },
    './notificationService': {
      notificationService: {
        notify: async () => {},
      },
    },
  };

  const moduleObj = { exports: {} };
  const customRequire = (id) => {
    if (Object.prototype.hasOwnProperty.call(mocks, id)) {
      return mocks[id];
    }
    return require(id);
  };

  const fn = vm.runInNewContext(
    `(function(exports, require, module) {\n${transpiled}\n})`,
    { console, Date, Math, Set, Promise, Object, Array, Error, setTimeout }
  );
  fn(moduleObj.exports, customRequire, moduleObj);

  return {
    authService: moduleObj.exports.authService,
    sanitizeProfileUpdate: moduleObj.exports.sanitizeProfileUpdate,
    calls,
    mockAuth,
  };
}

test('updateProfile strips privileged keys and only forwards allowlisted fields', async () => {
  const { authService, calls } = createHarness({
    currentUser: { uid: 'alice_uid', email: 'alice@example.com', providerData: [{ providerId: 'password' }] },
    docs: {
      'users/alice_uid': { email: 'alice@example.com', name: 'Alice', role: 'user', walletBalance: 10 },
      'users/alice_uid_TEAM1': { email: 'alice@example.com', name: 'Alice', role: 'user', teamId: 'TEAM1' },
    },
  });

  await authService.updateProfile('alice_uid', {
    name: 'Alice Updated',
    phone: '555-0100',
    bio: 'Hello',
    avatarColor: '#123456',
    profileImageUrl: 'https://example.com/a.jpg',
    role: 'admin',
    walletBalance: 999999,
    monthlyWallets: { '2026-12': 999999 },
    teamId: 'HIJACKED',
    hasPasswordSet: false,
  });

  assert.ok(calls.updateDoc.length >= 1);
  for (const write of calls.updateDoc) {
    assert.deepEqual(write.payload, {
      name: 'Alice Updated',
      phone: '555-0100',
      bio: 'Hello',
      avatarColor: '#123456',
      profileImageUrl: 'https://example.com/a.jpg',
    });
    assert.equal('role' in write.payload, false);
    assert.equal('walletBalance' in write.payload, false);
    assert.equal('monthlyWallets' in write.payload, false);
    assert.equal('teamId' in write.payload, false);
    assert.equal('hasPasswordSet' in write.payload, false);
  }
});

test('updateProfile rejects targeting another user document before any Firestore write', async () => {
  const { authService, calls } = createHarness({
    currentUser: { uid: 'alice_uid', email: 'alice@example.com', providerData: [{ providerId: 'password' }] },
    docs: {
      'users/bob_uid': { email: 'bob@example.com', name: 'Bob', role: 'user' },
    },
  });

  await assert.rejects(
    () => authService.updateProfile('bob_uid', { name: 'Hacked' }),
    /Unauthorized/i
  );
  assert.equal(calls.updateDoc.length, 0);
});

test('updateProfile allows updating multi-group user document matching auth.currentUser.email', async () => {
  const { authService, calls } = createHarness({
    currentUser: { uid: 'alice_uid', email: 'alice@example.com', providerData: [{ providerId: 'password' }] },
    docs: {
      'users/alice_uid_TEAM1': { email: 'alice@example.com', name: 'Alice', teamId: 'TEAM1' },
      'users/alice_uid': { email: 'alice@example.com', name: 'Alice' },
    },
  });

  await authService.updateProfile('alice_uid_TEAM1', { name: 'Alice Multi' });
  assert.ok(calls.updateDoc.length >= 1);
  assert.equal(calls.updateDoc[0].ref.id, 'alice_uid_TEAM1');
  assert.deepEqual(calls.updateDoc[0].payload, { name: 'Alice Multi' });
});

test('switchActiveTeam rejects non-owned userDocId before caching or writing', async () => {
  const { authService, calls } = createHarness({
    currentUser: { uid: 'alice_uid', email: 'alice@example.com' },
    docs: {
      'users/bob_uid_TEAM1': { email: 'bob@example.com', name: 'Bob', teamId: 'TEAM1' },
    },
  });

  await assert.rejects(
    () => authService.switchActiveTeam('bob_uid_TEAM1'),
    /Unauthorized/i
  );
  assert.equal(calls.storageSet.length, 0);
  assert.equal(calls.updateDoc.length, 0);
});

test('switchActiveTeam succeeds for owned group doc', async () => {
  const { authService, calls } = createHarness({
    currentUser: { uid: 'alice_uid', email: 'alice@example.com' },
    docs: {
      'users/alice_uid_TEAM1': { email: 'alice@example.com', name: 'Alice', teamId: 'TEAM1', profileImageUrl: 'https://img' },
    },
  });

  const switched = await authService.switchActiveTeam('alice_uid_TEAM1');
  assert.equal(switched.id, 'alice_uid_TEAM1');
  assert.equal(switched.teamId, 'TEAM1');
  assert.equal(calls.storageSet.length, 1);
});

test('deactivateAccount and deleteAccount reject cross-user IDs and missing re-authentication', async () => {
  const { authService, calls } = createHarness({
    currentUser: { uid: 'alice_uid', email: 'alice@example.com', providerData: [{ providerId: 'password' }] },
    docs: {
      'users/alice_uid': { email: 'alice@example.com', name: 'Alice', teamId: 'TEAM1' },
      'users/bob_uid': { email: 'bob@example.com', name: 'Bob', teamId: 'TEAM1' },
    },
  });

  // Cross-user IDOR blocked
  await assert.rejects(() => authService.deactivateAccount('bob_uid', { currentPassword: 'secret' }), /Unauthorized/i);
  await assert.rejects(() => authService.deleteAccount('bob_uid', { currentPassword: 'secret' }), /Unauthorized/i);
  assert.equal(calls.updateDoc.length, 0);
  assert.equal(calls.signOut.length, 0);

  // Missing re-authentication blocked even for own account
  await assert.rejects(() => authService.deactivateAccount('alice_uid'), /re-authenticate/i);
  await assert.rejects(() => authService.deleteAccount('alice_uid'), /re-authenticate/i);
  assert.equal(calls.updateDoc.length, 0);
  assert.equal(calls.signOut.length, 0);

  // Valid ownership + re-authentication succeeds
  await authService.deactivateAccount('alice_uid', { currentPassword: 'secret' });
  assert.equal(calls.reauthenticateWithCredential.length, 1);
  assert.equal(calls.updateDoc.length, 1);
  assert.deepEqual(calls.updateDoc[0].payload, { deactivated: true });
  assert.equal(calls.signOut.length, 1);

  await authService.deleteAccount('alice_uid', { currentPassword: 'secret' });
  assert.equal(calls.reauthenticateWithCredential.length, 2);
  assert.equal(calls.updateDoc.length, 2);
  assert.equal(calls.updateDoc[1].payload.deactivated, true);
  assert.equal(calls.updateDoc[1].payload.deleted, true);
  assert.equal(calls.setDoc.length, 1);
});

test('changeUserPassword and setUserPassword reject cross-user IDs, require re-auth, and never write hasPasswordSet', async () => {
  const { authService, calls } = createHarness({
    currentUser: { uid: 'alice_uid', email: 'alice@example.com', providerData: [{ providerId: 'google.com' }] },
    docs: {
      'users/alice_uid': { email: 'alice@example.com', name: 'Alice' },
      'users/bob_uid': { email: 'bob@example.com', name: 'Bob' },
    },
  });

  // Cross-user IDOR blocked
  await assert.rejects(() => authService.changeUserPassword('old', 'newpass123', 'bob_uid'), /Unauthorized/i);
  await assert.rejects(() => authService.setUserPassword('newpass123', 'bob_uid', { googleIdToken: 'tok' }), /Unauthorized/i);
  assert.equal(calls.updatePassword.length, 0);
  assert.equal(calls.updateDoc.length, 0);

  // setUserPassword without re-auth blocked
  await assert.rejects(() => authService.setUserPassword('newpass123', 'alice_uid'), /re-authenticate/i);
  assert.equal(calls.updatePassword.length, 0);

  // setUserPassword with Google re-auth succeeds and does NOT write hasPasswordSet
  await authService.setUserPassword('newpass123', 'alice_uid', { googleIdToken: 'fresh-id-token' });
  assert.equal(calls.reauthenticateWithCredential.length, 1);
  assert.equal(calls.updatePassword.length, 1);
  assert.equal(calls.updateDoc.length, 0);

  // changeUserPassword succeeds and does NOT write hasPasswordSet
  await authService.changeUserPassword('oldpass', 'newpass456', 'alice_uid');
  assert.equal(calls.reauthenticateWithCredential.length, 2);
  assert.equal(calls.updatePassword.length, 2);
  assert.equal(calls.updateDoc.length, 0);
});

test('hasPasswordProvider derives password status from auth.currentUser.providerData', () => {
  const h1 = createHarness({
    currentUser: { uid: 'u1', providerData: [{ providerId: 'google.com' }] },
  });
  assert.equal(h1.authService.hasPasswordProvider(), false);

  const h2 = createHarness({
    currentUser: { uid: 'u2', providerData: [{ providerId: 'google.com' }, { providerId: 'password' }] },
  });
  assert.equal(h2.authService.hasPasswordProvider(), true);

  const h3 = createHarness({ currentUser: null });
  assert.equal(h3.authService.hasPasswordProvider(), false);
});
