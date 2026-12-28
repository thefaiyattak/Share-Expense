import React from 'react';
import { StyleProp, StyleSheet, View, ViewStyle } from 'react-native';
import { useResponsiveLayout } from '../hooks/useResponsiveLayout';

interface ResponsiveMetricGridProps {
  children: React.ReactNode;
  columns?: number;
  gap?: number;
  style?: StyleProp<ViewStyle>;
}

export default function ResponsiveMetricGrid({
  children,
  columns = 2,
  gap = 8,
  style,
}: ResponsiveMetricGridProps) {
  const { isLargeText } = useResponsiveLayout();
  const items = React.Children.toArray(children);

  if (isLargeText || columns <= 1) {
    return (
      <View style={[styles.stackContainer, { gap }, style]}>
        {items.map((child, idx) => (
          <View key={idx} style={styles.fullWidthItem}>
            {child}
          </View>
        ))}
      </View>
    );
  }

  const rows: React.ReactNode[][] = [];
  for (let i = 0; i < items.length; i += columns) {
    rows.push(items.slice(i, i + columns));
  }

  return (
    <View style={[styles.gridContainer, { gap }, style]}>
      {rows.map((rowItems, rowIdx) => (
        <View key={rowIdx} style={[styles.row, { gap }]}>
          {rowItems.map((child, colIdx) => (
            <View key={colIdx} style={styles.gridItem}>
              {child}
            </View>
          ))}
          {rowItems.length < columns &&
            Array.from({ length: columns - rowItems.length }).map((_, spacerIdx) => (
              <View key={`spacer-${spacerIdx}`} style={styles.gridItem} />
            ))}
        </View>
      ))}
    </View>
  );
}

const styles = StyleSheet.create({
  stackContainer: {
    flexDirection: 'column',
  },
  fullWidthItem: {
    width: '100%',
  },
  gridContainer: {
    flexDirection: 'column',
  },
  row: {
    flexDirection: 'row',
    alignItems: 'stretch',
  },
  gridItem: {
    flex: 1,
  },
});
