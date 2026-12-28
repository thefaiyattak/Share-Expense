import { collection, setDoc, doc, getDoc, getDocs, query, where, orderBy, limit, updateDoc, writeBatch, Timestamp } from 'firebase/firestore';
import { db, auth } from './firebase';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { Platform } from 'react-native';
import Constants from 'expo-constants';
import { getBaseUserId, getRecipientBaseUserIds } from '../utils/notificationHelpers';

const appStorage = (AsyncStorage as any)?.default || AsyncStorage;

export const NOTIFICATION_TTL_DAYS = 7;
export const NOTIFICATION_TTL_MS = NOTIFICATION_TTL_DAYS * 24 * 60 * 60 * 1000;
export const NOTIFICATION_LISTENER_LIMIT = 100;
const NOTIFICATION_CLEANUP_BATCH_LIMIT = 200;
const NOTIFICATION_CLEANUP_INTERVAL_MS = 24 * 60 * 60 * 1000;

const cleanedTeamsInSession = new Set<string>();

export type NotificationType = 'newExpense' | 'editExpense' | 'newMember' | 'walletUpdates' | 'adjustments' | 'transfers' | 'monthlyReports' | 'moneyCircle';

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
        let notifSettings = null;
        if (savedSettingsStr) {
          try { notifSettings = JSON.parse(savedSettingsStr); } catch (e) {}
        }
        
        const updatePayload: any = { pushToken: token };
        if (notifSettings) {
          updatePayload.notifSettings = notifSettings;
        }

        // Save to primary userId doc
        if (userId) {
          const userRef = doc(db, 'users', userId);
          await updateDoc(userRef, updatePayload).catch(async () => {
            await setDoc(userRef, updatePayload, { merge: true });
          });
        }

        // Save to Firebase auth.currentUser.uid if distinct
        const authUid = auth.currentUser?.uid;
        if (authUid && authUid !== userId) {
          const authUserRef = doc(db, 'users', authUid);
          await updateDoc(authUserRef, updatePayload).catch(async () => {
            await setDoc(authUserRef, updatePayload, { merge: true });
          });
        }

        console.log('Expo push token registered successfully:', token);
      }
      return token;
    } catch (e: any) {
      console.log('Error registering for push notifications:', e);
      throw e;
    }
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

    // 1. ALWAYS write to Firestore (ensures in-app menu and unread notification count badge work)
    try {
      const recipientBaseIds = getRecipientBaseUserIds(targetUserIds);
      const nowMs = Date.now();
      const createdAt = Timestamp.fromMillis(nowMs);
      const expiresAt = Timestamp.fromMillis(nowMs + NOTIFICATION_TTL_MS);

      if (recipientBaseIds.length > 0) {
        // Store targeted/private notifications strictly per recipient under users/{baseUid}/notifications
        const results = await Promise.allSettled(
          recipientBaseIds.map(async (recipientBaseId) => {
            const notifRef = doc(collection(db, 'users', recipientBaseId, 'notifications'));
            await setDoc(notifRef, {
              teamId,
              title,
              desc,
              notifType: typeKey,
              isTargeted: true,
              createdAt,
              expiresAt,
            });
          })
        );
        results.forEach((result, idx) => {
          if (result.status === 'rejected') {
            console.error(`Failed to save targeted notification for user ${recipientBaseIds[idx]}:`, result.reason);
          }
        });
      } else {
        // Team-wide notification broadcast
        const notifRef = doc(collection(db, 'notifications'));
        await setDoc(notifRef, {
          teamId,
          title,
          desc,
          notifType: typeKey,
          isTargeted: false,
          createdAt,
          expiresAt,
        });
      }
    } catch (e) {
      console.error('Failed to save notification to database:', e);
    }

    // 2. REMOTE CROSS-DEVICE PUSH NOTIFICATION (Sends to target users or all other team members)
    try {
      const currentUserId = auth.currentUser?.uid;
      const recipientTokensSet = new Set<string>();

      const isSelfUser = (id: string): boolean => {
        if (!currentUserId || !id) return false;
        return id === currentUserId || id.startsWith(`${currentUserId}_`);
      };

      // Helper to check if recipient accepts this notification type
      const isNotificationAllowedForUser = (uData: any): boolean => {
        const notifSettings = uData?.notifSettings;
        if (notifSettings) {
          if (notifSettings.masterEnabled === false) return false;
          if (notifSettings[typeKey] === false) return false;
        }
        return true;
      };

      const hasValidPushToken = (uData: any): boolean => {
        return typeof uData?.pushToken === 'string' && uData.pushToken.trim().length > 0;
      };

      const fetchUsersByIds = async (
        ids: string[],
        usersById: Map<string, any>,
        errorContext: string
      ): Promise<void> => {
        if (ids.length === 0) return;
        const results = await Promise.allSettled(
          ids.map(id => getDoc(doc(db, 'users', id)))
        );
        results.forEach((result, index) => {
          const id = ids[index];
          if (result.status === 'fulfilled') {
            if (result.value.exists()) {
              usersById.set(id, result.value.data());
            }
          } else {
            console.error(`Failed to fetch ${errorContext} ${id}:`, result.reason);
          }
        });
      };

      const fetchBaseUidFallbacks = async (
        recipientIds: string[],
        usersById: Map<string, any>
      ): Promise<void> => {
        const baseUidsToFetch = new Set<string>();
        recipientIds.forEach(recipientId => {
          const uData = usersById.get(recipientId);
          if (!hasValidPushToken(uData) && recipientId.includes('_')) {
            const baseUid = recipientId.split('_')[0];
            if (baseUid && !usersById.has(baseUid)) {
              baseUidsToFetch.add(baseUid);
            }
          }
        });
        await fetchUsersByIds(Array.from(baseUidsToFetch), usersById, 'base push token for user');
      };

      const collectRecipientTokens = (
        recipientIds: string[],
        usersById: Map<string, any>
      ): void => {
        recipientIds.forEach(recipientId => {
          let uData: any = usersById.get(recipientId) ?? null;
          if (!hasValidPushToken(uData) && recipientId.includes('_')) {
            const baseUid = recipientId.split('_')[0];
            if (baseUid && usersById.has(baseUid)) {
              uData = usersById.get(baseUid);
            }
          }
          if (uData && isNotificationAllowedForUser(uData) && hasValidPushToken(uData)) {
            recipientTokensSet.add(uData.pushToken);
          }
        });
      };

      if (targetUserIds && targetUserIds.length > 0) {
        // Targeted notification (e.g. Money Circle between specific members)
        const uniqueTargetIds = Array.from(
          new Set(targetUserIds.filter(id => Boolean(id) && !isSelfUser(id)))
        );
        const usersById = new Map<string, any>();

        await fetchUsersByIds(uniqueTargetIds, usersById, 'push token for target user');
        await fetchBaseUidFallbacks(uniqueTargetIds, usersById);
        collectRecipientTokens(uniqueTargetIds, usersById);
      } else {
        // Team-wide notification (e.g. expenses, team announcements)
        const usersQuery = query(collection(db, 'users'), where('teamId', '==', teamId));
        const [teamResult, usersResult] = await Promise.allSettled([
          getDoc(doc(db, 'teams', teamId)),
          getDocs(usersQuery),
        ]);

        let memberIds: string[] = [];
        if (teamResult.status === 'fulfilled') {
          if (teamResult.value.exists()) {
            const rawMemberIds = teamResult.value.data()?.memberIds;
            if (Array.isArray(rawMemberIds)) {
              memberIds = rawMemberIds;
            }
          }
        } else {
          console.error(`Failed to fetch team ${teamId} for notifications:`, teamResult.reason);
        }

        const usersById = new Map<string, any>();
        const teamUserIds: string[] = [];
        if (usersResult.status === 'fulfilled') {
          const usersSnap = usersResult.value;
          if (usersSnap && !usersSnap.empty) {
            usersSnap.docs.forEach(uDoc => {
              usersById.set(uDoc.id, uDoc.data());
              teamUserIds.push(uDoc.id);
            });
          }
        } else {
          console.error(`Failed to fetch users for team ${teamId}:`, usersResult.reason);
        }

        const uniqueMemberIds = Array.from(
          new Set(memberIds.filter(id => Boolean(id) && !isSelfUser(id)))
        );
        const missingMemberIds = uniqueMemberIds.filter(id => !usersById.has(id));

        await fetchUsersByIds(missingMemberIds, usersById, 'push token for user');
        await fetchBaseUidFallbacks(uniqueMemberIds, usersById);
        collectRecipientTokens(uniqueMemberIds, usersById);

        teamUserIds.forEach(userId => {
          if (!isSelfUser(userId)) {
            const uData = usersById.get(userId);
            if (uData && isNotificationAllowedForUser(uData) && hasValidPushToken(uData)) {
              recipientTokensSet.add(uData.pushToken);
            }
          }
        });
      }

      const recipientTokens = Array.from(recipientTokensSet);

      // Send to Expo Push Server API
      if (recipientTokens.length > 0) {
        const pushPayloads = recipientTokens.map(token => ({
          to: token,
          sound: 'default',
          title,
          body: desc,
          data: { teamId, notifType: typeKey },
          priority: 'high',
          badge: 1,
        }));

        await fetch('https://exp.host/--/api/v2/push/send', {
          method: 'POST',
          headers: {
            'Accept': 'application/json',
            'Accept-encoding': 'gzip, deflate',
            'Content-Type': 'application/json',
          },
          body: JSON.stringify(pushPayloads),
        });
        console.log(`Pushed notification to ${recipientTokens.length} recipient tokens`);
      }
    } catch (e) {
      console.error('Failed to send remote push notification:', e);
    }
  },

  sendTestPushNotification: async (userId: string) => {
    try {
      const token = await notificationService.registerForPushNotificationsAsync(userId);
      if (!token) {
        return { success: false, message: 'Push notification permission was denied or token generation failed.' };
      }

      const res = await fetch('https://exp.host/--/api/v2/push/send', {
        method: 'POST',
        headers: {
          'Accept': 'application/json',
          'Accept-encoding': 'gzip, deflate',
          'Content-Type': 'application/json',
        },
        body: JSON.stringify([{
          to: token,
          sound: 'default',
          title: 'Test Notification',
          body: 'Push notification service is working properly!',
          data: { test: true },
          priority: 'high',
          badge: 1
        }]),
      });

      const resData = await res.json();
      return { success: true, token, resData };
    } catch (err: any) {
      return { success: false, message: err?.message || 'Failed to send test push notification.' };
    }
  },

  /**
   * Session- and 24h-throttled batched cleanup of expired notifications (> 7 days old).
   * Runs outside any onSnapshot callback as a fallback alongside Firestore TTL on expiresAt.
   */
  cleanupExpiredNotifications: async (teamId: string): Promise<number> => {
    if (!teamId || cleanedTeamsInSession.has(teamId)) {
      return 0;
    }

    const throttleKey = `@notif_cleanup_ts_${teamId}`;
    const nowMs = Date.now();

    try {
      const lastCleanupRaw = await appStorage.getItem(throttleKey);
      if (lastCleanupRaw && nowMs - Number(lastCleanupRaw) < NOTIFICATION_CLEANUP_INTERVAL_MS) {
        cleanedTeamsInSession.add(teamId);
        return 0;
      }
    } catch (e) {}

    cleanedTeamsInSession.add(teamId);

    try {
      const cutoffTs = Timestamp.fromMillis(nowMs - NOTIFICATION_TTL_MS);
      const expiredQuery = query(
        collection(db, 'notifications'),
        where('teamId', '==', teamId),
        where('createdAt', '<', cutoffTs),
        orderBy('createdAt', 'desc'),
        limit(NOTIFICATION_CLEANUP_BATCH_LIMIT)
      );

      const snap = await getDocs(expiredQuery);
      if (!snap.empty) {
        const batch = writeBatch(db);
        snap.docs.forEach((docSnap) => {
          batch.delete(docSnap.ref);
        });
        await batch.commit();
      }

      try {
        await appStorage.setItem(throttleKey, String(nowMs));
      } catch (e) {}

      return snap.size;
    } catch (e) {
      console.warn('Expired notification cleanup skipped:', e);
      return 0;
    }
  },
};
