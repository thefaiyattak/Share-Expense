/// <reference types="node" />
import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import type { Expense } from '../../models/types';
import {
  buildDailyChartBuckets,
  computeCategoryTotals,
  computeChartSeries,
  createPolylinePath,
  filterExpenses,
  parseDate,
  toDayKey,
} from './statisticsAggregation';

function makeExpense(overrides: Omit<Partial<Expense>, 'date'> & { date?: any }): Expense {
  return {
    id: overrides.id ?? 'exp-1',
    userId: overrides.userId ?? 'u1',
    userName: overrides.userName ?? 'Alice',
    itemName: overrides.itemName ?? 'Coffee',
    quantity: overrides.quantity ?? '1',
    price: overrides.price ?? 100,
    category: overrides.category ?? 'breakfast',
    date: overrides.date !== undefined ? overrides.date : new Date(2026, 11, 28, 10, 0, 0),
    teamId: overrides.teamId ?? 'team-1',
    isEdited: overrides.isEdited ?? false,
    createdAt: overrides.createdAt ?? new Date(2026, 11, 28, 10, 0, 0),
  };
}

const DEFAULT_COLORS: Record<string, string> = {
  breakfast: '#F59E0B',
  lunch: '#10B981',
  dinner: '#6366F1',
  utility: '#EF4444',
};

describe('parseDate and toDayKey', () => {
  it('returns epoch 0 for missing or invalid dates', () => {
    assert.equal(parseDate(null).getTime(), 0);
    assert.equal(parseDate(undefined).getTime(), 0);
    assert.equal(parseDate('').getTime(), 0);
    assert.equal(parseDate('not-a-date').getTime(), 0);
    assert.equal(parseDate(new Date('invalid')).getTime(), 0);
  });

  it('parses Date, Firestore-like toDate(), and seconds objects', () => {
    const d = new Date(2026, 11, 28, 9, 30, 0);
    assert.equal(parseDate(d).getTime(), d.getTime());
    assert.equal(parseDate({ toDate: () => d }).getTime(), d.getTime());
    assert.equal(parseDate({ seconds: Math.floor(d.getTime() / 1000) }).getFullYear(), 2026);
    assert.equal(toDayKey(d), 20261228);
  });
});

