import { initializeApp } from 'firebase-admin/app';
import { getFirestore } from 'firebase-admin/firestore';
import { onDocumentCreated } from 'firebase-functions/v2/firestore';
import { onCall, HttpsError } from 'firebase-functions/v2/https';
import { defineSecret } from 'firebase-functions/params';
import * as logger from 'firebase-functions/logger';
import {
  handleNotificationCreated,
  handleSendTestPush,
  NotificationRecord,
} from './pushDispatcher';

initializeApp();
const db = getFirestore();

const expoAccessToken = defineSecret('EXPO_ACCESS_TOKEN');

export const onNotificationCreated = onDocumentCreated(
  {
    document: 'notifications/{notifId}',
    secrets: [expoAccessToken],
  },
  async (event) => {
    const snapshot = event.data;
    if (!snapshot) {
      logger.warn('onNotificationCreated triggered with empty snapshot');
      return;
    }

    const notifData = snapshot.data() as NotificationRecord;
    const result = await handleNotificationCreated(
      db,
      notifData,
      expoAccessToken.value()
    );

    if (!result.dispatched) {
      logger.info('Push notification skipped', {
        notifId: event.params.notifId,
        reason: result.reason,
      });
      return;
    }

    logger.info('Push notification dispatched', {
      notifId: event.params.notifId,
      recipientCount: result.recipientCount,
    });
  }
);

export const sendTestPushNotification = onCall(
  {
    secrets: [expoAccessToken],
  },
  async (request) => {
    if (!request.auth?.uid) {
      throw new HttpsError(
        'unauthenticated',
        'You must be signed in to send a test push notification.'
      );
    }

    try {
      return await handleSendTestPush(
        db,
        request.auth.uid,
        expoAccessToken.value()
      );
    } catch (err: unknown) {
      const message =
        err instanceof Error ? err.message : 'Failed to send test push notification.';
      logger.error('sendTestPushNotification failed', {
        uid: request.auth.uid,
        message,
      });
      throw new HttpsError('internal', message);
    }
  }
);
