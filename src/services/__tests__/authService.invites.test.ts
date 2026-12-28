/// <reference types="node" />
import test, { beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import Module from 'node:module';
import path from 'node:path';

// --- In-memory Firestore & Auth test double ---
type DocData = Record<string, any>;

const store = new Map<string, DocData>();
let autoIdCounter = 0;
let forcedNextAutoId: string | null = null;
let randomBytesCalls: number[] = [];
let forcedNextRandomBytes: Uint8Array | null = null;
let transactionCallCount = 0;

const mockAuth: { currentUser: { uid: string; email: string } | null } = {
  currentUser: null,
};

const resetState = () => {
  store.clear();
  autoIdCounter = 0;
  forcedNextAutoId = null;
  randomBytesCalls = [];
  forcedNextRandomBytes = null;
  transactionCallCount = 0;
  mockAuth.currentUser = null;
};

const makeDocRef = (colPath: string, id: string) => ({
  __type: 'docRef',
  collection: colPath,
  id,
  path: `${colPath}/${id}`,
});

const makeSnap = (ref: { id: string; path: string }) => {
  const data = store.get(ref.path);
  return {
    id: ref.id,
    exists: () => data !== undefined,
    data: () => (data ? { ...data } : undefined),
  };
};

const applyUpdate = (existing: DocData, updates: DocData): DocData => {
  const next = { ...existing };
  for (const [k, v] of Object.entries(updates)) {
    if (v && typeof v === 'object' && v.__op === 'arrayUnion') {
      const arr = Array.isArray(next[k]) ? [...next[k]] : [];
      for (const item of v.items) {
        if (!arr.includes(item)) arr.push(item);
      }
      next[k] = arr;
    } else if (v && typeof v === 'object' && v.__op === 'arrayRemove') {
      const arr = Array.isArray(next[k]) ? next[k] : [];
      next[k] = arr.filter((item: any) => !v.items.includes(item));
    } else {
      next[k] = v;
    }
  }
  return next;
};

const mockFirestore = {
  collection: (_db: any, colName: string) => ({ __type: 'collection', path: colName }),
  doc: (dbOrCol: any, colOrId?: string, maybeId?: string) => {
    if (dbOrCol && dbOrCol.__type === 'collection') {
      const id = forcedNextAutoId ?? `auto_team_${++autoIdCounter}`;
      forcedNextAutoId = null;
      return makeDocRef(dbOrCol.path, id);
    }
    if (typeof colOrId === 'string' && typeof maybeId === 'string') {
      return makeDocRef(colOrId, maybeId);
    }
    throw new Error('Unexpected doc() arguments in test mock');
  },
  getDoc: async (ref: any) => makeSnap(ref),
  setDoc: async (ref: any, data: DocData) => {
    store.set(ref.path, { ...data });
  },
  updateDoc: async (ref: any, updates: DocData) => {
    const existing = store.get(ref.path);
    if (!existing) throw new Error(`Document not found: ${ref.path}`);
    store.set(ref.path, applyUpdate(existing, updates));
  },
  deleteDoc: async (ref: any) => {
    store.delete(ref.path);
  },
  query: (col: any, ...constraints: any[]) => ({ __type: 'query', col, constraints }),
  where: (field: string, op: string, value: any) => ({ field, op, value }),
  limit: (n: number) => ({ limit: n }),
  getDocs: async (q: any) => {
    const prefix = `${q.col.path}/`;
    const docs: any[] = [];
    for (const [docPath, data] of store.entries()) {
      if (!docPath.startsWith(prefix)) continue;
      const id = docPath.slice(prefix.length);
      let match = true;
      for (const c of q.constraints || []) {
        if (c.op === '==' && data[c.field] !== c.value) {
          match = false;
          break;
        }
      }
      if (match) {
        docs.push({ id, data: () => ({ ...data }) });
      }
    }
    return { empty: docs.length === 0, docs };
  },
  onSnapshot: () => () => {},
  arrayUnion: (...items: any[]) => ({ __op: 'arrayUnion', items }),
  arrayRemove: (...items: any[]) => ({ __op: 'arrayRemove', items }),
  runTransaction: async (_db: any, updateFunction: (tx: any) => Promise<any>) => {
    transactionCallCount++;
    const stagedWrites: Array<() => void> = [];
    const tx = {
      get: async (ref: any) => makeSnap(ref),
      set: (ref: any, data: DocData) => {
        stagedWrites.push(() => store.set(ref.path, { ...data }));
      },
      update: (ref: any, updates: DocData) => {
        stagedWrites.push(() => {
          const existing = store.get(ref.path);
          if (!existing) throw new Error(`Document not found: ${ref.path}`);
          store.set(ref.path, applyUpdate(existing, updates));
        });
      },
    };
    const result = await updateFunction(tx);
    for (const write of stagedWrites) write();
    return result;
  },
};

const mockFirebaseAuth = {
  createUserWithEmailAndPassword: async (_auth: any, email: string) => ({
    user: { uid: `uid_${email.split('@')[0]}`, email },
  }),
  signInWithEmailAndPassword: async (_auth: any, email: string) => ({
    user: { uid: `uid_${email.split('@')[0]}`, email },
  }),
  signOut: async () => {},
  sendPasswordResetEmail: async () => {},
  sendEmailVerification: async () => {},
  updatePassword: async () => {},
  reauthenticateWithCredential: async () => {},
  EmailAuthProvider: { credential: () => ({}) },
  verifyBeforeUpdateEmail: async () => {},
  GoogleAuthProvider: { credential: () => ({}) },
  signInWithCredential: async () => ({ user: { uid: 'google_uid', email: 'g@example.com' } }),
};

const mockExpoCrypto = {
  getRandomBytes: (byteCount: number): Uint8Array => {
    randomBytesCalls.push(byteCount);
    if (forcedNextRandomBytes) {
      const out = forcedNextRandomBytes;
      forcedNextRandomBytes = null;
      return out;
    }
    return new Uint8Array(crypto.randomBytes(byteCount));
  },
};

const mockAsyncStorage = {
  getItem: async () => null,
  setItem: async () => {},
  removeItem: async () => {},
};

const mockNotificationService = {
  notificationService: {
    notify: async () => {},
  },
};

// Intercept module resolution for external/Firebase modules before loading authService
const originalLoad = (Module as any)._load;
(Module as any)._load = function (request: string, parent: any, isMain: boolean) {
  if (request === 'firebase/firestore') return mockFirestore;
  if (request === 'firebase/auth') return mockFirebaseAuth;
  if (request === 'firebase/storage') return { ref: () => ({}), uploadBytes: async () => {}, getDownloadURL: async () => '' };
  if (request === 'expo-crypto') return mockExpoCrypto;
  if (request === '@react-native-async-storage/async-storage') return mockAsyncStorage;
  if (request === './firebase' && parent?.filename?.endsWith(path.join('services', 'authService.ts'))) {
    return { auth: mockAuth, db: {}, storage: {} };
  }
  if (request === './notificationService' && parent?.filename?.endsWith(path.join('services', 'authService.ts'))) {
    return mockNotificationService;
  }
  return originalLoad.call(this, request, parent, isMain);
};

// Load authService after mocks are installed
// eslint-disable-next-line @typescript-eslint/no-var-requires
const { authService, generateInviteToken, MIN_INVITE_TOKEN_BYTES } = require('../authService');

beforeEach(() => {
  resetState();
});

test('generateInviteToken uses expo-crypto with >= 128 bits of entropy and URL-safe Base32', () => {
  const token = generateInviteToken();
  assert.equal(randomBytesCalls.length, 1);
  assert.ok(randomBytesCalls[0] >= MIN_INVITE_TOKEN_BYTES);
  assert.match(token, /^[A-Z2-7]{26}$/);

  assert.throws(() => generateInviteToken(8), /at least 16 bytes/i);
});

test('extractInviteCode preserves full-length CSPRNG invite tokens without truncating to 8 chars', () => {
  const token = generateInviteToken();
  const shareMessage = `Join my group on Share Expense!\n\nInvite Code:\n${token}`;
  assert.equal(authService.extractInviteCode(shareMessage), token);
  assert.equal(authService.extractInviteCode(`  ${token.toLowerCase()}  `), token);
  assert.equal(authService.extractInviteCode(`Use code ${token} to join!`), token);
});

test('createTeam uses Firestore auto-ID inside a transaction and creates a revocable invite token', async () => {
  mockAuth.currentUser = { uid: 'admin_1', email: 'admin@example.com' };

  const teamId = await authService.createTeam('Housemates');
  assert.equal(teamId, 'auto_team_1');
  assert.equal(transactionCallCount, 1);
  assert.equal(randomBytesCalls.length, 1);
  assert.ok(randomBytesCalls[0] >= 16);

  const teamDoc = store.get(`teams/${teamId}`);
  assert.ok(teamDoc);
  if (!teamDoc) return;
  assert.equal(teamDoc.id, teamId);
  assert.equal(teamDoc.name, 'Housemates');
  assert.equal(teamDoc.adminId, 'admin_1');
  assert.ok(typeof teamDoc.activeInviteToken === 'string' && teamDoc.activeInviteToken.length >= 26);
  assert.notEqual(teamDoc.activeInviteToken, teamId);

  const inviteDoc = store.get(`teamInvites/${teamDoc.activeInviteToken}`);
  assert.ok(inviteDoc);
  if (!inviteDoc) return;
  assert.equal(inviteDoc.teamId, teamId);
  assert.equal(inviteDoc.createdBy, 'admin_1');
  assert.equal(inviteDoc.revoked, false);
  assert.ok(inviteDoc.expiresAt instanceof Date && inviteDoc.expiresAt.getTime() > Date.now());
});

test('createTeam fails safely without overwriting an existing team document on ID collision', async () => {
  mockAuth.currentUser = { uid: 'attacker', email: 'attacker@example.com' };
  const existingTeam = {
    id: 'existing_team_id',
    name: 'Original Group',
    adminId: 'original_admin',
    memberIds: ['original_admin'],
    createdAt: new Date('2025-01-01T00:00:00Z'),
  };
  store.set('teams/existing_team_id', existingTeam);
  forcedNextAutoId = 'existing_team_id';

  await assert.rejects(
    () => authService.createTeam('Overwrite Attempt'),
    /collision/i
  );

  const after = store.get('teams/existing_team_id');
  assert.deepEqual(after, existingTeam);
});

test('signUpAdmin uses Firestore auto-ID inside a transaction and does not overwrite existing teams', async () => {
  const existingTeam = {
    id: 'taken_id',
    name: 'Protected Team',
    adminId: 'owner_1',
    memberIds: ['owner_1'],
    createdAt: new Date('2025-01-01T00:00:00Z'),
  };
  store.set('teams/taken_id', existingTeam);
  forcedNextAutoId = 'taken_id';

  await assert.rejects(
    () =>
      authService.signUpAdmin({
        name: 'New Admin',
        email: 'newadmin@example.com',
        phone: '123456',
        password: 'password123',
        teamName: 'Malicious Team',
      }),
    /collision/i
  );

  assert.deepEqual(store.get('teams/taken_id'), existingTeam);

  // Now allow a fresh auto-ID and verify team + invite creation succeeds
  const createdAdmin = await authService.signUpAdmin({
    name: 'Legit Admin',
    email: 'legit@example.com',
    phone: '123456',
    password: 'password123',
    teamName: 'Legit Team',
  });
  const teamDoc = store.get(`teams/${createdAdmin.teamId}`);
  assert.ok(teamDoc);
  if (!teamDoc) return;
  assert.ok(teamDoc.activeInviteToken);
  assert.ok(store.get(`teamInvites/${teamDoc.activeInviteToken}`));
});

test('joinTeam accepts a valid invite token and rejects raw teamId, expired, and revoked invites', async () => {
  mockAuth.currentUser = { uid: 'admin_1', email: 'admin@example.com' };
  const teamId = await authService.createTeam('Trip Group');
  const activeToken = store.get(`teams/${teamId}`)!.activeInviteToken as string;

  // Switch to joining member
  mockAuth.currentUser = { uid: 'member_1', email: 'member1@example.com' };

  // Raw teamId must be rejected
  await assert.rejects(() => authService.joinTeam(teamId), /invalid or expired/i);

  // Valid invite token succeeds (even when wrapped in share text)
  const joined = await authService.joinTeam(`Join my group!\n\nInvite Code:\n${activeToken}`);
  assert.equal(joined.teamId, teamId);
  assert.equal(joined.id, `member_1_${teamId}`);

  // Expired invite token must be rejected
  const expiredToken = generateInviteToken();
  store.set(`teamInvites/${expiredToken}`, {
    token: expiredToken,
    teamId,
    createdBy: 'admin_1',
    createdAt: new Date(Date.now() - 10_000),
    expiresAt: new Date(Date.now() - 1_000),
    revoked: false,
  });
  mockAuth.currentUser = { uid: 'member_2', email: 'member2@example.com' };
  await assert.rejects(() => authService.joinTeam(expiredToken), /expired/i);

  // Revoked invite token must be rejected
  const revokedToken = generateInviteToken();
  store.set(`teamInvites/${revokedToken}`, {
    token: revokedToken,
    teamId,
    createdBy: 'admin_1',
    createdAt: new Date(),
    expiresAt: new Date(Date.now() + 60_000),
    revoked: true,
  });
  await assert.rejects(() => authService.joinTeam(revokedToken), /revoked/i);
});

test('signUpMember validates invite token and rejects raw teamId, expired, and revoked invites', async () => {
  mockAuth.currentUser = { uid: 'admin_1', email: 'admin@example.com' };
  const teamId = await authService.createTeam('Office Lunch');
  const activeToken = store.get(`teams/${teamId}`)!.activeInviteToken as string;

  // Raw teamId rejected
  await assert.rejects(
    () =>
      authService.signUpMember({
        name: 'Bob',
        email: 'bob@example.com',
        phone: '111',
        password: 'password123',
        teamId,
      }),
    /invalid or expired/i
  );

  // Valid inviteToken succeeds
  const member = await authService.signUpMember({
    name: 'Alice',
    email: 'alice@example.com',
    phone: '222',
    password: 'password123',
    inviteToken: activeToken,
  });
  assert.equal(member.teamId, teamId);
  assert.equal(member.role, 'user');
});

test('rotateTeamInvite and revokeTeamInvite are restricted to team admins and invalidate old tokens', async () => {
  mockAuth.currentUser = { uid: 'admin_1', email: 'admin@example.com' };
  const teamId = await authService.createTeam('Roommates');
  const firstToken = store.get(`teams/${teamId}`)!.activeInviteToken as string;

  // Member joins with first token
  mockAuth.currentUser = { uid: 'member_1', email: 'member1@example.com' };
  await authService.joinTeam(firstToken);

  // Non-admin member cannot rotate or revoke
  await assert.rejects(() => authService.rotateTeamInvite(teamId), /only team admins/i);
  await assert.rejects(() => authService.revokeTeamInvite(teamId), /only team admins/i);

  // Admin rotates invite
  mockAuth.currentUser = { uid: 'admin_1', email: 'admin@example.com' };
  const rotated = await authService.rotateTeamInvite(teamId);
  assert.notEqual(rotated.token, firstToken);
  assert.equal(store.get(`teamInvites/${firstToken}`)?.revoked, true);
  assert.equal(store.get(`teams/${teamId}`)?.activeInviteToken, rotated.token);

  // Old token is now rejected, new token is accepted
  mockAuth.currentUser = { uid: 'member_2', email: 'member2@example.com' };
  await assert.rejects(() => authService.joinTeam(firstToken), /revoked/i);
  const member2 = await authService.joinTeam(rotated.token);
  assert.equal(member2.teamId, teamId);

  // Admin revokes active invite
  mockAuth.currentUser = { uid: 'admin_1', email: 'admin@example.com' };
  await authService.revokeTeamInvite(teamId);
  assert.equal(store.get(`teamInvites/${rotated.token}`)?.revoked, true);
  assert.equal(store.get(`teams/${teamId}`)?.activeInviteToken, null);

  mockAuth.currentUser = { uid: 'member_3', email: 'member3@example.com' };
  await assert.rejects(() => authService.joinTeam(rotated.token), /revoked/i);
});

test('getUserTeams exposes active inviteToken and hides revoked/missing invites', async () => {
  mockAuth.currentUser = { uid: 'admin_1', email: 'admin@example.com' };
  const teamId = await authService.createTeam('Dinner Club');
  const activeToken = store.get(`teams/${teamId}`)!.activeInviteToken as string;

  const teamsBefore = await authService.getUserTeams('admin@example.com');
  assert.equal(teamsBefore.length, 1);
  assert.equal(teamsBefore[0].teamId, teamId);
  assert.equal(teamsBefore[0].inviteToken, activeToken);

  await authService.revokeTeamInvite(teamId);
  const teamsAfter = await authService.getUserTeams('admin@example.com');
  assert.equal(teamsAfter.length, 1);
  assert.equal(teamsAfter[0].inviteToken, null);
});
