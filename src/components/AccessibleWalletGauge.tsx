import React from 'react';
import { View, Text, TouchableOpacity, StyleSheet } from 'react-native';
import Svg, { Defs, Pattern, Rect, Line, Circle, Path, Polygon } from 'react-native-svg';
import { describeDonutSlicePath } from './AccessibleDonutChart';

export type WalletGaugeSegment = 'added' | 'spent' | 'left';

export interface AccessibleWalletGaugeProps {
  addedAmount: number;
  spentAmount: number;
  leftAmount: number;
  formatAmount: (val: number) => string;
  selectedSegment: WalletGaugeSegment | null;
  onSelectSegment: (segment: WalletGaugeSegment) => void;
  colors: {
    textPrimary: string;
    textSecondary: string;
    divider: string;
    cardBg: string;
    financial: {
      walletDeposit: string;
      walletDepositLight: string;
      spent: string;
      spentLight: string;
      walletLeft: string;
      walletLeftLight: string;
      deficit: string;
      deficitLight: string;
    };
  };
}

export function computeWalletGaugeAngles(addedAmount: number, spentAmount: number, leftAmount: number) {
  const spentPct = addedAmount > 0 ? Math.max(0, Math.min(spentAmount / addedAmount, 1)) : 0;
  const leftPct = addedAmount > 0 ? Math.max(0, Math.min(leftAmount / addedAmount, 1)) : 0;
  const hasBoth = spentPct > 0 && leftPct > 0;
  const gapDeg = hasBoth ? 6 : 0;
  const availableDeg = 360 - (hasBoth ? gapDeg * 2 : 0);

  const spentStart = hasBoth ? gapDeg / 2 : 0;
  const spentSweep = spentPct * availableDeg;
  const spentEnd = spentStart + spentSweep;

  const leftStart = hasBoth ? spentEnd + gapDeg : 0;
  const leftSweep = leftPct * availableDeg;
  const leftEnd = leftStart + leftSweep;

  return {
    spentPct,
    leftPct,
    hasBoth,
    spentStart,
    spentEnd,
    leftStart,
    leftEnd,
  };
}

const GaugeLegendShapeIcon: React.FC<{
  segment: WalletGaugeSegment;
  color: string;
  patternId: string;
}> = ({ segment, color, patternId }) => {
  return (
    <Svg
      width="16"
      height="16"
      viewBox="0 0 16 16"
      style={{ marginRight: 8 }}
      accessibilityElementsHidden={true}
      importantForAccessibility="no-hide-descendants"
    >
      {segment === 'added' && (
        <Circle
          cx="8"
          cy="8"
          r="5.5"
          fill="none"
          stroke={color}
          strokeWidth="2.2"
          strokeDasharray="2.2 2"
        />
      )}
      {segment === 'spent' && (
        <Rect x="2.5" y="2.5" width="11" height="11" rx="2" fill={color} />
      )}
      {segment === 'left' && (
        <Defs>
          <Pattern id={patternId} width="4" height="4" patternUnits="userSpaceOnUse">
            <Rect width="4" height="4" fill={color} />
            <Line x1="-1" y1="4" x2="4" y2="-1" stroke="rgba(255,255,255,0.8)" strokeWidth="1.2" />
          </Pattern>
        </Defs>
      )}
      {segment === 'left' && (
        <Polygon
          points="8,1.5 14.5,8 8,14.5 1.5,8"
          fill={`url(#${patternId})`}
          stroke={color}
          strokeWidth="1"
        />
      )}
    </Svg>
  );
};