describe('statistics aggregation across filter modes', () => {
  const now = new Date(2026, 11, 28, 14, 0, 0); // Dec 28, 2026
  const joinMonthStart = new Date(2026, 0, 1, 0, 0, 0);

  const sampleExpenses: Expense[] = [
    // Today (Dec 28)
    makeExpense({ id: 'e1', category: 'breakfast', price: 200, quantity: '2', date: new Date(2026, 11, 28, 8, 0, 0) }),
    makeExpense({ id: 'e2', category: 'lunch', price: 350, quantity: '1', date: new Date(2026, 11, 28, 12, 0, 0) }),
    // 3 days ago (Dec 25)
    makeExpense({ id: 'e3', category: 'dinner', price: 500, quantity: '1', date: new Date(2026, 11, 25, 20, 0, 0) }),
    // 10 days ago (Dec 18, same month, outside 7-day weekly window)
    makeExpense({ id: 'e4', category: 'utility', price: 1200, quantity: '1', date: new Date(2026, 11, 18, 10, 0, 0) }),
    // Previous month (Nov 15)
    makeExpense({ id: 'e5', category: 'lunch', price: 800, quantity: '1', date: new Date(2026, 10, 15, 13, 0, 0) }),
    // Future date (Dec 30) - should be excluded
    makeExpense({ id: 'e6', category: 'dinner', price: 999, quantity: '1', date: new Date(2026, 11, 30, 10, 0, 0) }),
  ];

  it('Daily filter keeps only today expenses and builds a 7-day chart window', () => {
    const filtered = filterExpenses(sampleExpenses, 'Daily', '', '', joinMonthStart, now);
    assert.deepEqual(
      filtered.map((e) => e.id),
      ['e1', 'e2']
    );

    const { categoryTotals, totalSpent } = computeCategoryTotals(filtered);
    assert.equal(categoryTotals.breakfast, 400);
    assert.equal(categoryTotals.lunch, 350);
    assert.equal(categoryTotals.dinner, 0);
    assert.equal(categoryTotals.utility, 0);
    assert.equal(totalSpent, 750);

    const buckets = buildDailyChartBuckets(filtered, 'Daily', '', '', now);
    assert.equal(buckets.length, 7);
    const todayBucket = buckets[buckets.length - 1];
    assert.equal(todayBucket.dayNum, 28);
    assert.equal(todayBucket.dayTotal, 750);
    assert.equal(todayBucket.totals.breakfast, 400);
    assert.equal(todayBucket.totals.lunch, 350);
    assert.equal(todayBucket.items.length, 2);
  });

  it('Weekly filter keeps expenses from the past 7 days and aggregates buckets', () => {
    const filtered = filterExpenses(sampleExpenses, 'Weekly', '', '', joinMonthStart, now);
    assert.deepEqual(
      filtered.map((e) => e.id),
      ['e1', 'e2', 'e3']
    );

    const { totalSpent } = computeCategoryTotals(filtered);
    assert.equal(totalSpent, 1250);

    const buckets = buildDailyChartBuckets(filtered, 'Weekly', '', '', now);
    assert.equal(buckets.length, 7);
    const dec25 = buckets.find((b) => b.dayNum === 25);
    const dec28 = buckets.find((b) => b.dayNum === 28);
    assert.ok(dec25);
    assert.ok(dec28);
    assert.equal(dec25!.dayTotal, 500);
    assert.equal(dec25!.totals.dinner, 500);
    assert.equal(dec28!.dayTotal, 750);
  });

  it('Monthly filter builds 1..now.getDate() buckets with accurate totals and items', () => {
    const filtered = filterExpenses(sampleExpenses, 'Monthly', '', '', joinMonthStart, now);
    assert.deepEqual(
      filtered.map((e) => e.id),
      ['e1', 'e2', 'e3', 'e4']
    );

    const buckets = buildDailyChartBuckets(filtered, 'Monthly', '', '', now);
    assert.equal(buckets.length, 28);
    assert.equal(buckets[17].dayNum, 18);
    assert.equal(buckets[17].dayTotal, 1200);
    assert.equal(buckets[17].totals.utility, 1200);
    assert.equal(buckets[17].items.length, 1);

    assert.equal(buckets[24].dayNum, 25);
    assert.equal(buckets[24].dayTotal, 500);

    assert.equal(buckets[27].dayNum, 28);
    assert.equal(buckets[27].dayTotal, 750);
    assert.equal(buckets[27].items.length, 2);
  });

  it('Custom filter builds inclusive range buckets across month boundaries', () => {
    const start = new Date(2026, 10, 14).toISOString();
    const end = new Date(2026, 10, 16).toISOString();
    const filtered = filterExpenses(sampleExpenses, 'Custom', start, end, joinMonthStart, now);
    assert.deepEqual(
      filtered.map((e) => e.id),
      ['e5']
    );

    const buckets = buildDailyChartBuckets(filtered, 'Custom', start, end, now);
    assert.equal(buckets.length, 3);
    assert.equal(buckets[1].dayNum, 15);
    assert.equal(buckets[1].dayTotal, 800);
    assert.equal(buckets[1].totals.lunch, 800);
    assert.equal(buckets[1].items.length, 1);
  });

  it('handles empty-range expenses with zeroed 7-day fallback buckets', () => {
    const filtered = filterExpenses([], 'Weekly', '', '', joinMonthStart, now);
    assert.equal(filtered.length, 0);

    const { totalSpent } = computeCategoryTotals(filtered);
    assert.equal(totalSpent, 0);

    const buckets = buildDailyChartBuckets(filtered, 'Weekly', '', '', now);
    assert.equal(buckets.length, 7);
    assert.equal(
      buckets.reduce((acc, b) => acc + b.dayTotal, 0),
      0
    );
  });

  it('skips missing/invalid dates during bucketing and keeps 7-day fallback for missing or inverted Custom dates', () => {
    const badDateExpenses: Expense[] = [
      makeExpense({ id: 'bad-1', date: null, price: 500 }),
      makeExpense({ id: 'bad-2', date: 'invalid-date', price: 300 }),
      makeExpense({ id: 'good-1', date: new Date(2026, 11, 28, 10, 0, 0), price: 250, category: 'breakfast' }),
    ];

    // Missing custom dates -> 7-day fallback
    const missingCustomBuckets = buildDailyChartBuckets(badDateExpenses, 'Custom', '', '', now);
    assert.equal(missingCustomBuckets.length, 7);
    assert.equal(missingCustomBuckets[6].dayTotal, 250);
    assert.equal(missingCustomBuckets[6].items.length, 1);

    // Inverted custom dates (customStart > customEnd) -> 7-day fallback
    const invertedBuckets = buildDailyChartBuckets(
      badDateExpenses,
      'Custom',
      new Date(2026, 11, 28).toISOString(),
      new Date(2026, 11, 20).toISOString(),
      now
    );
    assert.equal(invertedBuckets.length, 7);
    assert.equal(invertedBuckets[6].dayTotal, 250);
  });

  it('computes chart series points and polyline paths', () => {
    const filtered = filterExpenses(sampleExpenses, 'Weekly', '', '', joinMonthStart, now);
    const buckets = buildDailyChartBuckets(filtered, 'Weekly', '', '', now);
    const series = computeChartSeries(buckets, DEFAULT_COLORS);

    assert.equal(series.categories.length, 4);
    assert.equal(series.maxVal, 500);
    assert.equal(series.catPointsMap.breakfast.length, 7);
    assert.ok(createPolylinePath(series.catPointsMap.breakfast).startsWith(' M '));
  });
});

