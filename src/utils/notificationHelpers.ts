export type NotificationSource = 'team' | 'personal';

export interface NotificationPrefs {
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

export const DEFAULT_NOTIFICATION_PREFS: NotificationPrefs = {
  masterEnabled: true,
  newExpense: true,
  editExpense: true,
  newMember: true,
  walletUpdates: true,
  adjustments: true,
  transfers: true,
  monthlyReports: true,
  moneyCircle: true,
};

export interface RawNotificationDoc {
  id: string;
  source: NotificationSource;
  ownerUserId?: string;
  data: Record<string, any>;
}

export interface ProcessedNotification {
  id: string;
  source: NotificationSource;
  ownerUserId?: string;
  title: string;
  desc: string;
  time: string;
  timestampMs: number;
  notifType: string;
  badgeText: string;
  badgeBg: string;
  badgeColor: string;
  icon: string;
  isNew: boolean;
}

export interface ExpiredNotificationRef {
  id: string;
  source: NotificationSource;
  ownerUserId?: string;
}

export const SEVEN_DAYS_MS = 7 * 24 * 60 * 60 * 1000;

/**
 * Extracts the base Firebase Auth UID from a composite user ID (`${authUid}_${teamId}`).
 * If the ID is already a base UID (no underscore), returns it trimmed.
 */
export function getBaseUserId(userId?: string | null): string {
  if (!userId || typeof userId !== 'string') return '';
  const trimmed = userId.trim();
  if (!trimmed) return '';
  const underscoreIdx = trimmed.indexOf('_');
  return underscoreIdx > 0 ? trimmed.slice(0, underscoreIdx) : trimmed;
}

/**
 * Normalizes and deduplicates an array of target user IDs into unique base UIDs
 * suitable for writing to `users/{baseUid}/notifications`.
 */
export function getRecipientBaseUserIds(targetUserIds?: string[]): string[] {
  if (!Array.isArray(targetUserIds) || targetUserIds.length === 0) return [];
  const unique = new Set<string>();
  for (const id of targetUserIds) {
    const baseId = getBaseUserId(id);
    if (baseId) unique.add(baseId);
  }
  return Array.from(unique);
}

/**
 * Defensive visibility check for notifications (including legacy top-level docs
 * that still carry `targetUserIds`). Matches both composite IDs (`uid_teamId`)
 * and base auth UIDs (`uid`).
 */
export function isNotificationVisibleToUser(
  data: Record<string, any> | null | undefined,
  currentUserId?: string | null,
  authUid?: string | null
): boolean {
  if (!data) return false;
  const targets = data.targetUserIds;
  if (!Array.isArray(targets) || targets.length === 0) {
    return true;
  }

  const userCandidates = new Set<string>();
  if (currentUserId) {
    userCandidates.add(currentUserId);
    const base = getBaseUserId(currentUserId);
    if (base) userCandidates.add(base);
  }
  if (authUid) {
    userCandidates.add(authUid);
    const base = getBaseUserId(authUid);
    if (base) userCandidates.add(base);
  }

  if (userCandidates.size === 0) return false;

  return targets.some((target) => {
    if (typeof target !== 'string' || !target.trim()) return false;
    const trimmed = target.trim();
    const targetBase = getBaseUserId(trimmed);
    return userCandidates.has(trimmed) || (targetBase !== '' && userCandidates.has(targetBase));
  });
}

/**
 * Returns the Firestore document path segments for a notification item,
 * routing personal notifications to `users/{ownerUserId}/notifications/{id}`
 * and team notifications to `notifications/{id}`.
 */
export function getNotificationDocPath(notif: {
  id: string;
  source?: NotificationSource;
  ownerUserId?: string;
}): [string, ...string[]] {
  if (notif.source === 'personal' && notif.ownerUserId) {
    return ['users', notif.ownerUserId, 'notifications', notif.id];
  }
  return ['notifications', notif.id];
}

function parseCreatedAt(createdAt: any, fallbackNowMs: number): Date {
  if (!createdAt) return new Date(fallbackNowMs);
  if (typeof createdAt.toDate === 'function') return createdAt.toDate();
  const parsed = new Date(createdAt);
  return isNaN(parsed.getTime()) ? new Date(fallbackNowMs) : parsed;
}

/**
 * Merges team-wide and personal notification documents, enforcing recipient
 * visibility before unread counting, 7-day auto-deletion, and UI list building.
 */
export function mergeAndProcessNotifications(params: {
  teamDocs: RawNotificationDoc[];
  personalDocs: RawNotificationDoc[];
  currentUserId?: string | null;
  authUid?: string | null;
  storedLastReadTs: number;
  prefs?: Partial<NotificationPrefs>;
  nowMs?: number;
}): {
  notifications: ProcessedNotification[];
  unreadCount: number;
  expiredDocsToDelete: ExpiredNotificationRef[];
} {
  const {
    teamDocs,
    personalDocs,
    currentUserId,
    authUid,
    storedLastReadTs,
    nowMs = Date.now(),
  } = params;

  const mergedPrefs: NotificationPrefs = {
    ...DEFAULT_NOTIFICATION_PREFS,
    ...(params.prefs || {}),
  };

  const cutoffTs = nowMs - SEVEN_DAYS_MS;
  const combined: RawNotificationDoc[] = [...teamDocs, ...personalDocs];

  let unreadCount = 0;
  const expiredDocsToDelete: ExpiredNotificationRef[] = [];
  const notifications: ProcessedNotification[] = [];

  for (const item of combined) {
    const data = item.data || {};

    // Defensive guard: never count, auto-delete, or display targeted notifications not meant for this user
    if (!isNotificationVisibleToUser(data, currentUserId, authUid)) {
      continue;
    }

    const createdDate = parseCreatedAt(data.createdAt, nowMs);
    const createdMs = createdDate.getTime();

    if (createdMs < cutoffTs) {
      // Do not auto-delete legacy targeted documents in the shared top-level collection
      // so one recipient does not wipe another recipient's legacy notification.
      const isLegacySharedTargeted =
        item.source === 'team' && Array.isArray(data.targetUserIds) && data.targetUserIds.length > 0;
      if (!isLegacySharedTargeted) {
        expiredDocsToDelete.push({
          id: item.id,
          source: item.source,
          ownerUserId: item.ownerUserId,
        });
      }
      continue;
    }

    if (createdMs > storedLastReadTs) {
      unreadCount++;
    }

    if (mergedPrefs.masterEnabled === false) {
      continue;
    }

    const notifType = data.notifType || 'newExpense';

    if (notifType === 'newExpense' && !mergedPrefs.newExpense) continue;
    if (notifType === 'editExpense' && !mergedPrefs.editExpense) continue;
    if (notifType === 'newMember' && !mergedPrefs.newMember) continue;
    if (notifType === 'walletUpdates' && !mergedPrefs.walletUpdates) continue;
    if (notifType === 'adjustments' && !mergedPrefs.adjustments) continue;
    if (notifType === 'transfers' && !mergedPrefs.transfers) continue;
    if (notifType === 'monthlyReports' && !mergedPrefs.monthlyReports) continue;
    if (notifType === 'moneyCircle' && !mergedPrefs.moneyCircle) continue;

    let timeLabel = '';
    if (data.createdAt) {
      const dateStr = createdDate.toLocaleDateString('en-US', { month: 'short', day: 'numeric' });
      const timeStr = createdDate.toLocaleTimeString('en-US', { hour: 'numeric', minute: '2-digit', hour12: true });
      timeLabel = `${dateStr}, ${timeStr}`;
    }

    let badgeText = 'EXPENSE';
    let badgeBg = '#E8F5E9';
    let badgeColor = '#2E7D32';
    let iconName = 'cart-outline';

    if (notifType === 'moneyCircle' || (data.title && data.title.includes('Money Circle'))) {
      badgeText = 'CIRCLE';
      badgeBg = '#E0F2F1';
      badgeColor = '#00796B';
      iconName = 'repeat-outline';
    } else if (notifType === 'walletUpdates' || (data.title && data.title.includes('Wallet'))) {
      badgeText = 'WALLET';
      badgeBg = '#E3F2FD';
      badgeColor = '#1976D2';
      iconName = 'wallet-outline';
    } else if (notifType === 'newMember' || (data.title && data.title.includes('Member'))) {
      badgeText = 'MEMBER';
      badgeBg = '#F3E5F5';
      badgeColor = '#7B1FA2';
      iconName = 'person-add-outline';
    } else if (notifType === 'transfers' || notifType === 'adjustments' || (data.title && data.title.includes('Transfer'))) {
      badgeText = 'TRANSFER';
      badgeBg = '#FFF3E0';
      badgeColor = '#E65100';
      iconName = 'swap-horizontal-outline';
    } else if (data.title === 'Expense Deleted') {
      badgeText = 'DELETED';
      badgeBg = '#FFEBEE';
      badgeColor = '#D32F2F';
      iconName = 'trash-outline';
    }

    notifications.push({
      id: item.id,
      source: item.source,
      ownerUserId: item.ownerUserId,
      title: data.title || 'Notification',
      desc: data.desc || '',
      time: timeLabel,
      timestampMs: createdMs,
      notifType,
      badgeText,
      badgeBg,
      badgeColor,
      icon: iconName,
      isNew: createdMs > storedLastReadTs,
    });
  }

  notifications.sort((a, b) => b.timestampMs - a.timestampMs);

  return {
    notifications,
    unreadCount,
    expiredDocsToDelete,
  };
}
