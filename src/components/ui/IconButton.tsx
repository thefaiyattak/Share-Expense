import React from 'react';
import {
  TouchableOpacity,
  TouchableOpacityProps,
  AccessibilityRole,
  AccessibilityState,
  StyleProp,
  StyleSheet,
  TextStyle,
} from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { MIN_TOUCH_TARGET } from '../../utils/theme';

export type IoniconName = keyof typeof Ionicons.glyphMap;

export interface IconButtonProps
  extends Omit<TouchableOpacityProps, 'accessibilityLabel' | 'accessibilityRole'> {
  accessibilityLabel: string;
  accessibilityRole?: AccessibilityRole;
  accessibilityHint?: string;
  accessibilityState?: AccessibilityState;
  iconName?: IoniconName;
  iconSize?: number;
  iconColor?: string;
  iconStyle?: StyleProp<TextStyle>;
  children?: React.ReactNode;
}

export function IconButton({
  accessibilityLabel,
  accessibilityRole = 'button',
  accessibilityHint,
  accessibilityState,
  iconName,
  iconSize = 20,
  iconColor,
  iconStyle,
  disabled = false,
  activeOpacity = 0.7,
  style,
  children,
  ...rest
}: IconButtonProps) {
  const mergedState: AccessibilityState = {
    disabled: Boolean(disabled),
    ...accessibilityState,
  };

  return (
    <TouchableOpacity
      accessible={true}
      accessibilityRole={accessibilityRole}
      accessibilityLabel={accessibilityLabel}
      accessibilityHint={accessibilityHint}
      accessibilityState={mergedState}
      disabled={disabled}
      activeOpacity={activeOpacity}
      style={[
        styles.base,
        style,
        styles.minTarget,
        disabled && styles.disabled,
      ]}
      {...rest}
    >
      {iconName ? (
        <Ionicons
          name={iconName}
          size={iconSize}
          color={iconColor}
          style={iconStyle}
          accessible={false}
          importantForAccessibility="no-hide-descendants"
        />
      ) : null}
      {children}
    </TouchableOpacity>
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

export default IconButton;
