import { describe, it, expect, vi } from 'vitest';
import type { Firestore } from 'firebase-admin/firestore';
import {
  EXPO_PUSH_ENDPOINT,
  extractBaseUid,
  isNotificationAllowedForUser,
  handleNotificationCreated,
  handleSendTestPush,
  type FetchLike,
} from '../src/pushDispatcher';

interface MockDbState {
  teams: Record<string, Record<string, unknown>>;
  users: Record<string, Record<string, unknown>>;
  privatePushConfigs: Record<string, Record<string, unknown>>;
}

function createMockFirestore(state: MockDbState): Firestore {
  const db = {
    collection: (name: string) => {
      if (name === 'teams') {
        return {
          doc: (id: string) => ({
            get: async () => ({
              exists: id in state.teams,
              id,
              data: () => state.teams[id],
            }),
          }),
        };
      }

      if (name === 'users') {
        return {
          doc: (uid: string) => ({
            collection: (subName: string) => {
              if (subName !== 'private') {
                throw new Error(`Unexpected subcollection: ${subName}`);
              }
              return {
                doc: (docId: string) => ({
                  get: async () => {
                    const key = `${uid}/${docId}`;
                    return {
                      exists: key in state.privatePushConfigs,
                      id: docId,
                      data: () => state.privatePushConfigs[key],
                    };
                  },
                }),
              };
            },
          }),
          where: (field: string, op: string, value: unknown) => ({
            get: async () => {
              if (field === 'teamId' && op === '==') {
                const docs = Object.entries(state.users)
                  .filter(([, data]) => data.teamId === value)
                  .map(([id, data]) => ({ id, data: () => data }));
                return { empty: docs.length === 0, docs };
              }
              return { empty: true, docs: [] };
            },
          }),
        };
      }

      throw new Error(`Unexpected collection: ${name}`);
    },
  };

  return db as unknown as Firestore;
}

function createMockFetch(responseBody: unknown = { data: [{ status: 'ok' }] }) {
  return vi.fn<FetchLike>(async () => ({
    ok: true,
    status: 200,
    json: async () => responseBody,
    text: async () => JSON.stringify(responseBody),
  }));
}

describe('pushDispatcher helpers', () => {
  it('extractBaseUid normalizes compound and plain user IDs', () => {
    expect(extractBaseUid('uidAlice_TEAM123')).toBe('uidAlice');
    expect(extractBaseUid('uidAlice')).toBe('uidAlice');
    expect(extractBaseUid('')).toBe('');
  });

  it('isNotificationAllowedForUser enforces masterEnabled and per-type flags', () => {
    expect(isNotificationAllowedForUser(undefined, 'newExpense')).toBe(true);
    expect(isNotificationAllowedForUser({ masterEnabled: true, newExpense: true }, 'newExpense')).toBe(true);
    expect(isNotificationAllowedForUser({ masterEnabled: false, newExpense: true }, 'newExpense')).toBe(false);
    expect(isNotificationAllowedForUser({ masterEnabled: true, newExpense: false }, 'newExpense')).toBe(false);
    expect(isNotificationAllowedForUser({ masterEnabled: true, editExpense: false }, 'newExpense')).toBe(true);
  });
});

