import React from 'react';
import {
  StyleProp,
  Text,
  TextStyle,
  TouchableOpacity,
  View,
  ViewStyle,
} from 'react-native';
import { Ionicons } from '@expo/vector-icons';

export interface AccessibleCheckRowProps {
  accessibilityLabel: string;
  accessibilityHint?: string;
  label: string;
  checked: boolean;
  onPress: () => void;
  disabled?: boolean;
  leadingElement?: React.ReactNode;
  style?: StyleProp<ViewStyle>;
  checkedStyle?: StyleProp<ViewStyle>;
  labelStyle?: StyleProp<TextStyle>;
  checkedLabelStyle?: StyleProp<TextStyle>;
  checkedIconColor: string;
  uncheckedIconColor: string;
  checkboxSize?: number;
  activeOpacity?: number;
  numberOfLines?: number;
  testID?: string;
}

export function AccessibleCheckRow({
  accessibilityLabel,
  accessibilityHint,
  label,
  checked,
  onPress,
  disabled = false,
  leadingElement,
  style,
  checkedStyle,
  labelStyle,
  checkedLabelStyle,
  checkedIconColor,
  uncheckedIconColor,
  checkboxSize = 18,
  activeOpacity = 0.7,
  numberOfLines = 1,
  testID,
}: AccessibleCheckRowProps) {
  return (
    <TouchableOpacity
      accessible={true}
      accessibilityRole="checkbox"
      accessibilityLabel={accessibilityLabel}
      accessibilityHint={accessibilityHint}
      accessibilityState={{ checked, disabled }}
      disabled={disabled}
      onPress={onPress}
      activeOpacity={activeOpacity}
      style={[style, checked && checkedStyle]}
      testID={testID}
    >
      {leadingElement ? (
        <View accessible={false} importantForAccessibility="no-hide-descendants">
          {leadingElement}
        </View>
      ) : null}

      <Text
        style={[labelStyle, checked && checkedLabelStyle]}
        numberOfLines={numberOfLines}
        accessible={false}
        importantForAccessibility="no"
      >
        {label}
      </Text>

      <Ionicons
        name={checked ? 'checkbox' : 'square-outline'}
        size={checkboxSize}
        color={checked ? checkedIconColor : uncheckedIconColor}
        accessible={false}
        importantForAccessibility="no-hide-descendants"
      />
    </TouchableOpacity>
  );
}

export default AccessibleCheckRow;
