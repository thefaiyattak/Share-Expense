import type { Firestore } from 'firebase-admin/firestore';

export const EXPO_PUSH_ENDPOINT = 'https://exp.host/--/api/v2/push/send';
export const EXPO_BATCH_SIZE = 100;

export type NotificationType =
  | 'newExpense'
  | 'editExpense'
  | 'newMember'
  | 'walletUpdates'
  | 'adjustments'
  | 'transfers'
  | 'monthlyReports'
  | 'moneyCircle';

export interface NotificationSettings {
  masterEnabled?: boolean;
  newExpense?: boolean;
  editExpense?: boolean;
  newMember?: boolean;
  walletUpdates?: boolean;
  adjustments?: boolean;
  transfers?: boolean;
  monthlyReports?: boolean;
  moneyCircle?: boolean;
  [key: string]: boolean | undefined;
}

export interface PushConfig {
  pushToken?: string;
  notifSettings?: NotificationSettings;
}

export interface NotificationRecord {
  teamId?: string;
  title?: string;
  desc?: string;
  notifType?: string;
  senderUid?: string;
  targetUserIds?: string[];
}

export interface ExpoPushMessage {
  to: string;
  sound: string;
  title: string;
  body: string;
  data: Record<string, unknown>;
  priority: 'default' | 'normal' | 'high';
  badge?: number;
}

export interface DispatchResult {
  dispatched: boolean;
  reason?: string;
  recipientCount: number;
  responses?: unknown[];
}

export type FetchLike = (
  url: string,
  init?: {
    method?: string;
    headers?: Record<string, string>;
    body?: string;
  }
) => Promise<{
  ok: boolean;
  status: number;
  json: () => Promise<unknown>;
  text?: () => Promise<string>;
}>;

/**
 * Extracts the base Firebase Auth UID from a user document ID
 * (e.g. `uid_teamId` -> `uid`, or `uid` -> `uid`).
 */
export function extractBaseUid(memberId: string): string {
  if (!memberId) return '';
  const separatorIdx = memberId.indexOf('_');
  return separatorIdx > 0 ? memberId.slice(0, separatorIdx) : memberId;
}

/**
 * Checks whether a user's notification preferences allow a given notification type.
 */
export function isNotificationAllowedForUser(
  notifSettings: NotificationSettings | null | undefined,
  notifType: string
): boolean {
  if (!notifSettings) return true;
  if (notifSettings.masterEnabled === false) return false;
  if (notifSettings[notifType] === false) return false;
  return true;
}

/**
 * Validates that a push token is a non-empty string.
 */
export function isValidPushToken(token: unknown): token is string {
  return typeof token === 'string' && token.trim().length > 0;
}

/**
 * Collects all base Firebase Auth UIDs belonging to a team by inspecting
 * both `teams/{teamId}` (`adminId`, `memberIds`) and `users` where `teamId == teamId`.
 */
export async function getTeamMemberUids(
  db: Firestore,
  teamId: string
): Promise<Set<string>> {
  const memberUids = new Set<string>();

  const teamSnap = await db.collection('teams').doc(teamId).get();
  if (teamSnap.exists) {
    const teamData = teamSnap.data() || {};
    if (typeof teamData.adminId === 'string' && teamData.adminId.trim()) {
      memberUids.add(extractBaseUid(teamData.adminId));
    }
    if (Array.isArray(teamData.memberIds)) {
      for (const id of teamData.memberIds) {
        if (typeof id === 'string' && id.trim()) {
          memberUids.add(extractBaseUid(id));
        }
      }
    }
  }

  const usersSnap = await db
    .collection('users')
    .where('teamId', '==', teamId)
    .get();
  for (const userDoc of usersSnap.docs) {
    const baseUid = extractBaseUid(userDoc.id);
    if (baseUid) {
      memberUids.add(baseUid);
    }
  }

  return memberUids;
}

/**
 * Resolves the authorized list of recipient UIDs for a notification:
 * - Excludes `senderUid`
 * - Enforces that targeted recipients (`targetUserIds`) are members of `teamId`
 * - Deduplicates base UIDs
 */
export function resolveRecipientUids(
  teamMemberUids: Set<string>,
  senderUid: string,
  targetUserIds?: string[]
): string[] {
  const recipients = new Set<string>();

  if (Array.isArray(targetUserIds) && targetUserIds.length > 0) {
    for (const rawId of targetUserIds) {
      if (typeof rawId !== 'string') continue;
      const baseUid = extractBaseUid(rawId);
      if (!baseUid || baseUid === senderUid) continue;
      if (!teamMemberUids.has(baseUid)) continue;
      recipients.add(baseUid);
    }
  } else {
    for (const uid of teamMemberUids) {
      if (uid && uid !== senderUid) {
        recipients.add(uid);
      }
    }
  }

  return Array.from(recipients);
}

/**
 * Reads each recipient's private pushConfig document (`users/{uid}/private/pushConfig`)
 * server-side, enforces `notifSettings`, and returns unique valid Expo push tokens.
 */
