import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import vm from 'node:vm';
import { fileURLToPath } from 'node:url';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
const ts = require('typescript');

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const authServicePath = path.resolve(__dirname, '../authService.ts');

function createHarness() {
  const store = {
    users: {},
    teams: {
      TEAM1234: { id: 'TEAM1234', name: 'Test Team', memberIds: [] },
      TEAM9999: { id: 'TEAM9999', name: 'Other Team', memberIds: [] },
    },
  };

  let autoIdCounter = 0;

  const firestoreMock = {
    collection: (_db, name) => ({ __type: 'collection', name }),
    doc: (first, second, third) => {
      if (first && first.__type === 'collection') {
        autoIdCounter += 1;
        return {
          __type: 'doc',
          collection: first.name,
          id: `auto_doc_${autoIdCounter}`,
        };
      }
      return {
        __type: 'doc',
        collection: second,
        id: third,
      };
    },
    where: (field, op, value) => ({ __type: 'where', field, op, value }),
    query: (colRef, ...constraints) => ({
      __type: 'query',
      collection: colRef.name,
      constraints,
    }),
    getDocs: async (q) => {
      const colData = store[q.collection] || {};
      const entries = Object.entries(colData).filter(([, value]) =>
        q.constraints.every((constraint) => {
          if (constraint.__type === 'where' && constraint.op === '==') {
            return value[constraint.field] === constraint.value;
          }
          return true;
        })
      );
      return {
        empty: entries.length === 0,
        docs: entries.map(([id, value]) => ({
          id,
          data: () => ({ ...value }),
        })),
      };
    },
    setDoc: async (docRef, data) => {
      if (!store[docRef.collection]) {
        store[docRef.collection] = {};
      }
      store[docRef.collection][docRef.id] = { ...data };
    },
    updateDoc: async (docRef, updates) => {
      if (!store[docRef.collection]) {
        store[docRef.collection] = {};
      }
      const existing = store[docRef.collection][docRef.id] || {};
      const next = { ...existing };
      for (const [key, val] of Object.entries(updates)) {
        if (val && val.__type === 'arrayUnion') {
          const currentArr = Array.isArray(next[key]) ? [...next[key]] : [];
          for (const item of val.items) {
            if (!currentArr.includes(item)) {
              currentArr.push(item);
            }
          }
          next[key] = currentArr;
        } else {
          next[key] = val;
        }
      }
      store[docRef.collection][docRef.id] = next;
    },
    getDoc: async (docRef) => {
      const data = store[docRef.collection]?.[docRef.id];
      return {
        exists: () => Boolean(data),
        data: () => (data ? { ...data } : undefined),
      };
    },
    deleteDoc: async (docRef) => {
      if (store[docRef.collection]) {
        delete store[docRef.collection][docRef.id];
      }
    },
    limit: (n) => ({ __type: 'limit', n }),
    onSnapshot: () => () => {},
    arrayUnion: (...items) => ({ __type: 'arrayUnion', items }),
    arrayRemove: (...items) => ({ __type: 'arrayRemove', items }),
  };

  const stubs = {
    'firebase/auth': {},
    'firebase/firestore': firestoreMock,
    'firebase/storage': {},
    './firebase': { auth: { currentUser: null }, db: {}, storage: {} },
    '@react-native-async-storage/async-storage': {
      getItem: async () => null,
      setItem: async () => {},
      removeItem: async () => {},
    },
    '../models/types': {},
    './notificationService': {
      notificationService: { notify: async () => {} },
    },
  };

  const source = fs.readFileSync(authServicePath, 'utf8');
  const transpiled = ts.transpileModule(source, {
    compilerOptions: {
      module: ts.ModuleKind.CommonJS,
      target: ts.ScriptTarget.ES2022,
    },
    fileName: authServicePath,
  });

  const moduleObj = { exports: {} };
  const customRequire = (specifier) => {
    if (Object.prototype.hasOwnProperty.call(stubs, specifier)) {
      return stubs[specifier];
    }
    return require(specifier);
  };

  const fn = vm.runInThisContext(
    `(function(exports, require, module, __filename, __dirname) {\n${transpiled.outputText}\n})`,
    { filename: authServicePath }
  );
  fn(moduleObj.exports, customRequire, moduleObj, authServicePath, path.dirname(authServicePath));

  return {
    authService: moduleObj.exports.authService,
    store,
  };
}

