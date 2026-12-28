'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const Module = require('node:module');
const path = require('node:path');

// In-memory mock state
const firestoreData = {
  users: new Map(),
  teams: new Map(),
  teamInvites: new Map(),
  notifications: new Map(),
};
const recordedQueries = [];
const recordedUpdates = [];
const recordedSets = [];
const asyncStorageMap = new Map();
const mockAuth = {
  currentUser: null,
  onAuthStateChanged: () => () => {},
};
let nextAuthCred = null;

function resetMocks() {
  firestoreData.users.clear();
  firestoreData.teams.clear();
  firestoreData.teamInvites.clear();
  firestoreData.notifications.clear();
  recordedQueries.length = 0;
  recordedUpdates.length = 0;
  recordedSets.length = 0;
  asyncStorageMap.clear();
  mockAuth.currentUser = null;
  nextAuthCred = null;
}

function getCollectionMap(colName) {
  if (!firestoreData[colName]) {
    firestoreData[colName] = new Map();
  }
  return firestoreData[colName];
}

const mockFirestore = {
  collection: (_db, name) => ({ __type: 'collection', name }),
  doc: (dbOrCol, colNameOrId, docId) => {
    if (dbOrCol && dbOrCol.__type === 'collection') {
      return { __type: 'doc', col: dbOrCol.name, id: colNameOrId || `auto_${Date.now()}_${Math.random()}` };
    }
    return { __type: 'doc', col: colNameOrId, id: docId };
  },
  where: (field, op, value) => ({ __type: 'where', field, op, value }),
  limit: (n) => ({ __type: 'limit', value: n }),
  query: (colRef, ...constraints) => {
    const q = {
      __type: 'query',
      col: colRef.name,
      wheres: constraints.filter((c) => c && c.__type === 'where'),
      limit: constraints.find((c) => c && c.__type === 'limit')?.value,
    };
    recordedQueries.push(q);
    return q;
  },
  getDocs: async (q) => {
    const colMap = getCollectionMap(q.col);
    let entries = Array.from(colMap.entries());
    for (const w of q.wheres || []) {
      entries = entries.filter(([, data]) => {
        if (w.op === '==') return data[w.field] === w.value;
        return false;
      });
    }
    if (typeof q.limit === 'number') {
      entries = entries.slice(0, q.limit);
    }
    const docs = entries.map(([id, data]) => ({
      id,
      data: () => ({ ...data }),
    }));
    return { empty: docs.length === 0, docs };
  },
  getDoc: async (docRef) => {
    const colMap = getCollectionMap(docRef.col);
    const exists = colMap.has(docRef.id);
    return {
      id: docRef.id,
      exists: () => exists,
      data: () => (exists ? { ...colMap.get(docRef.id) } : undefined),
    };
  },
  setDoc: async (docRef, data) => {
    const colMap = getCollectionMap(docRef.col);
    const cloned = { ...data };
    colMap.set(docRef.id, cloned);
    recordedSets.push({ col: docRef.col, id: docRef.id, data: cloned });
  },
  updateDoc: async (docRef, data) => {
    const colMap = getCollectionMap(docRef.col);
    const existing = colMap.get(docRef.id) || {};
    const merged = { ...existing };
    for (const [k, v] of Object.entries(data)) {
      if (v && v.__type === 'arrayUnion') {
        const arr = Array.isArray(merged[k]) ? [...merged[k]] : [];
        for (const item of v.items) {
          if (!arr.includes(item)) arr.push(item);
        }
        merged[k] = arr;
      } else if (v && v.__type === 'arrayRemove') {
        const arr = Array.isArray(merged[k]) ? merged[k] : [];
        merged[k] = arr.filter((item) => !v.items.includes(item));
      } else {
        merged[k] = v;
      }
    }
    colMap.set(docRef.id, merged);
    recordedUpdates.push({ col: docRef.col, id: docRef.id, data: { ...data } });
  },
  deleteDoc: async (docRef) => {
    getCollectionMap(docRef.col).delete(docRef.id);
  },
  runTransaction: async (_db, updateFn) => {
    const tx = {
      get: (docRef) => mockFirestore.getDoc(docRef),
      set: (docRef, data) => { mockFirestore.setDoc(docRef, data); },
      update: (docRef, data) => { mockFirestore.updateDoc(docRef, data); },
      delete: (docRef) => { mockFirestore.deleteDoc(docRef); },
    };
    return await updateFn(tx);
  },
  Timestamp: {
    fromDate: (d) => ({ toDate: () => d, toMillis: () => d.getTime() }),
    now: () => { const d = new Date(); return { toDate: () => d, toMillis: () => d.getTime() }; },
  },
  arrayUnion: (...items) => ({ __type: 'arrayUnion', items }),
  arrayRemove: (...items) => ({ __type: 'arrayRemove', items }),
  onSnapshot: () => () => {},
};

