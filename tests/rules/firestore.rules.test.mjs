import { describe, it, before, after, beforeEach } from 'node:test';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import {
  initializeTestEnvironment,
  assertFails,
  assertSucceeds,
} from '@firebase/rules-unit-testing';
import {
  doc,
  getDoc,
  setDoc,
  updateDoc,
  deleteDoc,
  deleteField,
  collection,
  query,
  where,
  getDocs,
  arrayUnion,
} from 'firebase/firestore';

const PROJECT_ID = 'demo-share-expense';
const RULES_PATH = resolve(process.cwd(), 'firestore.rules');

const TEAM_A = 'TEAM_A01';
const TEAM_B = 'TEAM_B02';

const ADMIN_A_UID = 'uid_admin_a';
const MEMBER_A1_UID = 'uid_member_a1';
const MEMBER_A2_UID = 'uid_member_a2';
const OUTSIDER_UID = 'uid_outsider_b';
const INVITEE_UID = 'uid_invitee_c';
const INVITEE_EMAIL = 'invitee@example.com';

const ADMIN_A_DOC = `${ADMIN_A_UID}_${TEAM_A}`;
const MEMBER_A1_DOC = `${MEMBER_A1_UID}_${TEAM_A}`;
const MEMBER_A2_DOC = `${MEMBER_A2_UID}_${TEAM_A}`;
const OUTSIDER_DOC = `${OUTSIDER_UID}_${TEAM_B}`;

let testEnv;

async function seedBaseData() {
  await testEnv.withSecurityRulesDisabled(async (ctx) => {
    const db = ctx.firestore();

    await setDoc(doc(db, 'teams', TEAM_A), {
      id: TEAM_A,
      name: 'Alpha House',
      adminId: ADMIN_A_UID,
      memberIds: [ADMIN_A_DOC, MEMBER_A1_DOC, MEMBER_A2_DOC],
      createdAt: new Date().toISOString(),
    });

    await setDoc(doc(db, 'teams', TEAM_B), {
      id: TEAM_B,
      name: 'Beta House',
      adminId: OUTSIDER_UID,
      memberIds: [OUTSIDER_DOC],
      createdAt: new Date().toISOString(),
    });

    await setDoc(doc(db, 'users', ADMIN_A_DOC), {
      id: ADMIN_A_DOC,
      authUid: ADMIN_A_UID,
      name: 'Admin Alice',
      email: 'admin.a@example.com',
      phone: '',
      role: 'admin',
      teamId: TEAM_A,
      walletBalance: 1000,
      monthlyWallets: { '2026-12': 1000 },
      currency: 'PKR',
    });

    await setDoc(doc(db, 'users', MEMBER_A1_DOC), {
      id: MEMBER_A1_DOC,
      authUid: MEMBER_A1_UID,
      name: 'Member Bob',
      email: 'member.a1@example.com',
      phone: '',
      role: 'user',
      teamId: TEAM_A,
      walletBalance: 500,
      monthlyWallets: { '2026-12': 500 },
      currency: 'PKR',
    });

    await setDoc(doc(db, 'users', MEMBER_A2_DOC), {
      id: MEMBER_A2_DOC,
      authUid: MEMBER_A2_UID,
      name: 'Member Carol',
      email: 'member.a2@example.com',
      phone: '',
      role: 'user',
      teamId: TEAM_A,
      walletBalance: 250,
      monthlyWallets: { '2026-12': 250 },
      currency: 'PKR',
    });

    await setDoc(doc(db, 'users', OUTSIDER_DOC), {
      id: OUTSIDER_DOC,
      authUid: OUTSIDER_UID,
      name: 'Outsider Dave',
      email: 'outsider@example.com',
      phone: '',
      role: 'admin',
      teamId: TEAM_B,
      walletBalance: 2000,
      monthlyWallets: { '2026-12': 2000 },
      currency: 'PKR',
    });

    await setDoc(doc(db, 'expenses', 'exp_a1'), {
      teamId: TEAM_A,
      userId: MEMBER_A1_DOC,
      userName: 'Member Bob',
      itemName: 'Groceries',
      quantity: '1',
      price: 300,
      category: 'dinner',
      isEdited: false,
      createdAt: new Date().toISOString(),
    });

    await setDoc(doc(db, 'attendance', `${MEMBER_A1_DOC}_2026-12-28`), {
      teamId: TEAM_A,
      userId: MEMBER_A1_DOC,
      isPresent: true,
      attendedBreakfast: true,
      attendedLunch: true,
      attendedDinner: false,
      date: new Date().toISOString(),
    });

    await setDoc(doc(db, 'editHistory', 'hist_a1'), {
      teamId: TEAM_A,
      entityId: 'exp_a1',
      entityType: 'expense',
      action: 'created',
      userId: MEMBER_A1_DOC,
      userName: 'Member Bob',
      previousData: {},
      newData: { price: 300 },
      timestamp: new Date().toISOString(),
    });

    await setDoc(doc(db, 'notifications', 'notif_broadcast_a'), {
      teamId: TEAM_A,
      title: 'New Expense',
      desc: 'Bob added Groceries',
      notifType: 'newExpense',
      isTargeted: false,
      createdAt: new Date().toISOString(),
    });

    await setDoc(doc(db, 'notifications', 'notif_private_a'), {
      teamId: TEAM_A,
      title: 'Money Circle: New Entry',
      desc: 'Private loan between Bob and Carol',
      notifType: 'moneyCircle',
      isTargeted: true,
      targetUserIds: [MEMBER_A1_DOC, MEMBER_A2_DOC],
      createdAt: new Date().toISOString(),
    });

    await setDoc(doc(db, 'personal_loans', 'loan_a1_a2'), {
      id: 'loan_a1_a2',
      teamId: TEAM_A,
      lenderId: MEMBER_A1_DOC,
      lenderUid: MEMBER_A1_UID,
      lenderName: 'Member Bob',
      borrowerId: MEMBER_A2_DOC,
      borrowerUid: MEMBER_A2_UID,
      borrowerName: 'Member Carol',
      amount: 150,
      date: new Date().toISOString(),
      status: 'PENDING',
      createdAt: new Date().toISOString(),
    });

    await setDoc(doc(db, 'team_invites', 'inv_a1'), {
      id: 'inv_a1',
      teamId: TEAM_A,
      email: INVITEE_EMAIL,
      name: 'Invitee Eve',
      invitedBy: ADMIN_A_UID,
      status: 'pending',
      createdAt: new Date().toISOString(),
    });
  });
}

