import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

import {
  getBaseUserId,
  getRecipientBaseUserIds,
  isNotificationVisibleToUser,
  getNotificationDocPath,
  mergeAndProcessNotifications,
  SEVEN_DAYS_MS,
} from '../src/utils/notificationHelpers.ts';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const repoRoot = path.resolve(__dirname, '..');

/**
 * In-memory Firestore-like simulator mirroring the storage routing implemented
 * in notificationService.notify and the dual-stream listeners in DashboardTab.
 */
function createMockNotificationStore() {
  const teamNotifications = [];
  const personalNotificationsByUser = new Map();
  let seq = 1;

  return {
    notify(teamId, title, desc, notifType = 'newExpense', targetUserIds) {
      const createdAt = new Date();
      const recipientBaseIds = getRecipientBaseUserIds(targetUserIds);
      if (recipientBaseIds.length > 0) {
        for (const baseUid of recipientBaseIds) {
          const list = personalNotificationsByUser.get(baseUid) || [];
          list.push({
            id: `personal_${seq++}`,
            source: 'personal',
            ownerUserId: baseUid,
            data: { teamId, title, desc, notifType, createdAt },
          });
          personalNotificationsByUser.set(baseUid, list);
        }
      } else {
        teamNotifications.push({
          id: `team_${seq++}`,
          source: 'team',
          data: { teamId, title, desc, notifType, createdAt },
        });
      }
    },

    getTeamDocs(teamId) {
      return teamNotifications.filter((d) => d.data.teamId === teamId);
    },

    getPersonalDocs(userId, teamId) {
      const baseUid = getBaseUserId(userId);
      const list = personalNotificationsByUser.get(baseUid) || [];
      return list.filter((d) => d.data.teamId === teamId);
    },

    getAllTeamDocsRaw() {
      return teamNotifications;
    },
  };
}

test('getBaseUserId and getRecipientBaseUserIds normalize composite and base UIDs', () => {
  assert.equal(getBaseUserId('userA_TEAM1'), 'userA');
  assert.equal(getBaseUserId('userA'), 'userA');
  assert.equal(getBaseUserId('  userB_TEAM2  '), 'userB');
  assert.equal(getBaseUserId(''), '');
  assert.equal(getBaseUserId(null), '');

  assert.deepEqual(
    getRecipientBaseUserIds(['userA_TEAM1', 'userB_TEAM1', 'userA', '']),
    ['userA', 'userB']
  );
  assert.deepEqual(getRecipientBaseUserIds([]), []);
  assert.deepEqual(getRecipientBaseUserIds(undefined), []);
});

