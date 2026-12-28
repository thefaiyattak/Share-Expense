import { useStore, DialogButton } from '../store/useStore';

export type StatusFeedbackType = 'success' | 'info';
export type ErrorFeedbackType = 'error' | 'warning';

export interface StatusFeedbackOptions {
  type?: StatusFeedbackType;
  durationMs?: number;
  persistent?: boolean;
}

export interface ErrorFeedbackOptions {
  type?: ErrorFeedbackType;
}

export const AUTO_DISMISS_PREF_KEY = 'pref_auto_dismiss_notices';

export const feedbackService = {
  /**
   * Displays a polite, non-blocking status notice (success or info).
   * Respects the user's auto-dismiss preference and allows pausing on press/focus.
   */
  showStatus(title: string, message?: string, options?: StatusFeedbackOptions): void {
    const type: StatusFeedbackType = options?.type ?? 'info';
    const body = message || title;
    useStore.getState().showToast(body, type, title, {
      persistent: options?.persistent ?? false,
      durationMs: options?.durationMs,
    });
  },

  /**
   * Displays a persistent, assertive error or warning banner.
   * Never auto-dismisses; remains visible until the user activates the dismiss control.
   */
  showError(title: string, message?: string, options?: ErrorFeedbackOptions): void {
    const type: ErrorFeedbackType = options?.type ?? 'error';
    const body = message || title;
    useStore.getState().showToast(body, type, title, {
      persistent: true,
    });
  },

  /**
   * Displays a blocking confirmation dialog.
   * Button callbacks execute only when the user explicitly activates the corresponding button.
   */
  showDialog(title: string, message?: string, buttons?: DialogButton[]): void {
    useStore.getState().showDialog(title, message || '', buttons);
  },

  /**
   * Programmatically dismisses the active notification banner.
   */
  dismissBanner(): void {
    useStore.getState().hideToast();
  },

  /**
   * Programmatically dismisses the active dialog.
   */
  dismissDialog(): void {
    useStore.getState().hideDialog();
  },
};

export type { DialogButton };