test('colliding anagram emails create distinct member docs without overwriting existing member data', async () => {
  const { authService, store } = createHarness();

  await authService.addMemberByEmail({
    email: 'ab@example.com',
    name: 'Member One',
    teamId: 'TEAM1234',
  });

  const firstUserIds = Object.keys(store.users);
  assert.equal(firstUserIds.length, 1);
  const memberOneId = firstUserIds[0];

  // Simulate existing balance and admin role on Member One
  store.users[memberOneId].walletBalance = 500;
  store.users[memberOneId].role = 'admin';

  await authService.addMemberByEmail({
    email: 'ba@example.com',
    name: 'Member Two',
    teamId: 'TEAM1234',
  });

  const allUserIds = Object.keys(store.users);
  assert.equal(allUserIds.length, 2, 'Expected two distinct user documents');
  assert.equal(store.users[memberOneId].walletBalance, 500);
  assert.equal(store.users[memberOneId].role, 'admin');
  assert.equal(store.users[memberOneId].email, 'ab@example.com');

  const memberTwoId = allUserIds.find((id) => id !== memberOneId);
  assert.ok(memberTwoId);
  assert.equal(store.users[memberTwoId].email, 'ba@example.com');
  assert.equal(store.users[memberTwoId].name, 'Member Two');
  assert.equal(store.users[memberTwoId].walletBalance, 0);
  assert.equal(store.users[memberTwoId].role, 'user');
  assert.deepEqual(store.teams.TEAM1234.memberIds, [memberOneId, memberTwoId]);
});

test('rejects exact and mixed-case duplicate emails in the same team', async () => {
  const { authService, store } = createHarness();

  await authService.addMemberByEmail({
    email: 'ab@example.com',
    name: 'Member One',
    teamId: 'TEAM1234',
  });

  const [memberOneId] = Object.keys(store.users);
  store.users[memberOneId].walletBalance = 500;
  store.users[memberOneId].role = 'admin';

  await assert.rejects(
    () =>
      authService.addMemberByEmail({
        email: 'ab@example.com',
        name: 'Duplicate Exact',
        teamId: 'TEAM1234',
      }),
    /already exists/i
  );

  await assert.rejects(
    () =>
      authService.addMemberByEmail({
        email: '  AB@Example.COM  ',
        name: 'Duplicate Mixed Case',
        teamId: 'TEAM1234',
      }),
    /already exists/i
  );

  assert.equal(Object.keys(store.users).length, 1);
  assert.equal(store.users[memberOneId].walletBalance, 500);
  assert.equal(store.users[memberOneId].role, 'admin');
});

test('rejects duplicates against legacy team member docs with mixed-case emails', async () => {
  const { authService, store } = createHarness();

  store.users['1372_TEAM1234'] = {
    id: '1372_TEAM1234',
    name: 'Legacy Member',
    email: 'Legacy.User@Example.com',
    phone: '',
    role: 'admin',
    teamId: 'TEAM1234',
    walletBalance: 750,
    currency: 'Rs.',
  };

  await assert.rejects(
    () =>
      authService.addMemberByEmail({
        email: 'legacy.user@example.com',
        name: 'New Attempt',
        teamId: 'TEAM1234',
      }),
    /already exists/i
  );

  assert.equal(Object.keys(store.users).length, 1);
  assert.equal(store.users['1372_TEAM1234'].walletBalance, 750);
  assert.equal(store.users['1372_TEAM1234'].role, 'admin');
});

test('allows adding the same email to a different team and normalizes persisted email/name', async () => {
  const { authService, store } = createHarness();

  await authService.addMemberByEmail({
    email: '  New.User@Example.COM  ',
    name: '  New User  ',
    teamId: 'TEAM1234',
  });

  await authService.addMemberByEmail({
    email: 'new.user@example.com',
    name: 'New User',
    teamId: 'TEAM9999',
  });

  const userDocs = Object.values(store.users);
  assert.equal(userDocs.length, 2);
  assert.equal(userDocs[0].email, 'new.user@example.com');
  assert.equal(userDocs[0].name, 'New User');
  assert.equal(userDocs[1].email, 'new.user@example.com');
  assert.notEqual(userDocs[0].id, userDocs[1].id);
  assert.deepEqual(store.teams.TEAM1234.memberIds, [userDocs[0].id]);
  assert.deepEqual(store.teams.TEAM9999.memberIds, [userDocs[1].id]);
});

test('rejects blank email addresses', async () => {
  const { authService, store } = createHarness();

  await assert.rejects(
    () =>
      authService.addMemberByEmail({
        email: '   ',
        name: 'Blank Email',
        teamId: 'TEAM1234',
      }),
    /valid email/i
  );

  assert.equal(Object.keys(store.users).length, 0);
});
