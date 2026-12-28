import React, {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useId,
  useMemo,
  useRef,
  useState,
} from 'react';
import {
  AccessibilityInfo,
  Modal,
  ModalProps,
  NativeSyntheticEvent,
  Platform,
  StyleProp,
  StyleSheet,
  Text,
  TextProps,
  TouchableOpacity,
  TouchableOpacityProps,
  View,
  ViewProps,
  ViewStyle,
  findNodeHandle,
} from 'react-native';

interface AccessibleModalContextValue {
  headingId: string;
  registerHeading: (node: any) => void;
}

const AccessibleModalContext = createContext<AccessibleModalContextValue | null>(null);

export interface AccessibleModalProps extends ModalProps {
  /** Human-readable dialog title used as fallback accessibilityLabel. */
  title?: string;
  /** Accessible name for the dialog container. Falls back to `title`. */
  accessibilityLabel?: string;
  /** Explicit ID(s) of the element(s) labelling the dialog. Auto-linked when AccessibleModalHeading is used. */
  accessibilityLabelledBy?: string | string[];
  /** ARIA role exposed to React Native 0.86+ and web. Defaults to 'dialog'. */
  role?: ViewProps['role'];
  /** Legacy React Native accessibilityRole for the dialog root (e.g. 'progressbar' for GlobalLoader). */
  accessibilityRole?: ViewProps['accessibilityRole'];
  /** Whether the dialog root itself is a single accessible element (only for non-interactive modals like loaders). */
  accessible?: boolean;
  /** Live region politeness for blocking status/loader modals. */
  accessibilityLiveRegion?: ViewProps['accessibilityLiveRegion'];
  /** Optional ref to the control that opened this modal so focus can be restored on close. */
  triggerRef?: React.RefObject<any>;
  /** Optional ref to the element inside the modal that should receive initial focus on open. */
  initialFocusRef?: React.RefObject<any>;
  /** Post-animation delay (ms) before moving assistive technology focus into the dialog. */
  focusDelayMs?: number;
  /** Optional style applied to the dialog root container inside Modal. */
  containerStyle?: StyleProp<ViewStyle>;
  children?: React.ReactNode;
}

function moveAccessibilityFocus(target: any) {
  if (!target) return;
  try {
    const reactTag = findNodeHandle(target);
    if (reactTag) {
      AccessibilityInfo.setAccessibilityFocus(reactTag);
      return;
    }
  } catch {
    // Ignore errors when target has already unmounted
  }

  if (Platform.OS === 'web' && typeof target.focus === 'function') {
    try {
      target.focus();
    } catch {
      // Ignore web focus errors on non-focusable nodes
    }
  }
}

