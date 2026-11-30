import { describe, it, expect, vi, beforeEach } from 'vitest';

const mockSetDoc = vi.fn().mockResolvedValue(undefined);
const mockDeleteDoc = vi.fn().mockResolvedValue(undefined);
const mockGetDocs = vi.fn().mockResolvedValue({ docs: [], empty: true });
const mockOnSnapshot = vi.fn((..._args: any[]) => vi.fn());
const mockSendRemotePush = vi.fn().mockResolvedValue(undefined);
const mockStorage: Record<string, string> = {};

vi.mock('firebase/firestore', () => ({
  collection: vi.fn((_db, ...segments) => ({ path: segments.join('/') })),
  doc: vi.fn((...args: any[]) => {
    if (args.length === 1) return { id: 'auto_msg_1', path: `${args[0].path}/auto_msg_1` };
    const [, ...segments] = args;
    return { id: segments[segments.length - 1], path: segments.join('/') };
  }),
  setDoc: (...args: any[]) => mockSetDoc(...args),
  deleteDoc: (...args: any[]) => mockDeleteDoc(...args),
  getDocs: (...args: any[]) => mockGetDocs(...args),
  query: vi.fn((...args) => args),
  orderBy: vi.fn((...args) => args),
  limit: vi.fn((...args) => args),
  startAfter: vi.fn((...args) => args),
  onSnapshot: (...args: any[]) => mockOnSnapshot(...args),
  Timestamp: {
    fromMillis: (ms: number) => ({ toMillis: () => ms }),
  },
}));

vi.mock('./firebase', () => ({
  db: {},
  auth: { currentUser: { uid: 'user_abc' } },
}));

vi.mock('@react-native-async-storage/async-storage', () => ({
  default: {
    getItem: vi.fn(async (k: string) => mockStorage[k] ?? null),
    setItem: vi.fn(async (k: string, v: string) => {
      mockStorage[k] = v;
    }),
  },
}));

vi.mock('./notificationService', () => ({
  notificationService: {
    sendRemotePush: (...args: any[]) => mockSendRemotePush(...args),
  },
}));

vi.mock('../offline/cacheRepo', () => ({
  cacheRepo: {
    loadSnapshot: vi.fn().mockResolvedValue(null),
    saveSnapshot: vi.fn().mockResolvedValue(undefined),
  },
  getTeamScope: (uid: string, teamId: string) => `${uid}:${teamId}`,
}));

import { chatService, MAX_MESSAGE_LENGTH } from './chatService';

describe('chatService', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    Object.keys(mockStorage).forEach((k) => delete mockStorage[k]);
  });

  it('rejects empty or whitespace-only messages', async () => {
    await expect(
      chatService.sendMessage({
        teamId: 'team_1',
        senderName: 'Ali',
        text: '   ',
      })
    ).rejects.toThrow('Message cannot be empty.');
    expect(mockSetDoc).not.toHaveBeenCalled();
  });

  it('rejects messages exceeding MAX_MESSAGE_LENGTH', async () => {
    await expect(
      chatService.sendMessage({
        teamId: 'team_1',
        senderName: 'Ali',
        text: 'a'.repeat(MAX_MESSAGE_LENGTH + 1),
      })
    ).rejects.toThrow(`Message exceeds ${MAX_MESSAGE_LENGTH} characters.`);
    expect(mockSetDoc).not.toHaveBeenCalled();
  });

  it('writes trimmed message to Firestore and triggers groupChat remote push', async () => {
    const result = await chatService.sendMessage({
      teamId: 'team_1',
      teamName: 'Roommates',
      senderName: 'Ali',
      text: '  Bought groceries for dinner  ',
      messageId: 'msg_123',
    });

    expect(result.id).toBe('msg_123');
    expect(result.senderId).toBe('user_abc');
    expect(result.text).toBe('Bought groceries for dinner');
    expect(mockSetDoc).toHaveBeenCalledTimes(1);
    expect(mockSendRemotePush).toHaveBeenCalledWith(
      'team_1',
      'Roommates',
      'Ali: Bought groceries for dinner',
      'groupChat'
    );
  });

  it('deletes a message by teamId and messageId', async () => {
    await chatService.deleteMessage('team_1', 'msg_123');
    expect(mockDeleteDoc).toHaveBeenCalledTimes(1);
  });

  it('persists and reads local last-read chat timestamp per group', async () => {
    expect(await chatService.getLastReadTs('team_1')).toBe(0);
    await chatService.markChatRead('team_1', 1700000000000);
    expect(await chatService.getLastReadTs('team_1')).toBe(1700000000000);
  });
});
