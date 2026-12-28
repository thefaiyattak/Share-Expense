import React from 'react';
import { View, Text, StyleSheet } from 'react-native';
import Svg, {
  Defs,
  Pattern,
  Rect,
  Line,
  Circle,
  Path,
  G,
  Text as SvgText,
} from 'react-native-svg';

export type DonutPatternType =
  | 'diagonal-right'
  | 'dots'
  | 'crosshatch'
  | 'horizontal-bars'
  | 'vertical-bars'
  | 'diagonal-left'
  | 'checker-dots';

export const DONUT_PATTERN_TYPES: DonutPatternType[] = [
  'diagonal-right',
  'dots',
  'crosshatch',
  'horizontal-bars',
  'vertical-bars',
  'diagonal-left',
  'checker-dots',
];

export function getDonutPatternType(index: number): DonutPatternType {
  return DONUT_PATTERN_TYPES[index % DONUT_PATTERN_TYPES.length];
}

export interface DonutSlice {
  id: string;
  label: string;
  value: number;
  color: string;
  patternIndex?: number;
  displayIndex?: number;
}

export interface AccessibleDonutChartProps {
  slices: DonutSlice[];
  size?: number;
  innerRadius?: number;
  outerRadius?: number;
  selectedOuterRadius?: number;
  selectedSliceId: string | null;
  onSelectSlice?: (id: string) => void;
  centerLabel: string;
  centerValue: string;
  centerLabelColor?: string;
  centerValueColor?: string;
  separatorColor?: string;
  showIndexMarkers?: boolean;
  accessibilityLabel: string;
}

function polarToCartesian(cx: number, cy: number, r: number, angleDeg: number) {
  const rad = ((angleDeg - 90) * Math.PI) / 180;
  return {
    x: cx + r * Math.cos(rad),
    y: cy + r * Math.sin(rad),
  };
}

/**
 * Generates an SVG path for an annular sector (donut wedge) between startAngle and endAngle (in degrees, 0 at 12 o'clock).
 * Handles full-circle (360 deg) slices cleanly by splitting into two 180 deg arcs.
 */
export function describeDonutSlicePath(
  cx: number,
  cy: number,
  innerR: number,
  outerR: number,
  startAngle: number,
  endAngle: number
): string {
  const sweep = endAngle - startAngle;
  if (sweep <= 0) return '';

  if (sweep >= 359.99) {
    // Full 360-degree annulus constructed from two 180-degree arcs (outer clockwise, inner counter-clockwise)
    const outerTop = polarToCartesian(cx, cy, outerR, 0);
    const outerBottom = polarToCartesian(cx, cy, outerR, 180);
    const innerTop = polarToCartesian(cx, cy, innerR, 0);
    const innerBottom = polarToCartesian(cx, cy, innerR, 180);
    return [
      `M ${outerTop.x.toFixed(2)} ${outerTop.y.toFixed(2)}`,
      `A ${outerR} ${outerR} 0 1 1 ${outerBottom.x.toFixed(2)} ${outerBottom.y.toFixed(2)}`,
      `A ${outerR} ${outerR} 0 1 1 ${outerTop.x.toFixed(2)} ${outerTop.y.toFixed(2)}`,
      `M ${innerTop.x.toFixed(2)} ${innerTop.y.toFixed(2)}`,
      `A ${innerR} ${innerR} 0 1 0 ${innerBottom.x.toFixed(2)} ${innerBottom.y.toFixed(2)}`,
      `A ${innerR} ${innerR} 0 1 0 ${innerTop.x.toFixed(2)} ${innerTop.y.toFixed(2)}`,
      'Z',
    ].join(' ');
  }

  const outerStart = polarToCartesian(cx, cy, outerR, startAngle);
  const outerEnd = polarToCartesian(cx, cy, outerR, endAngle);
  const innerEnd = polarToCartesian(cx, cy, innerR, endAngle);
  const innerStart = polarToCartesian(cx, cy, innerR, startAngle);
  const largeArcFlag = sweep > 180 ? 1 : 0;

  return [
    `M ${outerStart.x.toFixed(2)} ${outerStart.y.toFixed(2)}`,
    `A ${outerR} ${outerR} 0 ${largeArcFlag} 1 ${outerEnd.x.toFixed(2)} ${outerEnd.y.toFixed(2)}`,
    `L ${innerEnd.x.toFixed(2)} ${innerEnd.y.toFixed(2)}`,
    `A ${innerR} ${innerR} 0 ${largeArcFlag} 0 ${innerStart.x.toFixed(2)} ${innerStart.y.toFixed(2)}`,
    'Z',
  ].join(' ');
}

