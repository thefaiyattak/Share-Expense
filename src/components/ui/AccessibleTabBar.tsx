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
import { IoniconName } from './IconButton';

export interface AccessibleTabItem<T extends string = string> {
  key: T;
  label: string;
  accessibilityLabel: string;
  accessibilityHint?: string;
  iconName?: IoniconName;
  iconSize?: number;
  activeIconColor?: string;
  inactiveIconColor?: string;
  activeTabStyle?: StyleProp<ViewStyle>;
  activeTextStyle?: StyleProp<TextStyle>;
  disabled?: boolean;
}

export interface AccessibleTabBarProps<T extends string = string> {
  tabs: readonly AccessibleTabItem<T>[];
  activeKey: T;
  onSelect: (key: T) => void;
  accessibilityLabel: string;
  containerStyle?: StyleProp<ViewStyle>;
  tabStyle?: StyleProp<ViewStyle>;
  activeTabStyle?: StyleProp<ViewStyle>;
  textStyle?: StyleProp<TextStyle>;
  activeTextStyle?: StyleProp<TextStyle>;
  iconStyle?: StyleProp<TextStyle>;
  activeOpacity?: number;
  testID?: string;
}

export function AccessibleTabBar<T extends string = string>({
  tabs,
  activeKey,
  onSelect,
  accessibilityLabel,
  containerStyle,
  tabStyle,
  activeTabStyle,
  textStyle,
  activeTextStyle,
  iconStyle,
  activeOpacity = 0.85,
  testID,
}: AccessibleTabBarProps<T>) {
  return (
    <View
      accessibilityRole="tablist"
      accessibilityLabel={accessibilityLabel}
      style={containerStyle}
      testID={testID}
    >
      {tabs.map((tab) => {
        const isSelected = tab.key === activeKey;
        const iconColor = isSelected ? tab.activeIconColor : tab.inactiveIconColor;

        return (
          <TouchableOpacity
            key={tab.key}
            accessible={true}
            accessibilityRole="tab"
            accessibilityLabel={tab.accessibilityLabel}
            accessibilityHint={tab.accessibilityHint}
            accessibilityState={{
              selected: isSelected,
              ...(tab.disabled !== undefined ? { disabled: Boolean(tab.disabled) } : {}),
            }}
            disabled={tab.disabled}
            activeOpacity={activeOpacity}
            onPress={() => onSelect(tab.key)}
            style={[
              tabStyle,
              isSelected && activeTabStyle,
              isSelected && tab.activeTabStyle,
            ]}
          >
            {tab.iconName ? (
              <Ionicons
                name={tab.iconName}
                size={tab.iconSize ?? 14}
                color={iconColor}
                style={iconStyle}
                accessible={false}
                importantForAccessibility="no-hide-descendants"
              />
            ) : null}
            <Text
              style={[
                textStyle,
                isSelected && activeTextStyle,
                isSelected && tab.activeTextStyle,
              ]}
              accessible={false}
              importantForAccessibility="no"
            >
              {tab.label}
            </Text>
          </TouchableOpacity>
        );
      })}
    </View>
  );
}

export default AccessibleTabBar;