export async function fetchAllowedPushTokens(
  db: Firestore,
  recipientUids: string[],
  notifType: string
): Promise<string[]> {
  const tokens = new Set<string>();

  await Promise.all(
    recipientUids.map(async (uid) => {
      const configSnap = await db
        .collection('users')
        .doc(uid)
        .collection('private')
        .doc('pushConfig')
        .get();

      if (!configSnap.exists) return;
      const config = configSnap.data() as PushConfig | undefined;
      if (!config) return;

      if (!isNotificationAllowedForUser(config.notifSettings, notifType)) {
        return;
      }

      if (isValidPushToken(config.pushToken)) {
        tokens.add(config.pushToken.trim());
      }
    })
  );

  return Array.from(tokens);
}

/**
 * Dispatches push messages to Expo Push API in batches of 100 using
 * Expo Enhanced Push Security (`Authorization: Bearer <EXPO_ACCESS_TOKEN>`).
 */
export async function sendExpoPushMessages(
  messages: ExpoPushMessage[],
  expoAccessToken: string,
  fetchImpl: FetchLike = fetch as unknown as FetchLike
): Promise<unknown[]> {
  if (!expoAccessToken || !expoAccessToken.trim()) {
    throw new Error('EXPO_ACCESS_TOKEN is not configured.');
  }

  if (messages.length === 0) {
    return [];
  }

  const responses: unknown[] = [];

  for (let i = 0; i < messages.length; i += EXPO_BATCH_SIZE) {
    const batch = messages.slice(i, i + EXPO_BATCH_SIZE);
    const res = await fetchImpl(EXPO_PUSH_ENDPOINT, {
      method: 'POST',
      headers: {
        Accept: 'application/json',
        'Accept-Encoding': 'gzip, deflate',
        'Content-Type': 'application/json',
        Authorization: `Bearer ${expoAccessToken.trim()}`,
      },
      body: JSON.stringify(batch),
    });

    if (!res.ok) {
      const errBody = res.text ? await res.text() : '';
      throw new Error(
        `Expo Push API returned HTTP ${res.status}${errBody ? `: ${errBody}` : ''}`
      );
    }

    responses.push(await res.json());
  }

  return responses;
}

/**
 * Handles a newly created `notifications/{notifId}` document:
 * 1. Verifies senderUid is a member of teamId
 * 2. Resolves team recipients (excluding sender)
 * 3. Reads recipient private pushConfig & enforces notifSettings
 * 4. Sends authenticated Expo push requests
 */
export async function handleNotificationCreated(
  db: Firestore,
  notifData: NotificationRecord | undefined,
  expoAccessToken: string,
  fetchImpl: FetchLike = fetch as unknown as FetchLike
): Promise<DispatchResult> {
  if (!notifData) {
    return { dispatched: false, reason: 'missing_notification_data', recipientCount: 0 };
  }

  const { teamId, senderUid, title, desc, targetUserIds } = notifData;
  const typeKey = notifData.notifType || 'newExpense';

  if (!teamId || !senderUid || !title) {
    return { dispatched: false, reason: 'invalid_notification_payload', recipientCount: 0 };
  }

  const teamMemberUids = await getTeamMemberUids(db, teamId);
  if (!teamMemberUids.has(senderUid)) {
    return { dispatched: false, reason: 'sender_not_team_member', recipientCount: 0 };
  }

  const recipientUids = resolveRecipientUids(teamMemberUids, senderUid, targetUserIds);
  if (recipientUids.length === 0) {
    return { dispatched: false, reason: 'no_recipients', recipientCount: 0 };
  }

  const tokens = await fetchAllowedPushTokens(db, recipientUids, typeKey);
  if (tokens.length === 0) {
    return { dispatched: false, reason: 'no_eligible_tokens', recipientCount: 0 };
  }

  const messages: ExpoPushMessage[] = tokens.map((token) => ({
    to: token,
    sound: 'default',
    title,
    body: desc || '',
    data: { teamId, notifType: typeKey },
    priority: 'high',
    badge: 1,
  }));

  const responses = await sendExpoPushMessages(messages, expoAccessToken, fetchImpl);
  return {
    dispatched: true,
    recipientCount: tokens.length,
    responses,
  };
}

/**
 * Sends a test push notification strictly to the authenticated caller (`authUid`).
 */
export async function handleSendTestPush(
  db: Firestore,
  authUid: string,
  expoAccessToken: string,
  fetchImpl: FetchLike = fetch as unknown as FetchLike
): Promise<{ success: boolean; ticket?: unknown; message?: string }> {
  if (!authUid) {
    return { success: false, message: 'Authentication required.' };
  }

  const configSnap = await db
    .collection('users')
    .doc(authUid)
    .collection('private')
    .doc('pushConfig')
    .get();

  if (!configSnap.exists) {
    return {
      success: false,
      message: 'No registered push token found for this account.',
    };
  }

  const config = configSnap.data() as PushConfig | undefined;
  if (!isValidPushToken(config?.pushToken)) {
    return {
      success: false,
      message: 'No valid push token found for this account.',
    };
  }

  const testMessage: ExpoPushMessage = {
    to: config.pushToken.trim(),
    sound: 'default',
    title: 'Test Notification',
    body: 'Push notification service is working properly!',
    data: { test: true },
    priority: 'high',
    badge: 1,
  };

  const responses = await sendExpoPushMessages([testMessage], expoAccessToken, fetchImpl);
  return {
    success: true,
    ticket: responses[0],
  };
}
