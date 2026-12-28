import React, { useEffect, useRef } from 'react';
import { 
  StyleSheet, 
  View, 
  Text, 
  Animated, 
  TouchableOpacity, 
  Platform 
} from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { useShallow } from 'zustand/react/shallow';
import { useStore, ToastType } from '../store/useStore';
import { getThemeColors } from '../utils/theme';
import { IconButton } from './ui';

export default function CustomToast() {
  const { toast, darkMode } = useStore(
    useShallow((s) => ({
      toast: s.toast,
      darkMode: s.darkMode,
    }))
  );
  const hideToast = useStore.getState().hideToast;
  const colors = getThemeColors(darkMode);

  const translateY = useRef(new Animated.Value(-120)).current;
  const progressAnim = useRef(new Animated.Value(1)).current;

  useEffect(() => {
    if (toast) {
      // Reset animation states
      translateY.setValue(-120);
      progressAnim.setValue(1);

      // Slide down in 300ms
      Animated.spring(translateY, {
        toValue: 0,
        tension: 80,
        friction: 10,
        useNativeDriver: true,
      }).start();

      // Progress bar shrinks from 1 to 0 over 3000ms (3 seconds)
      Animated.timing(progressAnim, {
        toValue: 0,
        duration: 3000,
        useNativeDriver: false,
      }).start(({ finished }) => {
        if (finished) {
          dismissToast();
        }
      });
    }
  }, [toast]);

  const dismissToast = () => {
    Animated.timing(translateY, {
      toValue: -120,
      duration: 250,
      useNativeDriver: true,
    }).start(() => {
      hideToast();
    });
  };

  if (!toast) return null;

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

  const config = getToastConfig(toast.type);
  const titleText = toast.title || config.defaultTitle;

  const progressWidth = progressAnim.interpolate({
    inputRange: [0, 1],
    outputRange: ['0%', '100%'],
  });

  return (
    <Animated.View
      style={[
        styles.toastContainer,
        {
          transform: [{ translateY }],
        },
      ]}
      pointerEvents="box-none"
    >
      <View style={[styles.toastCard, { backgroundColor: config.bg, borderColor: config.border }]}>
        <View style={styles.contentRow}>
          <Ionicons name={config.icon} size={24} color={config.foreground} style={styles.icon} accessible={false} importantForAccessibility="no-hide-descendants" />
          <View style={styles.textContainer}>
            <Text style={[styles.title, { color: config.foreground }]}>{titleText}</Text>
            <Text style={[styles.message, { color: colors.textPrimary }]}>{toast.message}</Text>
          </View>
          <IconButton
            accessibilityLabel="Dismiss notification"
            iconName="close"
            iconSize={18}
            iconColor={colors.textSecondary}
            onPress={dismissToast}
            style={styles.closeBtn}
            hitSlop={{ top: 10, bottom: 10, left: 10, right: 10 }}
          />
        </View>

        {/* 3 Seconds Progress Bar */}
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
      </View>
    </Animated.View>
  );
}

const styles = StyleSheet.create({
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