test('Money Circle notification for ["userA", "userB"] is isolated from "userC" in the same team', () => {
  const store = createMockNotificationStore();
  const teamId = 'TEAM_ALPHA';
  const nowMs = Date.now();
  const storedLastReadTs = nowMs - 60_000;

  // Private Money Circle loan notification between userA and userB (using composite IDs)
  store.notify(
    teamId,
    'Money Circle: New Entry',
    'Alice recorded 5,000 given to Bob (Rent advance)',
    'moneyCircle',
    ['userA_TEAM_ALPHA', 'userB_TEAM_ALPHA']
  );

  // Team-wide expense notification
  store.notify(
    teamId,
    'New Expense Added',
    'Alice added Groceries (Rs. 1,200)',
    'newExpense'
  );

  // Shared top-level notifications collection must NOT contain the private Money Circle doc
  assert.equal(store.getAllTeamDocsRaw().length, 1);
  assert.equal(store.getAllTeamDocsRaw()[0].data.notifType, 'newExpense');

  // userA sees both the team expense and their private Money Circle notification
  const userAResult = mergeAndProcessNotifications({
    teamDocs: store.getTeamDocs(teamId),
    personalDocs: store.getPersonalDocs('userA_TEAM_ALPHA', teamId),
    currentUserId: 'userA_TEAM_ALPHA',
    authUid: 'userA',
    storedLastReadTs,
    nowMs: nowMs + 1000,
  });
  assert.equal(userAResult.unreadCount, 2);
  assert.equal(userAResult.notifications.length, 2);
  assert.ok(userAResult.notifications.some((n) => n.notifType === 'moneyCircle' && n.source === 'personal'));

  // userB sees both the team expense and their private Money Circle notification
  const userBResult = mergeAndProcessNotifications({
    teamDocs: store.getTeamDocs(teamId),
    personalDocs: store.getPersonalDocs('userB_TEAM_ALPHA', teamId),
    currentUserId: 'userB_TEAM_ALPHA',
    authUid: 'userB',
    storedLastReadTs,
    nowMs: nowMs + 1000,
  });
  assert.equal(userBResult.unreadCount, 2);
  assert.equal(userBResult.notifications.length, 2);
  assert.ok(userBResult.notifications.some((n) => n.notifType === 'moneyCircle' && n.source === 'personal'));

  // userC in the same team CANNOT see the Money Circle notification and unreadCount is NOT incremented
  const userCResult = mergeAndProcessNotifications({
    teamDocs: store.getTeamDocs(teamId),
    personalDocs: store.getPersonalDocs('userC_TEAM_ALPHA', teamId),
    currentUserId: 'userC_TEAM_ALPHA',
    authUid: 'userC',
    storedLastReadTs,
    nowMs: nowMs + 1000,
  });
  assert.equal(userCResult.unreadCount, 1);
  assert.equal(userCResult.notifications.length, 1);
  assert.equal(userCResult.notifications[0].notifType, 'newExpense');
  assert.equal(userCResult.notifications.some((n) => n.notifType === 'moneyCircle'), false);
});

test('defensive targetUserIds guard hides legacy top-level private docs from non-recipients and prevents unread/delete', () => {
  const nowMs = Date.now();
  const expiredDate = new Date(nowMs - SEVEN_DAYS_MS - 10_000);
  const recentDate = new Date(nowMs - 5_000);

  const legacyTeamDocs = [
    {
      id: 'legacy_recent_private',
      source: 'team',
      data: {
        teamId: 'TEAM1',
        title: 'Money Circle: New Entry',
        desc: 'Private loan between A and B',
        notifType: 'moneyCircle',
        targetUserIds: ['userA_TEAM1', 'userB_TEAM1'],
        createdAt: recentDate,
      },
    },
    {
      id: 'legacy_expired_private',
      source: 'team',
      data: {
        teamId: 'TEAM1',
        title: 'Money Circle: Transaction Settled',
        desc: 'Old private loan between A and B',
        notifType: 'moneyCircle',
        targetUserIds: ['userA', 'userB'],
        createdAt: expiredDate,
      },
    },
    {
      id: 'team_expired_broadcast',
      source: 'team',
      data: {
        teamId: 'TEAM1',
        title: 'New Expense Added',
        desc: 'Old expense',
        notifType: 'newExpense',
        createdAt: expiredDate,
      },
    },
  ];

  // userC must not see, count, or auto-delete legacy private docs
  const userCResult = mergeAndProcessNotifications({
    teamDocs: legacyTeamDocs,
    personalDocs: [],
    currentUserId: 'userC_TEAM1',
    authUid: 'userC',
    storedLastReadTs: nowMs - 60_000,
    nowMs,
  });
  assert.equal(userCResult.unreadCount, 0);
  assert.equal(userCResult.notifications.length, 0);
  assert.deepEqual(
    userCResult.expiredDocsToDelete.map((d) => d.id),
    ['team_expired_broadcast']
  );

  // userA still sees legacy recent private doc during rollout, and does not wipe shared legacy expired doc
  const userAResult = mergeAndProcessNotifications({
    teamDocs: legacyTeamDocs,
    personalDocs: [],
    currentUserId: 'userA_TEAM1',
    authUid: 'userA',
    storedLastReadTs: nowMs - 60_000,
    nowMs,
  });
  assert.equal(userAResult.unreadCount, 1);
  assert.equal(userAResult.notifications.length, 1);
  assert.equal(userAResult.notifications[0].id, 'legacy_recent_private');
  assert.deepEqual(
    userAResult.expiredDocsToDelete.map((d) => d.id),
    ['team_expired_broadcast']
  );
});

