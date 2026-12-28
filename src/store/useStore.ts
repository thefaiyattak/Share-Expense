import { create } from 'zustand';
import { AppUser, Expense, Attendance } from '../models/types';
import { expenseService } from '../services/expenseService';
import {
  HistoricalExpenseRangeEntry,
  isRangeCoveredByLiveWindow,
} from '../utils/expenseRange';
import { DEFAULT_CATEGORY_COLORS } from '../utils/theme';

export type ToastType = 'success' | 'error' | 'info' | 'warning';

export interface ToastOptions {
  persistent?: boolean;
  durationMs?: number;
}

export interface ToastMessage {
  id: string;
  message: string;
  type: ToastType;
  title?: string;
  persistent?: boolean;
  durationMs?: number;
}

const inFlightRangeRequests = new Map<string, Promise<Expense[]>>();

export interface DialogButton {
  text: string;
  style?: 'default' | 'cancel' | 'destructive';
  onPress?: () => void | Promise<unknown>;
}

export interface DialogState {
  visible: boolean;
  title: string;
  message: string;
  buttons: DialogButton[];
}

let toastSequence = 0;

interface AppState {
  currentAppUser: AppUser | null;
  activeTeamId: string | null;
  userTeams: any[];
  currency: string;
  darkMode: boolean;
  autoDismissNotices: boolean;
  /** Live real-time expenses within [liveWindowStart, +infinity) */
  expenses: Expense[];
  expensesTeamId: string | null;
  liveWindowStart: Date | null;
  /** Session-cached on-demand historical expense ranges keyed by rangeKey */
  historicalExpenseRanges: Record<string, HistoricalExpenseRangeEntry>;
  loadingExpenseRanges: Record<string, boolean>;
  failedExpenseRanges: Record<string, string>;
  members: AppUser[];
  attendance: Attendance[];
  categoryColors: Record<string, string>;
  toast: ToastMessage | null;
  dialog: DialogState | null;

  setCurrentAppUser: (user: AppUser | null) => void;
  setActiveTeamId: (teamId: string | null) => void;
  setUserTeams: (teams: any[]) => void;
  setCurrency: (currency: string) => void;
  setDarkMode: (darkMode: boolean) => void;
  setAutoDismissNotices: (enabled: boolean) => void;
  setExpenses: (expenses: Expense[]) => void;
  setLiveWindow: (teamId: string, liveWindowStart: Date) => void;
  setLiveExpenses: (teamId: string, liveWindowStart: Date, expenses: Expense[]) => void;
  ensureExpenseRangeLoaded: (params: {
    teamId: string;
    startDate: Date | null;
    endDate: Date | null;
    rangeKey: string;
    force?: boolean;
  }) => Promise<Expense[]>;
  invalidateHistoricalRanges: () => void;
  clearExpenseState: () => void;
  setMembers: (members: AppUser[]) => void;
  setAttendance: (attendance: Attendance[]) => void;
  setCategoryColor: (category: string, color: string) => void;
  showToast: (message: string, type?: ToastType, title?: string, options?: ToastOptions) => void;
  hideToast: () => void;
  showDialog: (title: string, message: string, buttons?: DialogButton[]) => void;
  hideDialog: () => void;
}