describe('memoization skips aggregation when scrubbing selectedBarIndex', () => {
  it('does not recompute filteredExpenses, daysData, or chart series when only selectedBarIndex changes', () => {
    const now = new Date(2026, 11, 28, 14, 0, 0);
    const joinMonthStart = new Date(2026, 0, 1, 0, 0, 0);
    const expenses: Expense[] = [
      makeExpense({ id: 'm1', date: new Date(2026, 11, 28, 9, 0, 0), price: 300, category: 'breakfast' }),
      makeExpense({ id: 'm2', date: new Date(2026, 11, 27, 13, 0, 0), price: 450, category: 'lunch' }),
    ];

    // Minimal React-like useMemo harness mirroring StatisticsScreen hook dependencies
    const memoSlots: { deps: unknown[]; value: unknown }[] = [];
    let hookIdx = 0;
    function runUseMemo<T>(factory: () => T, deps: unknown[]): T {
      const i = hookIdx++;
      const prev = memoSlots[i];
      if (prev && prev.deps.length === deps.length && prev.deps.every((d, k) => Object.is(d, deps[k]))) {
        return prev.value as T;
      }
      const value = factory();
      memoSlots[i] = { deps, value };
      return value;
    }

    let filterCalls = 0;
    let bucketCalls = 0;
    let seriesCalls = 0;

    function renderPass(state: { filter: string; selectedBarIndex: number | null }) {
      hookIdx = 0;
      const filtered = runUseMemo(() => {
        filterCalls++;
        return filterExpenses(expenses, state.filter, '', '', joinMonthStart, now);
      }, [expenses, state.filter, '', '', joinMonthStart]);

      const daysData = runUseMemo(() => {
        bucketCalls++;
        return buildDailyChartBuckets(filtered, state.filter, '', '', now);
      }, [filtered, state.filter, '', '']);

      const series = runUseMemo(() => {
        seriesCalls++;
        return computeChartSeries(daysData, DEFAULT_COLORS);
      }, [daysData, DEFAULT_COLORS]);

      const activeIdx =
        state.selectedBarIndex !== null && state.selectedBarIndex < daysData.length
          ? state.selectedBarIndex
          : null;

      return { filtered, daysData, series, activeIdx };
    }

    // Initial render
    const initial = renderPass({ filter: 'Monthly', selectedBarIndex: null });
    assert.equal(filterCalls, 1);
    assert.equal(bucketCalls, 1);
    assert.equal(seriesCalls, 1);

    // Scrub selectedBarIndex across all 28 days
    for (let idx = 0; idx < initial.daysData.length; idx++) {
      const next = renderPass({ filter: 'Monthly', selectedBarIndex: idx });
      assert.equal(next.activeIdx, idx);
    }

    // Aggregation memos must not have re-run during scrubbing
    assert.equal(filterCalls, 1);
    assert.equal(bucketCalls, 1);
    assert.equal(seriesCalls, 1);

    // Changing filter to Weekly shrinks daysData to 7 and guards out-of-range selectedBarIndex
    const afterFilterChange = renderPass({ filter: 'Weekly', selectedBarIndex: 25 });
    assert.equal(filterCalls, 2);
    assert.equal(bucketCalls, 2);
    assert.equal(seriesCalls, 2);
    assert.equal(afterFilterChange.daysData.length, 7);
    assert.equal(afterFilterChange.activeIdx, null);
  });
});
