import React from 'react';
import { View, Text, StyleSheet } from 'react-native';
import { Ionicons } from '@expo/vector-icons';

export interface StatusBadgeProps {
  label: string;
  accentColor: string;
  backgroundColor?: string;
  iconName?: keyof typeof Ionicons.glyphMap;
  accessibilityLabel?: string;
}

const StatusBadge: React.FC<StatusBadgeProps> = ({
  label,
  accentColor,
  backgroundColor,
  iconName = 'ellipse',
  accessibilityLabel,
}) => {
  const pillBg = backgroundColor ?? `${accentColor}1A`;

  return (
    <View
      accessible={true}
      accessibilityRole="text"
      accessibilityLabel={accessibilityLabel ?? label}
      style={[
        styles.pill,
        {
          backgroundColor: pillBg,
          borderColor: `${accentColor}40`,
        },
      ]}
    >
      <Ionicons
        name={iconName}
        size={8}
        color={accentColor}
        style={styles.icon}
        accessibilityElementsHidden={true}
      />
      <Text style={[styles.label, { color: accentColor }]}>{label}</Text>
    </View>
  );
};

const styles = StyleSheet.create({
  pill: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: 7,
    paddingVertical: 2,
    borderRadius: 999,
    borderWidth: StyleSheet.hairlineWidth,
  },
  icon: {
    marginRight: 4,
  },
  label: {
    fontSize: 10,
    fontWeight: '800',
    letterSpacing: 0.2,
  },
});

export default StatusBadge;
