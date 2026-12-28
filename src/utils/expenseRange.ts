import type { Expense } from '../models/types';

export interface HistoricalExpenseRangeEntry {
  rangeKey: string;
  startMs: number | null;
  endMs: number | null;
  expenses: Expense[];
  fetchedAt: number;
}

/**
 * Returns the lower bound (inclusive) for the live real-time expenses listener:
 * 00:00:00.000 on the 1st day of the previous calendar month.
 * This bounds startup reads to the current and previous month.
 */
export function getLiveExpensesWindowStart(referenceDate: Date = new Date()): Date {
  return new Date(referenceDate.getFullYear(), referenceDate.getMonth() - 1, 1, 0, 0, 0, 0);
}

export function getMonthBounds(date: Date): { start: Date; end: Date; key: string } {
  const start = new Date(date.getFullYear(), date.getMonth(), 1, 0, 0, 0, 0);
  const end = new Date(date.getFullYear(), date.getMonth() + 1, 0, 23, 59, 59, 999);
  const key = getMonthRangeKey(date);
  return { start, end, key };
}

export function getMonthRangeKey(date: Date): string {
  return `month:${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}`;
}

export function formatLocalYmd(date: Date): string {
  const y = date.getFullYear();
  const m = String(date.getMonth() + 1).padStart(2, '0');
  const d = String(date.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

export function parseLocalYmd(value: string): Date | null {
  if (!value) return null;
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(value.trim());
  if (match) {
    const year = Number(match[1]);
    const month = Number(match[2]) - 1;
    const day = Number(match[3]);
    const parsed = new Date(year, month, day, 0, 0, 0, 0);
    return isNaN(parsed.getTime()) ? null : parsed;
  }
  const fallback = new Date(value);
  return isNaN(fallback.getTime()) ? null : fallback;
}

export function getCustomRangeKey(start: Date, end: Date): string {
  return `range:${formatLocalYmd(start)}_${formatLocalYmd(end)}`;
}

export function toExpenseDate(val: any): Date {
  if (!val) return new Date(0);
  if (val instanceof Date) return val;
  if (typeof val.toDate === 'function') return val.toDate();
  if (typeof val.seconds === 'number') return new Date(val.seconds * 1000);
  const d = new Date(val);
  return isNaN(d.getTime()) ? new Date(0) : d;
}

/**
 * Returns true if the requested range [startDate, ...] is completely inside
 * the active live window [liveWindowStart, +infinity).
 * An all-time query (startDate === null) is never fully covered by a bounded window.
 */
export function isRangeCoveredByLiveWindow(
  startDate: Date | null,
  liveWindowStart: Date | null
): boolean {
  if (!startDate || !liveWindowStart) return false;
  return startDate.getTime() >= liveWindowStart.getTime();
}

/**
 * Combines live-window expenses and an optional cached historical range entry
 * for the requested [startDate, endDate] range without ever reporting partial
 * historical data as complete.
 */
export function selectExpensesForRange(params: {
  liveExpenses: Expense[];
  liveWindowStart: Date | null;
  historicalEntry?: HistoricalExpenseRangeEntry;
  startDate: Date | null;
  endDate: Date | null;
}): { expenses: Expense[]; isComplete: boolean } {
  const { liveExpenses, liveWindowStart, historicalEntry, startDate, endDate } = params;
  const startMs = startDate ? startDate.getTime() : null;
  const endMs = endDate ? endDate.getTime() : null;

  const inRequestedRange = (exp: Expense): boolean => {
    const t = toExpenseDate(exp.date).getTime();
    if (startMs !== null && t < startMs) return false;
    if (endMs !== null && t > endMs) return false;
    return true;
  };

  if (isRangeCoveredByLiveWindow(startDate, liveWindowStart)) {
    const filtered = liveExpenses.filter(inRequestedRange);
    return { expenses: filtered, isComplete: true };
  }

  if (!historicalEntry) {
    return { expenses: [], isComplete: false };
  }

  // Merge historical cache with live expenses.
  // For dates >= liveWindowStart, liveExpenses is authoritative so real-time
  // additions, edits, and deletions in the live window stay immediately reflected.
  const liveWindowMs = liveWindowStart ? liveWindowStart.getTime() : null;
  const mergedById = new Map<string, Expense>();

  for (const exp of historicalEntry.expenses) {
    const t = toExpenseDate(exp.date).getTime();
    if (liveWindowMs !== null && t >= liveWindowMs) {
      continue;
    }
    if (inRequestedRange(exp)) {
      mergedById.set(exp.id, exp);
    }
  }

  for (const exp of liveExpenses) {
    if (inRequestedRange(exp)) {
      mergedById.set(exp.id, exp);
    }
  }

  const merged = Array.from(mergedById.values()).sort(
    (a, b) => toExpenseDate(b.date).getTime() - toExpenseDate(a.date).getTime()
  );

  return { expenses: merged, isComplete: true };
}
