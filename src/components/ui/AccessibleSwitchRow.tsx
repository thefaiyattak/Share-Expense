import React from 'react';
import {
  StyleSheet,
  Switch,
  SwitchProps,
  Text,
  TextStyle,
  TouchableOpacity,
  View,
  ViewStyle,
  StyleProp,
} from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { IoniconName } from './IconButton';

export interface AccessibleSwitchRowProps {
  accessibilityLabel: string;
  accessibilityHint?: string;
  label: string;
  subtitle?: string;
  value: boolean;
  onValueChange: (value: boolean) => void;
  disabled?: boolean;
  iconName?: IoniconName;
  iconSize?: number;
  iconColor?: string;
  iconStyle?: StyleProp<TextStyle>;
  trackColor?: SwitchProps['trackColor'];
  thumbColor?: SwitchProps['thumbColor'];
  style?: StyleProp<ViewStyle>;
  textContainerStyle?: StyleProp<ViewStyle>;
  labelStyle?: StyleProp<TextStyle>;
  subtitleStyle?: StyleProp<TextStyle>;
  activeOpacity?: number;
  testID?: string;
}

export function AccessibleSwitchRow({
  accessibilityLabel,
  accessibilityHint,
  label,
  subtitle,
  value,
  onValueChange,
  disabled = false,
  iconName,
  iconSize = 20,
  iconColor,
  iconStyle,
  trackColor,
  thumbColor,
  style,
  textContainerStyle,
  labelStyle,
  subtitleStyle,
  activeOpacity = 0.7,
  testID,
}: AccessibleSwitchRowProps) {
  const handlePress = () => {
    if (!disabled) {
      onValueChange(!value);
    }
  };

  return (
    <TouchableOpacity
      accessible={true}
      accessibilityRole="switch"
      accessibilityLabel={accessibilityLabel}
      accessibilityHint={accessibilityHint}
      accessibilityState={{ checked: value, disabled }}
      disabled={disabled}
      onPress={handlePress}
      activeOpacity={activeOpacity}
      style={[styles.row, style]}
      testID={testID}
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

      <View
        style={[styles.textContainer, textContainerStyle]}
        accessible={false}
        importantForAccessibility="no-hide-descendants"
      >
        <Text style={labelStyle} accessible={false} importantForAccessibility="no">
          {label}
        </Text>
        {subtitle ? (
          <Text style={subtitleStyle} accessible={false} importantForAccessibility="no">
            {subtitle}
          </Text>
        ) : null}
      </View>

      <Switch
        value={value}
        onValueChange={onValueChange}
        disabled={disabled}
        trackColor={trackColor}
        thumbColor={thumbColor}
        accessible={false}
        importantForAccessibility="no"
      />
    </TouchableOpacity>
  );
}

const styles = StyleSheet.create({
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  textContainer: {
    flex: 1,
  },
});

export default AccessibleSwitchRow;
