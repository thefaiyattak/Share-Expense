import { useEffect, useMemo, useCallback } from 'react';
import { useStore } from '../store/useStore';
import {
  isRangeCoveredByLiveWindow,
  selectExpensesForRange,
} from '../utils/expenseRange';

export interface UseExpenseRangeParams {
  teamId: string | null | undefined;
  startDate: Date | null;
  endDate: Date | null;
  rangeKey: string | null;
  enabled?: boolean;
}

export function useExpenseRange({
  teamId,
  startDate,
  endDate,
  rangeKey,
  enabled = true,
}: UseExpenseRangeParams) {
  const liveExpenses = useStore((s) => s.expenses);
  const expensesTeamId = useStore((s) => s.expensesTeamId);
  const liveWindowStart = useStore((s) => s.liveWindowStart);
  const historicalExpenseRanges = useStore((s) => s.historicalExpenseRanges);
  const loadingExpenseRanges = useStore((s) => s.loadingExpenseRanges);
  const failedExpenseRanges = useStore((s) => s.failedExpenseRanges);
  const ensureExpenseRangeLoaded = useStore((s) => s.ensureExpenseRangeLoaded);

  const isSameTeam = !teamId || !expensesTeamId || expensesTeamId === teamId;
  const historicalEntry =
    rangeKey && isSameTeam ? historicalExpenseRanges[rangeKey] : undefined;
  const isCoveredByLive = isRangeCoveredByLiveWindow(startDate, liveWindowStart);
  const needsHistoricalFetch = Boolean(
    enabled && teamId && rangeKey && !isCoveredByLive
  );

  const startMs = startDate ? startDate.getTime() : null;
  const endMs = endDate ? endDate.getTime() : null;

  useEffect(() => {
    if (!needsHistoricalFetch || !teamId || !rangeKey) return;
    if (historicalEntry) return;

    ensureExpenseRangeLoaded({
      teamId,
      startDate,
      endDate,
      rangeKey,
    }).catch((err) => {
      console.warn(`Failed to load expense range ${rangeKey}:`, err);
    });
  }, [
    needsHistoricalFetch,
    teamId,
    rangeKey,
    startMs,
    endMs,
    historicalEntry,
    ensureExpenseRangeLoaded,
  ]);

  const { expenses, isComplete } = useMemo(() => {
    if (!enabled) {
      return { expenses: [], isComplete: true };
    }
    return selectExpensesForRange({
      liveExpenses: isSameTeam ? liveExpenses : [],
      liveWindowStart,
      historicalEntry,
      startDate,
      endDate,
    });
  }, [enabled, isSameTeam, liveExpenses, liveWindowStart, historicalEntry, startMs, endMs]);

  const isLoading = Boolean(
    needsHistoricalFetch &&
      rangeKey &&
      (loadingExpenseRanges[rangeKey] || (!isComplete && !failedExpenseRanges[rangeKey]))
  );

  const error = rangeKey ? failedExpenseRanges[rangeKey] || null : null;

  const refresh = useCallback(async () => {
    if (!needsHistoricalFetch || !teamId || !rangeKey) return;
    await ensureExpenseRangeLoaded({
      teamId,
      startDate,
      endDate,
      rangeKey,
      force: true,
    });
  }, [needsHistoricalFetch, teamId, rangeKey, startMs, endMs, ensureExpenseRangeLoaded]);

  return {
    expenses,
    isLoading,
    isComplete,
    error,
    isHistorical: needsHistoricalFetch,
    refresh,
  };
}
