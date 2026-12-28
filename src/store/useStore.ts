import { create } from 'zustand';
import { AppUser, Expense, Attendance } from '../models/types';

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
  expenses: Expense[];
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
  setMembers: (members: AppUser[]) => void;
  setAttendance: (attendance: Attendance[]) => void;
  setCategoryColor: (category: string, color: string) => void;
  showToast: (message: string, type?: ToastType, title?: string, options?: ToastOptions) => void;
  hideToast: () => void;
  showDialog: (title: string, message: string, buttons?: DialogButton[]) => void;
  hideDialog: () => void;
}

export const useStore = create<AppState>((set) => ({
  currentAppUser: null,
  activeTeamId: null,
  userTeams: [],
  currency: 'PKR',
  darkMode: false,
  autoDismissNotices: true,
  expenses: [],
  members: [],
  attendance: [],
  categoryColors: {
    breakfast: '#FFA726',
    lunch: '#4CAF50',
    dinner: '#5C6BC0',
    utility: '#EF5350',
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
