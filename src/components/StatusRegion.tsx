import React, { useEffect, useRef } from 'react';
import {
  AccessibilityInfo,
  Platform,
  View,
  ViewProps,
} from 'react-native';

export interface StatusRegionProps
  extends Omit<ViewProps, 'accessibilityLiveRegion' | 'accessibilityRole' | 'role'> {
  /**
   * Status message announced via AccessibilityInfo on iOS when it changes.
   */
  message?: string;
  /**
   * Live region politeness level ('polite' by default, 'assertive' for errors/alerts).
   */
  politeness?: 'polite' | 'assertive';
  /**
   * Explicit accessibility role; defaults to 'alert' when politeness is 'assertive', otherwise 'text'.
   */
  role?: 'text' | 'alert';
  /**
   * When true, announces the initial non-empty message on mount on iOS.
   * Defaults to false so initial screen renders do not spam announcements.
   */
  announceOnMount?: boolean;
  children?: React.ReactNode;
}

export const StatusRegion: React.FC<StatusRegionProps> = ({
  message,
  politeness = 'polite',
  role,
  announceOnMount = false,
  accessibilityLabel,
  children,
  ...rest
}) => {
  const hasMountedRef = useRef(false);
  const prevMessageRef = useRef<string>('');

  const resolvedRole = role ?? (politeness === 'assertive' ? 'alert' : 'text');

  useEffect(() => {
    const trimmed = message?.trim() ?? '';

    if (!hasMountedRef.current) {
      hasMountedRef.current = true;
      prevMessageRef.current = trimmed;
      if (announceOnMount && Platform.OS === 'ios' && trimmed) {
        AccessibilityInfo.announceForAccessibility(trimmed);
      }
      return;
    }

    if (trimmed !== prevMessageRef.current) {
      prevMessageRef.current = trimmed;
      if (Platform.OS === 'ios' && trimmed) {
        AccessibilityInfo.announceForAccessibility(trimmed);
      }
    }
  }, [message, announceOnMount]);

  return (
    <View
      {...rest}
      accessibilityLiveRegion={politeness}
      accessibilityRole={resolvedRole}
      accessibilityLabel={accessibilityLabel ?? (children ? undefined : message)}
    >
      {children}
    </View>
  );
};
