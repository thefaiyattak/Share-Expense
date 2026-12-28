import React, { useState, useMemo } from 'react';
import { 
  StyleSheet, 
  View, 
  Text, 
  ScrollView, 
  TouchableOpacity,
  RefreshControl,
  ActivityIndicator,
  LayoutAnimation,
  Platform,
  UIManager
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useShallow } from 'zustand/react/shallow';
import { useStore } from '../../store/useStore';
import { useExpenseRange } from '../../hooks/useExpenseRange';
import { getCustomRangeKey, parseLocalYmd } from '../../utils/expenseRange';
import { createThemedStyles, getThemeColors, getAccessibleCategoryColor } from '../../utils/theme';
import { formatCurrencyAmount, shortDayFormatter, shortMonthFormatter } from '../../utils/formatters';
import { Ionicons } from '@expo/vector-icons';
import Svg, { G, Circle, Rect, Line, Path, Defs, LinearGradient, Stop } from 'react-native-svg';
import AppDatePickerModal from '../../components/AppDatePickerModal';
import {
  CHART_BOTTOM,
  SVG_HEIGHT,
  SVG_WIDTH,
  buildDailyChartBuckets,
  computeCategoryTotals,
  computeChartSeries,
  createPolylinePath,
  filterExpenses,
  getExpenseTotal,
  parseDate,
} from './statisticsAggregation';
import { AccessibleTabBar } from '../../components/ui';
import HeadingText from '../../components/HeadingText';
import { useResponsiveLayout } from '../../hooks/useResponsiveLayout';
import { AccessibleChartContainer } from '../../components/AccessibleChartContainer';

const AMOUNT_FORMATTER = new Intl.NumberFormat('en-PK', { maximumFractionDigits: 0 });

if (Platform.OS === 'android' && UIManager.setLayoutAnimationEnabledExperimental && !(globalThis as any).nativeFabricUIManager && !(globalThis as any).__turboModuleProxy) {
  try {
    UIManager.setLayoutAnimationEnabledExperimental(true);
  } catch (e) {}
}