const mockFirebaseAuth = {
  signInWithEmailAndPassword: async (_auth, email) => {
    const cred = nextAuthCred || { user: { uid: 'uid-signed-in', email, emailVerified: false } };
    mockAuth.currentUser = cred.user;
    return cred;
  },
  createUserWithEmailAndPassword: async (_auth, email) => {
    const cred = nextAuthCred || { user: { uid: 'uid-created', email, emailVerified: false } };
    mockAuth.currentUser = cred.user;
    return cred;
  },
  signInWithCredential: async () => {
    const cred = nextAuthCred || { user: { uid: 'uid-google', email: 'google@example.com', emailVerified: true } };
    mockAuth.currentUser = cred.user;
    return cred;
  },
  GoogleAuthProvider: { credential: (token) => ({ token }) },
  signOut: async () => {
    mockAuth.currentUser = null;
  },
  sendPasswordResetEmail: async () => {},
  sendEmailVerification: async () => {},
  updatePassword: async () => {},
  reauthenticateWithCredential: async () => {},
  EmailAuthProvider: { credential: () => ({}) },
  verifyBeforeUpdateEmail: async () => {},
};

const mockAsyncStorage = {
  getItem: async (key) => (asyncStorageMap.has(key) ? asyncStorageMap.get(key) : null),
  setItem: async (key, val) => {
    asyncStorageMap.set(key, val);
  },
  removeItem: async (key) => {
    asyncStorageMap.delete(key);
  },
};

const nodeCrypto = require('crypto');
const originalLoad = Module._load;
Module._load = function (request, parent, isMain) {
  if (request === 'firebase/firestore') return mockFirestore;
  if (request === 'firebase/auth') return mockFirebaseAuth;
  if (request === 'firebase/storage') return { ref: () => ({}), uploadBytes: async () => {}, getDownloadURL: async () => '' };
  if (request === './firebase') return { auth: mockAuth, db: {}, storage: {} };
  if (request === '@react-native-async-storage/async-storage') return mockAsyncStorage;
  if (request === './notificationService') return { notificationService: { notify: async () => {} } };
  if (request === 'expo-crypto') {
    return {
      getRandomBytes: (byteCount) => new Uint8Array(nodeCrypto.randomBytes(byteCount)),
      getRandomValues: (arr) => nodeCrypto.webcrypto.getRandomValues(arr),
    };
  }
  return originalLoad.call(this, request, parent, isMain);
};

const compiledAuthServicePath = process.env.AUTH_SERVICE_DIST
  || path.resolve('/tmp/share-expense-test-dist/services/authService.js');
const { authService } = require(compiledAuthServicePath);

test('getAppUser filters strictly by authUid and keys AsyncStorage by uid', async () => {
  resetMocks();
  mockAuth.currentUser = { uid: 'attacker-uid', email: 'victim@example.com', emailVerified: false };

  // Victim's doc with victim@example.com but different authUid
  firestoreData.users.set('victim-uid_TEAM1', {
    id: 'victim-uid_TEAM1',
    authUid: 'victim-uid',
    email: 'victim@example.com',
    name: 'Victim',
    role: 'admin',
    teamId: 'TEAM1',
  });

  // Attacker's own doc
  firestoreData.users.set('attacker-uid', {
    id: 'attacker-uid',
    authUid: 'attacker-uid',
    email: 'victim@example.com',
    name: 'Attacker',
    role: 'user',
    teamId: '',
  });

  const user = await authService.getAppUser('attacker-uid');
  assert.ok(user);
  assert.equal(user.id, 'attacker-uid');
  assert.equal(user.authUid, 'attacker-uid');

  // Verify query used authUid, never email
  const userQueries = recordedQueries.filter((q) => q.col === 'users');
  assert.equal(userQueries.length, 1);
  assert.deepEqual(userQueries[0].wheres, [{ __type: 'where', field: 'authUid', op: '==', value: 'attacker-uid' }]);

  // Verify AsyncStorage cache is keyed by uid, not email
  assert.ok(asyncStorageMap.has('@cached_app_user_attacker-uid'));
  assert.equal(asyncStorageMap.has('@cached_app_user_victim@example.com'), false);

  // Requesting a different uid than auth.currentUser.uid returns null
  const crossUidUser = await authService.getAppUser('victim-uid');
  assert.equal(crossUidUser, null);
});