export function renderDonutPatternDef(
  patternId: string,
  patternType: DonutPatternType,
  color: string
) {
  const strokeOverlay = 'rgba(255, 255, 255, 0.72)';

  switch (patternType) {
    case 'diagonal-right':
      return (
        <Pattern key={patternId} id={patternId} width="6" height="6" patternUnits="userSpaceOnUse">
          <Rect width="6" height="6" fill={color} />
          <Line x1="-1" y1="6" x2="6" y2="-1" stroke={strokeOverlay} strokeWidth="1.5" />
          <Line x1="2" y1="7" x2="7" y2="2" stroke={strokeOverlay} strokeWidth="1.5" />
        </Pattern>
      );
    case 'dots':
      return (
        <Pattern key={patternId} id={patternId} width="6" height="6" patternUnits="userSpaceOnUse">
          <Rect width="6" height="6" fill={color} />
          <Circle cx="3" cy="3" r="1.45" fill={strokeOverlay} />
        </Pattern>
      );
    case 'crosshatch':
      return (
        <Pattern key={patternId} id={patternId} width="7" height="7" patternUnits="userSpaceOnUse">
          <Rect width="7" height="7" fill={color} />
          <Line x1="0" y1="7" x2="7" y2="0" stroke={strokeOverlay} strokeWidth="1.15" />
          <Line x1="0" y1="0" x2="7" y2="7" stroke={strokeOverlay} strokeWidth="1.15" />
        </Pattern>
      );
    case 'horizontal-bars':
      return (
        <Pattern key={patternId} id={patternId} width="6" height="5" patternUnits="userSpaceOnUse">
          <Rect width="6" height="5" fill={color} />
          <Line x1="0" y1="2.5" x2="6" y2="2.5" stroke={strokeOverlay} strokeWidth="1.6" />
        </Pattern>
      );
    case 'vertical-bars':
      return (
        <Pattern key={patternId} id={patternId} width="5" height="6" patternUnits="userSpaceOnUse">
          <Rect width="5" height="6" fill={color} />
          <Line x1="2.5" y1="0" x2="2.5" y2="6" stroke={strokeOverlay} strokeWidth="1.6" />
        </Pattern>
      );
    case 'diagonal-left':
      return (
        <Pattern key={patternId} id={patternId} width="6" height="6" patternUnits="userSpaceOnUse">
          <Rect width="6" height="6" fill={color} />
          <Line x1="-1" y1="0" x2="6" y2="7" stroke={strokeOverlay} strokeWidth="1.5" />
          <Line x1="2" y1="-1" x2="7" y2="4" stroke={strokeOverlay} strokeWidth="1.5" />
        </Pattern>
      );
    case 'checker-dots':
    default:
      return (
        <Pattern key={patternId} id={patternId} width="8" height="8" patternUnits="userSpaceOnUse">
          <Rect width="8" height="8" fill={color} />
          <Rect x="0" y="0" width="3.5" height="3.5" fill={strokeOverlay} />
          <Rect x="4" y="4" width="3.5" height="3.5" fill={strokeOverlay} />
        </Pattern>
      );
  }
}

export interface DonutSliceSwatchProps {
  patternIndex: number;
  color: string;
  size?: number;
  indexLabel?: number;
  borderColor?: string;
}

export const DonutSliceSwatch: React.FC<DonutSliceSwatchProps> = ({
  patternIndex,
  color,
  size = 18,
  indexLabel,
  borderColor = 'rgba(0,0,0,0.2)',
}) => {
  const rawId = React.useId();
  const safeId = `swatch_${rawId.replace(/[^a-zA-Z0-9_-]/g, '')}_${patternIndex}`;
  const patternType = getDonutPatternType(patternIndex);

  return (
    <View
      style={{
        flexDirection: 'row',
        alignItems: 'center',
        marginRight: 8,
      }}
      accessibilityElementsHidden={true}
      importantForAccessibility="no-hide-descendants"
    >
      <Svg width={size} height={size} viewBox={`0 0 ${size} ${size}`}>
        <Defs>{renderDonutPatternDef(safeId, patternType, color)}</Defs>
        <Rect
          x="0.75"
          y="0.75"
          width={(size - 1.5).toString()}
          height={(size - 1.5).toString()}
          rx="4"
          fill={`url(#${safeId})`}
          stroke={borderColor}
          strokeWidth="1"
        />
      </Svg>
      {indexLabel !== undefined && (
        <View style={swatchStyles.indexPill}>
          <Text style={swatchStyles.indexPillText}>{indexLabel}</Text>
        </View>
      )}
    </View>
  );
};

const swatchStyles = StyleSheet.create({
  indexPill: {
    marginLeft: 4,
    minWidth: 16,
    height: 16,
    borderRadius: 8,
    backgroundColor: '#2D2D2D',
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 3,
  },
  indexPillText: {
    color: '#FFFFFF',
    fontSize: 9,
    fontWeight: '800',
  },
});

