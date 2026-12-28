import { describe, it, before, after, beforeEach } from 'node:test';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import {
  initializeTestEnvironment,
  assertFails,
  assertSucceeds,
} from '@firebase/rules-unit-testing';
import { doc, setDoc } from 'firebase/firestore';
import { ref, uploadBytes, getBytes, deleteObject } from 'firebase/storage';

const PROJECT_ID = 'demo-share-expense';
const FIRESTORE_RULES_PATH = resolve(process.cwd(), 'firestore.rules');
const STORAGE_RULES_PATH = resolve(process.cwd(), 'storage.rules');

const TEAM_A = 'TEAM_A01';
const TEAM_B = 'TEAM_B02';

const ADMIN_A_UID = 'uid_admin_a';
const MEMBER_A1_UID = 'uid_member_a1';
const OUTSIDER_UID = 'uid_outsider_b';

const SMALL_IMAGE_BYTES = new Uint8Array([0xff, 0xd8, 0xff, 0xe0, 0x00, 0x10]);
const OVERSIZED_BYTES = new Uint8Array(5 * 1024 * 1024 + 128);

let testEnv;

async function seedMemberships() {
  await testEnv.withSecurityRulesDisabled(async (ctx) => {
    const db = ctx.firestore();

    await setDoc(doc(db, 'users', `${ADMIN_A_UID}_${TEAM_A}`), {
      id: `${ADMIN_A_UID}_${TEAM_A}`,
      authUid: ADMIN_A_UID,
      role: 'admin',
      teamId: TEAM_A,
    });

    await setDoc(doc(db, 'users', `${MEMBER_A1_UID}_${TEAM_A}`), {
      id: `${MEMBER_A1_UID}_${TEAM_A}`,
      authUid: MEMBER_A1_UID,
      role: 'user',
      teamId: TEAM_A,
    });

    await setDoc(doc(db, 'users', `${OUTSIDER_UID}_${TEAM_B}`), {
      id: `${OUTSIDER_UID}_${TEAM_B}`,
      authUid: OUTSIDER_UID,
      role: 'admin',
      teamId: TEAM_B,
    });
  });
}

