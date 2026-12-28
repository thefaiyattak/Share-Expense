import React from 'react';
import { View, GestureResponderEvent } from 'react-native';
import Svg, { G, Circle, Rect, Polygon, Line, Path, Text as SvgText } from 'react-native-svg';

export type LineMarkerShape = 'circle' | 'square' | 'triangle' | 'diamond';

export interface LineSeriesEncoding {
  dashArray?: string;
  dashLabel: string;
  markerShape: LineMarkerShape;
}

export const LINE_SERIES_ENCODINGS: LineSeriesEncoding[] = [
  { dashArray: undefined, dashLabel: 'solid line with circle markers', markerShape: 'circle' },
  { dashArray: '6 3', dashLabel: 'dashed line with square markers', markerShape: 'square' },
  { dashArray: '2 2.5', dashLabel: 'dotted line with triangle markers', markerShape: 'triangle' },
  { dashArray: '6 3 2 3', dashLabel: 'dash-dot line with diamond markers', markerShape: 'diamond' },
];

export function getLineSeriesEncoding(index: number): LineSeriesEncoding {
  return LINE_SERIES_ENCODINGS[index % LINE_SERIES_ENCODINGS.length];
}

export interface LineChartSeries {
  key: string;
  label: string;
  color: string;
  values: number[];
}

export interface LineChartDay {
  dayName: string;
  label: string;
  dateStr: string;
  dayTotal: number;
  dayNum?: number;
}

export interface AccessibleLineChartProps {
  series: LineChartSeries[];
  days: LineChartDay[];
  selectedSeriesKey: string | null;
  selectedDayIndex: number | null;
  onSelectDayIndex: (index: number) => void;
  dividerColor: string;
  primaryColor: string;
  textPrimaryColor: string;
  textTertiaryColor: string;
  vertexStrokeColor?: string;
  accessibilityLabel: string;
  svgWidth?: number;
  svgHeight?: number;
}

export function renderVertexMarker(
  shape: LineMarkerShape,
  cx: number,
  cy: number,
  radius: number,
  fill: string,
  stroke: string,
  key: string | number
) {
  switch (shape) {
    case 'square': {
      const size = radius * 1.85;
      return (
        <Rect
          key={key}
          x={(cx - size / 2).toFixed(1)}
          y={(cy - size / 2).toFixed(1)}
          width={size.toFixed(1)}
          height={size.toFixed(1)}
          fill={fill}
          stroke={stroke}
          strokeWidth="1.2"
        />
      );
    }
    case 'triangle': {
      const r = radius * 1.25;
      const topX = cx;
      const topY = cy - r;
      const leftX = cx - r * 0.95;
      const leftY = cy + r * 0.8;
      const rightX = cx + r * 0.95;
      const rightY = cy + r * 0.8;
      return (
        <Polygon
          key={key}
          points={`${topX.toFixed(1)},${topY.toFixed(1)} ${rightX.toFixed(1)},${rightY.toFixed(1)} ${leftX.toFixed(1)},${leftY.toFixed(1)}`}
          fill={fill}
          stroke={stroke}
          strokeWidth="1.2"
          strokeLinejoin="round"
        />
      );
    }
    case 'diamond': {
      const r = radius * 1.25;
      return (
        <Polygon
          key={key}
          points={`${cx.toFixed(1)},${(cy - r).toFixed(1)} ${(cx + r).toFixed(1)},${cy.toFixed(1)} ${cx.toFixed(1)},${(cy + r).toFixed(1)} ${(cx - r).toFixed(1)},${cy.toFixed(1)}`}
          fill={fill}
          stroke={stroke}
          strokeWidth="1.2"
          strokeLinejoin="round"
        />
      );
    }
    case 'circle':
    default:
      return (
        <Circle
          key={key}
          cx={cx.toFixed(1)}
          cy={cy.toFixed(1)}
          r={radius.toFixed(1)}
          fill={fill}
          stroke={stroke}
          strokeWidth="1.2"
        />
      );
  }
}

export interface LineSeriesSwatchProps {
  seriesIndex: number;
  color: string;
  width?: number;
  height?: number;
  strokeColor?: string;
}

export const LineSeriesSwatch: React.FC<LineSeriesSwatchProps> = ({
  seriesIndex,
  color,
  width = 24,
  height = 12,
  strokeColor = '#FFFFFF',
}) => {
  const encoding = getLineSeriesEncoding(seriesIndex);
  const midY = height / 2;
  const midX = width / 2;

  return (
    <Svg
      width={width}
      height={height}
      viewBox={`0 0 ${width} ${height}`}
      accessibilityElementsHidden={true}
      importantForAccessibility="no-hide-descendants"
    >
      <Line
        x1="1"
        y1={midY.toString()}
        x2={(width - 1).toString()}
        y2={midY.toString()}
        stroke={color}
        strokeWidth="2.2"
        strokeDasharray={encoding.dashArray}
        strokeLinecap="round"
      />
      {renderVertexMarker(encoding.markerShape, midX, midY, 3.2, color, strokeColor, 'swatch-marker')}
    </Svg>
  );
};

export function createPolylinePath(pts: { x: number; y: number }[]): string {
  if (pts.length === 0) return '';
  return pts.reduce(
    (acc, pt, i) => `${acc}${i === 0 ? 'M' : ' L'} ${pt.x.toFixed(1)} ${pt.y.toFixed(1)}`,
    ''
  );
}

