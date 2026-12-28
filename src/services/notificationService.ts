import { collection, setDoc, doc, updateDoc, deleteField, Timestamp } from 'firebase/firestore';
import { httpsCallable } from 'firebase/functions';
import { db, auth, functions } from './firebase';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { Platform } from 'react-native';
import Constants from 'expo-constants';

const appStorage = (AsyncStorage as any)?.default || AsyncStorage;

export type NotificationType = 'newExpense' | 'editExpense' | 'newMember' | 'walletUpdates' | 'adjustments' | 'transfers' | 'monthlyReports' | 'moneyCircle';

export interface NotificationSettings {
  masterEnabled: boolean;
  newExpense: boolean;
  editExpense: boolean;
  newMember: boolean;
  walletUpdates: boolean;
  adjustments: boolean;
  transfers: boolean;
  monthlyReports: boolean;
  moneyCircle: boolean;
}

let Notifications: typeof import('expo-notifications') | null = null;

try {
  Notifications = require('expo-notifications');
  Notifications?.setNotificationHandler({
    handleNotification: async () => ({
      shouldShowAlert: true,
      shouldPlaySound: true,
      shouldSetBadge: true,
      shouldShowBanner: true,
      shouldShowList: true,
    }),
  });
} catch (e) {
  console.log('Native push notification module load skipped:', e);
}

const getPrivatePushConfigRef = (authUid: string) =>
  doc(db, 'users', authUid, 'private', 'pushConfig');

const scrubLegacyPushToken = async (userDocId: string) => {
  if (!userDocId) return;
  try {
    await updateDoc(doc(db, 'users', userDocId), {
      pushToken: deleteField(),
    });
  } catch {
    // Document may not exist or legacy field may already be absent
  }
};

export const notificationService = {
  initPushNotifications: async () => {
    if (!Notifications) return;
    try {
      if (Platform.OS === 'android') {
        await Notifications.setNotificationChannelAsync('default', {
          name: 'default',
          importance: Notifications.AndroidImportance.MAX,
          vibrationPattern: [0, 250, 250, 250],
          lightColor: '#2E7D32',
        });
      }
      const { status } = await Notifications.requestPermissionsAsync();
      if (status !== 'granted') {
        console.log('Push notification permissions not granted');
      }
    } catch (e) {
      console.log('Failed to initialize push notifications:', e);
    }
  },

  registerForPushNotificationsAsync: async (userId: string) => {
    if (!Notifications) {
      console.log('expo-notifications module is not loaded');
      return null;
    }
    try {
      const authUid = auth.currentUser?.uid;
      if (!authUid) {
        console.log('Cannot register push notifications without an authenticated user');
        return null;
      }

      if (Platform.OS === 'android') {
        await Notifications.setNotificationChannelAsync('default', {
          name: 'default',
          importance: Notifications.AndroidImportance.MAX,
          vibrationPattern: [0, 250, 250, 250],
          lightColor: '#2E7D32',
        });
      }

      const { status: existingStatus } = await Notifications.getPermissionsAsync();
      let finalStatus = existingStatus;
      if (existingStatus !== 'granted') {
        const { status } = await Notifications.requestPermissionsAsync();
        finalStatus = status;
      }

      if (finalStatus !== 'granted') {
        console.log('Push notification permission denied by user. Status:', finalStatus);
        throw new Error(`Notification permission is '${finalStatus}'. Please allow Notification permission in Phone Settings -> Apps -> Share Expense -> Notifications.`);
      }

      const projectId = Constants.expoConfig?.extra?.eas?.projectId || Constants.easConfig?.projectId || '089e5718-fd93-4df9-b0ae-24f1435de169';
      const tokenData = await Notifications.getExpoPushTokenAsync({
        projectId
      });
      const token = tokenData.data;

      if (token) {
        const savedSettingsStr = await appStorage.getItem('notif_settings');
        let notifSettings: Partial<NotificationSettings> | null = null;
        if (savedSettingsStr) {
          try { notifSettings = JSON.parse(savedSettingsStr); } catch (e) {}
        }

        const updatePayload: Record<string, any> = {
          pushToken: token,
          updatedAt: Timestamp.now(),
        };
        if (notifSettings) {
          updatePayload.notifSettings = notifSettings;
        }

        // Write push token & notification preferences exclusively to user's private subcollection
        const privateConfigRef = getPrivatePushConfigRef(authUid);
        await setDoc(privateConfigRef, updatePayload, { merge: true });

        // Migrate/scrub legacy pushToken fields from shared users documents so peers cannot read them
        if (userId) {
          await scrubLegacyPushToken(userId);
        }
        if (authUid !== userId) {
          await scrubLegacyPushToken(authUid);
        }

        console.log('Expo push token registered securely in private pushConfig');
      }
      return token;
    } catch (e: any) {
      console.log('Error registering for push notifications:', e);
      throw e;
    }
  },

  syncNotificationSettings: async (notifSettings: Partial<NotificationSettings>) => {
    const authUid = auth.currentUser?.uid;
    if (!authUid) return;

    const privateConfigRef = getPrivatePushConfigRef(authUid);
    await setDoc(
      privateConfigRef,
      {
        notifSettings,
        updatedAt: Timestamp.now(),
      },
      { merge: true }
    );
  },

  notify: async (
    teamId: string,
    title: string,
    desc: string,
    notifType?: NotificationType,
    targetUserIds?: string[]
  ) => {
    if (!teamId) return;

    const typeKey = notifType || 'newExpense';
    const senderUid = auth.currentUser?.uid;

    // Write notification record to Firestore; the backend Cloud Function
    // (`onNotificationCreated`) validates team membership, checks recipient
    // preferences in `users/{uid}/private/pushConfig`, and dispatches Expo pushes.
    try {
      const notifRef = doc(collection(db, 'notifications'));
      const notifPayload: Record<string, any> = {
        teamId,
        title,
        desc,
        notifType: typeKey,
        createdAt: Timestamp.now(),
      };
      if (senderUid) {
        notifPayload.senderUid = senderUid;
      }
      if (targetUserIds && targetUserIds.length > 0) {
        notifPayload.targetUserIds = targetUserIds;
      }
      await setDoc(notifRef, notifPayload);
    } catch (e) {
      console.error('Failed to save notification to database:', e);
    }
  },

  sendTestPushNotification: async (userId: string) => {
    try {
      const token = await notificationService.registerForPushNotificationsAsync(userId);
      if (!token) {
        return { success: false, message: 'Push notification permission was denied or token generation failed.' };
      }

      // Route test push through the authenticated callable Cloud Function,
      // which targets only request.auth.uid using server-side credentials.
      const sendTestPushCallable = httpsCallable<Record<string, never>, { success: boolean; ticket?: any; message?: string }>(
        functions,
        'sendTestPushNotification'
      );
      const response = await sendTestPushCallable({});
      const resData = response.data;

      if (!resData?.success) {
        return {
          success: false,
          message: resData?.message || 'Failed to send test push notification.',
        };
      }

      return { success: true, token, resData };
    } catch (err: any) {
      return { success: false, message: err?.message || 'Failed to send test push notification.' };
    }
  }
};
