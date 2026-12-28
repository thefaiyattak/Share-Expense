import React from 'react';
import {
  AccessibilityActionEvent,
  AccessibilityValue,
  StyleProp,
  View,
  ViewProps,
  ViewStyle,
} from 'react-native';

type ForwardedContainerProps = Omit<
  ViewProps,
  | 'style'
  | 'accessible'
  | 'accessibilityRole'
  | 'accessibilityLabel'
  | 'accessibilityHint'
  | 'accessibilityValue'
  | 'accessibilityActions'
  | 'onAccessibilityAction'
>;

type BaseAccessibleChartContainerProps = {
  summaryLabel: string;
  accessibilityHint?: string;
  style?: StyleProp<ViewStyle>;
  contentStyle?: StyleProp<ViewStyle>;
  containerProps?: ForwardedContainerProps;
  children: React.ReactNode;
};

export type SummaryChartContainerProps = BaseAccessibleChartContainerProps & {
  mode: 'summary';
  accessibilityValue?: never;
  onIncrement?: never;
  onDecrement?: never;
};

export type ProgressbarChartContainerProps =
  BaseAccessibleChartContainerProps & {
    mode: 'progressbar';
    accessibilityValue: AccessibilityValue;
    onIncrement?: never;
    onDecrement?: never;
  };

export type AdjustableChartContainerProps =
  BaseAccessibleChartContainerProps & {
    mode: 'adjustable';
    accessibilityValue?: AccessibilityValue;
    onIncrement: () => void;
    onDecrement: () => void;
    incrementLabel?: string;
    decrementLabel?: string;
  };

export type AccessibleChartContainerProps =
  | SummaryChartContainerProps
  | ProgressbarChartContainerProps
  | AdjustableChartContainerProps;

/**
 * Accessible chart container primitive enforcing WCAG 2.2 SC 1.1.1 & SC 4.1.2.
 * Hides raw react-native-svg subtrees from assistive technology
 * (`importantForAccessibility="no-hide-descendants"` and `accessibilityElementsHidden={true}`)
 * while exposing a structured summary, progressbar value, or adjustable actions
 * on the outer chart region.
 */
export function AccessibleChartContainer(props: AccessibleChartContainerProps) {
  const {
    summaryLabel,
    accessibilityHint,
    style,
    contentStyle,
    containerProps,
    children,
  } = props;

  const hiddenSvgSubtree = (
    <View
      style={contentStyle}
      importantForAccessibility="no-hide-descendants"
      accessibilityElementsHidden={true}
    >
      {children}
    </View>
  );

  if (props.mode === 'progressbar') {
    return (
      <View
        {...containerProps}
        style={style}
        accessible={true}
        accessibilityRole="progressbar"
        accessibilityLabel={summaryLabel}
        accessibilityHint={accessibilityHint}
        accessibilityValue={props.accessibilityValue}
      >
        {hiddenSvgSubtree}
      </View>
    );
  }

  if (props.mode === 'adjustable') {
    const handleAccessibilityAction = (event: AccessibilityActionEvent) => {
      switch (event.nativeEvent.actionName) {
        case 'increment':
          props.onIncrement();
          break;
        case 'decrement':
          props.onDecrement();
          break;
      }
    };

    return (
      <View
        {...containerProps}
        style={style}
        accessible={true}
        accessibilityRole="adjustable"
        accessibilityLabel={summaryLabel}
        accessibilityHint={accessibilityHint}
        accessibilityValue={props.accessibilityValue}
        accessibilityActions={[
          { name: 'increment', label: props.incrementLabel || 'Next' },
          { name: 'decrement', label: props.decrementLabel || 'Previous' },
        ]}
        onAccessibilityAction={handleAccessibilityAction}
      >
        {hiddenSvgSubtree}
      </View>
    );
  }

  return (
    <View
      {...containerProps}
      style={style}
      accessible={true}
      accessibilityRole="summary"
      accessibilityLabel={summaryLabel}
      accessibilityHint={accessibilityHint}
    >
      {hiddenSvgSubtree}
    </View>
  );
}

export default AccessibleChartContainer;
