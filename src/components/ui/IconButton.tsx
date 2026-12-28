import React from 'react';
import {
  AccessibilityState,
  GestureResponderEvent,
  Pressable,
  StyleProp,
  StyleSheet,
  ViewStyle,
} from 'react-native';
import { MIN_TOUCH_TARGET } from '../../utils/theme';

export interface IconButtonProps {
  onPress: (event: GestureResponderEvent) => void;
  accessibilityLabel: string;
  accessibilityHint?: string;
  accessibilityState?: AccessibilityState;
  children: React.ReactNode;
  style?: StyleProp<ViewStyle>;
  disabled?: boolean;
  activeOpacity?: number;
  testID?: string;
}

export default function IconButton({
  onPress,
  accessibilityLabel,
  accessibilityHint,
  accessibilityState,
  children,
  style,
  disabled = false,
  activeOpacity = 0.7,
  testID,
}: IconButtonProps) {
  return (
    <Pressable
      onPress={onPress}
      disabled={disabled}
      accessibilityRole="button"
      accessibilityLabel={accessibilityLabel}
      accessibilityHint={accessibilityHint}
      accessibilityState={{ disabled, ...accessibilityState }}
      testID={testID}
      style={({ pressed }) => [
        styles.base,
        style,
        styles.minTarget,
        pressed && !disabled && { opacity: activeOpacity },
        disabled && styles.disabled,
      ]}
    >
      {children}
    </Pressable>
  );
}

const styles = StyleSheet.create({
  base: {
    alignItems: 'center',
    justifyContent: 'center',
  },
  minTarget: {
    minWidth: MIN_TOUCH_TARGET,
    minHeight: MIN_TOUCH_TARGET,
  },
  disabled: {
    opacity: 0.4,
  },
});