export default function StatisticsScreen() {
  const { fontScale, isLargeText } = useResponsiveLayout();
  const { currentAppUser, activeTeamId, currency, liveExpenses, members, categoryColors, darkMode } = useStore(
    useShallow((s) => ({
      currentAppUser: s.currentAppUser,
      activeTeamId: s.activeTeamId,
      currency: s.currency,
      liveExpenses: s.expenses,
      members: s.members,
      categoryColors: s.categoryColors,
      darkMode: s.darkMode,
    }))
  );
  const [filter, setFilter] = useState('Monthly');
  const [customStart, setCustomStart] = useState('');
  const [customEnd, setCustomEnd] = useState('');
  const [refreshing, setRefreshing] = useState(false);

  const teamIdForExpenses = useMemo(() => {
    if (!currentAppUser) return null;
    return activeTeamId || currentAppUser.teamId || `personal_${currentAppUser.id.split('_')[0]}`;
  }, [currentAppUser, activeTeamId]);

  const customRangeBounds = useMemo(() => {
    if (filter !== 'Custom' || !customStart || !customEnd) {
      return { start: null as Date | null, end: null as Date | null, key: null as string | null };
    }
    const start = parseLocalYmd(customStart);
    const end = parseLocalYmd(customEnd);
    if (!start || !end) {
      return { start: null, end: null, key: null };
    }
    start.setHours(0, 0, 0, 0);
    end.setHours(23, 59, 59, 999);
    if (start > end) {
      return { start: null, end: null, key: null };
    }
    return { start, end, key: getCustomRangeKey(start, end) };
  }, [filter, customStart, customEnd]);

  const {
    expenses: customRangeExpenses,
    isLoading: isLoadingCustomRange,
    isComplete: isCustomRangeComplete,
    error: customRangeError,
    refresh: refreshCustomRange,
  } = useExpenseRange({
    teamId: teamIdForExpenses,
    startDate: customRangeBounds.start,
    endDate: customRangeBounds.end,
    rangeKey: customRangeBounds.key,
    enabled: filter === 'Custom' && Boolean(customRangeBounds.start && customRangeBounds.end),
  });

  const expenses = filter === 'Custom' && customRangeBounds.key ? customRangeExpenses : liveExpenses;
  const isRangeLoading = filter === 'Custom' && Boolean(customRangeBounds.key) && (isLoadingCustomRange || !isCustomRangeComplete);

  // DatePicker state
  const [datePickerMode, setDatePickerMode] = useState<'start' | 'end' | null>(null);
  const [pickerStartDate, setPickerStartDate] = useState<Date>(() => {
    const d = new Date();
    d.setDate(d.getDate() - 7);
    return d;
  });
  const [pickerEndDate, setPickerEndDate] = useState<Date>(new Date());

  const handleDateConfirm = (selectedDate: Date) => {
    const mode = datePickerMode;
    setDatePickerMode(null);
    if (!selectedDate) return;
    const year = selectedDate.getFullYear();
    const month = String(selectedDate.getMonth() + 1).padStart(2, '0');
    const day = String(selectedDate.getDate()).padStart(2, '0');
    const formatted = `${year}-${month}-${day}`;

    if (mode === 'start') {
      setPickerStartDate(selectedDate);
      setCustomStart(formatted);
    } else if (mode === 'end') {
      setPickerEndDate(selectedDate);
      setCustomEnd(formatted);
    }
  };

  // Interactive selection state
  const [selectedPieCat, setSelectedPieCat] = useState<string | null>(null);
  const [selectedBarIndex, setSelectedBarIndex] = useState<number | null>(null);
  const [chartWidth, setChartWidth] = useState(320);
  const chartScrollRef = React.useRef<ScrollView>(null);

  // Auto-scroll chart to the end (latest date) when filter or expenses change
  React.useEffect(() => {
    if (expenses.length > 0) {
      setTimeout(() => {
        chartScrollRef.current?.scrollToEnd({ animated: true });
      }, 200);
    }
  }, [filter, expenses.length]);

  const togglePieCat = (cat: string) => {
    LayoutAnimation.configureNext(LayoutAnimation.Presets.easeInEaseOut);
    setSelectedPieCat(prev => prev === cat ? null : cat);
  };

  const toggleBarIndex = (idx: number) => {
    LayoutAnimation.configureNext(LayoutAnimation.Presets.easeInEaseOut);
    setSelectedBarIndex(prev => prev === idx ? null : idx);
  };

  const onRefresh = React.useCallback(async () => {
    setRefreshing(true);
    try {
      await refreshCustomRange();
    } catch (e) {
      // Handled by hook error state
    } finally {
      setTimeout(() => setRefreshing(false), 400);
    }
  }, [refreshCustomRange]);

  const colors = getThemeColors(darkMode);
  const styles = themedStyles(darkMode);

  const formatAmount = (val: number) => {
    return formatCurrencyAmount(currency, val);
  };

  // User join date restriction logic
  const userJoinDate = useMemo(() => {
    if (!currentAppUser?.createdAt) return new Date(0);
    const d = parseDate(currentAppUser.createdAt);
    return isNaN(d.getTime()) ? new Date(0) : d;
  }, [currentAppUser?.createdAt]);

  const userJoinMonthStart = useMemo(() => {
    return new Date(userJoinDate.getFullYear(), userJoinDate.getMonth(), 1, 0, 0, 0);
  }, [userJoinDate]);

  // Dynamic filtering logic (memoized with pre-computed range boundaries)
  const filteredExpenses = useMemo(
    () => filterExpenses(expenses, filter, customStart, customEnd, userJoinMonthStart),
    [expenses, filter, customStart, customEnd, userJoinMonthStart]
  );

  // Math for category breakdown (memoized)
  const { categoryTotals, totalSpent } = useMemo(
    () => computeCategoryTotals(filteredExpenses),
    [filteredExpenses]
  );

  // Single-pass daily chart buckets (memoized)
  const daysData = useMemo(
    () => buildDailyChartBuckets(filteredExpenses, filter, customStart, customEnd),
    [filteredExpenses, filter, customStart, customEnd]
  );

  const accessibleCategoryColors = useMemo(
    () => ({
      breakfast: getAccessibleCategoryColor('breakfast', categoryColors.breakfast, darkMode),
      lunch: getAccessibleCategoryColor('lunch', categoryColors.lunch, darkMode),
      dinner: getAccessibleCategoryColor('dinner', categoryColors.dinner, darkMode),
      utility: getAccessibleCategoryColor('utility', categoryColors.utility, darkMode),
    }),
    [categoryColors, darkMode]
  );

  const clampedFontScale = Math.min(fontScale, 2);
  const minColWidth = Math.round(
    (daysData.length <= 7 ? 46 : daysData.length <= 15 ? 44 : 34) * clampedFontScale
  );
  const availableChartWidth = Math.max(chartWidth, 280);
  const responsiveSvgWidth = Math.max(availableChartWidth, daysData.length * minColWidth);
  const isChartScrollable = responsiveSvgWidth > availableChartWidth;

  // Memoized chart series coordinates (independent of selectedBarIndex)
  const { categories: chartCategories, colStep, catPointsMap } = useMemo(
    () => computeChartSeries(daysData, accessibleCategoryColors, responsiveSvgWidth),
    [daysData, accessibleCategoryColors, responsiveSvgWidth]
  );

  // Guard selectedBarIndex if daysData shrinks after a filter change
  React.useEffect(() => {
    if (selectedBarIndex !== null && selectedBarIndex >= daysData.length) {
      setSelectedBarIndex(null);
    }
  }, [selectedBarIndex, daysData.length]);

  // Render Modern Category Card
  const renderCatCard = (title: string, catKey: string, icon: string, color: string) => {
    const amt = categoryTotals[catKey] || 0;
    const pct = totalSpent > 0 ? Math.round((amt / totalSpent) * 100) : 0;
    const isSelected = selectedPieCat === catKey;

    return (
      <TouchableOpacity 
        accessible={true}
        accessibilityRole="button"
        accessibilityLabel={`${title}: ${formatAmount(amt)}, ${pct} percent`}
        accessibilityState={{ selected: isSelected }}
        style={[
          styles.catCard, 
          { borderLeftColor: color },
          isSelected && { backgroundColor: color + '14', borderColor: color, borderWidth: 1.5 }
        ]}
        onPress={() => togglePieCat(catKey)}
        activeOpacity={0.7}
      >
        <View style={styles.catCardTopRow}>
          <View style={[styles.catIconCircle, { backgroundColor: color + '1F' }]} accessible={false} importantForAccessibility="no-hide-descendants">
            <Ionicons name={icon as any} size={18} color={color} accessible={false} importantForAccessibility="no-hide-descendants" />
          </View>
          <View style={[styles.pctBadge, { backgroundColor: color + '1A' }]}>
            <Text style={[styles.pctBadgeText, { color }]}>{pct}%</Text>
          </View>
        </View>
        <Text style={styles.catCardTitle}>{title}</Text>
        <Text style={styles.catCardValue}>{formatAmount(amt)}</Text>
      </TouchableOpacity>
    );
  };

  // Render Modern Donut / Pie Chart
  const renderPieChart = () => {
    if (totalSpent === 0) return null;
    let accumulatedPercent = 0;
    const radius = 38;
    const circumference = 2 * Math.PI * radius;

    const activeCatName = selectedPieCat ? selectedPieCat.toUpperCase() : 'TOTAL';
    const activeCatAmt = selectedPieCat ? (categoryTotals[selectedPieCat] || 0) : totalSpent;

    const categorySummaryParts = Object.entries(categoryTotals)
      .filter(([, amount]) => amount > 0)
      .map(([cat, amount]) => `${cat} ${formatAmount(amount)} (${Math.round((amount / totalSpent) * 100)}%)`);
    const pieSummaryLabel = selectedPieCat
      ? `Category breakdown chart. Selected: ${selectedPieCat}, ${formatAmount(activeCatAmt)}, ${Math.round((activeCatAmt / totalSpent) * 100)}% of ${formatAmount(totalSpent)} total.`
      : `Category breakdown chart. Total spending ${formatAmount(totalSpent)}.${categorySummaryParts.length > 0 ? ` ${categorySummaryParts.join(', ')}.` : ''}`;

    return (
      <View style={styles.chartCard}>
        <View style={styles.cardHeaderRow}>
          <View>
            <HeadingText level={2} style={styles.chartTitle}>Category breakdown</HeadingText>
            <Text style={styles.chartSubHint}>Tap segments or items to inspect</Text>
          </View>
          <View style={styles.headerIconBadge}>
            <Ionicons name="pie-chart" size={16} color={colors.primary} />
          </View>
        </View>
        
        <View style={styles.pieContainer}>
          <AccessibleChartContainer
            mode="summary"
            summaryLabel={pieSummaryLabel}
            style={{ position: 'relative', width: 140, height: 140, alignItems: 'center', justifyContent: 'center' }}
            contentStyle={{ position: 'relative', width: 140, height: 140, alignItems: 'center', justifyContent: 'center' }}
          >
            <Svg height="140" width="140" viewBox="0 0 100 100">
              <G transform="rotate(-90, 50, 50)">
                {Object.entries(categoryTotals).map(([cat, amount]) => {
                  const percent = amount / totalSpent;
                  if (percent === 0) return null;

                  const strokeDashoffset = circumference - percent * circumference;
                  const rotation = accumulatedPercent * 360;
                  accumulatedPercent += percent;
                  const color = getAccessibleCategoryColor(cat, categoryColors[cat], darkMode);
                  const isSelected = selectedPieCat === cat;

                  return (
                    <Circle
                      key={cat}
                      cx="50"
                      cy="50"
                      r={radius}
                      fill="transparent"
                      stroke={color}
                      strokeWidth={isSelected ? "18" : "13"}
                      strokeDasharray={`${circumference} ${circumference}`}
                      strokeDashoffset={strokeDashoffset}
                      transform={`rotate(${rotation}, 50, 50)`}
                      onPress={() => togglePieCat(cat)}
                    />
                  );
                })}
              </G>
            </Svg>

            {/* Donut Center Label (inline at normal text size; moved below ring at large text) */}
            {!isLargeText && (
              <View style={styles.donutCenterOverlay} pointerEvents="none">
                <Text style={styles.donutCenterLabel}>{activeCatName}</Text>
                <Text style={styles.donutCenterVal} numberOfLines={1}>{formatAmount(activeCatAmt)}</Text>
              </View>
            )}
          </AccessibleChartContainer>

          {isLargeText && (
            <View style={styles.donutSummaryBlock}>
              <Text style={styles.donutSummaryLabel}>{activeCatName}</Text>
              <Text style={styles.donutSummaryVal}>{formatAmount(activeCatAmt)}</Text>
            </View>
          )}
        </View>

        {/* Legend with Progress Bars */}
        <View style={styles.legendContainer}>
          {Object.entries(categoryTotals).map(([cat, amount]) => {
            const pct = totalSpent > 0 ? Math.round((amount / totalSpent) * 100) : 0;
            const color = getAccessibleCategoryColor(cat, categoryColors[cat], darkMode);
            const isSelected = selectedPieCat === cat;

            return (
              <TouchableOpacity 
                key={cat} 
                accessible={true}
                style={[styles.legendCardRow, isSelected && { backgroundColor: color + '14', borderColor: color }]}
                onPress={() => togglePieCat(cat)}
                accessibilityRole="button"
                accessibilityState={{ selected: isSelected }}
                accessibilityLabel={`${cat}, ${formatAmount(amount)}, ${pct}% of total spending`}
                accessibilityHint={isSelected ? 'Double tap to clear category selection' : 'Double tap to highlight this category'}
              >
                <View style={[styles.legendDot, { backgroundColor: color }]} />
                <View style={{ flex: 1, marginRight: 8 }}>
                  <View style={{ flexDirection: 'row', justifyContent: 'space-between', marginBottom: 4 }}>
                    <Text style={[styles.legendText, isSelected && { fontWeight: 'bold', color }]}>
                      {cat.toUpperCase()}
                    </Text>
                    <Text style={styles.legendAmtText}>{formatAmount(amount)}</Text>
                  </View>

                  {/* Progress track */}
                  <View style={styles.legendTrack}>
                    <View style={[styles.legendFill, { width: `${pct}%`, backgroundColor: color }]} />
                  </View>
                </View>
                <Text style={[styles.legendPct, isSelected && { color }]}>{pct}%</Text>
              </TouchableOpacity>
            );
          })}
        </View>
      </View>
    );
  };

  // Render Modern Interactive Multi-Line Chart (Matching Reference)
  const renderLineChart = () => {
    const categories = chartCategories;
    const svgWidth = responsiveSvgWidth;
    const svgHeight = 124;
    const chartBottom = CHART_BOTTOM;

    const chartTitleText = 'Spending by category';

    const activeSelectedIdx =
      selectedBarIndex !== null && selectedBarIndex < daysData.length ? selectedBarIndex : null;

    const selectDayIndex = (idx: number) => {
      if (idx >= 0 && idx < daysData.length && selectedBarIndex !== idx) {
        LayoutAnimation.configureNext(LayoutAnimation.Presets.easeInEaseOut);
        setSelectedBarIndex(idx);
      }
    };

    const handleSelectDayIndex = (idx: number) => {
      if (idx >= 0 && idx < daysData.length && selectedBarIndex !== idx) {
        LayoutAnimation.configureNext(LayoutAnimation.Presets.easeInEaseOut);
        setSelectedBarIndex(idx);
      }
    };

    const handleSelectPrevDay = () => {
      if (daysData.length === 0) return;
      const nextIdx = activeSelectedIdx === null ? daysData.length - 1 : Math.max(0, activeSelectedIdx - 1);
      handleSelectDayIndex(nextIdx);
    };

    const handleSelectNextDay = () => {
      if (daysData.length === 0) return;
      const nextIdx = activeSelectedIdx === null ? 0 : Math.min(daysData.length - 1, activeSelectedIdx + 1);
      handleSelectDayIndex(nextIdx);
    };

    const handleChartTouch = (evt: any) => {
      const locX = evt.nativeEvent.locationX;
      const totalW = svgWidth || 320;
      const pct = Math.max(0, Math.min(locX / totalW, 0.999));
      const idx = Math.floor(pct * daysData.length);
      handleSelectDayIndex(idx);
    };

    const activeDay = activeSelectedIdx !== null ? daysData[activeSelectedIdx] : null;
    const lineSummaryLabel = activeDay && activeSelectedIdx !== null
      ? `${chartTitleText}. Day ${activeSelectedIdx + 1} of ${daysData.length}: ${activeDay.dayName}, ${activeDay.dateStr}. Total ${formatAmount(activeDay.dayTotal)}. ${categories.map(c => `${c.label} ${formatAmount(activeDay.totals[c.key] || 0)}`).join(', ')}.`
      : `${chartTitleText} across ${daysData.length} days. Swipe up or down, or use previous and next day buttons, to inspect daily totals.`;
    const lineAccessibilityValue = activeDay && activeSelectedIdx !== null
      ? {
          min: 1,
          max: Math.max(daysData.length, 1),
          now: activeSelectedIdx + 1,
          text: `${activeDay.dayName}, ${activeDay.dateStr}, total ${formatAmount(activeDay.dayTotal)}`,
        }
      : {
          min: 1,
          max: Math.max(daysData.length, 1),
          text: 'No day selected',
        };
    const isPrevDayDisabled = daysData.length === 0 || activeSelectedIdx === 0;
    const isNextDayDisabled = daysData.length === 0 || activeSelectedIdx === daysData.length - 1;

    return (
      <View style={styles.chartCard}>
        <View style={styles.cardHeaderRow}>
          <View>
            <HeadingText level={2} style={styles.chartTitle}>{chartTitleText}</HeadingText>
            <Text style={styles.chartSubHint}>Touch or tap graph to inspect daily breakdown</Text>
          </View>
          <View style={styles.headerIconBadge}>
            <Ionicons name="stats-chart" size={16} color={colors.primary} />
          </View>
        </View>

        {/* Category Legend Pills */}
        <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8, marginBottom: 12 }}>
          {categories.map((c) => {
            const isCatSelected = selectedPieCat === c.key;
            return (
              <TouchableOpacity
                key={c.key}
                accessible={true}
                style={[
                  styles.calloutSubChip,
                  { backgroundColor: c.color + '15', borderColor: c.color, borderWidth: isCatSelected ? 1.5 : 1 }
                ]}
                onPress={() => togglePieCat(c.key)}
                accessibilityRole="button"
                accessibilityState={{ selected: isCatSelected }}
                accessibilityLabel={`${c.label} category`}
                accessibilityHint={isCatSelected ? 'Double tap to show all categories' : `Double tap to highlight ${c.label}`}
              >
                <View style={[styles.legendDot, { backgroundColor: c.color }]} />
                <Text style={[styles.calloutChipText, { color: colors.textPrimary, fontWeight: isCatSelected ? 'bold' : '600' }]}>
                  {c.label}
                </Text>
              </TouchableOpacity>
            );
          })}
        </View>

        {/* Horizontally Scrollable Chart Container with Adjustable Accessibility & Native Scaling X-Axis Labels */}
        <View
          style={{ width: '100%' }}
          onLayout={(e) => {
            const w = e.nativeEvent.layout.width;
            if (w > 0) setChartWidth(w);
          }}
        >
          <ScrollView
            ref={chartScrollRef}
            horizontal
            showsHorizontalScrollIndicator={isChartScrollable}
            contentContainerStyle={{ width: svgWidth }}
          >
            <View style={{ width: svgWidth }}>
              <AccessibleChartContainer
                mode="adjustable"
                summaryLabel={lineSummaryLabel}
                accessibilityHint="Swipe up for next day or swipe down for previous day"
                accessibilityValue={lineAccessibilityValue}
                onIncrement={handleSelectNextDay}
                onDecrement={handleSelectPrevDay}
                incrementLabel="Next day"
                decrementLabel="Previous day"
                style={{ width: svgWidth }}
                contentStyle={{ width: svgWidth }}
                containerProps={{
                  pointerEvents: 'box-only',
                  onStartShouldSetResponder: () => true,
                  onMoveShouldSetResponder: () => !isChartScrollable,
                  onResponderGrant: handleChartTouch,
                  onResponderMove: handleChartTouch,
                }}
              >
                <Svg viewBox={`0 0 ${svgWidth} ${svgHeight}`} width={svgWidth} height={svgHeight}>
                  {/* Grid Lines */}
                  <Line x1="0" y1="25" x2={svgWidth.toString()} y2="25" stroke={colors.divider} strokeWidth="1" strokeDasharray="4 4" />
                  <Line x1="0" y1="65" x2={svgWidth.toString()} y2="65" stroke={colors.divider} strokeWidth="1" strokeDasharray="4 4" />
                  <Line x1="0" y1={chartBottom.toString()} x2={svgWidth.toString()} y2={chartBottom.toString()} stroke={colors.divider} strokeWidth="1" />

                  {/* Vertical Selection Guide Line - Only Shown when Touched */}
                  {activeSelectedIdx !== null && daysData[activeSelectedIdx] && (
                    <Line
                      x1={(activeSelectedIdx * colStep + colStep / 2).toString()}
                      y1="15"
                      x2={(activeSelectedIdx * colStep + colStep / 2).toString()}
                      y2={chartBottom.toString()}
                      stroke={colors.primary}
                      strokeWidth="1.5"
                      strokeDasharray="3 3"
                    />
                  )}

                  {/* Category Lines */}
                  {categories.map((c) => {
                    const pts = catPointsMap[c.key] || [];
                    const pathD = createPolylinePath(pts);
                    const isSelected = selectedPieCat === c.key;
                    const opacity = selectedPieCat === null ? 1 : (isSelected ? 1 : 0.2);
                    const strokeW = isSelected ? 3.5 : 2;

                    return (
                      <G key={c.key} opacity={opacity}>
                        <Path
                          d={pathD}
                          fill="none"
                          stroke={c.color}
                          strokeWidth={strokeW.toString()}
                          strokeLinecap="round"
                          strokeLinejoin="round"
                        />

                        {/* Data Node Dots */}
                        {pts.map((pt) => {
                          const isPointSelected = activeSelectedIdx === pt.idx;

                          return (
                            <G key={pt.idx}>
                              {/* Vertex Circle */}
                              <Circle
                                cx={pt.x.toString()}
                                cy={pt.y.toString()}
                                r={isPointSelected ? "4.5" : "3"}
                                fill={c.color}
                                stroke="#FFFFFF"
                                strokeWidth="1.5"
                              />
                            </G>
                          );
                        })}
                      </G>
                    );
                  })}
                </Svg>
              </AccessibleChartContainer>

              {/* Native X-Axis Date Labels Centered Directly Below Each Graph Data Node */}
              <View style={styles.chartAxisRow}>
                {daysData.map((day, idx) => {
                  const isSelected = activeSelectedIdx === idx;
                  const dateLabelStr = daysData.length <= 7 ? day.dayName
                    : daysData.length <= 15 ? day.label
                    : `${day.dayNum}`;

                  return (
                    <TouchableOpacity
                      key={idx}
                      style={[styles.chartAxisCol, { width: colStep }]}
                      onPress={() => selectDayIndex(idx)}
                      accessibilityRole="button"
                      accessibilityLabel={`${day.dayName}, ${day.dateStr}, total ${formatAmount(day.dayTotal)}`}
                    >
                      <Text
                        style={[
                          styles.chartAxisLabel,
                          {
                            color: isSelected ? colors.primary : (day.dayTotal > 0 ? colors.textPrimary : colors.textTertiary),
                            fontWeight: isSelected || day.dayTotal > 0 ? 'bold' : '600',
                          },
                        ]}
                      >
                        {dateLabelStr}
                      </Text>

                      {/* Active Spending Day Indicator Dot */}
                      {day.dayTotal > 0 && !isSelected && (
                        <View style={[styles.chartAxisDot, { backgroundColor: colors.primary }]} />
                      )}
                    </TouchableOpacity>
                  );
                })}
              </View>
            </View>
          </ScrollView>
        </View>

        {/* Keyboard & Switch-Control Accessible Day Stepper */}
        {daysData.length > 0 && (
          <View
            style={{
              flexDirection: 'row',
              alignItems: 'center',
              justifyContent: 'space-between',
              marginTop: 8,
              paddingTop: 8,
              borderTopWidth: 1,
              borderTopColor: colors.divider,
              gap: 8,
            }}
          >
            <TouchableOpacity
              onPress={handleSelectPrevDay}
              disabled={isPrevDayDisabled}
              accessibilityRole="button"
              accessibilityLabel="Previous day"
              accessibilityState={{ disabled: isPrevDayDisabled }}
              style={{
                flexDirection: 'row',
                alignItems: 'center',
                paddingHorizontal: 10,
                paddingVertical: 6,
                borderRadius: 8,
                backgroundColor: colors.inputBg,
                borderWidth: 1,
                borderColor: colors.border,
                opacity: isPrevDayDisabled ? 0.45 : 1,
              }}
            >
              <Ionicons name="chevron-back" size={14} color={colors.textPrimary} />
              <Text style={{ fontSize: 11, fontWeight: '600', color: colors.textPrimary, marginLeft: 2 }}>
                Prev day
              </Text>
            </TouchableOpacity>

            <Text
              style={{ fontSize: 11, fontWeight: '600', color: colors.textSecondary, flex: 1, textAlign: 'center' }}
              numberOfLines={1}
            >
              {activeDay && activeSelectedIdx !== null
                ? `${activeDay.dayName}, ${activeDay.label} (${activeSelectedIdx + 1}/${daysData.length})`
                : `Select a day (1–${daysData.length})`}
            </Text>

            <TouchableOpacity
              onPress={handleSelectNextDay}
              disabled={isNextDayDisabled}
              accessibilityRole="button"
              accessibilityLabel="Next day"
              accessibilityState={{ disabled: isNextDayDisabled }}
              style={{
                flexDirection: 'row',
                alignItems: 'center',
                paddingHorizontal: 10,
                paddingVertical: 6,
                borderRadius: 8,
                backgroundColor: colors.inputBg,
                borderWidth: 1,
                borderColor: colors.border,
                opacity: isNextDayDisabled ? 0.45 : 1,
              }}
            >
              <Text style={{ fontSize: 11, fontWeight: '600', color: colors.textPrimary, marginRight: 2 }}>
                Next day
              </Text>
              <Ionicons name="chevron-forward" size={14} color={colors.textPrimary} />
            </TouchableOpacity>
          </View>
        )}

        {/* Interactive Detail Callout Card - Only Shown when Touched */}
        {activeSelectedIdx !== null && daysData[activeSelectedIdx] && (
          <View style={[styles.interactiveCalloutCard, { borderColor: colors.primary }]}>
            <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginBottom: 6 }}>
              <Text style={styles.calloutTitle}>
                {daysData[activeSelectedIdx].dayName} ({daysData[activeSelectedIdx].dateStr})
              </Text>
              <Text style={[styles.calloutValue, { color: colors.primary }]}>
                {formatAmount(daysData[activeSelectedIdx].dayTotal)}
              </Text>
            </View>

            <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 6, marginTop: 4 }}>
              {categories.map((c) => {
                const amt = daysData[activeSelectedIdx!].totals[c.key] || 0;
                return (
                  <View key={c.key} style={styles.calloutSubChip}>
                    <View style={[styles.legendDot, { backgroundColor: c.color, width: 6, height: 6 }]} />
                    <Text style={styles.calloutChipText}>{c.label.toUpperCase()}: {formatAmount(amt)}</Text>
                  </View>
                );
              })}
            </View>

            {(() => {
              const selectedDayExpenses = daysData[activeSelectedIdx!].items;

              if (selectedDayExpenses.length === 0) return null;

              return (
                <View style={styles.calloutItemsContainer}>
                  <View style={styles.calloutDivider} />
                  <HeadingText level={3} style={styles.calloutItemsHeader}>
                    Purchased Items ({selectedDayExpenses.length}):
                  </HeadingText>
                  {selectedDayExpenses.map((exp, idx) => {
                    const itemTotal = getExpenseTotal(exp);
                    return (
                      <View 
                        key={exp.id || `stats-item-${idx}`} 
                        style={[styles.calloutItemRow, idx > 0 && styles.calloutItemRowBorder]}
                      >
                        <View style={{ flex: 1, marginRight: 8 }}>
                          <Text style={styles.calloutItemName} numberOfLines={1}>
                            {exp.itemName}{exp.quantity && exp.quantity !== '1' ? ` (x${exp.quantity})` : ''}
                          </Text>
                          <Text style={styles.calloutItemBuyer} numberOfLines={1}>
                            Paid by {exp.userName || 'Member'}
                          </Text>
                        </View>
                        <Text style={styles.calloutItemPrice}>{formatAmount(itemTotal)}</Text>
                      </View>
                    );
                  })}
                </View>
              );
            })()}
          </View>
        )}
      </View>
    );
  };

  return (
    <SafeAreaView style={styles.safeArea} edges={['top', 'left', 'right']}>
      <ScrollView 
        contentContainerStyle={styles.container}
        refreshControl={
          <RefreshControl
            refreshing={refreshing}
            onRefresh={onRefresh}
            colors={[colors.primary]}
            tintColor={colors.primary}
            progressBackgroundColor={colors.surface}
          />
        }
      >
        {/* Modern Header */}
        <View style={styles.headerBar}>
          <HeadingText level={1} style={styles.screenHeader}>Statistics</HeadingText>
          <View style={styles.headerBadge}>
            <View style={{ width: 6, height: 6, borderRadius: 3, backgroundColor: colors.primary, marginRight: 5 }} />
            <Text style={styles.headerBadgeText}>REAL-TIME</Text>
          </View>
        </View>

        {/* Tab Filters Pill */}
        <AccessibleTabBar<string>
          accessibilityLabel="Statistics time range"
          activeKey={filter}
          onSelect={setFilter}
          containerStyle={styles.filtersRow}
          tabStyle={styles.filterBtn}
          activeTabStyle={styles.filterBtnSelected}
          textStyle={styles.filterText}
          activeTextStyle={styles.filterTextSelected}
          activeOpacity={0.8}
          tabs={[
            { key: 'Daily', label: 'Daily', accessibilityLabel: 'Daily statistics' },
            { key: 'Weekly', label: 'Weekly', accessibilityLabel: 'Weekly statistics' },
            { key: 'Monthly', label: 'Monthly', accessibilityLabel: 'Monthly statistics' },
            { key: 'Custom', label: 'Custom', accessibilityLabel: 'Custom date range statistics' },
          ]}
        />

        {/* Custom Date Range Picker */}
        {filter === 'Custom' && (
          <View style={{ marginBottom: 16 }}>
            <View style={{ flexDirection: 'row', gap: 10 }}>
              <TouchableOpacity 
                accessibilityRole="button"
                accessibilityLabel={`From date: ${customStart || 'Select Start Date'}`}
                style={[styles.datePickerCard, customStart ? { borderColor: colors.primary } : null]}
                onPress={() => setDatePickerMode('start')}
              >
                <Ionicons name="calendar-outline" size={18} color={colors.primary} style={{ marginRight: 8 }} accessible={false} importantForAccessibility="no-hide-descendants" />
                <View>
                  <Text style={styles.dateLabelSmall}>FROM DATE</Text>
                  <Text style={styles.dateValText}>
                    {customStart || 'Select Start Date'}
                  </Text>
                </View>
              </TouchableOpacity>

              <TouchableOpacity 
                accessibilityRole="button"
                accessibilityLabel={`To date: ${customEnd || 'Select End Date'}`}
                style={[styles.datePickerCard, customEnd ? { borderColor: colors.primary } : null]}
                onPress={() => setDatePickerMode('end')}
              >
                <Ionicons name="calendar-outline" size={18} color={colors.primary} style={{ marginRight: 8 }} accessible={false} importantForAccessibility="no-hide-descendants" />
                <View>
                  <Text style={styles.dateLabelSmall}>TO DATE</Text>
                  <Text style={styles.dateValText}>
                    {customEnd || 'Select End Date'}
                  </Text>
                </View>
              </TouchableOpacity>
            </View>

            <AppDatePickerModal
              visible={datePickerMode !== null}
              initialDate={datePickerMode === 'start' ? pickerStartDate : pickerEndDate}
              maximumDate={new Date()}
              onConfirm={handleDateConfirm}
              onCancel={() => setDatePickerMode(null)}
              darkMode={darkMode}
            />
          </View>
        )}

        {/* Total Spent Hero Card */}
        {isRangeLoading ? (
          <View style={[styles.chartCard, { alignItems: 'center', paddingVertical: 28 }]}>
            <ActivityIndicator size="small" color={colors.primary} />
            <Text style={{ marginTop: 10, color: colors.textSecondary, fontSize: 13 }}>
              Loading expenses for selected range...
            </Text>
          </View>
        ) : customRangeError && !isCustomRangeComplete ? (
          <View style={[styles.chartCard, { alignItems: 'center', paddingVertical: 24 }]}>
            <Text style={{ color: colors.textSecondary, fontSize: 13, textAlign: 'center', marginBottom: 10 }}>
              {customRangeError}
            </Text>
            <TouchableOpacity onPress={onRefresh} style={[styles.filterBtn, styles.filterBtnSelected, { paddingHorizontal: 18 }]}>
              <Text style={[styles.filterText, styles.filterTextSelected]}>Retry</Text>
            </TouchableOpacity>
          </View>
        ) : (
        <>
        <View style={styles.heroCardHorizontal}>
          <View style={styles.heroIconCircle}>
            <Ionicons name="wallet-outline" size={20} color="#FFFFFF" />
          </View>

          <View style={{ flex: 1, marginLeft: 12 }}>
            <Text style={styles.heroValueHorizontal}>{formatAmount(totalSpent)}</Text>
            <Text style={styles.heroSubTextHorizontal}>
              {filteredExpenses.length} expense item(s) logged in this range
            </Text>
          </View>

          <View style={styles.heroBadge}>
            <Text style={styles.heroBadgeText}>{filter} Total</Text>
          </View>
        </View>

        {/* Categories Grid (2x2) */}
        <View style={styles.catGrid}>
          <View style={styles.row}>
            {renderCatCard('Breakfast', 'breakfast', 'cafe-outline', getAccessibleCategoryColor('breakfast', categoryColors.breakfast, darkMode))}
            <View style={{ width: 10 }} />
            {renderCatCard('Lunch', 'lunch', 'fast-food-outline', getAccessibleCategoryColor('lunch', categoryColors.lunch, darkMode))}
          </View>
          <View style={[styles.row, { marginTop: 10 }]}>
            {renderCatCard('Dinner', 'dinner', 'restaurant-outline', getAccessibleCategoryColor('dinner', categoryColors.dinner, darkMode))}
            <View style={{ width: 10 }} />
            {renderCatCard('Utilities', 'utility', 'flash-outline', getAccessibleCategoryColor('utility', categoryColors.utility, darkMode))}
          </View>
        </View>

        {/* Pie Chart Card */}
        {renderPieChart()}

        {/* Line Chart Card */}
        {renderLineChart()}
        </>
        )}

        {/* Member Spending Breakdown */}
        {members.length > 0 && (
          <View style={styles.chartCard}>
            <View style={styles.cardHeaderRow}>
              <View>
                <HeadingText level={2} style={styles.chartTitle}>Spending by members</HeadingText>
                <Text style={styles.chartSubHint}>Individual member spending totals</Text>
              </View>
              <View style={styles.headerIconBadge}>
                <Ionicons name="people-outline" size={16} color={colors.primary} />
              </View>
            </View>

            {members.map((m) => {
              const mSpent = filteredExpenses
                .filter((e) => e.userId === m.id)
                .reduce((sum, e) => {
                  const price = Number(e.price) || 0;
                  const quantity = Number(e.quantity) || 0;
                  return sum + (price * quantity);
                }, 0);

              const mPct = totalSpent > 0 ? Math.round((mSpent / totalSpent) * 100) : 0;
              const initials = m.name.split(' ').map(n => n[0]).join('').substring(0, 2).toUpperCase();

              return (
                <View key={m.id} style={styles.memberRowCard}>
                  <View style={styles.memberAvatar}>
                    <Text style={styles.memberAvatarText}>{initials}</Text>
                  </View>
                  <View style={{ flex: 1, marginHorizontal: 12 }}>
                    <View style={{ flexDirection: 'row', justifyContent: 'space-between', marginBottom: 4 }}>
                      <Text style={styles.memberNameText}>{m.name}</Text>
                      <Text style={styles.memberSpentText}>{formatAmount(mSpent)}</Text>
                    </View>
                    <View style={styles.legendTrack}>
                      <View style={[styles.legendFill, { width: `${mPct}%`, backgroundColor: colors.primary }]} />
                    </View>
                  </View>
                  <Text style={styles.memberPctText}>{mPct}%</Text>
                </View>
              );
            })}
          </View>
        )}
      </ScrollView>
    </SafeAreaView>
  );
}

