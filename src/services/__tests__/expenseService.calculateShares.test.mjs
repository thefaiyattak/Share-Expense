import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { registerHooks } from 'node:module';

const STUB_SOURCES = {
  'stub:firebase/firestore': `
    export const collection = () => ({});
    export const addDoc = async () => ({});
    export const setDoc = async () => ({});
    export const doc = () => ({});
    export const updateDoc = async () => ({});
    export const deleteDoc = async () => ({});
    export const query = () => ({});
    export const where = () => ({});
    export const orderBy = () => ({});
    export const limit = () => ({});
    export const startAfter = () => ({});
    export const onSnapshot = () => () => {};
    export const getDocs = async () => ({ docs: [] });
    export const writeBatch = () => ({ set: () => {}, update: () => {}, delete: () => {}, commit: async () => {} });
    export const Timestamp = { fromDate: (d) => d };
  `,
  'stub:firebase': `
    export const db = {};
    export const auth = {};
    export const storage = {};
  `,
  'stub:notificationService': `
    export const notificationService = {};
    export const NOTIFICATION_TTL_MS = 86400000;
  `,
};

registerHooks({
  resolve(specifier, context, nextResolve) {
    if (specifier === 'firebase/firestore') {
      return { url: 'stub:firebase/firestore', shortCircuit: true };
    }
    if (specifier === './firebase') {
      return { url: 'stub:firebase', shortCircuit: true };
    }
    if (specifier === './notificationService') {
      return { url: 'stub:notificationService', shortCircuit: true };
    }
    if (specifier.startsWith('.') && !/\.[a-z]+$/i.test(specifier)) {
      return nextResolve(`${specifier}.ts`, context);
    }
    return nextResolve(specifier, context);
  },
  load(url, context, nextLoad) {
    if (url in STUB_SOURCES) {
      return { format: 'module', source: STUB_SOURCES[url], shortCircuit: true };
    }
    return nextLoad(url, context);
  },
});

const { expenseService } = await import('../expenseService.ts');

/**
 * Reference implementation of the prior O(E * A) calculateShares algorithm
 * used to verify exact numerical parity.
 */
function referenceCalculateShares(params) {
  const shares = {};
  params.allIds.forEach((id) => {
    shares[id] = 0;
  });

  params.expenses.forEach((exp) => {
    const price = (Number(exp.price) || 0) * (Number(exp.quantity) || 1);
    let payers = [];

    const expDateStr = exp.date.toISOString().substring(0, 10);
    const dayAttendance = params.attendance.filter((a) => {
      try {
        const aDateStr = a.date.toISOString().substring(0, 10);
        return aDateStr === expDateStr;
      } catch {
        return false;
      }
    });

    if (exp.splitUserIds && Array.isArray(exp.splitUserIds) && exp.splitUserIds.length > 0) {
      payers = exp.splitUserIds.filter((id) => params.allIds.includes(id));
    } else if (exp.category === 'utility') {
      payers = params.allIds;
    } else if (exp.category === 'breakfast') {
      payers = dayAttendance.filter((a) => a.attendedBreakfast).map((a) => a.userId);
    } else if (exp.category === 'lunch') {
      payers = dayAttendance.filter((a) => a.attendedLunch).map((a) => a.userId);
    } else if (exp.category === 'dinner') {
      payers = dayAttendance.filter((a) => a.attendedDinner).map((a) => a.userId);
    } else {
      payers = dayAttendance.filter((a) => a.isPresent).map((a) => a.userId);
    }

    if (payers.length === 0) {
      shares[exp.userId] = (shares[exp.userId] || 0) + price;
    } else {
      const per = price / payers.length;
      payers.forEach((uid) => {
        shares[uid] = (shares[uid] || 0) + per;
      });
    }
  });

  return shares;
}

function makeExpense(overrides = {}) {
  return {
    id: 'exp-1',
    userId: 'u1',
    userName: 'User 1',
    itemName: 'Item',
    quantity: '1',
    price: 100,
    category: 'none',
    date: new Date('2026-03-10T12:00:00.000Z'),
    teamId: 'team-1',
    isEdited: false,
    createdAt: new Date('2026-03-10T12:00:00.000Z'),
    ...overrides,
  };
}

function makeAttendance(overrides = {}) {
  return {
    id: 'att-1',
    userId: 'u1',
    teamId: 'team-1',
    date: new Date('2026-03-10T08:00:00.000Z'),
    isPresent: true,
    attendedBreakfast: false,
    attendedLunch: false,
    attendedDinner: false,
    ...overrides,
  };
}

