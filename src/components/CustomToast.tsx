import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  AccessibilityInfo,
  Animated,
  Platform,
  Pressable,
  StyleSheet,
  Text,
  TouchableOpacity,
  View,
} from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { useShallow } from 'zustand/react/shallow';
import { useStore, ToastType } from '../store/useStore';
import { getThemeColors } from '../utils/theme';
import { IconButton } from './ui';

const DEFAULT_STATUS_DURATION_MS = 4000;

export default function CustomToast() {
  const { toast, darkMode, autoDismissNotices } = useStore(
    useShallow((s) => ({
      toast: s.toast,
      darkMode: s.darkMode,
      autoDismissNotices: s.autoDismissNotices,
    }))
  );
  const hideToast = useStore.getState().hideToast;
  const colors = getThemeColors(darkMode);

  const translateY = useRef(new Animated.Value(-120)).current;
  const progressAnim = useRef(new Animated.Value(1)).current;
  const activeToastIdRef = useRef<string | null>(null);
  const remainingMsRef = useRef<number>(DEFAULT_STATUS_DURATION_MS);
  const timerStartRef = useRef<number | null>(null);
  const progressAnimationRef = useRef<Animated.CompositeAnimation | null>(null);

  const [isPaused, setIsPaused] = useState(false);

  const isAssertive = toast?.type === 'error' || toast?.type === 'warning';
  const shouldAutoDismiss = Boolean(
    toast && !isAssertive && !toast.persistent && autoDismissNotices
  );

  const stopProgressTimer = useCallback(() => {
    if (progressAnimationRef.current) {
      progressAnimationRef.current.stop();
      progressAnimationRef.current = null;
    }
    if (timerStartRef.current !== null) {
      const elapsed = Date.now() - timerStartRef.current;
      remainingMsRef.current = Math.max(0, remainingMsRef.current - elapsed);
      timerStartRef.current = null;
    }
  }, []);

  const dismissToast = useCallback(() => {
    const dismissingId = activeToastIdRef.current;
    stopProgressTimer();
    Animated.timing(translateY, {
      toValue: -120,
      duration: 250,
      useNativeDriver: true,
    }).start(() => {
      if (activeToastIdRef.current === dismissingId) {
        activeToastIdRef.current = null;
        hideToast();
      }
    });
  }, [hideToast, stopProgressTimer, translateY]);

  const startProgressTimer = useCallback(
    (durationMs: number, toastId: string) => {
      if (durationMs <= 0) {
        dismissToast();
        return;
      }
      timerStartRef.current = Date.now();
      const anim = Animated.timing(progressAnim, {
        toValue: 0,
        duration: durationMs,
        useNativeDriver: false,
      });
      progressAnimationRef.current = anim;
      anim.start(({ finished }) => {
        if (finished && activeToastIdRef.current === toastId) {
          timerStartRef.current = null;
          progressAnimationRef.current = null;
          dismissToast();
        }
      });
    },
    [dismissToast, progressAnim]
  );

  // Handle new toast entrance and iOS VoiceOver announcement
  useEffect(() => {
    if (!toast) {
      activeToastIdRef.current = null;
      stopProgressTimer();
      setIsPaused(false);
      return;
    }

    activeToastIdRef.current = toast.id;
    stopProgressTimer();
    setIsPaused(false);

    const totalDuration = toast.durationMs ?? DEFAULT_STATUS_DURATION_MS;
    remainingMsRef.current = totalDuration;

    translateY.setValue(-120);
    progressAnim.setValue(1);

    Animated.spring(translateY, {
      toValue: 0,
      tension: 80,
      friction: 10,
      useNativeDriver: true,
    }).start();

    // iOS VoiceOver often ignores accessibilityLiveRegion on dynamic overlays.
    // Guarded to iOS only so Android TalkBack and Expo Web (aria-live) do not double-announce.
    if (Platform.OS === 'ios') {
      const announcement =
        toast.title && toast.title !== toast.message
          ? `${toast.title}. ${toast.message}`
          : toast.message;
      AccessibilityInfo.announceForAccessibility(announcement);
    }

    return () => {
      stopProgressTimer();
    };
  }, [toast?.id]);

  // Manage auto-dismiss countdown (only for non-persistent success/info notices when enabled)
  useEffect(() => {
    if (!toast) return;

    if (!shouldAutoDismiss || isPaused) {
      stopProgressTimer();
      return;
    }

    startProgressTimer(remainingMsRef.current, toast.id);

    return () => {
      stopProgressTimer();
    };
  }, [toast?.id, shouldAutoDismiss, isPaused, startProgressTimer, stopProgressTimer]);

  const handleTogglePause = () => {
    if (!shouldAutoDismiss) return;
    setIsPaused((prev) => !prev);
  };

  const handlePauseOnFocus = () => {
    if (shouldAutoDismiss) {
      setIsPaused(true);
    }
  };

  const handleResumeOnBlur = () => {
    if (shouldAutoDismiss) {
      setIsPaused(false);
    }
  };

  const getToastConfig = (type: ToastType) => {
    switch (type) {
      case 'success':
        return {
          bg: colors.primarySurface,
          border: colors.primary,
          foreground: colors.onPrimarySurface,
          icon: 'checkmark-circle' as const,
          defaultTitle: 'Success',
        };
      case 'error':
        return {
          bg: colors.errorSurface,
          border: colors.error,
          foreground: colors.onErrorSurface,
          icon: 'alert-circle' as const,
          defaultTitle: 'Error',
        };
      case 'warning':
        return {
          bg: colors.warningSurface,
          border: colors.warning,
          foreground: colors.onWarningSurface,
          icon: 'warning' as const,
          defaultTitle: 'Warning',
        };
      case 'info':
      default:
        return {
          bg: colors.infoSurface,
          border: colors.info,
          foreground: colors.onInfoSurface,
          icon: 'information-circle' as const,
          defaultTitle: 'Notice',
        };
    }
  };

  const progressWidth = progressAnim.interpolate({
    inputRange: [0, 1],
    outputRange: ['0%', '100%'],
  });

  return (
    <View
      style={styles.liveRegionWrapper}
      pointerEvents="box-none"
      accessibilityLiveRegion={isAssertive ? 'assertive' : 'polite'}
    >
      {toast ? (() => {
        const config = getToastConfig(toast.type);
        const titleText = toast.title || config.defaultTitle;

        return (
          <Animated.View
            style={[
              styles.toastContainer,
              {
                transform: [{ translateY }],
              },
            ]}
            pointerEvents="box-none"
            accessibilityRole="alert"
            accessibilityLiveRegion={isAssertive ? 'assertive' : 'polite'}
          >
            <View
              style={[
                styles.toastCard,
                { backgroundColor: config.bg, borderColor: config.border },
              ]}
            >
              <View style={styles.contentRow}>
                <Pressable
                  style={styles.bodyPressable}
                  onPress={shouldAutoDismiss ? handleTogglePause : undefined}
                  onFocus={handlePauseOnFocus}
                  onBlur={handleResumeOnBlur}
                  accessibilityHint={
                    shouldAutoDismiss
                      ? isPaused
                        ? 'Timer paused. Double tap to resume auto-dismiss.'
                        : 'Double tap to pause auto-dismiss timer.'
                      : undefined
                  }
                >
                  <Ionicons
                    name={config.icon}
                    size={24}
                    color={config.foreground}
                    style={styles.icon}
                    accessible={false}
                    importantForAccessibility="no-hide-descendants"
                  />
                  <View style={styles.textContainer}>
                    <Text style={[styles.title, { color: config.foreground }]}>
                      {titleText}
                    </Text>
                    <Text style={[styles.message, { color: colors.textPrimary }]}>
                      {toast.message}
                    </Text>
                    {shouldAutoDismiss && isPaused && (
                      <Text style={[styles.pausedHint, { color: colors.textSecondary }]}>
                        Paused • Tap to resume
                      </Text>
                    )}
                  </View>
                </Pressable>

                {shouldAutoDismiss && (
                  <TouchableOpacity
                    onPress={handleTogglePause}
                    style={styles.actionBtn}
                    hitSlop={{ top: 10, bottom: 10, left: 6, right: 6 }}
                    accessibilityRole="button"
                    accessibilityLabel={
                      isPaused ? 'Resume notification timer' : 'Pause notification timer'
                    }
                  >
                    <Ionicons
                      name={isPaused ? 'play' : 'pause'}
                      size={16}
                      color={colors.textSecondary}
                    />
                  </TouchableOpacity>
                )}

                <TouchableOpacity
                  onPress={dismissToast}
                  style={styles.closeBtn}
                  hitSlop={{ top: 10, bottom: 10, left: 10, right: 10 }}
                  accessibilityRole="button"
                  accessibilityLabel="Dismiss notification"
                >
                  <Ionicons name="close" size={18} color={colors.textSecondary} />
                </TouchableOpacity>
              </View>

              {shouldAutoDismiss && (
                <View style={styles.progressTrack}>
                  <Animated.View
                    style={[
                      styles.progressBar,
                      {
                        width: progressWidth,
                        backgroundColor: config.border,
                      },
                    ]}
                  />
                </View>
              )}
            </View>
          </Animated.View>
        );
      })() : null}
    </View>
  );
}