describe('Firestore Security Rules', () => {
  before(async () => {
    testEnv = await initializeTestEnvironment({
      projectId: PROJECT_ID,
      firestore: {
        rules: readFileSync(RULES_PATH, 'utf8'),
        host: '127.0.0.1',
        port: 8080,
      },
    });
  });

  after(async () => {
    await testEnv.cleanup();
  });

  beforeEach(async () => {
    await testEnv.clearFirestore();
    await seedBaseData();
  });

  describe('Default-deny fallback', () => {
    it('denies unauthenticated and authenticated access to unknown collections', async () => {
      const unauthDb = testEnv.unauthenticatedContext().firestore();
      const adminDb = testEnv.authenticatedContext(ADMIN_A_UID).firestore();

      await assertFails(getDoc(doc(unauthDb, 'unknown_collection', 'doc1')));
      await assertFails(setDoc(doc(unauthDb, 'unknown_collection', 'doc1'), { x: 1 }));
      await assertFails(getDoc(doc(adminDb, 'unknown_collection', 'doc1')));
      await assertFails(setDoc(doc(adminDb, 'unknown_collection', 'doc1'), { x: 1 }));
    });
  });

  describe('teams collection', () => {
    it('allows team members to read their own team and denies unauthenticated or cross-team users', async () => {
      const unauthDb = testEnv.unauthenticatedContext().firestore();
      const outsiderDb = testEnv.authenticatedContext(OUTSIDER_UID).firestore();
      const memberDb = testEnv.authenticatedContext(MEMBER_A1_UID).firestore();

      await assertFails(getDoc(doc(unauthDb, 'teams', TEAM_A)));
      await assertFails(getDoc(doc(outsiderDb, 'teams', TEAM_A)));
      await assertSucceeds(getDoc(doc(memberDb, 'teams', TEAM_A)));
    });

    it('allows authenticated user to create a team only with adminId == request.auth.uid', async () => {
      const memberDb = testEnv.authenticatedContext(MEMBER_A1_UID).firestore();

      await assertFails(
        setDoc(doc(memberDb, 'teams', 'TEAM_NEW1'), {
          id: 'TEAM_NEW1',
          name: 'Spoofed Team',
          adminId: ADMIN_A_UID,
          memberIds: [MEMBER_A1_DOC],
        })
      );

      await assertSucceeds(
        setDoc(doc(memberDb, 'teams', 'TEAM_NEW2'), {
          id: 'TEAM_NEW2',
          name: 'Valid Team',
          adminId: MEMBER_A1_UID,
          memberIds: [`${MEMBER_A1_UID}_TEAM_NEW2`],
        })
      );
    });

    it('restricts team rename and delete to team admins only', async () => {
      const memberDb = testEnv.authenticatedContext(MEMBER_A1_UID).firestore();
      const outsiderDb = testEnv.authenticatedContext(OUTSIDER_UID).firestore();
      const adminDb = testEnv.authenticatedContext(ADMIN_A_UID).firestore();

      await assertFails(updateDoc(doc(memberDb, 'teams', TEAM_A), { name: 'Hacked' }));
      await assertFails(updateDoc(doc(outsiderDb, 'teams', TEAM_A), { name: 'Hacked' }));
      await assertFails(deleteDoc(doc(memberDb, 'teams', TEAM_A)));
      await assertFails(deleteDoc(doc(outsiderDb, 'teams', TEAM_A)));

      await assertSucceeds(updateDoc(doc(adminDb, 'teams', TEAM_A), { name: 'Alpha House Renamed' }));
      await assertSucceeds(deleteDoc(doc(adminDb, 'teams', TEAM_A)));
    });

    it('allows controlled self-join via users/{uid}_{teamId} creation + memberIds arrayUnion', async () => {
      const inviteeDb = testEnv.authenticatedContext(INVITEE_UID, { email: INVITEE_EMAIL }).firestore();
      const inviteeDocId = `${INVITEE_UID}_${TEAM_A}`;

      // Cannot modify memberIds before creating membership doc
      await assertFails(
        updateDoc(doc(inviteeDb, 'teams', TEAM_A), {
          memberIds: arrayUnion(inviteeDocId),
        })
      );

      // Cannot self-join as admin
      await assertFails(
        setDoc(doc(inviteeDb, 'users', inviteeDocId), {
          id: inviteeDocId,
          authUid: INVITEE_UID,
          name: 'Eve',
          email: INVITEE_EMAIL,
          phone: '',
          role: 'admin',
          teamId: TEAM_A,
          walletBalance: 0,
          currency: 'PKR',
        })
      );

      // Valid self-join as role 'user' with deterministic docId
      await assertSucceeds(
        setDoc(doc(inviteeDb, 'users', inviteeDocId), {
          id: inviteeDocId,
          authUid: INVITEE_UID,
          name: 'Eve',
          email: INVITEE_EMAIL,
          phone: '',
          role: 'user',
          teamId: TEAM_A,
          walletBalance: 0,
          currency: 'PKR',
        })
      );

      // Valid controlled memberIds append for self only
      await assertSucceeds(
        updateDoc(doc(inviteeDb, 'teams', TEAM_A), {
          memberIds: arrayUnion(inviteeDocId),
        })
      );
    });
  });

  describe('users collection', () => {
    it('allows owner and same-team members to read, denies unauthenticated and cross-team users', async () => {
      const unauthDb = testEnv.unauthenticatedContext().firestore();
      const outsiderDb = testEnv.authenticatedContext(OUTSIDER_UID).firestore();
      const memberA1Db = testEnv.authenticatedContext(MEMBER_A1_UID).firestore();
      const memberA2Db = testEnv.authenticatedContext(MEMBER_A2_UID).firestore();

      await assertFails(getDoc(doc(unauthDb, 'users', MEMBER_A1_DOC)));
      await assertFails(getDoc(doc(outsiderDb, 'users', MEMBER_A1_DOC)));
      await assertSucceeds(getDoc(doc(memberA1Db, 'users', MEMBER_A1_DOC)));
      await assertSucceeds(getDoc(doc(memberA2Db, 'users', MEMBER_A1_DOC)));

      // AuthUid query succeeds for owner
      await assertSucceeds(
        getDocs(query(collection(memberA1Db, 'users'), where('authUid', '==', MEMBER_A1_UID)))
      );
      // Team members query succeeds for same-team member, fails for outsider
      await assertSucceeds(
        getDocs(query(collection(memberA1Db, 'users'), where('teamId', '==', TEAM_A)))
      );
      await assertFails(
        getDocs(query(collection(outsiderDb, 'users'), where('teamId', '==', TEAM_A)))
      );
    });

    it('blocks non-admin role escalation, walletBalance, monthlyWallets, and teamId mutations', async () => {
      const memberA1Db = testEnv.authenticatedContext(MEMBER_A1_UID).firestore();
      const outsiderDb = testEnv.authenticatedContext(OUTSIDER_UID).firestore();

      await assertFails(updateDoc(doc(memberA1Db, 'users', MEMBER_A1_DOC), { role: 'admin' }));
      await assertFails(updateDoc(doc(memberA1Db, 'users', MEMBER_A1_DOC), { walletBalance: 99999 }));
      await assertFails(
        updateDoc(doc(memberA1Db, 'users', MEMBER_A1_DOC), { monthlyWallets: { '2026-12': 99999 } })
      );
      await assertFails(updateDoc(doc(memberA1Db, 'users', MEMBER_A1_DOC), { teamId: TEAM_B }));
      await assertFails(updateDoc(doc(memberA1Db, 'users', MEMBER_A2_DOC), { role: 'admin' }));
      await assertFails(updateDoc(doc(outsiderDb, 'users', MEMBER_A1_DOC), { role: 'admin' }));
    });

    it('allows owning authUid to update profile fields, and blocks admin from editing another member profile fields', async () => {
      const memberA1Db = testEnv.authenticatedContext(MEMBER_A1_UID).firestore();
      const memberA2Db = testEnv.authenticatedContext(MEMBER_A2_UID).firestore();
      const adminDb = testEnv.authenticatedContext(ADMIN_A_UID).firestore();

      await assertSucceeds(
        updateDoc(doc(memberA1Db, 'users', MEMBER_A1_DOC), {
          name: 'Bob Updated',
          bio: 'Hello world',
          phone: '+123456789',
          profileImageUrl: 'https://example.com/bob.jpg',
          avatarColor: '#123456',
          notifSettings: { masterEnabled: true },
        })
      );

      // Writing pushToken to shared users docs is blocked (tokens live in users/{uid}/private/pushConfig)
      await assertFails(
        updateDoc(doc(memberA1Db, 'users', MEMBER_A1_DOC), {
          pushToken: 'ExponentPushToken[abc]',
        })
      );

      // Owner can write/read pushToken in private subcollection; peers and admins cannot
      await assertSucceeds(
        setDoc(doc(memberA1Db, 'users', MEMBER_A1_UID, 'private', 'pushConfig'), {
          pushToken: 'ExponentPushToken[abc]',
          notifSettings: { masterEnabled: true },
        })
      );
      await assertSucceeds(getDoc(doc(memberA1Db, 'users', MEMBER_A1_UID, 'private', 'pushConfig')));
      await assertFails(getDoc(doc(memberA2Db, 'users', MEMBER_A1_UID, 'private', 'pushConfig')));
      await assertFails(getDoc(doc(adminDb, 'users', MEMBER_A1_UID, 'private', 'pushConfig')));

      // Owner can scrub a legacy pushToken field from their shared user doc during migration
      await testEnv.withSecurityRulesDisabled(async (ctx) => {
        await updateDoc(doc(ctx.firestore(), 'users', MEMBER_A1_DOC), {
          pushToken: 'ExponentPushToken[legacy]',
        });
      });
      await assertSucceeds(
        updateDoc(doc(memberA1Db, 'users', MEMBER_A1_DOC), {
          pushToken: deleteField(),
        })
      );

      // Another member cannot edit Bob's profile
      await assertFails(updateDoc(doc(memberA2Db, 'users', MEMBER_A1_DOC), { name: 'Spoof' }));

      // Team admin cannot edit another member's profile fields
      await assertFails(updateDoc(doc(adminDb, 'users', MEMBER_A1_DOC), { name: 'Admin Spoof' }));
    });

    it('allows team admin to mutate role, walletBalance, monthlyWallets, and clear teamId', async () => {
      const adminDb = testEnv.authenticatedContext(ADMIN_A_UID).firestore();

      await assertSucceeds(updateDoc(doc(adminDb, 'users', MEMBER_A1_DOC), { role: 'admin' }));
      await assertSucceeds(
        updateDoc(doc(adminDb, 'users', MEMBER_A1_DOC), {
          walletBalance: 1500,
          monthlyWallets: { '2026-12': 1500 },
        })
      );
      // Admin cannot move a member into a different team
      await assertFails(updateDoc(doc(adminDb, 'users', MEMBER_A1_DOC), { teamId: TEAM_B }));
      // Admin can clear teamId during group deletion
      await assertSucceeds(updateDoc(doc(adminDb, 'users', MEMBER_A1_DOC), { teamId: '' }));
    });
  });

  describe('expenses and attendance collections', () => {
    it('enforces team membership on read/create and creator-or-admin on update/delete for expenses', async () => {
      const unauthDb = testEnv.unauthenticatedContext().firestore();
      const outsiderDb = testEnv.authenticatedContext(OUTSIDER_UID).firestore();
      const memberA1Db = testEnv.authenticatedContext(MEMBER_A1_UID).firestore();
      const memberA2Db = testEnv.authenticatedContext(MEMBER_A2_UID).firestore();
      const adminDb = testEnv.authenticatedContext(ADMIN_A_UID).firestore();

      // Read
      await assertFails(getDoc(doc(unauthDb, 'expenses', 'exp_a1')));
      await assertFails(getDoc(doc(outsiderDb, 'expenses', 'exp_a1')));
      await assertSucceeds(getDoc(doc(memberA2Db, 'expenses', 'exp_a1')));

      // Create
      await assertFails(
        setDoc(doc(outsiderDb, 'expenses', 'exp_forged'), {
          teamId: TEAM_A,
          userId: OUTSIDER_DOC,
          itemName: 'Forged',
          price: 10,
        })
      );
      await assertSucceeds(
        setDoc(doc(memberA2Db, 'expenses', 'exp_a2'), {
          teamId: TEAM_A,
          userId: MEMBER_A2_DOC,
          itemName: 'Lunch',
          price: 200,
        })
      );

      // Update: other non-admin member denied; creator and admin allowed
      await assertFails(updateDoc(doc(memberA2Db, 'expenses', 'exp_a1'), { price: 999 }));
      await assertSucceeds(updateDoc(doc(memberA1Db, 'expenses', 'exp_a1'), { price: 350 }));
      await assertSucceeds(updateDoc(doc(adminDb, 'expenses', 'exp_a1'), { price: 400 }));

      // Delete: other non-admin member denied; admin allowed
      await assertFails(deleteDoc(doc(memberA2Db, 'expenses', 'exp_a1')));
      await assertSucceeds(deleteDoc(doc(adminDb, 'expenses', 'exp_a1')));
    });

    it('enforces team membership on read/create and creator-or-admin on update/delete for attendance', async () => {
      const outsiderDb = testEnv.authenticatedContext(OUTSIDER_UID).firestore();
      const memberA1Db = testEnv.authenticatedContext(MEMBER_A1_UID).firestore();
      const memberA2Db = testEnv.authenticatedContext(MEMBER_A2_UID).firestore();
      const adminDb = testEnv.authenticatedContext(ADMIN_A_UID).firestore();
      const attId = `${MEMBER_A1_DOC}_2026-12-28`;

      await assertFails(getDoc(doc(outsiderDb, 'attendance', attId)));
      await assertSucceeds(getDoc(doc(memberA2Db, 'attendance', attId)));

      await assertFails(updateDoc(doc(memberA2Db, 'attendance', attId), { attendedDinner: true }));
      await assertSucceeds(updateDoc(doc(memberA1Db, 'attendance', attId), { attendedDinner: true }));
      await assertSucceeds(updateDoc(doc(adminDb, 'attendance', attId), { attendedDinner: false }));
      await assertFails(deleteDoc(doc(memberA2Db, 'attendance', attId)));
      await assertSucceeds(deleteDoc(doc(adminDb, 'attendance', attId)));
    });
  });

  describe('editHistory collection (append-only)', () => {
    it('allows team members to read and create, denies cross-team and all updates/deletes', async () => {
      const outsiderDb = testEnv.authenticatedContext(OUTSIDER_UID).firestore();
      const memberDb = testEnv.authenticatedContext(MEMBER_A1_UID).firestore();
      const adminDb = testEnv.authenticatedContext(ADMIN_A_UID).firestore();

      await assertFails(getDoc(doc(outsiderDb, 'editHistory', 'hist_a1')));
      await assertSucceeds(getDoc(doc(memberDb, 'editHistory', 'hist_a1')));

      await assertFails(
        setDoc(doc(outsiderDb, 'editHistory', 'hist_bad'), {
          teamId: TEAM_A,
          entityId: 'exp_a1',
          action: 'created',
        })
      );
      await assertSucceeds(
        setDoc(doc(memberDb, 'editHistory', 'hist_a2'), {
          teamId: TEAM_A,
          entityId: 'exp_a1',
          action: 'updated',
        })
      );

      // Immutable: even admin cannot update or delete audit logs
      await assertFails(updateDoc(doc(adminDb, 'editHistory', 'hist_a1'), { action: 'tampered' }));
      await assertFails(deleteDoc(doc(adminDb, 'editHistory', 'hist_a1')));
    });
  });

  describe('notifications collection', () => {
    it('allows team members to read broadcast notifications and restricts targeted notifications to listed recipients', async () => {
      const outsiderDb = testEnv.authenticatedContext(OUTSIDER_UID).firestore();
      const adminDb = testEnv.authenticatedContext(ADMIN_A_UID).firestore();
      const memberA1Db = testEnv.authenticatedContext(MEMBER_A1_UID).firestore();
      const memberA2Db = testEnv.authenticatedContext(MEMBER_A2_UID).firestore();

      // Broadcast notification readable by team members, denied to outsider
      await assertFails(getDoc(doc(outsiderDb, 'notifications', 'notif_broadcast_a')));
      await assertSucceeds(getDoc(doc(memberA1Db, 'notifications', 'notif_broadcast_a')));
      await assertSucceeds(getDoc(doc(adminDb, 'notifications', 'notif_broadcast_a')));

      // Targeted notification readable ONLY by MEMBER_A1 and MEMBER_A2, NOT admin or outsider
      await assertSucceeds(getDoc(doc(memberA1Db, 'notifications', 'notif_private_a')));
      await assertSucceeds(getDoc(doc(memberA2Db, 'notifications', 'notif_private_a')));
      await assertFails(getDoc(doc(adminDb, 'notifications', 'notif_private_a')));
      await assertFails(getDoc(doc(outsiderDb, 'notifications', 'notif_private_a')));

      // Rule-compliant list queries succeed for members
      await assertSucceeds(
        getDocs(
          query(
            collection(memberA1Db, 'notifications'),
            where('teamId', '==', TEAM_A),
            where('isTargeted', '==', false)
          )
        )
      );
      await assertSucceeds(
        getDocs(
          query(
            collection(memberA1Db, 'notifications'),
            where('teamId', '==', TEAM_A),
            where('targetUserIds', 'array-contains', MEMBER_A1_DOC)
          )
        )
      );
    });

    it('restricts notification deletes to team admins or targeted recipients', async () => {
      const adminDb = testEnv.authenticatedContext(ADMIN_A_UID).firestore();
      const memberA1Db = testEnv.authenticatedContext(MEMBER_A1_UID).firestore();

      // Non-admin cannot delete broadcast notification
      await assertFails(deleteDoc(doc(memberA1Db, 'notifications', 'notif_broadcast_a')));
      // Targeted recipient CAN delete targeted notification
      await assertSucceeds(deleteDoc(doc(memberA1Db, 'notifications', 'notif_private_a')));
      // Team admin CAN delete broadcast notification
      await assertSucceeds(deleteDoc(doc(adminDb, 'notifications', 'notif_broadcast_a')));
    });
  });

  describe('personal_loans collection', () => {
    it('allows read, create, update, and delete strictly for lenderUid or borrowerUid within teamId', async () => {
      const unauthDb = testEnv.unauthenticatedContext().firestore();
      const outsiderDb = testEnv.authenticatedContext(OUTSIDER_UID).firestore();
      const adminDb = testEnv.authenticatedContext(ADMIN_A_UID).firestore();
      const lenderDb = testEnv.authenticatedContext(MEMBER_A1_UID).firestore();
      const borrowerDb = testEnv.authenticatedContext(MEMBER_A2_UID).firestore();

      // Read: unauthenticated, outsider, and even same-team admin (third party) denied
      await assertFails(getDoc(doc(unauthDb, 'personal_loans', 'loan_a1_a2')));
      await assertFails(getDoc(doc(outsiderDb, 'personal_loans', 'loan_a1_a2')));
      await assertFails(getDoc(doc(adminDb, 'personal_loans', 'loan_a1_a2')));

      // Read: lender and borrower allowed
      await assertSucceeds(getDoc(doc(lenderDb, 'personal_loans', 'loan_a1_a2')));
      await assertSucceeds(getDoc(doc(borrowerDb, 'personal_loans', 'loan_a1_a2')));

      // Query by lenderUid/borrowerUid succeeds for participant
      await assertSucceeds(
        getDocs(
          query(
            collection(lenderDb, 'personal_loans'),
            where('teamId', '==', TEAM_A),
            where('lenderUid', '==', MEMBER_A1_UID)
          )
        )
      );

      // Create: third-party or cross-team participant denied
      await assertFails(
        setDoc(doc(adminDb, 'personal_loans', 'loan_forged'), {
          teamId: TEAM_A,
          lenderUid: MEMBER_A1_UID,
          borrowerUid: MEMBER_A2_UID,
          amount: 100,
          status: 'PENDING',
        })
      );
      await assertFails(
        setDoc(doc(lenderDb, 'personal_loans', 'loan_cross_team'), {
          teamId: TEAM_A,
          lenderUid: MEMBER_A1_UID,
          borrowerUid: OUTSIDER_UID,
          amount: 100,
          status: 'PENDING',
        })
      );
      await assertSucceeds(
        setDoc(doc(lenderDb, 'personal_loans', 'loan_valid_2'), {
          teamId: TEAM_A,
          lenderId: MEMBER_A1_DOC,
          lenderUid: MEMBER_A1_UID,
          borrowerId: MEMBER_A2_DOC,
          borrowerUid: MEMBER_A2_UID,
          amount: 50,
          status: 'PENDING',
        })
      );

      // Update: third party denied; borrower allowed to settle
      await assertFails(updateDoc(doc(adminDb, 'personal_loans', 'loan_a1_a2'), { status: 'SETTLED' }));
      await assertSucceeds(updateDoc(doc(borrowerDb, 'personal_loans', 'loan_a1_a2'), { status: 'SETTLED' }));

      // Delete: third party denied; lender allowed
      await assertFails(deleteDoc(doc(adminDb, 'personal_loans', 'loan_a1_a2')));
      await assertSucceeds(deleteDoc(doc(lenderDb, 'personal_loans', 'loan_a1_a2')));
    });
  });

  describe('team_invites collection', () => {
    it('allows only team admins to create invites and only the invited email to claim them', async () => {
      const adminDb = testEnv.authenticatedContext(ADMIN_A_UID).firestore();
      const memberDb = testEnv.authenticatedContext(MEMBER_A1_UID).firestore();
      const outsiderDb = testEnv.authenticatedContext(OUTSIDER_UID, { email: 'outsider@example.com' }).firestore();
      const inviteeDb = testEnv.authenticatedContext(INVITEE_UID, { email: INVITEE_EMAIL }).firestore();

      // Non-admin cannot create invite
      await assertFails(
        setDoc(doc(memberDb, 'team_invites', 'inv_bad'), {
          id: 'inv_bad',
          teamId: TEAM_A,
          email: 'someone@example.com',
          name: 'Someone',
          invitedBy: MEMBER_A1_UID,
          status: 'pending',
        })
      );

      // Admin can create invite
      await assertSucceeds(
        setDoc(doc(adminDb, 'team_invites', 'inv_a2'), {
          id: 'inv_a2',
          teamId: TEAM_A,
          email: 'newperson@example.com',
          name: 'New Person',
          invitedBy: ADMIN_A_UID,
          status: 'pending',
        })
      );

      // Outsider cannot read or claim invitee's invite
      await assertFails(getDoc(doc(outsiderDb, 'team_invites', 'inv_a1')));
      await assertFails(
        updateDoc(doc(outsiderDb, 'team_invites', 'inv_a1'), {
          status: 'claimed',
          claimedByUid: OUTSIDER_UID,
        })
      );

      // Invitee can read and claim their own pending invite
      await assertSucceeds(getDoc(doc(inviteeDb, 'team_invites', 'inv_a1')));
      await assertSucceeds(
        updateDoc(doc(inviteeDb, 'team_invites', 'inv_a1'), {
          status: 'claimed',
          claimedByUid: INVITEE_UID,
        })
      );
    });
  });
});