test('getUserTeams filters strictly by authUid and keys cache by uid', async () => {
  resetMocks();
  mockAuth.currentUser = { uid: 'user-a', email: 'shared@example.com', emailVerified: false };

  firestoreData.teams.set('TEAM_A', { id: 'TEAM_A', name: 'Team A' });
  firestoreData.teams.set('TEAM_B', { id: 'TEAM_B', name: 'Team B' });

  firestoreData.users.set('user-a_TEAM_A', {
    id: 'user-a_TEAM_A',
    authUid: 'user-a',
    email: 'shared@example.com',
    role: 'admin',
    teamId: 'TEAM_A',
  });
  firestoreData.users.set('user-b_TEAM_B', {
    id: 'user-b_TEAM_B',
    authUid: 'user-b',
    email: 'shared@example.com',
    role: 'admin',
    teamId: 'TEAM_B',
  });

  const teams = await authService.getUserTeams('user-a');
  assert.equal(teams.length, 1);
  assert.equal(teams[0].teamId, 'TEAM_A');
  assert.equal(teams[0].userDocId, 'user-a_TEAM_A');

  const userQueries = recordedQueries.filter((q) => q.col === 'users');
  assert.equal(userQueries.length, 1);
  assert.deepEqual(userQueries[0].wheres, [{ __type: 'where', field: 'authUid', op: '==', value: 'user-a' }]);
  assert.ok(asyncStorageMap.has('@cached_user_teams_user-a'));
  assert.equal(asyncStorageMap.has('@cached_user_teams_shared@example.com'), false);
});

test('syncProfileAcrossGroups updates only docs owned by auth.currentUser.uid', async () => {
  resetMocks();
  mockAuth.currentUser = { uid: 'attacker-uid', email: 'victim@example.com', emailVerified: false };

  firestoreData.users.set('victim-uid_TEAM1', {
    id: 'victim-uid_TEAM1',
    authUid: 'victim-uid',
    email: 'victim@example.com',
    name: 'Victim Original',
    teamId: 'TEAM1',
  });
  firestoreData.users.set('attacker-uid_TEAM2', {
    id: 'attacker-uid_TEAM2',
    authUid: 'attacker-uid',
    email: 'victim@example.com',
    name: 'Attacker',
    teamId: 'TEAM2',
  });

  await authService.syncProfileAcrossGroups('victim-uid_TEAM1', { name: 'Hacked Name' });

  // Victim's doc must remain untouched
  assert.equal(firestoreData.users.get('victim-uid_TEAM1').name, 'Victim Original');
  // Attacker's own doc is updated
  assert.equal(firestoreData.users.get('attacker-uid_TEAM2').name, 'Hacked Name');

  const userQueries = recordedQueries.filter((q) => q.col === 'users');
  assert.equal(userQueries.length, 1);
  assert.deepEqual(userQueries[0].wheres, [{ __type: 'where', field: 'authUid', op: '==', value: 'attacker-uid' }]);
});

test('switchActiveTeam rejects documents not owned by auth.currentUser.uid', async () => {
  resetMocks();
  mockAuth.currentUser = { uid: 'attacker-uid', email: 'victim@example.com', emailVerified: false };

  firestoreData.users.set('victim-uid_TEAM1', {
    id: 'victim-uid_TEAM1',
    authUid: 'victim-uid',
    email: 'victim@example.com',
    name: 'Victim',
    teamId: 'TEAM1',
  });
  firestoreData.users.set('attacker-uid_TEAM2', {
    id: 'attacker-uid_TEAM2',
    authUid: 'attacker-uid',
    email: 'victim@example.com',
    name: 'Attacker',
    teamId: 'TEAM2',
  });

  await assert.rejects(
    () => authService.switchActiveTeam('victim-uid_TEAM1'),
    /Unauthorized/
  );

  const switched = await authService.switchActiveTeam('attacker-uid_TEAM2');
  assert.equal(switched.id, 'attacker-uid_TEAM2');
  assert.equal(asyncStorageMap.get('@last_active_user_doc_id_attacker-uid'), 'attacker-uid_TEAM2');
});