const styles = StyleSheet.create({
  liveRegionWrapper: {
    position: 'absolute',
    top: 0,
    left: 0,
    right: 0,
    zIndex: 99999,
    elevation: 99999,
  },
  toastContainer: {
    position: 'absolute',
    top: Platform.OS === 'ios' ? 50 : 35,
    left: 16,
    right: 16,
    zIndex: 99999,
    elevation: 99999,
    alignItems: 'center',
  },
  toastCard: {
    width: '100%',
    maxWidth: 420,
    borderRadius: 14,
    borderWidth: 1.5,
    overflow: 'hidden',
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 4 },
    shadowOpacity: 0.15,
    shadowRadius: 10,
    elevation: 6,
  },
  contentRow: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: 14,
    paddingVertical: 12,
  },
  bodyPressable: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
  },
  icon: {
    marginRight: 12,
  },
  textContainer: {
    flex: 1,
    paddingRight: 8,
  },
  title: {
    fontSize: 13,
    fontWeight: 'bold',
    marginBottom: 2,
  },
  message: {
    fontSize: 12,
    fontWeight: '500',
  },
  pausedHint: {
    fontSize: 11,
    marginTop: 3,
    fontStyle: 'italic',
  },
  actionBtn: {
    padding: 4,
    marginRight: 4,
  },
  closeBtn: {
    padding: 4,
  },
  progressTrack: {
    height: 3.5,
    width: '100%',
    backgroundColor: 'rgba(0,0,0,0.06)',
  },
  progressBar: {
    height: '100%',
  },
});