function mulberry32(seed) {
  let a = seed >>> 0;
  return function () {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

describe('expenseService.calculateShares', () => {
  it('initializes all member IDs to 0 when there are no expenses', () => {
    const shares = expenseService.calculateShares({
      expenses: [],
      attendance: [],
      allIds: ['u1', 'u2', 'u3'],
    });
    assert.deepEqual(shares, { u1: 0, u2: 0, u3: 0 });
  });

  it('handles custom splitUserIds, filters unknown IDs, preserves duplicates, and short-circuits date formatting', () => {
    let toIsoCalls = 0;
    const trackedDate = {
      toISOString() {
        toIsoCalls += 1;
        return '2026-03-10T12:00:00.000Z';
      },
    };

    const shares = expenseService.calculateShares({
      expenses: [
        // Custom split with unknown member filtered out
        makeExpense({
          id: 'e1',
          userId: 'u1',
          price: 90,
          category: 'breakfast',
          date: trackedDate,
          splitUserIds: ['u1', 'u2', 'unknown'],
        }),
        // Custom split with duplicate member ID preserves weighting
        makeExpense({
          id: 'e2',
          userId: 'u3',
          price: 60,
          category: 'utility',
          date: trackedDate,
          splitUserIds: ['u2', 'u2', 'u3'],
        }),
        // Custom split with only unknown IDs falls back to purchaser
        makeExpense({
          id: 'e3',
          userId: 'u3',
          price: 25,
          date: trackedDate,
          splitUserIds: ['ghost-1', 'ghost-2'],
        }),
      ],
      attendance: [],
      allIds: ['u1', 'u2', 'u3'],
    });

    assert.equal(toIsoCalls, 0);
    assert.deepEqual(shares, {
      u1: 45,
      u2: 45 + 40,
      u3: 20 + 25,
    });
  });

  it('splits utility expenses equally across allIds without formatting expense date', () => {
    let toIsoCalls = 0;
    const trackedDate = {
      toISOString() {
        toIsoCalls += 1;
        return '2026-03-10T12:00:00.000Z';
      },
    };

    const shares = expenseService.calculateShares({
      expenses: [
        makeExpense({
          userId: 'u1',
          price: 120,
          quantity: '2',
          category: 'utility',
          date: trackedDate,
        }),
      ],
      attendance: [],
      allIds: ['u1', 'u2', 'u3', 'u4'],
    });

    assert.equal(toIsoCalls, 0);
    assert.deepEqual(shares, { u1: 60, u2: 60, u3: 60, u4: 60 });
  });

  it('splits breakfast, lunch, dinner, and uncategorized expenses by date-matched attendance', () => {
    const day1 = new Date('2026-03-10T09:00:00.000Z');
    const day2 = new Date('2026-03-11T09:00:00.000Z');

    const attendance = [
      makeAttendance({
        id: 'a1',
        userId: 'u1',
        date: day1,
        isPresent: true,
        attendedBreakfast: true,
        attendedLunch: false,
        attendedDinner: true,
      }),
      makeAttendance({
        id: 'a2',
        userId: 'u2',
        date: day1,
        isPresent: true,
        attendedBreakfast: true,
        attendedLunch: true,
        attendedDinner: false,
      }),
      makeAttendance({
        id: 'a3',
        userId: 'u3',
        date: day1,
        isPresent: false,
        attendedBreakfast: false,
        attendedLunch: true,
        attendedDinner: true,
      }),
      // Different date should not leak into day1
      makeAttendance({
        id: 'a4',
        userId: 'u3',
        date: day2,
        isPresent: true,
        attendedBreakfast: true,
        attendedLunch: true,
        attendedDinner: true,
      }),
    ];

    const expenses = [
      makeExpense({ id: 'b', userId: 'u3', price: 40, category: 'breakfast', date: day1 }),
      makeExpense({ id: 'l', userId: 'u1', price: 60, category: 'lunch', date: day1 }),
      makeExpense({ id: 'd', userId: 'u2', price: 80, category: 'dinner', date: day1 }),
      makeExpense({ id: 'n', userId: 'u3', price: 50, category: 'none', date: day1 }),
    ];

    const shares = expenseService.calculateShares({
      expenses,
      attendance,
      allIds: ['u1', 'u2', 'u3'],
    });

    assert.deepEqual(shares, {
      u1: 20 + 0 + 40 + 25,
      u2: 20 + 30 + 0 + 25,
      u3: 0 + 30 + 40 + 0,
    });
  });

  it('falls back to purchaser when attendance is empty or date has no matching attendees', () => {
    const shares = expenseService.calculateShares({
      expenses: [
        makeExpense({
          id: 'e1',
          userId: 'u1',
          price: 55,
          category: 'breakfast',
          date: new Date('2026-03-10T10:00:00.000Z'),
        }),
        makeExpense({
          id: 'e2',
          userId: 'u2',
          price: 35,
          category: 'none',
          date: new Date('2026-03-12T10:00:00.000Z'),
        }),
      ],
      attendance: [
        makeAttendance({
          id: 'a1',
          userId: 'u3',
          date: new Date('2026-03-10T08:00:00.000Z'),
          isPresent: true,
          attendedBreakfast: false,
        }),
      ],
      allIds: ['u1', 'u2', 'u3'],
    });

    assert.deepEqual(shares, { u1: 55, u2: 35, u3: 0 });
  });

  it('preserves duplicate attendance record weighting and skips invalid attendance dates safely', () => {
    const day = new Date('2026-03-15T12:00:00.000Z');
    const attendance = [
      makeAttendance({ id: 'dup-1', userId: 'u1', date: day, attendedLunch: true }),
      makeAttendance({ id: 'dup-2', userId: 'u1', date: day, attendedLunch: true }),
      makeAttendance({ id: 'ok-2', userId: 'u2', date: day, attendedLunch: true }),
      makeAttendance({ id: 'bad-1', userId: 'u3', date: new Date('invalid'), attendedLunch: true }),
      makeAttendance({ id: 'bad-2', userId: 'u3', date: null, attendedLunch: true }),
      makeAttendance({ id: 'bad-3', userId: 'u3', date: undefined, attendedLunch: true }),
    ];

    const shares = expenseService.calculateShares({
      expenses: [
        makeExpense({ id: 'e1', userId: 'u3', price: 90, category: 'lunch', date: day }),
      ],
      attendance,
      allIds: ['u1', 'u2', 'u3'],
    });

    // u1 appears twice, u2 appears once -> 90 / 3 = 30 per record -> u1 gets 60, u2 gets 30
    assert.deepEqual(shares, { u1: 60, u2: 30, u3: 0 });
  });

  it('matches the prior O(E * A) implementation with exact numerical parity on a mixed dataset', () => {
    const rng = mulberry32(42);
    const allIds = Array.from({ length: 10 }, (_, i) => `user_${i}`);
    const categories = ['breakfast', 'lunch', 'dinner', 'utility', 'none'];
    const baseTime = Date.UTC(2026, 2, 1);

    const attendance = Array.from({ length: 300 }, (_, i) => {
      const dayOffset = Math.floor(rng() * 30);
      const isMalformed = i % 37 === 0;
      return {
        id: `att_${i}`,
        userId: allIds[Math.floor(rng() * allIds.length)],
        teamId: 'team_1',
        date: isMalformed
          ? (i % 74 === 0 ? new Date('invalid') : null)
          : new Date(baseTime + dayOffset * 86400000 + Math.floor(rng() * 86400000)),
        isPresent: rng() > 0.2,
        attendedBreakfast: rng() > 0.4,
        attendedLunch: rng() > 0.3,
        attendedDinner: rng() > 0.35,
      };
    });

    const expenses = Array.from({ length: 1000 }, (_, i) => {
      const dayOffset = Math.floor(rng() * 32); // includes 2 days with no attendance
      const useCustomSplit = rng() < 0.25;
      let splitUserIds;
      if (useCustomSplit) {
        const count = 1 + Math.floor(rng() * 5);
        splitUserIds = Array.from({ length: count }, () =>
          rng() < 0.1 ? 'non_member' : allIds[Math.floor(rng() * allIds.length)]
        );
      }
      return {
        id: `exp_${i}`,
        userId: allIds[Math.floor(rng() * allIds.length)],
        userName: 'Member',
        itemName: `Item ${i}`,
        quantity: rng() < 0.1 ? '' : String(1 + Math.floor(rng() * 4)),
        price: Math.round(rng() * 5000) / 100,
        category: categories[Math.floor(rng() * categories.length)],
        date: new Date(baseTime + dayOffset * 86400000 + Math.floor(rng() * 86400000)),
        teamId: 'team_1',
        splitUserIds,
        isEdited: false,
        createdAt: new Date(baseTime),
      };
    });

    const expected = referenceCalculateShares({ expenses, attendance, allIds });
    const actual = expenseService.calculateShares({ expenses, attendance, allIds });

    assert.deepEqual(Object.keys(actual).sort(), Object.keys(expected).sort());
    for (const key of Object.keys(expected)) {
      assert.equal(actual[key], expected[key], `Exact numerical parity mismatch for ${key}`);
    }
  });
});