const AccessibleDonutChart: React.FC<AccessibleDonutChartProps> = ({
  slices,
  size = 140,
  innerRadius = 29,
  outerRadius = 43,
  selectedOuterRadius = 47,
  selectedSliceId,
  onSelectSlice,
  centerLabel,
  centerValue,
  centerLabelColor = '#757575',
  centerValueColor = '#2D2D2D',
  separatorColor = '#FFFFFF',
  showIndexMarkers,
  accessibilityLabel,
}) => {
  const rawId = React.useId();
  const idPrefix = `donut_${rawId.replace(/[^a-zA-Z0-9_-]/g, '')}`;

  const total = slices.reduce((sum, s) => sum + (s.value > 0 ? s.value : 0), 0);
  if (total <= 0) return null;

  const nonZeroSlices = slices.filter((s) => s.value > 0);
  const shouldShowIndices = showIndexMarkers ?? slices.length > 5;

  let currentAngle = 0;
  const computedSlices = nonZeroSlices.map((slice, idx) => {
    const percent = slice.value / total;
    const sweepAngle = percent * 360;
    const startAngle = currentAngle;
    const endAngle = currentAngle + sweepAngle;
    currentAngle = endAngle;

    const pIdx = slice.patternIndex ?? idx;
    const dIdx = slice.displayIndex ?? idx + 1;
    const patternType = getDonutPatternType(pIdx);
    const patternId = `${idPrefix}_pat_${idx}`;

    return {
      ...slice,
      startAngle,
      endAngle,
      sweepAngle,
      midAngle: startAngle + sweepAngle / 2,
      patternType,
      patternId,
      displayIndex: dIdx,
    };
  });

  const centerOverlayWidth = Math.round((innerRadius * 2 * size) / 100) - 6;

  return (
    <View
      style={{
        position: 'relative',
        width: size,
        height: size,
        alignItems: 'center',
        justifyContent: 'center',
      }}
      accessible={true}
      accessibilityRole="image"
      accessibilityLabel={accessibilityLabel}
    >
      <Svg
        height={size.toString()}
        width={size.toString()}
        viewBox="0 0 100 100"
        accessibilityElementsHidden={true}
        importantForAccessibility="no-hide-descendants"
      >
        <Defs>
          {computedSlices.map((s) => renderDonutPatternDef(s.patternId, s.patternType, s.color))}
        </Defs>

        <G>
          {computedSlices.map((s) => {
            const isSelected = selectedSliceId === s.id;
            const rOuter = isSelected ? selectedOuterRadius : outerRadius;
            const d = describeDonutSlicePath(50, 50, innerRadius, rOuter, s.startAngle, s.endAngle);
            const isFullCircle = s.sweepAngle >= 359.99;

            return (
              <Path
                key={s.id}
                d={d}
                fill={`url(#${s.patternId})`}
                fillRule={isFullCircle ? 'evenodd' : 'nonzero'}
                stroke={isFullCircle ? 'none' : separatorColor}
                strokeWidth={isFullCircle ? '0' : '1.6'}
                strokeLinejoin="round"
                onPress={onSelectSlice ? () => onSelectSlice(s.id) : undefined}
              />
            );
          })}

          {shouldShowIndices &&
            computedSlices.map((s) => {
              // Avoid overlapping badges on very narrow slivers (< 16 deg)
              if (s.sweepAngle < 16) return null;
              const isSelected = selectedSliceId === s.id;
              const rOuter = isSelected ? selectedOuterRadius : outerRadius;
              const midR = (innerRadius + rOuter) / 2;
              const pos = polarToCartesian(50, 50, midR, s.midAngle);

              return (
                <G key={`idx-${s.id}`}>
                  <Circle
                    cx={pos.x.toFixed(1)}
                    cy={pos.y.toFixed(1)}
                    r="5.4"
                    fill="#1F1F1F"
                    stroke="#FFFFFF"
                    strokeWidth="1.1"
                  />
                  <SvgText
                    x={pos.x.toFixed(1)}
                    y={(pos.y + 0.4).toFixed(1)}
                    fill="#FFFFFF"
                    fontSize="6.5"
                    fontWeight="bold"
                    textAnchor="middle"
                    alignmentBaseline="middle"
                  >
                    {s.displayIndex}
                  </SvgText>
                </G>
              );
            })}
        </G>
      </Svg>

      {/* Donut Center Overlay */}
      <View
        style={[styles.centerOverlay, { width: Math.max(centerOverlayWidth, 56) }]}
        pointerEvents="none"
        accessibilityElementsHidden={true}
        importantForAccessibility="no-hide-descendants"
      >
        <Text style={[styles.centerLabel, { color: centerLabelColor }]} numberOfLines={1}>
          {centerLabel}
        </Text>
        <Text style={[styles.centerVal, { color: centerValueColor }]} numberOfLines={1}>
          {centerValue}
        </Text>
      </View>
    </View>
  );
};

const styles = StyleSheet.create({
  centerOverlay: {
    position: 'absolute',
    alignItems: 'center',
    justifyContent: 'center',
  },
  centerLabel: {
    fontSize: 9.5,
    fontWeight: 'bold',
  },
  centerVal: {
    fontSize: 11.5,
    fontWeight: 'bold',
    marginTop: 1,
  },
});

export default AccessibleDonutChart;