describe('Firebase Storage Security Rules', () => {
  before(async () => {
    testEnv = await initializeTestEnvironment({
      projectId: PROJECT_ID,
      firestore: {
        rules: readFileSync(FIRESTORE_RULES_PATH, 'utf8'),
        host: '127.0.0.1',
        port: 8080,
      },
      storage: {
        rules: readFileSync(STORAGE_RULES_PATH, 'utf8'),
        host: '127.0.0.1',
        port: 9199,
      },
    });
  });

  after(async () => {
    await testEnv.cleanup();
  });

  beforeEach(async () => {
    await testEnv.clearFirestore();
    await testEnv.clearStorage();
    await seedMemberships();
  });

  describe('Default-deny fallback', () => {
    it('denies uploads and reads to unknown storage prefixes', async () => {
      const adminStorage = testEnv.authenticatedContext(ADMIN_A_UID).storage();
      const unauthStorage = testEnv.unauthenticatedContext().storage();

      await assertFails(
        uploadBytes(ref(unauthStorage, 'misc/file.jpg'), SMALL_IMAGE_BYTES, { contentType: 'image/jpeg' })
      );
      await assertFails(
        uploadBytes(ref(adminStorage, 'misc/file.jpg'), SMALL_IMAGE_BYTES, { contentType: 'image/jpeg' })
      );
    });
  });

  describe('profiles/{uid}/{fileName}', () => {
    it('allows owning user to upload valid images and blocks unauthenticated, other users, non-images, and >5MB files', async () => {
      const unauthStorage = testEnv.unauthenticatedContext().storage();
      const memberStorage = testEnv.authenticatedContext(MEMBER_A1_UID).storage();
      const outsiderStorage = testEnv.authenticatedContext(OUTSIDER_UID).storage();

      const memberProfilePath = `profiles/${MEMBER_A1_UID}/avatar.jpg`;

      // Unauthenticated upload denied
      await assertFails(
        uploadBytes(ref(unauthStorage, memberProfilePath), SMALL_IMAGE_BYTES, { contentType: 'image/jpeg' })
      );

      // Another user cannot overwrite member's profile image
      await assertFails(
        uploadBytes(ref(outsiderStorage, memberProfilePath), SMALL_IMAGE_BYTES, { contentType: 'image/jpeg' })
      );

      // Non-image contentType denied
      await assertFails(
        uploadBytes(ref(memberStorage, `profiles/${MEMBER_A1_UID}/script.html`), SMALL_IMAGE_BYTES, {
          contentType: 'text/html',
        })
      );

      // Oversized (>5MB) image denied
      await assertFails(
        uploadBytes(ref(memberStorage, `profiles/${MEMBER_A1_UID}/huge.jpg`), OVERSIZED_BYTES, {
          contentType: 'image/jpeg',
        })
      );

      // Valid owner upload succeeds
      await assertSucceeds(
        uploadBytes(ref(memberStorage, memberProfilePath), SMALL_IMAGE_BYTES, { contentType: 'image/jpeg' })
      );

      // Authenticated read succeeds; unauthenticated read fails
      await assertSucceeds(getBytes(ref(memberStorage, memberProfilePath)));
      await assertFails(getBytes(ref(unauthStorage, memberProfilePath)));

      // Delete: outsider denied; owner allowed
      await assertFails(deleteObject(ref(outsiderStorage, memberProfilePath)));
      await assertSucceeds(deleteObject(ref(memberStorage, memberProfilePath)));
    });
  });

  describe('groups/{teamId}/{fileName}', () => {
    it('allows only team admins to upload/delete group images and only team members to read them', async () => {
      const unauthStorage = testEnv.unauthenticatedContext().storage();
      const adminStorage = testEnv.authenticatedContext(ADMIN_A_UID).storage();
      const memberStorage = testEnv.authenticatedContext(MEMBER_A1_UID).storage();
      const outsiderStorage = testEnv.authenticatedContext(OUTSIDER_UID).storage();

      const groupImgPath = `groups/${TEAM_A}/cover.jpg`;

      // Non-admin member and outsider cannot upload group image
      await assertFails(
        uploadBytes(ref(unauthStorage, groupImgPath), SMALL_IMAGE_BYTES, { contentType: 'image/jpeg' })
      );
      await assertFails(
        uploadBytes(ref(memberStorage, groupImgPath), SMALL_IMAGE_BYTES, { contentType: 'image/jpeg' })
      );
      await assertFails(
        uploadBytes(ref(outsiderStorage, groupImgPath), SMALL_IMAGE_BYTES, { contentType: 'image/jpeg' })
      );

      // Team admin upload of non-image denied
      await assertFails(
        uploadBytes(ref(adminStorage, `groups/${TEAM_A}/bad.pdf`), SMALL_IMAGE_BYTES, {
          contentType: 'application/pdf',
        })
      );

      // Team admin valid image upload succeeds
      await assertSucceeds(
        uploadBytes(ref(adminStorage, groupImgPath), SMALL_IMAGE_BYTES, { contentType: 'image/jpeg' })
      );

      // Team member can read; outsider and unauthenticated cannot
      await assertSucceeds(getBytes(ref(memberStorage, groupImgPath)));
      await assertFails(getBytes(ref(outsiderStorage, groupImgPath)));
      await assertFails(getBytes(ref(unauthStorage, groupImgPath)));

      // Non-admin member cannot delete; admin can delete
      await assertFails(deleteObject(ref(memberStorage, groupImgPath)));
      await assertSucceeds(deleteObject(ref(adminStorage, groupImgPath)));
    });
  });

  describe('receipts/{teamId}/{uid}/{fileName}', () => {
    it('allows team members to upload receipts under their own UID and blocks cross-team users and spoofing', async () => {
      const unauthStorage = testEnv.unauthenticatedContext().storage();
      const adminStorage = testEnv.authenticatedContext(ADMIN_A_UID).storage();
      const memberStorage = testEnv.authenticatedContext(MEMBER_A1_UID).storage();
      const outsiderStorage = testEnv.authenticatedContext(OUTSIDER_UID).storage();

      const receiptPath = `receipts/${TEAM_A}/${MEMBER_A1_UID}/receipt_1.jpg`;

      // Unauthenticated and cross-team uploads denied
      await assertFails(
        uploadBytes(ref(unauthStorage, receiptPath), SMALL_IMAGE_BYTES, { contentType: 'image/jpeg' })
      );
      await assertFails(
        uploadBytes(ref(outsiderStorage, `receipts/${TEAM_A}/${OUTSIDER_UID}/receipt_x.jpg`), SMALL_IMAGE_BYTES, {
          contentType: 'image/jpeg',
        })
      );

      // Member cannot upload under another user's UID path
      await assertFails(
        uploadBytes(ref(memberStorage, `receipts/${TEAM_A}/${ADMIN_A_UID}/spoof.jpg`), SMALL_IMAGE_BYTES, {
          contentType: 'image/jpeg',
        })
      );

      // Valid team member receipt upload succeeds
      await assertSucceeds(
        uploadBytes(ref(memberStorage, receiptPath), SMALL_IMAGE_BYTES, { contentType: 'image/jpeg' })
      );

      // Same-team members can read; cross-team and unauthenticated cannot
      await assertSucceeds(getBytes(ref(adminStorage, receiptPath)));
      await assertFails(getBytes(ref(outsiderStorage, receiptPath)));
      await assertFails(getBytes(ref(unauthStorage, receiptPath)));

      // Outsider cannot delete; team admin can delete
      await assertFails(deleteObject(ref(outsiderStorage, receiptPath)));
      await assertSucceeds(deleteObject(ref(adminStorage, receiptPath)));
    });
  });
});