test('addMemberByEmail writes to teamInvites (not users) and claimPendingInvites requires emailVerified === true', async () => {
  resetMocks();
  // Admin invites teammate
  mockAuth.currentUser = { uid: 'admin-uid', email: 'admin@example.com', emailVerified: true };
  firestoreData.teams.set('TEAM_INV', { id: 'TEAM_INV', name: 'Invited Team', adminId: 'admin-uid', memberIds: ['admin-uid'] });

  const invite = await authService.addMemberByEmail({
    email: 'Teammate@Example.com',
    name: 'Teammate',
    teamId: 'TEAM_INV',
  });

  assert.equal(invite.email, 'teammate@example.com');
  assert.equal(invite.status, 'pending');
  assert.equal(firestoreData.users.size, 0, 'addMemberByEmail must not create unbound users docs');
  assert.equal(firestoreData.teamInvites.size, 1);

  // Unverified attacker with matching email attempts to claim invite
  mockAuth.currentUser = { uid: 'unverified-uid', email: 'teammate@example.com', emailVerified: false };
  const unverifiedClaimed = await authService.claimPendingInvites();
  assert.deepEqual(unverifiedClaimed, []);
  assert.equal(firestoreData.users.size, 0);
  assert.equal(firestoreData.teamInvites.get(invite.id).status, 'pending');

  // Verified teammate claims invite
  mockAuth.currentUser = { uid: 'verified-uid', email: 'teammate@example.com', emailVerified: true, displayName: 'Real Teammate' };
  const verifiedClaimed = await authService.claimPendingInvites();
  assert.equal(verifiedClaimed.length, 1);
  assert.equal(verifiedClaimed[0].id, 'verified-uid_TEAM_INV');
  assert.equal(verifiedClaimed[0].authUid, 'verified-uid');
  assert.equal(firestoreData.users.get('verified-uid_TEAM_INV').authUid, 'verified-uid');
  assert.equal(firestoreData.teamInvites.get(invite.id).status, 'claimed');
  assert.equal(firestoreData.teamInvites.get(invite.id).claimedBy, 'verified-uid');
  assert.ok(firestoreData.teams.get('TEAM_INV').memberIds.includes('verified-uid_TEAM_INV'));
});

test('switchToPersonalWorkspace queries by authUid and populates authUid on new personal doc', async () => {
  resetMocks();
  mockAuth.currentUser = { uid: 'uid-personal', email: 'me@example.com', emailVerified: true };

  // Attempting to switch for another uid is rejected
  await assert.rejects(
    () => authService.switchToPersonalWorkspace('other-uid', 'me@example.com', 'Me'),
    /Unauthorized/
  );

  const personal = await authService.switchToPersonalWorkspace('uid-personal', 'me@example.com', 'Me');
  assert.equal(personal.id, 'uid-personal');
  assert.equal(personal.authUid, 'uid-personal');
  assert.equal(firestoreData.users.get('uid-personal').authUid, 'uid-personal');
  assert.equal(asyncStorageMap.get('@last_active_user_doc_id_uid-personal'), 'uid-personal');

  const userQueries = recordedQueries.filter((q) => q.col === 'users');
  assert.equal(userQueries.length, 1);
  assert.deepEqual(userQueries[0].wheres, [{ __type: 'where', field: 'authUid', op: '==', value: 'uid-personal' }]);
});

test('createTeam, joinTeam, signInWithGoogle, signUpAdmin, and signUpMember bind authUid and query by authUid', async () => {
  resetMocks();
  mockAuth.currentUser = { uid: 'creator-uid', email: 'creator@example.com', emailVerified: true };

  const teamId = await authService.createTeam('My Team');
  assert.equal(firestoreData.users.get(`creator-uid_${teamId}`).authUid, 'creator-uid');

  mockAuth.currentUser = { uid: 'joiner-uid', email: 'joiner@example.com', emailVerified: true };
  const myTeamInvite = firestoreData.teams.get(teamId).activeInviteToken;
  const joined = await authService.joinTeam(myTeamInvite);
  assert.equal(joined.authUid, 'joiner-uid');
  assert.equal(firestoreData.users.get(`joiner-uid_${teamId}`).authUid, 'joiner-uid');

  nextAuthCred = { user: { uid: 'google-uid', email: 'g@example.com', emailVerified: true } };
  const googleRes = await authService.signInWithGoogle('g@example.com', 'G User', 'fake-id-token');
  assert.equal(googleRes.user.authUid, 'google-uid');

  nextAuthCred = { user: { uid: 'admin-signup-uid', email: 'newadmin@example.com', emailVerified: false } };
  const adminUser = await authService.signUpAdmin({
    name: 'New Admin',
    email: 'newadmin@example.com',
    phone: '',
    password: 'password123',
    teamName: 'Admin Team',
  });
  assert.equal(adminUser.authUid, 'admin-signup-uid');

  nextAuthCred = { user: { uid: 'member-signup-uid', email: 'newmem@example.com', emailVerified: false } };
  const adminTeamInvite = firestoreData.teams.get(adminUser.teamId).activeInviteToken;
  const memberUser = await authService.signUpMember({
    name: 'New Member',
    email: 'newmem@example.com',
    phone: '',
    password: 'password123',
    teamId: adminTeamInvite,
  });
  assert.equal(memberUser.authUid, 'member-signup-uid');

  // Assert NO query on 'users' ever used 'email'
  const emailUserQueries = recordedQueries.filter(
    (q) => q.col === 'users' && q.wheres.some((w) => w.field === 'email')
  );
  assert.equal(emailUserQueries.length, 0);
});
