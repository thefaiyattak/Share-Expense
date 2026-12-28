import React from 'react';
import { View, Text, StyleSheet } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import Svg, { Defs, Pattern, Rect, Line } from 'react-native-svg';

export interface BalanceStatusBarProps {
  isPositive: boolean;
  netAmount: number;
  referenceAmount: number;
  formattedAmount?: string;
  accentColor: string;
  trackColor: string;
  textSecondaryColor: string;
  memberName?: string;
}

export function computeBalanceFillPercent(netAmount: number, referenceAmount: number): number {
  const absNet = Math.abs(netAmount);
  if (absNet <= 0) return 0;
  const denom = Math.max(Math.abs(referenceAmount), absNet, 1);
  const rawPct = Math.round((absNet / denom) * 100);
  return Math.max(12, Math.min(100, rawPct));
}

const BalanceStatusBar: React.FC<BalanceStatusBarProps> = ({
  isPositive,
  netAmount,
  referenceAmount,
  formattedAmount,
  accentColor,
  trackColor,
  textSecondaryColor,
  memberName,
}) => {
  const rawId = React.useId();
  const patternId = `deficit_bar_${rawId.replace(/[^a-zA-Z0-9_-]/g, '')}`;

  const absNet = Math.abs(netAmount);
  const fillPct = computeBalanceFillPercent(netAmount, referenceAmount);
  const statusWord = isPositive ? 'Surplus' : 'Deficit';
  const iconName = isPositive ? 'arrow-up-circle' : 'arrow-down-circle';

  const ratioLabel = absNet === 0 ? 'Settled' : `${fillPct}%`;
  const a11ySummary = [
    memberName ? `${memberName}:` : null,
    statusWord,
    formattedAmount ? `of ${formattedAmount}` : null,
    absNet === 0 ? '(settled)' : `(${fillPct}% proportion)`,
  ]
    .filter(Boolean)
    .join(' ');

  return (
    <View
      style={styles.container}
      accessible={true}
      accessibilityRole="summary"
      accessibilityLabel={a11ySummary}
    >
      <View style={styles.labelRow}>
        <View style={styles.statusTag}>
          <Ionicons
            name={iconName}
            size={13}
            color={accentColor}
            style={{ marginRight: 4 }}
            accessibilityElementsHidden={true}
          />
          <Text style={[styles.statusText, { color: accentColor }]}>{statusWord}</Text>
        </View>
        <Text style={[styles.ratioText, { color: textSecondaryColor }]}>{ratioLabel}</Text>
      </View>

      <View
        style={[styles.track, { backgroundColor: trackColor }]}
        accessibilityElementsHidden={true}
        importantForAccessibility="no-hide-descendants"
      >
        {fillPct > 0 && isPositive && (
          <View
            style={[
              styles.solidFill,
              {
                width: `${fillPct}%`,
                backgroundColor: accentColor,
              },
            ]}
          />
        )}
        {fillPct > 0 && !isPositive && (
          <View
            style={[
              styles.stripedFillWrapper,
              {
                width: `${fillPct}%`,
                borderColor: accentColor,
              },
            ]}
          >
            <Svg width="100%" height="100%">
              <Defs>
                <Pattern id={patternId} width="6" height="6" patternUnits="userSpaceOnUse">
                  <Rect width="6" height="6" fill={accentColor} />
                  <Line x1="-1" y1="6" x2="6" y2="-1" stroke="rgba(255,255,255,0.75)" strokeWidth="1.6" />
                  <Line x1="2" y1="7" x2="7" y2="2" stroke="rgba(255,255,255,0.75)" strokeWidth="1.6" />
                </Pattern>
              </Defs>
              <Rect x="0" y="0" width="100%" height="100%" fill={`url(#${patternId})`} />
            </Svg>
          </View>
        )}
      </View>
    </View>
  );
};

const styles = StyleSheet.create({
  container: {
    marginTop: 10,
  },
  labelRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginBottom: 4,
  },
  statusTag: {
    flexDirection: 'row',
    alignItems: 'center',
  },
  statusText: {
    fontSize: 11,
    fontWeight: '700',
  },
  ratioText: {
    fontSize: 10.5,
    fontWeight: '600',
  },
  track: {
    height: 7,
    borderRadius: 3.5,
    overflow: 'hidden',
  },
  solidFill: {
    height: '100%',
    borderRadius: 3.5,
  },
  stripedFillWrapper: {
    height: '100%',
    borderRadius: 3.5,
    overflow: 'hidden',
    borderWidth: 0.75,
  },
});

export default BalanceStatusBar;
