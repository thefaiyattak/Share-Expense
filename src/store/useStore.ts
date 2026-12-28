import { create } from 'zustand';
import { AppUser, Expense, Attendance } from '../models/types';
import { DEFAULT_CATEGORY_COLORS } from '../utils/theme';

export type ToastType = 'success' | 'error' | 'info' | 'warning';

export interface ToastMessage {
  id: string;
  message: string;
  type: ToastType;
  title?: string;
}

interface AppState {
  currentAppUser: AppUser | null;
  activeTeamId: string | null;
  userTeams: any[];
  currency: string;
  darkMode: boolean;
  expenses: Expense[];
  members: AppUser[];
  attendance: Attendance[];
  categoryColors: Record<string, string>;
  toast: ToastMessage | null;

  setCurrentAppUser: (user: AppUser | null) => void;
  setActiveTeamId: (teamId: string | null) => void;
  setUserTeams: (teams: any[]) => void;
  setCurrency: (currency: string) => void;
  setDarkMode: (darkMode: boolean) => void;
  setExpenses: (expenses: Expense[]) => void;
  setMembers: (members: AppUser[]) => void;
  setAttendance: (attendance: Attendance[]) => void;
  setCategoryColor: (category: string, color: string) => void;
  showToast: (message: string, type?: ToastType, title?: string) => void;
  hideToast: () => void;
}

export const useStore = create<AppState>((set) => ({
  currentAppUser: null,
  activeTeamId: null,
  userTeams: [],
  currency: 'PKR',
  darkMode: false,
  expenses: [],
  members: [],
  attendance: [],
  categoryColors: {
    breakfast: DEFAULT_CATEGORY_COLORS.breakfast,
    lunch: DEFAULT_CATEGORY_COLORS.lunch,
    dinner: DEFAULT_CATEGORY_COLORS.dinner,
    utility: DEFAULT_CATEGORY_COLORS.utility,
  },
  toast: null,

  setCurrentAppUser: (user) => set({ currentAppUser: user, activeTeamId: user ? user.teamId : null }),
  setActiveTeamId: (teamId) => set({ activeTeamId: teamId }),
  setUserTeams: (teams) => set({ userTeams: teams }),
  setCurrency: (currency) => set({ currency }),
  setDarkMode: (darkMode) => set({ darkMode }),
  setExpenses: (expenses) => set({ expenses }),
  setMembers: (members) => set({ members }),
  setAttendance: (attendance) => set({ attendance }),
  setCategoryColor: (category, color) => 
    set((state) => ({
      categoryColors: {
        ...state.categoryColors,
        [category]: color
      }
    })),
  showToast: (message, type = 'info', title) => 
    set({
      toast: {
        id: Date.now().toString(),
        message,
        type,
        title,
      }
    }),
  hideToast: () => set({ toast: null }),
}));