const themedStyles = createThemedStyles((colors, darkMode) => StyleSheet.create({
  safeArea: {
    flex: 1,
    backgroundColor: colors.background,
  },
  container: {
    padding: 16,
    paddingBottom: 40,
  },
  headerBar: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginBottom: 14,
  },
  screenHeader: {
    fontSize: 22,
    fontWeight: 'bold',
    color: colors.textPrimary,
  },
  headerBadge: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: colors.primaryLight,
    paddingHorizontal: 10,
    paddingVertical: 4,
    borderRadius: 12,
  },
  headerBadgeText: {
    fontSize: 11,
    fontWeight: 'bold',
    color: colors.primaryDark,
  },
  filtersRow: {
    flexDirection: 'row',
    backgroundColor: colors.cardBg,
    borderRadius: 14,
    padding: 4,
    borderWidth: 1,
    borderColor: colors.border,
    marginBottom: 16,
  },
  filterBtn: {
    flex: 1,
    paddingVertical: 9,
    alignItems: 'center',
    borderRadius: 10,
  },
  filterBtnSelected: {
    backgroundColor: colors.primary,
    elevation: 2,
    shadowColor: colors.primary,
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.2,
    shadowRadius: 4,
  },
  filterText: {
    fontSize: 12,
    fontWeight: '600',
    color: colors.textSecondary,
  },
  filterTextSelected: {
    color: '#FFFFFF',
    fontWeight: 'bold',
  },
  datePickerCard: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: colors.cardBg,
    borderRadius: 12,
    borderWidth: 1,
    borderColor: colors.border,
    paddingHorizontal: 12,
    paddingVertical: 10,
  },
  dateLabelSmall: {
    fontSize: 12,
    color: colors.textTertiary,
    fontWeight: '700',
  },
  dateValText: {
    fontSize: 13,
    fontWeight: '600',
    color: colors.textPrimary,
    marginTop: 1,
  },
  heroCardHorizontal: {
    backgroundColor: colors.primaryDark || '#1B5E20',
    borderRadius: 14,
    paddingHorizontal: 14,
    paddingVertical: 12,
    marginBottom: 14,
    flexDirection: 'row',
    alignItems: 'center',
    elevation: 3,
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.15,
    shadowRadius: 5,
  },
  heroIconCircle: {
    width: 36,
    height: 36,
    borderRadius: 18,
    backgroundColor: 'rgba(255, 255, 255, 0.2)',
    justifyContent: 'center',
    alignItems: 'center',
  },
  heroBadge: {
    backgroundColor: 'rgba(255, 255, 255, 0.2)',
    paddingHorizontal: 10,
    paddingVertical: 4,
    borderRadius: 10,
  },
  heroBadgeText: {
    fontSize: 12,
    color: '#FFFFFF',
    fontWeight: 'bold',
  },
  heroValueHorizontal: {
    fontSize: 19,
    fontWeight: 'bold',
    color: '#FFFFFF',
  },
  heroSubTextHorizontal: {
    fontSize: 11,
    color: 'rgba(255, 255, 255, 0.85)',
    fontWeight: '500',
    marginTop: 2,
  },
  catGrid: {
    marginBottom: 14,
  },
  row: {
    flexDirection: 'row',
  },
  catCard: {
    flex: 1,
    backgroundColor: colors.cardBg,
    borderRadius: 12,
    padding: 10,
    borderWidth: 1,
    borderColor: colors.border,
    borderLeftWidth: 3.5,
  },
  catCardTopRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: 6,
  },
  catIconCircle: {
    width: 28,
    height: 28,
    borderRadius: 8,
    justifyContent: 'center',
    alignItems: 'center',
  },
  pctBadge: {
    paddingHorizontal: 6,
    paddingVertical: 2,
    borderRadius: 6,
  },
  pctBadgeText: {
    fontSize: 12,
    fontWeight: 'bold',
  },
  catCardTitle: {
    fontSize: 11,
    color: colors.textSecondary,
    fontWeight: '600',
    marginBottom: 1,
  },
  catCardValue: {
    fontSize: 14,
    fontWeight: 'bold',
    color: colors.textPrimary,
  },
  chartCard: {
    backgroundColor: colors.cardBg,
    borderRadius: 20,
    padding: 16,
    borderWidth: 1,
    borderColor: colors.border,
    marginBottom: 16,
    elevation: 2,
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.05,
    shadowRadius: 6,
  },
  cardHeaderRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: 12,
  },
  chartTitle: {
    fontSize: 16,
    fontWeight: 'bold',
    color: colors.textPrimary,
  },
  chartSubHint: {
    fontSize: 11,
    color: colors.textTertiary,
    marginTop: 2,
  },
  headerIconBadge: {
    width: 32,
    height: 32,
    borderRadius: 10,
    backgroundColor: colors.primaryLight,
    justifyContent: 'center',
    alignItems: 'center',
  },
  pieContainer: {
    alignItems: 'center',
    marginVertical: 10,
  },
  donutCenterOverlay: {
    position: 'absolute',
    alignItems: 'center',
    justifyContent: 'center',
    width: 70,
  },
  donutCenterLabel: {
    fontSize: 12,
    fontWeight: 'bold',
    color: colors.textTertiary,
  },
  donutCenterVal: {
    fontSize: 12,
    fontWeight: 'bold',
    color: colors.textPrimary,
    marginTop: 2,
  },
  donutSummaryBlock: {
    width: '100%',
    alignItems: 'center',
    backgroundColor: colors.inputBg,
    borderRadius: 12,
    paddingHorizontal: 12,
    paddingVertical: 8,
    marginTop: 10,
    borderWidth: 1,
    borderColor: colors.border,
  },
  donutSummaryLabel: {
    fontSize: 12,
    fontWeight: 'bold',
    color: colors.textTertiary,
    textAlign: 'center',
  },
  donutSummaryVal: {
    fontSize: 16,
    fontWeight: 'bold',
    color: colors.textPrimary,
    marginTop: 2,
    textAlign: 'center',
  },
  chartAxisRow: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    paddingTop: 6,
    paddingBottom: 4,
  },
  chartAxisCol: {
    alignItems: 'center',
    justifyContent: 'flex-start',
    paddingHorizontal: 2,
  },
  chartAxisLabel: {
    fontSize: 12,
    textAlign: 'center',
  },
  chartAxisDot: {
    width: 4,
    height: 4,
    borderRadius: 2,
    marginTop: 3,
  },
  legendContainer: {
    marginTop: 10,
    gap: 8,
  },
  legendCardRow: {
    flexDirection: 'row',
    alignItems: 'center',
    padding: 10,
    borderRadius: 12,
    borderWidth: 1,
    borderColor: colors.border,
    backgroundColor: colors.inputBg,
  },
  legendDot: {
    width: 10,
    height: 10,
    borderRadius: 5,
    marginRight: 10,
  },
  legendText: {
    fontSize: 11,
    fontWeight: '700',
    color: colors.textSecondary,
  },
  legendAmtText: {
    fontSize: 12,
    fontWeight: 'bold',
    color: colors.textPrimary,
  },
  legendTrack: {
    height: 5,
    backgroundColor: colors.border,
    borderRadius: 3,
    overflow: 'hidden',
  },
  legendFill: {
    height: '100%',
    borderRadius: 3,
  },
  legendPct: {
    fontSize: 12,
    fontWeight: 'bold',
    color: colors.textSecondary,
    marginLeft: 6,
    width: 32,
    textAlign: 'right',
  },
  barChartContainer: {
    height: 160,
    justifyContent: 'center',
    marginTop: 6,
  },
  barLabelsRow: {
    flexDirection: 'row',
    justifyContent: 'space-around',
    marginTop: 8,
  },
  barLabel: {
    fontSize: 11,
    color: colors.textTertiary,
    textAlign: 'center',
    fontWeight: '500',
  },
  interactiveCalloutCard: {
    backgroundColor: colors.inputBg,
    borderRadius: 14,
    padding: 12,
    marginTop: 14,
    borderWidth: 1.5,
  },
  calloutTitle: {
    fontSize: 12,
    fontWeight: 'bold',
    color: colors.textPrimary,
  },
  calloutValue: {
    fontSize: 16,
    fontWeight: 'bold',
    color: colors.textPrimary,
  },
  calloutSubChip: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: colors.cardBg,
    paddingHorizontal: 8,
    paddingVertical: 4,
    borderRadius: 6,
    borderWidth: 1,
    borderColor: colors.border,
  },
  calloutChipText: {
    fontSize: 12,
    fontWeight: '600',
    color: colors.textPrimary,
    marginLeft: 4,
  },
  calloutItemsContainer: {
    marginTop: 8,
  },
  calloutDivider: {
    height: 1,
    backgroundColor: colors.divider,
    marginBottom: 6,
  },
  calloutItemsHeader: {
    fontSize: 12,
    fontWeight: '700',
    color: colors.textSecondary,
    marginBottom: 4,
    textTransform: 'uppercase',
    letterSpacing: 0.5,
  },
  calloutItemRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingVertical: 5,
  },
  calloutItemRowBorder: {
    borderTopWidth: StyleSheet.hairlineWidth,
    borderTopColor: colors.divider,
  },
  calloutItemName: {
    fontSize: 12,
    fontWeight: '600',
    color: colors.textPrimary,
  },
  calloutItemBuyer: {
    fontSize: 12,
    color: colors.textSecondary,
    marginTop: 1,
  },
  calloutItemPrice: {
    fontSize: 12,
    fontWeight: '700',
    color: colors.primary,
  },
  memberRowCard: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingVertical: 10,
    borderBottomWidth: 1,
    borderBottomColor: colors.divider,
  },
  memberAvatar: {
    width: 36,
    height: 36,
    borderRadius: 18,
    backgroundColor: colors.primaryLight,
    justifyContent: 'center',
    alignItems: 'center',
  },
  memberAvatarText: {
    fontSize: 13,
    fontWeight: 'bold',
    color: colors.primaryDark,
  },
  memberNameText: {
    fontSize: 13,
    fontWeight: '600',
    color: colors.textPrimary,
  },
  memberSpentText: {
    fontSize: 13,
    fontWeight: 'bold',
    color: colors.primary,
  },
  memberPctText: {
    fontSize: 12,
    fontWeight: 'bold',
    color: colors.textSecondary,
    width: 32,
    textAlign: 'right',
  },
}));
