import {
  collection,
  doc,
  setDoc,
  deleteDoc,
  query,
  orderBy,
  limit,
  startAfter,
  getDocs,
  onSnapshot,
  Timestamp,
  QueryDocumentSnapshot,
  DocumentData,
} from 'firebase/firestore';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { db, auth } from './firebase';
import { ChatMessage } from '../models/types';
import { cacheRepo, getTeamScope } from '../offline/cacheRepo';
import { notificationService } from './notificationService';

const appStorage = (AsyncStorage as any)?.default || AsyncStorage;

export const CHAT_PAGE_SIZE = 40;
export const MAX_MESSAGE_LENGTH = 1000;

function mapDocToMessage(teamId: string, d: QueryDocumentSnapshot<DocumentData>): ChatMessage {
  const data = d.data();
  let createdAtMs = Date.now();
  if (typeof data.createdAt === 'number') {
    createdAtMs = data.createdAt;
  } else if (data.createdAt && typeof data.createdAt.toMillis === 'function') {
    createdAtMs = data.createdAt.toMillis();
  } else if (data.createdAt && typeof data.createdAt.toDate === 'function') {
    createdAtMs = data.createdAt.toDate().getTime();
  }

  return {
    id: d.id,
    teamId,
    senderId: data.senderId || '',
    senderName: data.senderName || 'Member',
    senderAvatarColor: data.senderAvatarColor || undefined,
    senderPhotoUrl: data.senderPhotoUrl || undefined,
    text: data.text || '',
    createdAt: createdAtMs,
  };
}