test('isNotificationVisibleToUser handles composite and base UID combinations', () => {
  const docWithComposite = { targetUserIds: ['userA_TEAM1', 'userB_TEAM1'] };
  const docWithBase = { targetUserIds: ['userA', 'userB'] };
  const docTeamWide = { teamId: 'TEAM1' };

  assert.equal(isNotificationVisibleToUser(docWithComposite, 'userA_TEAM1', 'userA'), true);
  assert.equal(isNotificationVisibleToUser(docWithComposite, 'userA', 'userA'), true);
  assert.equal(isNotificationVisibleToUser(docWithBase, 'userB_TEAM1', 'userB'), true);
  assert.equal(isNotificationVisibleToUser(docWithComposite, 'userC_TEAM1', 'userC'), false);
  assert.equal(isNotificationVisibleToUser(docTeamWide, 'userC_TEAM1', 'userC'), true);
});

test('getNotificationDocPath routes deletes to personal subcollection or top-level notifications', () => {
  assert.deepEqual(
    getNotificationDocPath({ id: 'n1', source: 'personal', ownerUserId: 'userA' }),
    ['users', 'userA', 'notifications', 'n1']
  );
  assert.deepEqual(
    getNotificationDocPath({ id: 'n2', source: 'team' }),
    ['notifications', 'n2']
  );
  assert.deepEqual(
    getNotificationDocPath({ id: 'n3' }),
    ['notifications', 'n3']
  );
});

test('expired personal notifications are queued for deletion in the recipient subcollection', () => {
  const nowMs = Date.now();
  const expiredDate = new Date(nowMs - SEVEN_DAYS_MS - 1_000);

  const result = mergeAndProcessNotifications({
    teamDocs: [],
    personalDocs: [
      {
        id: 'old_personal_notif',
        source: 'personal',
        ownerUserId: 'userA',
        data: {
          teamId: 'TEAM1',
          title: 'Money Circle: New Entry',
          desc: 'Old loan',
          notifType: 'moneyCircle',
          createdAt: expiredDate,
        },
      },
    ],
    currentUserId: 'userA_TEAM1',
    authUid: 'userA',
    storedLastReadTs: 0,
    nowMs,
  });

  assert.equal(result.unreadCount, 0);
  assert.equal(result.notifications.length, 0);
  assert.deepEqual(result.expiredDocsToDelete, [
    { id: 'old_personal_notif', source: 'personal', ownerUserId: 'userA' },
  ]);
  assert.deepEqual(getNotificationDocPath(result.expiredDocsToDelete[0]), [
    'users',
    'userA',
    'notifications',
    'old_personal_notif',
  ]);
});

test('firestore.rules enforces per-recipient access on users/{userId}/notifications and blocks targeted docs in notifications', () => {
  const rulesPath = path.join(repoRoot, 'firestore.rules');
  assert.ok(fs.existsSync(rulesPath), 'firestore.rules must exist');

  const rules = fs.readFileSync(rulesPath, 'utf8');
  assert.match(rules, /match \/users\/\{userId\}\/notifications\/\{notifId\}/);
  assert.match(rules, /allow read, update, delete:\s*if isSignedIn\(\) && request\.auth\.uid == userId;/);
  assert.match(rules, /match \/notifications\/\{notifId\}/);
  assert.match(rules, /!hasTargetUserIds\(request\.resource\.data\)/);
  assert.match(rules, /!hasTargetUserIds\(resource\.data\)/);
});
