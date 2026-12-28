import React from 'react';
import {
  TouchableOpacity,
  TouchableOpacityProps,
  AccessibilityRole,
  AccessibilityState,
  StyleProp,
  TextStyle,
} from 'react-native';
import { Ionicons } from '@expo/vector-icons';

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
  disabled,
  children,
  ...rest
}: IconButtonProps) {
  const mergedState: AccessibilityState | undefined =
    disabled !== undefined || accessibilityState
      ? {
          ...(disabled !== undefined ? { disabled: Boolean(disabled) } : {}),
          ...accessibilityState,
        }
      : undefined;

  return (
    <TouchableOpacity
      accessible={true}
      accessibilityRole={accessibilityRole}
      accessibilityLabel={accessibilityLabel}
      accessibilityHint={accessibilityHint}
      accessibilityState={mergedState}
      disabled={disabled}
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

export default IconButton;