const AccessibleWalletGauge: React.FC<AccessibleWalletGaugeProps> = ({
  addedAmount,
  spentAmount,
  leftAmount,
  formatAmount,
  selectedSegment,
  onSelectSegment,
  colors,
}) => {
  const rawId = React.useId();
  const safeId = `wg_${rawId.replace(/[^a-zA-Z0-9_-]/g, '')}`;
  const leftPatternId = `${safeId}_left_pat`;
  const leftIconPatternId = `${safeId}_left_icon_pat`;

  const { spentPct, leftPct, spentStart, spentEnd, leftStart, leftEnd } = React.useMemo(
    () => computeWalletGaugeAngles(addedAmount, spentAmount, leftAmount),
    [addedAmount, spentAmount, leftAmount]
  );

  const usageRounded = Math.round(spentPct * 100);
  const leftRounded = Math.round(leftPct * 100);
  const leftColor = leftAmount >= 0 ? colors.financial.walletLeft : colors.financial.deficit;
  const leftBgLight = leftAmount >= 0 ? colors.financial.walletLeftLight : colors.financial.deficitLight;

  const gaugeSummaryLabel = `Wallet usage gauge: ${usageRounded}% used. Added ${formatAmount(addedAmount)}, Spent ${formatAmount(spentAmount)} (${usageRounded}%), Left ${formatAmount(leftAmount)} (${leftRounded}%).`;

  const innerR = 29;
  const baseOuterR = 38;
  const spentOuterR = selectedSegment === 'spent' ? 41 : baseOuterR;
  const leftOuterR = selectedSegment === 'left' ? 41 : baseOuterR;

  const spentPath =
    spentPct > 0 ? describeDonutSlicePath(50, 50, innerR, spentOuterR, spentStart, spentEnd) : '';
  const leftPath =
    leftPct > 0 ? describeDonutSlicePath(50, 50, innerR, leftOuterR, leftStart, leftEnd) : '';

  return (
    <View>
      <View style={styles.gaugeContainer}>
        <View
          style={styles.gaugeSvg}
          accessible={true}
          accessibilityRole="image"
          accessibilityLabel={gaugeSummaryLabel}
        >
          <Svg
            height="104"
            width="104"
            viewBox="0 0 100 100"
            accessibilityElementsHidden={true}
            importantForAccessibility="no-hide-descendants"
          >
            <Defs>
              <Pattern id={leftPatternId} width="6" height="6" patternUnits="userSpaceOnUse">
                <Rect width="6" height="6" fill={leftColor} />
                <Line x1="-1" y1="6" x2="6" y2="-1" stroke="rgba(255,255,255,0.8)" strokeWidth="1.6" />
                <Line x1="2" y1="7" x2="7" y2="2" stroke="rgba(255,255,255,0.8)" strokeWidth="1.6" />
              </Pattern>
            </Defs>

            {/* Outer Dotted Reference Ring (Added - 100%) */}
            <Circle
              cx="50"
              cy="50"
              r="44.5"
              fill="transparent"
              stroke={colors.financial.walletDeposit}
              strokeWidth={selectedSegment === 'added' ? '3.4' : '2.2'}
              strokeDasharray="2.5 2.5"
              opacity={selectedSegment === 'added' ? 1 : 0.75}
              onPress={() => onSelectSegment('added')}
            />

            {/* Subtle Base Track when Spent + Left < 100% */}
            <Circle
              cx="50"
              cy="50"
              r="33.5"
              fill="transparent"
              stroke={colors.divider}
              strokeWidth="8.5"
              opacity={0.45}
              onPress={() => onSelectSegment('added')}
            />

            {/* Spent Arc (Solid Fill) */}
            {spentPct > 0 && (
              <Path
                d={spentPath}
                fill={colors.financial.spent}
                fillRule={spentPct >= 0.999 ? 'evenodd' : 'nonzero'}
                stroke={colors.cardBg}
                strokeWidth="1.6"
                onPress={() => onSelectSegment('spent')}
              />
            )}

            {/* Left Arc (Diagonal-Striped Pattern Fill) */}
            {leftPct > 0 && (
              <Path
                d={leftPath}
                fill={`url(#${leftPatternId})`}
                fillRule={leftPct >= 0.999 ? 'evenodd' : 'nonzero'}
                stroke={colors.cardBg}
                strokeWidth="1.6"
                onPress={() => onSelectSegment('left')}
              />
            )}
          </Svg>

          <View
            style={styles.gaugeTextOverlay}
            pointerEvents="none"
            accessibilityElementsHidden={true}
            importantForAccessibility="no-hide-descendants"
          >
            <Text style={[styles.gaugeText, { color: colors.textPrimary }]}>{usageRounded}%</Text>
          </View>
        </View>

        <View style={styles.gaugeDetails}>
          <TouchableOpacity
            accessibilityRole="button"
            accessibilityState={{ selected: selectedSegment === 'added' }}
            accessibilityLabel={`Added 100%, ${formatAmount(addedAmount)}`}
            style={[
              styles.gaugeRow,
              selectedSegment === 'added' && {
                backgroundColor: colors.financial.walletDepositLight,
                borderRadius: 6,
                paddingHorizontal: 6,
                paddingVertical: 4,
              },
            ]}
            onPress={() => onSelectSegment('added')}
          >
            <GaugeLegendShapeIcon
              segment="added"
              color={colors.financial.walletDeposit}
              patternId={`${safeId}_add_icon`}
            />
            <Text style={[styles.gaugeLabel, { color: colors.textSecondary }]}>Added (100%)</Text>
            <Text style={[styles.gaugeValue, { color: colors.textPrimary }]}>
              {formatAmount(addedAmount)}
            </Text>
          </TouchableOpacity>

          <TouchableOpacity
            accessibilityRole="button"
            accessibilityState={{ selected: selectedSegment === 'spent' }}
            accessibilityLabel={`Spent ${usageRounded}%, ${formatAmount(spentAmount)}`}
            style={[
              styles.gaugeRow,
              selectedSegment === 'spent' && {
                backgroundColor: colors.financial.spentLight,
                borderRadius: 6,
                paddingHorizontal: 6,
                paddingVertical: 4,
              },
            ]}
            onPress={() => onSelectSegment('spent')}
          >
            <GaugeLegendShapeIcon
              segment="spent"
              color={colors.financial.spent}
              patternId={`${safeId}_spent_icon`}
            />
            <Text style={[styles.gaugeLabel, { color: colors.textSecondary }]}>
              Spent ({usageRounded}%)
            </Text>
            <Text style={[styles.gaugeValue, { color: colors.textPrimary }]}>
              {formatAmount(spentAmount)}
            </Text>
          </TouchableOpacity>

          <TouchableOpacity
            accessibilityRole="button"
            accessibilityState={{ selected: selectedSegment === 'left' }}
            accessibilityLabel={`Left ${leftRounded}%, ${formatAmount(leftAmount)}`}
            style={[
              styles.gaugeRow,
              styles.gaugeRowTotal,
              { borderTopColor: colors.divider },
              selectedSegment === 'left' && {
                backgroundColor: leftBgLight,
                borderRadius: 6,
                paddingHorizontal: 6,
                paddingVertical: 4,
              },
            ]}
            onPress={() => onSelectSegment('left')}
          >
            <GaugeLegendShapeIcon
              segment="left"
              color={leftColor}
              patternId={leftIconPatternId}
            />
            <Text style={[styles.gaugeLabel, { color: colors.textSecondary }]}>
              Left ({leftRounded}%)
            </Text>
            <Text style={[styles.gaugeValue, { fontWeight: 'bold', color: leftColor }]}>
              {formatAmount(leftAmount)}
            </Text>
          </TouchableOpacity>
        </View>
      </View>

      {selectedSegment === 'added' && (
        <View
          accessible={true}
          accessibilityRole="summary"
          style={[styles.detailCard, { backgroundColor: colors.financial.walletDepositLight }]}
        >
          <Text style={[styles.detailTitle, { color: colors.financial.walletDeposit }]}>
            Total Wallet Balance Added
          </Text>
          <Text style={[styles.detailValue, { color: colors.financial.walletDeposit }]}>
            {formatAmount(addedAmount)}
          </Text>
        </View>
      )}

      {selectedSegment === 'spent' && (
        <View
          accessible={true}
          accessibilityRole="summary"
          style={[styles.detailCard, { backgroundColor: colors.financial.spentLight }]}
        >
          <Text style={[styles.detailTitle, { color: colors.financial.spent }]}>
            Total Amount Spent
          </Text>
          <Text style={[styles.detailValue, { color: colors.financial.spent }]}>
            {formatAmount(spentAmount)} ({usageRounded}% of total wallet)
          </Text>
        </View>
      )}

      {selectedSegment === 'left' && (
        <View
          accessible={true}
          accessibilityRole="summary"
          style={[styles.detailCard, { backgroundColor: leftBgLight }]}
        >
          <Text style={[styles.detailTitle, { color: leftColor }]}>Remaining Wallet Balance</Text>
          <Text style={[styles.detailValue, { color: leftColor }]}>
            {formatAmount(leftAmount)} ({leftRounded}% available)
          </Text>
        </View>
      )}
    </View>
  );
};

const styles = StyleSheet.create({
  gaugeContainer: {
    flexDirection: 'row',
    alignItems: 'center',
  },
  gaugeSvg: {
    justifyContent: 'center',
    alignItems: 'center',
    position: 'relative',
    marginRight: 16,
  },
  gaugeTextOverlay: {
    position: 'absolute',
    justifyContent: 'center',
    alignItems: 'center',
  },
  gaugeText: {
    fontSize: 17,
    fontWeight: 'bold',
  },
  gaugeDetails: {
    flex: 1,
  },
  gaugeRow: {
    flexDirection: 'row',
    alignItems: 'center',
    marginBottom: 8,
  },
  gaugeRowTotal: {
    borderTopWidth: 1,
    paddingTop: 8,
  },
  gaugeLabel: {
    flex: 1,
    fontSize: 13,
  },
  gaugeValue: {
    fontSize: 13,
    fontWeight: '600',
  },
  detailCard: {
    borderRadius: 8,
    padding: 8,
    marginTop: 8,
  },
  detailTitle: {
    fontSize: 11,
    fontWeight: 'bold',
  },
  detailValue: {
    fontSize: 13,
    fontWeight: 'bold',
    marginTop: 2,
  },
});

export default AccessibleWalletGauge;
