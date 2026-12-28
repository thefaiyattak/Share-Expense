import React, { useEffect, useRef } from 'react';
import {
  AccessibilityInfo,
  StyleProp,
  StyleSheet,
  Text,
  TouchableOpacity,
  View,
  ViewStyle,
} from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { useStore } from '../store/useStore';
import { getThemeColors } from '../utils/theme';

export interface FormErrorSummaryProps {
  error?: string | null;
  errors?: string[];
  title?: string;
  darkMode?: boolean;
  onDismiss?: () => void;
  style?: StyleProp<ViewStyle>;
}

export function FormErrorSummary({
  error,
  errors,
  title,
  darkMode: darkModeProp,
  onDismiss,
  style,
}: FormErrorSummaryProps) {
  const storeDarkMode = useStore((state) => state.darkMode);
  const darkMode = darkModeProp !== undefined ? darkModeProp : storeDarkMode;
  const colors = getThemeColors(darkMode);

  const messages = [
    ...(error && error.trim() ? [error.trim()] : []),
    ...(errors ? errors.map((e) => e.trim()).filter(Boolean) : []),
  ];

  const announcementText = messages.length > 0 ? (title ? `${title}. ${messages.join('. ')}` : messages.join('. ')) : '';
  const prevAnnouncementRef = useRef<string>('');

  useEffect(() => {
    if (announcementText && announcementText !== prevAnnouncementRef.current) {
      AccessibilityInfo.announceForAccessibility?.(announcementText);
    }
    prevAnnouncementRef.current = announcementText;
  }, [announcementText]);

  if (messages.length === 0) {
    return null;
  }

  return (
    <View
      accessibilityLiveRegion="assertive"
      accessibilityRole="alert"
      style={[
        styles.container,
        {
          backgroundColor: darkMode ? '#3E1F1F' : '#FFEBEE',
          borderColor: colors.error,
        },
        style,
      ]}
    >
      <Ionicons
        name="alert-circle"
        size={20}
        color={colors.error}
        style={styles.icon}
        accessibilityElementsHidden={true}
        importantForAccessibility="no"
      />
      <View style={styles.textContainer}>
        {title ? (
          <Text style={[styles.title, { color: colors.error }]}>{title}</Text>
        ) : null}
        {messages.map((msg, idx) => (
          <Text key={`${idx}-${msg}`} style={[styles.message, { color: colors.textPrimary }]}>
            {messages.length > 1 ? `• ${msg}` : msg}
          </Text>
        ))}
      </View>
      {onDismiss ? (
        <TouchableOpacity
          onPress={onDismiss}
          style={styles.dismissBtn}
          accessibilityRole="button"
          accessibilityLabel="Dismiss error"
          hitSlop={{ top: 10, bottom: 10, left: 10, right: 10 }}
        >
          <Ionicons name="close" size={16} color={colors.textSecondary} />
        </TouchableOpacity>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    borderRadius: 12,
    borderWidth: 1,
    paddingHorizontal: 12,
    paddingVertical: 10,
    marginBottom: 12,
    width: '100%',
  },
  icon: {
    marginRight: 10,
    marginTop: 1,
  },
  textContainer: {
    flex: 1,
  },
  title: {
    fontSize: 12,
    fontWeight: '700',
    marginBottom: 2,
  },
  message: {
    fontSize: 12,
    fontWeight: '500',
    lineHeight: 17,
  },
  dismissBtn: {
    padding: 4,
    marginLeft: 6,
  },
});

export default FormErrorSummary;