const AccessibleLineChart: React.FC<AccessibleLineChartProps> = ({
  series,
  days,
  selectedSeriesKey,
  selectedDayIndex,
  onSelectDayIndex,
  dividerColor,
  primaryColor,
  textPrimaryColor,
  textTertiaryColor,
  vertexStrokeColor = '#FFFFFF',
  accessibilityLabel,
  svgWidth = 320,
  svgHeight = 150,
}) => {
  const [chartWidth, setChartWidth] = React.useState(svgWidth);

  const allValues = series.flatMap((s) => s.values);
  const maxVal = Math.max(...allValues, 100);

  const chartTop = 20;
  const chartBottom = 115;
  const chartMaxHeight = chartBottom - chartTop;
  const colStep = svgWidth / Math.max(days.length, 1);

  const handleChartTouch = (evt: GestureResponderEvent) => {
    if (days.length === 0) return;
    const locX = evt.nativeEvent.locationX;
    const totalW = chartWidth || svgWidth;
    const pct = Math.max(0, Math.min(locX / totalW, 0.999));
    const idx = Math.floor(pct * days.length);
    if (idx >= 0 && idx < days.length && idx !== selectedDayIndex) {
      onSelectDayIndex(idx);
    }
  };

  return (
    <View
      style={{ width: '100%', alignItems: 'center' }}
      accessible={true}
      accessibilityRole="image"
      accessibilityLabel={accessibilityLabel}
      onLayout={(e) => {
        const w = e.nativeEvent.layout.width;
        if (w > 0) setChartWidth(w);
      }}
      pointerEvents="box-only"
      onStartShouldSetResponder={() => true}
      onMoveShouldSetResponder={() => true}
      onResponderGrant={handleChartTouch}
      onResponderMove={handleChartTouch}
    >
      <Svg
        viewBox={`0 0 ${svgWidth} ${svgHeight}`}
        width="100%"
        height={svgHeight}
        accessibilityElementsHidden={true}
        importantForAccessibility="no-hide-descendants"
      >
        {/* Grid Lines */}
        <Line x1="0" y1="25" x2={svgWidth.toString()} y2="25" stroke={dividerColor} strokeWidth="1" strokeDasharray="4 4" />
        <Line x1="0" y1="65" x2={svgWidth.toString()} y2="65" stroke={dividerColor} strokeWidth="1" strokeDasharray="4 4" />
        <Line x1="0" y1={chartBottom.toString()} x2={svgWidth.toString()} y2={chartBottom.toString()} stroke={dividerColor} strokeWidth="1" />

        {/* Vertical Selection Guide Line */}
        {selectedDayIndex !== null && days[selectedDayIndex] && (
          <Line
            x1={(selectedDayIndex * colStep + colStep / 2).toString()}
            y1="15"
            x2={(selectedDayIndex * colStep + colStep / 2).toString()}
            y2={chartBottom.toString()}
            stroke={primaryColor}
            strokeWidth="1.5"
            strokeDasharray="3 3"
          />
        )}

        {/* Series Lines & Distinct Vertex Markers */}
        {series.map((s, sIdx) => {
          const encoding = getLineSeriesEncoding(sIdx);
          const pts = days.map((_, idx) => {
            const val = s.values[idx] || 0;
            const x = idx * colStep + colStep / 2;
            const y = chartBottom - (val / maxVal) * chartMaxHeight;
            return { x, y, val, idx };
          });
          const pathD = createPolylinePath(pts);
          const isSelected = selectedSeriesKey === s.key;
          const opacity = selectedSeriesKey === null ? 1 : isSelected ? 1 : 0.2;
          const strokeW = isSelected ? 3.2 : 2;

          return (
            <G key={s.key} opacity={opacity}>
              <Path
                d={pathD}
                fill="none"
                stroke={s.color}
                strokeWidth={strokeW.toString()}
                strokeDasharray={encoding.dashArray}
                strokeLinecap="round"
                strokeLinejoin="round"
              />
              {pts.map((pt) => {
                const isPointSelected = selectedDayIndex === pt.idx;
                const radius = isPointSelected ? 4.4 : 3.1;
                return renderVertexMarker(
                  encoding.markerShape,
                  pt.x,
                  pt.y,
                  radius,
                  s.color,
                  vertexStrokeColor,
                  `${s.key}-${pt.idx}`
                );
              })}
            </G>
          );
        })}

        {/* X-Axis Date Labels */}
        {days.map((day, idx) => {
          const x = idx * colStep + colStep / 2;
          const isSelected = selectedDayIndex === idx;
          const dateLabelStr =
            days.length <= 7
              ? day.dayName
              : days.length <= 15
              ? day.label
              : `${day.dayNum ?? idx + 1}`;
          const fontSize = days.length > 20 ? '7' : days.length > 10 ? '8.5' : '9.5';

          return (
            <G key={idx}>
              <SvgText
                x={x.toString()}
                y="136"
                fill={isSelected ? primaryColor : day.dayTotal > 0 ? textPrimaryColor : textTertiaryColor}
                fontSize={fontSize}
                fontWeight={isSelected || day.dayTotal > 0 ? 'bold' : '600'}
                textAnchor="middle"
                alignmentBaseline="middle"
              >
                {dateLabelStr}
              </SvgText>

              {day.dayTotal > 0 && !isSelected && (
                <Circle cx={x.toString()} cy="143" r="1.5" fill={primaryColor} />
              )}
            </G>
          );
        })}
      </Svg>
    </View>
  );
};

export default AccessibleLineChart;
