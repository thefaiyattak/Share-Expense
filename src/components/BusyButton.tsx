import React from 'react';
import {
  ActivityIndicator,
  StyleProp,
  TouchableOpacity,
  TouchableOpacityProps,
  ViewStyle,
} from 'react-native';

export interface BusyButtonProps
  extends Omit<TouchableOpacityProps, 'accessibilityRole'> {
  loading?: boolean;
  loadingLabel?: string;
  indicatorColor?: string;
  indicatorSize?: 'small' | 'large' | number;
  style?: StyleProp<ViewStyle>;
  children: React.ReactNode;
}

export const BusyButton: React.FC<BusyButtonProps> = ({
  loading = false,
  loadingLabel = 'Loading',
  indicatorColor = '#FFFFFF',
  indicatorSize = 'small',
  disabled = false,
  accessibilityState,
  accessibilityLabel,
  children,
  ...rest
}) => {
  const isDisabled = Boolean(disabled || loading);

  return (
    <TouchableOpacity
      {...rest}
      disabled={isDisabled}
      accessibilityRole="button"
      accessibilityLabel={loading ? loadingLabel : accessibilityLabel}
      accessibilityState={{
        ...accessibilityState,
        busy: loading,
        disabled: isDisabled,
      }}
    >
      {loading ? (
        <ActivityIndicator
          color={indicatorColor}
          size={indicatorSize}
          accessibilityRole="progressbar"
          accessibilityLabel={loadingLabel}
        />
      ) : (
        children
      )}
    </TouchableOpacity>
  );
};
