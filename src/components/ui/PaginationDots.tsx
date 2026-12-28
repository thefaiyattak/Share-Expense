import React from 'react';
import {
  Pressable,
  StyleProp,
  StyleSheet,
  View,
  ViewStyle,
} from 'react-native';
import { WCAG_MIN_TARGET } from '../../utils/theme';

export interface PaginationDotsProps {
  count: number;
  activeIndex: number;
  activeColor: string;
  inactiveColor: string;
  onSelect?: (index: number) => void;
  interactive?: boolean;
  style?: StyleProp<ViewStyle>;
  testID?: string;
}

export default function PaginationDots({
  count,
  activeIndex,
  activeColor,
  inactiveColor,
  onSelect,
  interactive = Boolean(onSelect),
  style,
  testID,
}: PaginationDotsProps) {
  const isInteractive = interactive && typeof onSelect === 'function';

  if (!isInteractive) {
    return (
      <View
        style={[styles.nonInteractiveContainer, style]}
        accessible={true}
        accessibilityRole="text"
        accessibilityLabel={`Slide ${activeIndex + 1} of ${count}`}
        testID={testID}
      >
        {Array.from({ length: count }).map((_, idx) => {
          const isActive = activeIndex === idx;
          return (
            <View
              key={idx}
              style={[
                styles.dot,
                {
                  width: isActive ? 20 : 8,
                  backgroundColor: isActive ? activeColor : inactiveColor,
                },
              ]}
            />
          );
        })}
      </View>
    );
  }

  return (
    <View style={[styles.interactiveContainer, style]} testID={testID}>
      {Array.from({ length: count }).map((_, idx) => {
        const isActive = activeIndex === idx;
        return (
          <Pressable
            key={idx}
            onPress={() => onSelect(idx)}
            accessibilityRole="button"
            accessibilityLabel={`Go to slide ${idx + 1} of ${count}`}
            accessibilityState={{ selected: isActive }}
            style={({ pressed }) => [
              styles.dotTouchTarget,
              pressed && styles.pressed,
            ]}
          >
            <View
              style={[
                styles.dot,
                {
                  width: isActive ? 18 : 8,
                  backgroundColor: isActive ? activeColor : inactiveColor,
                },
              ]}
            />
          </Pressable>
        );
      })}
    </View>
  );
}

const styles = StyleSheet.create({
  interactiveContainer: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    alignItems: 'center',
    justifyContent: 'center',
    marginVertical: 8,
    gap: 4,
  },
  nonInteractiveContainer: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    marginVertical: 12,
    gap: 6,
  },
  dotTouchTarget: {
    minWidth: WCAG_MIN_TARGET,
    minHeight: WCAG_MIN_TARGET,
    alignItems: 'center',
    justifyContent: 'center',
  },
  dot: {
    height: 8,
    borderRadius: 4,
  },
  pressed: {
    opacity: 0.6,
  },
});