export const useStore = create<AppState>((set, get) => ({
  currentAppUser: null,
  activeTeamId: null,
  userTeams: [],
  currency: 'PKR',
  darkMode: false,
  autoDismissNotices: true,
  expenses: [],
  expensesTeamId: null,
  liveWindowStart: null,
  historicalExpenseRanges: {},
  loadingExpenseRanges: {},
  failedExpenseRanges: {},
  members: [],
  attendance: [],
  categoryColors: {
    breakfast: DEFAULT_CATEGORY_COLORS.breakfast,
    lunch: DEFAULT_CATEGORY_COLORS.lunch,
    dinner: DEFAULT_CATEGORY_COLORS.dinner,
    utility: DEFAULT_CATEGORY_COLORS.utility,
  },
  toast: null,
  dialog: null,

  setCurrentAppUser: (user) => set({ currentAppUser: user, activeTeamId: user ? user.teamId : null }),
  setActiveTeamId: (teamId) => set({ activeTeamId: teamId }),
  setUserTeams: (teams) => set({ userTeams: teams }),
  setCurrency: (currency) => set({ currency }),
  setDarkMode: (darkMode) => set({ darkMode }),
  setAutoDismissNotices: (autoDismissNotices) => set({ autoDismissNotices }),
  setExpenses: (expenses) => set({ expenses }),
  setLiveWindow: (teamId, liveWindowStart) =>
    set((state) => {
      if (state.expensesTeamId && state.expensesTeamId !== teamId) {
        inFlightRangeRequests.clear();
        return {
          expensesTeamId: teamId,
          liveWindowStart,
          expenses: [],
          historicalExpenseRanges: {},
          loadingExpenseRanges: {},
          failedExpenseRanges: {},
        };
      }
      return {
        expensesTeamId: teamId,
        liveWindowStart,
      };
    }),
  setLiveExpenses: (teamId, liveWindowStart, expenses) =>
    set((state) => {
      if (state.expensesTeamId && state.expensesTeamId !== teamId) {
        inFlightRangeRequests.clear();
        return {
          expensesTeamId: teamId,
          liveWindowStart,
          expenses,
          historicalExpenseRanges: {},
          loadingExpenseRanges: {},
          failedExpenseRanges: {},
        };
      }
      return {
        expensesTeamId: teamId,
        liveWindowStart,
        expenses,
      };
    }),
  ensureExpenseRangeLoaded: async ({ teamId, startDate, endDate, rangeKey, force = false }) => {
    if (!teamId || !rangeKey) return [];

    const state = get();
    if (!force && isRangeCoveredByLiveWindow(startDate, state.liveWindowStart) && state.expensesTeamId === teamId) {
      return state.expenses;
    }

    const existing = state.expensesTeamId === teamId ? state.historicalExpenseRanges[rangeKey] : undefined;
    if (!force && existing) {
      return existing.expenses;
    }

    const requestKey = `${teamId}::${rangeKey}`;
    const existingPromise = inFlightRangeRequests.get(requestKey);
    if (!force && existingPromise) {
      return existingPromise;
    }

    set((prev) => ({
      loadingExpenseRanges: { ...prev.loadingExpenseRanges, [rangeKey]: true },
      failedExpenseRanges: (() => {
        const next = { ...prev.failedExpenseRanges };
        delete next[rangeKey];
        return next;
      })(),
    }));

    const fetchPromise = expenseService
      .getTeamExpensesInRange(teamId, startDate, endDate)
      .then((fetched) => {
        // Ignore stale response if team switched while request was in flight
        if (get().expensesTeamId && get().expensesTeamId !== teamId) {
          return fetched;
        }
        const entry: HistoricalExpenseRangeEntry = {
          rangeKey,
          startMs: startDate ? startDate.getTime() : null,
          endMs: endDate ? endDate.getTime() : null,
          expenses: fetched,
          fetchedAt: Date.now(),
        };
        set((prev) => {
          const nextLoading = { ...prev.loadingExpenseRanges };
          delete nextLoading[rangeKey];
          return {
            expensesTeamId: prev.expensesTeamId || teamId,
            historicalExpenseRanges: {
              ...prev.historicalExpenseRanges,
              [rangeKey]: entry,
            },
            loadingExpenseRanges: nextLoading,
          };
        });
        return fetched;
      })
      .catch((err: any) => {
        set((prev) => {
          const nextLoading = { ...prev.loadingExpenseRanges };
          delete nextLoading[rangeKey];
          return {
            loadingExpenseRanges: nextLoading,
            failedExpenseRanges: {
              ...prev.failedExpenseRanges,
              [rangeKey]: err?.message || 'Failed to load historical expenses.',
            },
          };
        });
        throw err;
      })
      .finally(() => {
        if (inFlightRangeRequests.get(requestKey) === fetchPromise) {
          inFlightRangeRequests.delete(requestKey);
        }
      });

    inFlightRangeRequests.set(requestKey, fetchPromise);
    return fetchPromise;
  },
  invalidateHistoricalRanges: () => {
    inFlightRangeRequests.clear();
    set({
      historicalExpenseRanges: {},
      loadingExpenseRanges: {},
      failedExpenseRanges: {},
    });
  },
  clearExpenseState: () => {
    inFlightRangeRequests.clear();
    set({
      expenses: [],
      expensesTeamId: null,
      liveWindowStart: null,
      historicalExpenseRanges: {},
      loadingExpenseRanges: {},
      failedExpenseRanges: {},
    });
  },
  setMembers: (members) => set({ members }),
  setAttendance: (attendance) => set({ attendance }),
  setCategoryColor: (category, color) => 
    set((state) => ({
      categoryColors: {
        ...state.categoryColors,
        [category]: color
      }
    })),
  showToast: (message, type = 'info', title, options) => 
    set({
      toast: {
        id: `${Date.now()}-${++toastSequence}`,
        message,
        type,
        title,
        persistent: options?.persistent ?? (type === 'error' || type === 'warning'),
        durationMs: options?.durationMs,
      }
    }),
  hideToast: () => set({ toast: null }),
  showDialog: (title, message, buttons) => {
    const sortedButtons: DialogButton[] = buttons && buttons.length > 0
      ? [...buttons]
      : [{ text: 'OK' }];
    const cancelIndex = sortedButtons.findIndex(
      (b) => b.style === 'cancel' || (b.text && b.text.toLowerCase() === 'cancel')
    );
    if (cancelIndex > -1 && sortedButtons.length > 1) {
      const [cancelBtn] = sortedButtons.splice(cancelIndex, 1);
      sortedButtons.push(cancelBtn);
    }
    set({
      dialog: {
        visible: true,
        title: title || '',
        message: message || '',
        buttons: sortedButtons,
      },
    });
  },
  hideDialog: () => set({ dialog: null }),
}));