export const chatService = {
  /**
   * Loads cached messages for a group from SQLite for instant initial render.
   */
  loadCachedMessages: async (uid: string, teamId: string): Promise<ChatMessage[]> => {
    if (!uid || !teamId) return [];
    try {
      const scope = getTeamScope(uid, teamId);
      const cached = await cacheRepo.loadSnapshot<ChatMessage[]>(scope, 'chat_messages');
      return Array.isArray(cached) ? cached : [];
    } catch {
      return [];
    }
  },

  /**
   * Saves the latest page of messages to SQLite cache.
   */
  saveCachedMessages: async (uid: string, teamId: string, messages: ChatMessage[]): Promise<void> => {
    if (!uid || !teamId) return;
    try {
      const scope = getTeamScope(uid, teamId);
      // Persist only the newest CHAT_PAGE_SIZE messages to keep local cache compact
      await cacheRepo.saveSnapshot(scope, 'chat_messages', messages.slice(0, CHAT_PAGE_SIZE), 0);
    } catch {
      // Ignore cache write errors
    }
  },

  /**
   * Subscribes to the latest CHAT_PAGE_SIZE messages in teams/{teamId}/messages (newest first).
   */
  subscribeToMessages: (
    teamId: string,
    onData: (messages: ChatMessage[], lastDoc: QueryDocumentSnapshot<DocumentData> | null) => void,
    onError?: (err: any) => void
  ): (() => void) => {
    if (!teamId) {
      onData([], null);
      return () => {};
    }

    const q = query(
      collection(db, 'teams', teamId, 'messages'),
      orderBy('createdAt', 'desc'),
      limit(CHAT_PAGE_SIZE)
    );

    return onSnapshot(
      q,
      (snap) => {
        const msgs = snap.docs.map((d) => mapDocToMessage(teamId, d));
        const lastDoc = snap.docs.length > 0 ? snap.docs[snap.docs.length - 1] : null;
        onData(msgs, lastDoc);
      },
      (err) => {
        if (onError) onError(err);
      }
    );
  },

  /**
   * Lightweight listener for the single latest message (used for unread badge on Dashboard).
   */
  subscribeLatestMessage: (
    teamId: string,
    onLatest: (latest: ChatMessage | null) => void
  ): (() => void) => {
    if (!teamId) {
      onLatest(null);
      return () => {};
    }

    const q = query(
      collection(db, 'teams', teamId, 'messages'),
      orderBy('createdAt', 'desc'),
      limit(1)
    );

    return onSnapshot(
      q,
      (snap) => {
        if (snap.empty) {
          onLatest(null);
        } else {
          onLatest(mapDocToMessage(teamId, snap.docs[0]));
        }
      },
      () => {
        // Silently ignore badge listener errors when offline
      }
    );
  },

  /**
   * Loads the next older page of messages using cursor pagination.
   */
  loadOlderMessages: async (
    teamId: string,
    lastDoc: QueryDocumentSnapshot<DocumentData>
  ): Promise<{ messages: ChatMessage[]; lastDoc: QueryDocumentSnapshot<DocumentData> | null; hasMore: boolean }> => {
    if (!teamId || !lastDoc) {
      return { messages: [], lastDoc: null, hasMore: false };
    }

    const q = query(
      collection(db, 'teams', teamId, 'messages'),
      orderBy('createdAt', 'desc'),
      startAfter(lastDoc),
      limit(CHAT_PAGE_SIZE)
    );

    const snap = await getDocs(q);
    const messages = snap.docs.map((d) => mapDocToMessage(teamId, d));
    const nextLastDoc = snap.docs.length > 0 ? snap.docs[snap.docs.length - 1] : null;
    return {
      messages,
      lastDoc: nextLastDoc,
      hasMore: snap.docs.length === CHAT_PAGE_SIZE,
    };
  },

  /**
   * Sends a text message to teams/{teamId}/messages and triggers a remote push notification.
   */
  sendMessage: async (params: {
    teamId: string;
    teamName?: string;
    senderName: string;
    senderAvatarColor?: string;
    senderPhotoUrl?: string;
    text: string;
    messageId?: string;
  }): Promise<ChatMessage> => {
    const trimmed = params.text.trim();
    if (!trimmed) {
      throw new Error('Message cannot be empty.');
    }
    if (trimmed.length > MAX_MESSAGE_LENGTH) {
      throw new Error(`Message exceeds ${MAX_MESSAGE_LENGTH} characters.`);
    }

    const authUid = auth.currentUser?.uid;
    if (!authUid) {
      throw new Error('You must be signed in to send messages.');
    }

    const msgRef = params.messageId
      ? doc(db, 'teams', params.teamId, 'messages', params.messageId)
      : doc(collection(db, 'teams', params.teamId, 'messages'));

    const nowMs = Date.now();
    const payload: Record<string, any> = {
      teamId: params.teamId,
      senderId: authUid,
      senderName: params.senderName || 'Member',
      text: trimmed,
      createdAt: Timestamp.fromMillis(nowMs),
    };
    if (params.senderAvatarColor) payload.senderAvatarColor = params.senderAvatarColor;
    if (params.senderPhotoUrl) payload.senderPhotoUrl = params.senderPhotoUrl;

    await setDoc(msgRef, payload);

    // Fire-and-forget push notification to other group members
    const pushTitle = params.teamName ? `${params.teamName}` : 'Group Chat';
    const preview = trimmed.length > 100 ? `${trimmed.slice(0, 97)}...` : trimmed;
    notificationService
      .sendRemotePush(params.teamId, pushTitle, `${params.senderName || 'Member'}: ${preview}`, 'groupChat')
      .catch(() => {});

    return {
      id: msgRef.id,
      teamId: params.teamId,
      senderId: authUid,
      senderName: params.senderName || 'Member',
      senderAvatarColor: params.senderAvatarColor,
      senderPhotoUrl: params.senderPhotoUrl,
      text: trimmed,
      createdAt: nowMs,
    };
  },

  /**
   * Deletes a message (enforced by Firestore rules: sender or group admin only).
   */
  deleteMessage: async (teamId: string, messageId: string): Promise<void> => {
    if (!teamId || !messageId) return;
    await deleteDoc(doc(db, 'teams', teamId, 'messages', messageId));
  },

  /**
   * Unread timestamp helpers stored locally in AsyncStorage (zero Firestore writes).
   */
  getLastReadTs: async (teamId: string): Promise<number> => {
    if (!teamId) return 0;
    try {
      const val = await appStorage.getItem(`@last_read_chat_ts_${teamId}`);
      return val ? Number(val) : 0;
    } catch {
      return 0;
    }
  },

  markChatRead: async (teamId: string, ts: number = Date.now()): Promise<void> => {
    if (!teamId) return;
    try {
      await appStorage.setItem(`@last_read_chat_ts_${teamId}`, String(ts));
    } catch {
      // Ignore storage errors
    }
  },
};