export const AccessibleModal: React.FC<AccessibleModalProps> = ({
  visible = false,
  title,
  accessibilityLabel,
  accessibilityLabelledBy,
  role = 'dialog',
  accessibilityRole,
  accessible,
  accessibilityLiveRegion,
  triggerRef,
  initialFocusRef,
  focusDelayMs = 100,
  containerStyle,
  onShow,
  onDismiss,
  children,
  ...modalProps
}) => {
  const generatedId = useId();
  const headingId = `accessible-modal-heading-${generatedId}`;

  const dialogRootRef = useRef<View | null>(null);
  const headingNodeRef = useRef<any>(null);
  const [hasHeading, setHasHeading] = useState(false);

  const wasVisibleRef = useRef(false);
  const hasFocusedForOpenRef = useRef(false);
  const hasRestoredForCloseRef = useRef(false);
  const openTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const closeTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  const registerHeading = useCallback((node: any) => {
    headingNodeRef.current = node;
    setHasHeading(Boolean(node));
  }, []);

  const scheduleInitialFocus = useCallback(() => {
    if (hasFocusedForOpenRef.current) return;
    hasFocusedForOpenRef.current = true;
    hasRestoredForCloseRef.current = false;

    if (openTimerRef.current) {
      clearTimeout(openTimerRef.current);
    }

    openTimerRef.current = setTimeout(() => {
      openTimerRef.current = null;
      const focusTarget =
        initialFocusRef?.current ?? headingNodeRef.current ?? dialogRootRef.current;
      moveAccessibilityFocus(focusTarget);
    }, focusDelayMs);
  }, [focusDelayMs, initialFocusRef]);

  const scheduleRestoreFocus = useCallback(() => {
    if (hasRestoredForCloseRef.current) return;
    hasRestoredForCloseRef.current = true;

    const triggerNode = triggerRef?.current;
    if (!triggerNode) return;

    if (closeTimerRef.current) {
      clearTimeout(closeTimerRef.current);
    }

    closeTimerRef.current = setTimeout(() => {
      closeTimerRef.current = null;
      moveAccessibilityFocus(triggerNode);
    }, focusDelayMs);
  }, [focusDelayMs, triggerRef]);

  const handleShow = useCallback(
    (event: NativeSyntheticEvent<any>) => {
      scheduleInitialFocus();
      onShow?.(event);
    },
    [onShow, scheduleInitialFocus]
  );

  const handleDismiss = useCallback(() => {
    scheduleRestoreFocus();
    onDismiss?.();
  }, [onDismiss, scheduleRestoreFocus]);

  useEffect(() => {
    if (visible) {
      wasVisibleRef.current = true;
      hasRestoredForCloseRef.current = false;
      // Fallback for platforms (e.g. web or test environments) where Modal onShow may not fire.
      const fallbackTimer = setTimeout(() => {
        if (!hasFocusedForOpenRef.current) {
          scheduleInitialFocus();
        }
      }, focusDelayMs + 50);

      return () => {
        clearTimeout(fallbackTimer);
      };
    }

    hasFocusedForOpenRef.current = false;
    if (openTimerRef.current) {
      clearTimeout(openTimerRef.current);
      openTimerRef.current = null;
    }

    if (wasVisibleRef.current) {
      wasVisibleRef.current = false;
      scheduleRestoreFocus();
    }
  }, [visible, focusDelayMs, scheduleInitialFocus, scheduleRestoreFocus]);

  const triggerRefLatest = useRef(triggerRef);
  triggerRefLatest.current = triggerRef;
  const focusDelayMsLatest = useRef(focusDelayMs);
  focusDelayMsLatest.current = focusDelayMs;

  useEffect(() => {
    return () => {
      const triggerNode = triggerRefLatest.current?.current;
      const shouldRestoreOnUnmount =
        wasVisibleRef.current && !hasRestoredForCloseRef.current && Boolean(triggerNode);
      if (openTimerRef.current) {
        clearTimeout(openTimerRef.current);
        openTimerRef.current = null;
      }
      if (closeTimerRef.current) {
        clearTimeout(closeTimerRef.current);
        closeTimerRef.current = null;
      }
      if (shouldRestoreOnUnmount && triggerNode) {
        hasRestoredForCloseRef.current = true;
        setTimeout(() => {
          moveAccessibilityFocus(triggerNode);
        }, focusDelayMsLatest.current);
      }
    };
  }, []);

  const contextValue = useMemo(
    () => ({
      headingId,
      registerHeading,
    }),
    [headingId, registerHeading]
  );

  const resolvedLabel = accessibilityLabel ?? title;
  const resolvedLabelledBy =
    accessibilityLabelledBy ?? (hasHeading ? headingId : undefined);

  return (
    <Modal
      {...modalProps}
      visible={visible}
      onShow={handleShow}
      onDismiss={handleDismiss}
    >
      <AccessibleModalContext.Provider value={contextValue}>
        <View
          ref={dialogRootRef}
          style={[styles.dialogRoot, containerStyle]}
          accessibilityViewIsModal={true}
          aria-modal={true}
          importantForAccessibility="yes"
          role={role}
          accessibilityRole={accessibilityRole}
          accessible={accessible}
          accessibilityLabel={resolvedLabel}
          accessibilityLabelledBy={resolvedLabelledBy}
          accessibilityLiveRegion={accessibilityLiveRegion}
        >
          {children}
        </View>
      </AccessibleModalContext.Provider>
    </Modal>
  );
};

export interface AccessibleModalHeadingProps extends TextProps {
  /** Visually hides the heading while keeping it exposed to assistive technologies. */
  visuallyHidden?: boolean;
  /** Semantic heading level for web ARIA exposure (defaults to 2 for dialog titles). */
  level?: 1 | 2 | 3;
}

export const AccessibleModalHeading: React.FC<AccessibleModalHeadingProps> = ({
  visuallyHidden = false,
  level = 2,
  style,
  nativeID,
  children,
  ...textProps
}) => {
  const modalContext = useContext(AccessibleModalContext);

  const handleRef = useCallback(
    (node: Text | null) => {
      modalContext?.registerHeading(node);
    },
    [modalContext]
  );

  const webHeadingProps =
    Platform.OS === 'web'
      ? ({ role: 'heading', 'aria-level': level } as Partial<TextProps>)
      : {};

  return (
    <Text
      {...webHeadingProps}
      {...textProps}
      ref={handleRef}
      nativeID={nativeID ?? modalContext?.headingId}
      accessibilityRole="header"
      style={visuallyHidden ? [styles.visuallyHidden, style] : style}
    >
      {children}
    </Text>
  );
};

export interface AccessibleModalCloseButtonProps extends TouchableOpacityProps {
  accessibilityLabel?: string;
}

export const AccessibleModalCloseButton: React.FC<AccessibleModalCloseButtonProps> = ({
  accessibilityLabel = 'Close dialog',
  accessibilityRole = 'button',
  ...touchableProps
}) => {
  return (
    <TouchableOpacity
      {...touchableProps}
      accessibilityRole={accessibilityRole}
      accessibilityLabel={accessibilityLabel}
    />
  );
};

const styles = StyleSheet.create({
  dialogRoot: {
    flex: 1,
  },
  visuallyHidden: {
    position: 'absolute',
    width: 1,
    height: 1,
    margin: -1,
    padding: 0,
    overflow: 'hidden',
    opacity: 0,
  },
});

export default AccessibleModal;