describe('handleNotificationCreated', () => {
  const baseState = (): MockDbState => ({
    teams: {
      TEAM1: {
        adminId: 'alice',
        memberIds: ['alice_TEAM1', 'bob_TEAM1', 'carol_TEAM1', 'dave_TEAM1'],
      },
      TEAM2: {
        adminId: 'eve',
        memberIds: ['eve_TEAM2'],
      },
    },
    users: {
      alice_TEAM1: { teamId: 'TEAM1', name: 'Alice' },
      bob_TEAM1: { teamId: 'TEAM1', name: 'Bob' },
      carol_TEAM1: { teamId: 'TEAM1', name: 'Carol' },
      dave_TEAM1: { teamId: 'TEAM1', name: 'Dave' },
      eve_TEAM2: { teamId: 'TEAM2', name: 'Eve' },
    },
    privatePushConfigs: {
      'alice/pushConfig': {
        pushToken: 'ExponentPushToken[alice-token]',
        notifSettings: { masterEnabled: true, newExpense: true },
      },
      'bob/pushConfig': {
        pushToken: 'ExponentPushToken[bob-token]',
        notifSettings: { masterEnabled: true, newExpense: true, moneyCircle: true },
      },
      'carol/pushConfig': {
        pushToken: 'ExponentPushToken[carol-token]',
        notifSettings: { masterEnabled: false, newExpense: true },
      },
      'dave/pushConfig': {
        pushToken: 'ExponentPushToken[dave-token]',
        notifSettings: { masterEnabled: true, newExpense: false, transfers: true },
      },
      'eve/pushConfig': {
        pushToken: 'ExponentPushToken[eve-token]',
        notifSettings: { masterEnabled: true, newExpense: true },
      },
    },
  });

  it('rejects dispatch when senderUid is not a member of teamId', async () => {
    const db = createMockFirestore(baseState());
    const mockFetch = createMockFetch();

    const result = await handleNotificationCreated(
      db,
      {
        teamId: 'TEAM1',
        senderUid: 'eve', // Eve belongs to TEAM2, not TEAM1
        title: 'Spoofed Expense',
        desc: 'Unauthorized notification',
        notifType: 'newExpense',
      },
      'secret-expo-token',
      mockFetch
    );

    expect(result.dispatched).toBe(false);
    expect(result.reason).toBe('sender_not_team_member');
    expect(mockFetch).not.toHaveBeenCalled();
  });

  it('dispatches to eligible teammates, excludes sender, enforces notifSettings, and sets Bearer auth header', async () => {
    const db = createMockFirestore(baseState());
    const mockFetch = createMockFetch();

    const result = await handleNotificationCreated(
      db,
      {
        teamId: 'TEAM1',
        senderUid: 'alice',
        title: 'New Expense',
        desc: 'Alice added Groceries (Rs. 500)',
        notifType: 'newExpense',
      },
      'my-expo-access-token',
      mockFetch
    );

    expect(result.dispatched).toBe(true);
    expect(result.recipientCount).toBe(1);
    expect(mockFetch).toHaveBeenCalledTimes(1);

    const [url, init] = mockFetch.mock.calls[0];
    expect(url).toBe(EXPO_PUSH_ENDPOINT);
    expect(init?.method).toBe('POST');
    expect(init?.headers?.Authorization).toBe('Bearer my-expo-access-token');

    const sentMessages = JSON.parse(init?.body || '[]');
    // Only Bob should receive:
    // - Alice is the sender (excluded)
    // - Carol has masterEnabled: false (excluded)
    // - Dave has newExpense: false (excluded)
    // - Eve is in TEAM2 (excluded)
    expect(sentMessages).toHaveLength(1);
    expect(sentMessages[0]).toMatchObject({
      to: 'ExponentPushToken[bob-token]',
      title: 'New Expense',
      body: 'Alice added Groceries (Rs. 500)',
      data: { teamId: 'TEAM1', notifType: 'newExpense' },
    });
  });

  it('delivers to recipients whose specific notifType is enabled', async () => {
    const db = createMockFirestore(baseState());
    const mockFetch = createMockFetch();

    const result = await handleNotificationCreated(
      db,
      {
        teamId: 'TEAM1',
        senderUid: 'alice',
        title: 'Transfer Received',
        desc: 'Alice transferred Rs. 1000',
        notifType: 'transfers',
      },
      'my-expo-access-token',
      mockFetch
    );

    expect(result.dispatched).toBe(true);
    expect(result.recipientCount).toBe(2);

    const sentMessages = JSON.parse(mockFetch.mock.calls[0][1]?.body || '[]');
    const recipientTokens = sentMessages.map((m: { to: string }) => m.to).sort();
    expect(recipientTokens).toEqual([
      'ExponentPushToken[bob-token]',
      'ExponentPushToken[dave-token]',
    ]);
  });

  it('restricts targeted notifications to members of the same team and excludes sender', async () => {
    const db = createMockFirestore(baseState());
    const mockFetch = createMockFetch();

    const result = await handleNotificationCreated(
      db,
      {
        teamId: 'TEAM1',
        senderUid: 'alice',
        title: 'Money Circle Update',
        desc: 'Loan recorded',
        notifType: 'moneyCircle',
        targetUserIds: ['alice_TEAM1', 'bob_TEAM1', 'eve_TEAM2'],
      },
      'my-expo-access-token',
      mockFetch
    );

    expect(result.dispatched).toBe(true);
    expect(result.recipientCount).toBe(1);

    const sentMessages = JSON.parse(mockFetch.mock.calls[0][1]?.body || '[]');
    expect(sentMessages).toHaveLength(1);
    expect(sentMessages[0].to).toBe('ExponentPushToken[bob-token]');
  });

  it('throws when EXPO_ACCESS_TOKEN is missing', async () => {
    const db = createMockFirestore(baseState());
    const mockFetch = createMockFetch();

    await expect(
      handleNotificationCreated(
        db,
        {
          teamId: 'TEAM1',
          senderUid: 'alice',
          title: 'New Expense',
          desc: 'Test',
          notifType: 'newExpense',
        },
        '',
        mockFetch
      )
    ).rejects.toThrow('EXPO_ACCESS_TOKEN is not configured.');

    expect(mockFetch).not.toHaveBeenCalled();
  });
});

describe('handleSendTestPush', () => {
  it('sends test push only to request.auth.uid with Bearer authorization header', async () => {
    const db = createMockFirestore({
      teams: {},
      users: {},
      privatePushConfigs: {
        'alice/pushConfig': { pushToken: 'ExponentPushToken[alice-token]' },
        'bob/pushConfig': { pushToken: 'ExponentPushToken[bob-token]' },
      },
    });
    const mockFetch = createMockFetch({ data: [{ status: 'ok', id: 'ticket-1' }] });

    const res = await handleSendTestPush(db, 'alice', 'expo-secret-123', mockFetch);

    expect(res.success).toBe(true);
    expect(mockFetch).toHaveBeenCalledTimes(1);
    const [url, init] = mockFetch.mock.calls[0];
    expect(url).toBe(EXPO_PUSH_ENDPOINT);
    expect(init?.headers?.Authorization).toBe('Bearer expo-secret-123');

    const sentMessages = JSON.parse(init?.body || '[]');
    expect(sentMessages).toHaveLength(1);
    expect(sentMessages[0]).toMatchObject({
      to: 'ExponentPushToken[alice-token]',
      title: 'Test Notification',
      data: { test: true },
    });
  });

  it('returns failure if caller has no registered pushConfig token', async () => {
    const db = createMockFirestore({
      teams: {},
      users: {},
      privatePushConfigs: {},
    });
    const mockFetch = createMockFetch();

    const res = await handleSendTestPush(db, 'alice', 'expo-secret-123', mockFetch);

    expect(res.success).toBe(false);
    expect(mockFetch).not.toHaveBeenCalled();
  });
});
