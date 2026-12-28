import type { Expense } from '../../models/types';

export const SHORT_DAY_FORMATTER = new Intl.DateTimeFormat('en-US', { weekday: 'short' });
export const SHORT_MONTH_FORMATTER = new Intl.DateTimeFormat('en-US', { month: 'short' });

export const SVG_WIDTH = 320;
export const SVG_HEIGHT = 150;
export const CHART_TOP = 20;
export const CHART_BOTTOM = 115;
export const CHART_MAX_HEIGHT = CHART_BOTTOM - CHART_TOP;

export interface DayBucket {
  totals: Record<string, number>;
  dayTotal: number;
  items: Expense[];
}

export interface DayChartEntry {
  dayName: string;
  label: string;
  dateStr: string;
  dayNum: number;
  totals: Record<string, number>;
  dayTotal: number;
  items: Expense[];
}

export interface ChartCategory {
  key: string;
  label: string;
  color: string;
}

export interface ChartPoint {
  x: number;
  y: number;
  val: number;
  idx: number;
  day: DayChartEntry;
}

export function parseDate(val: any): Date {
  if (!val) return new Date(0);
  if (val instanceof Date) return isNaN(val.getTime()) ? new Date(0) : val;
  if (typeof val.toDate === 'function') {
    const d = val.toDate();
    return d instanceof Date && !isNaN(d.getTime()) ? d : new Date(0);
  }
  if (typeof val.seconds === 'number') {
    const d = new Date(val.seconds * 1000);
    return isNaN(d.getTime()) ? new Date(0) : d;
  }
  const d = new Date(val);
  return isNaN(d.getTime()) ? new Date(0) : d;
}

export function toDayKey(date: Date): number {
  return date.getFullYear() * 10000 + (date.getMonth() + 1) * 100 + date.getDate();
}

export function getExpenseTotal(e: Pick<Expense, 'price' | 'quantity'>): number {
  const price = Number(e.price) || 0;
  const qty = parseFloat(e.quantity) || 1;
  return price * qty;
}

export function createPolylinePath(pts: { x: number; y: number }[]): string {
  if (pts.length === 0) return '';
  return pts.reduce(
    (acc, pt, i) => `${acc} ${i === 0 ? 'M' : 'L'} ${pt.x.toFixed(1)} ${pt.y.toFixed(1)}`,
    ''
  );
}

export function filterExpenses(
  expenses: Expense[],
  filter: string,
  customStart: string,
  customEnd: string,
  userJoinMonthStart: Date,
  now: Date = new Date()
): Expense[] {
  const todayEnd = new Date(now);
  todayEnd.setHours(23, 59, 59, 999);

  let todayKey = 0;
  let oneWeekAgo: Date | null = null;
  let nowMonth = 0;
  let nowYear = 0;
  let customStartDate: Date | null = null;
  let customEndDate: Date | null = null;

  if (filter === 'Daily') {
    todayKey = toDayKey(now);
  } else if (filter === 'Weekly') {
    oneWeekAgo = new Date(now);
    oneWeekAgo.setDate(oneWeekAgo.getDate() - 7);
    oneWeekAgo.setHours(0, 0, 0, 0);
  } else if (filter === 'Monthly') {
    nowMonth = now.getMonth();
    nowYear = now.getFullYear();
  } else if (filter === 'Custom' && customStart && customEnd) {
    try {
      const start = parseDate(customStart);
      start.setHours(0, 0, 0, 0);
      const end = parseDate(customEnd);
      end.setHours(23, 59, 59, 999);
      customStartDate = start;
      customEndDate = end;
    } catch {
      customStartDate = null;
      customEndDate = null;
    }
  }

  return expenses.filter((e) => {
    const expDate = parseDate(e.date);

    if (expDate < userJoinMonthStart) return false;
    if (expDate > todayEnd) return false;

    if (filter === 'Daily') {
      return toDayKey(expDate) === todayKey;
    } else if (filter === 'Weekly') {
      return oneWeekAgo !== null && expDate >= oneWeekAgo;
    } else if (filter === 'Monthly') {
      return expDate.getMonth() === nowMonth && expDate.getFullYear() === nowYear;
    } else if (filter === 'Custom') {
      if (!customStartDate || !customEndDate) return true;
      return expDate >= customStartDate && expDate <= customEndDate;
    }
    return true;
  });
}

export function computeCategoryTotals(filteredExpenses: Expense[]): {
  categoryTotals: Record<string, number>;
  totalSpent: number;
} {
  const categoryTotals: Record<string, number> = {
    breakfast: 0,
    lunch: 0,
    dinner: 0,
    utility: 0,
  };

  let totalSpent = 0;
  for (let i = 0; i < filteredExpenses.length; i++) {
    const e = filteredExpenses[i];
    const cat = (e.category || '').toLowerCase();
    if (categoryTotals[cat] !== undefined) {
      const amt = getExpenseTotal(e);
      categoryTotals[cat] += amt;
      totalSpent += amt;
    }
  }

  return { categoryTotals, totalSpent };
}

function createEmptyTotals(): Record<string, number> {
  return { breakfast: 0, lunch: 0, dinner: 0, utility: 0 };
}

export function buildDailyChartBuckets(
  filteredExpenses: Expense[],
  filter: string,
  customStart: string,
  customEnd: string,
  now: Date = new Date()
): DayChartEntry[] {
  const bucketMap = new Map<number, DayBucket>();
  let latestTime = 0;

  for (let i = 0; i < filteredExpenses.length; i++) {
    const e = filteredExpenses[i];
    const expDate = parseDate(e.date);
    const expTime = expDate.getTime();
    if (expTime === 0) continue;

    if (expTime > latestTime) {
      latestTime = expTime;
    }

    const key = toDayKey(expDate);
    let bucket = bucketMap.get(key);
    if (!bucket) {
      bucket = {
        totals: createEmptyTotals(),
        dayTotal: 0,
        items: [],
      };
      bucketMap.set(key, bucket);
    }

    bucket.items.push(e);
    const cat = (e.category || '').toLowerCase();
    if (bucket.totals[cat] !== undefined) {
      const amt = getExpenseTotal(e);
      bucket.totals[cat] += amt;
      bucket.dayTotal += amt;
    }
  }

  const makeDayEntry = (d: Date, dayName: string, label: string): DayChartEntry => {
    const bucket = bucketMap.get(toDayKey(d));
    return {
      dayName,
      label,
      dateStr: d.toDateString(),
      dayNum: d.getDate(),
      totals: bucket ? bucket.totals : createEmptyTotals(),
      dayTotal: bucket ? bucket.dayTotal : 0,
      items: bucket ? bucket.items : [],
    };
  };

  const daysData: DayChartEntry[] = [];

  if (filter === 'Monthly') {
    const year = now.getFullYear();
    const month = now.getMonth();
    const daysInMonth = new Date(year, month + 1, 0).getDate();
    const maxDay =
      now.getFullYear() === year && now.getMonth() === month ? now.getDate() : daysInMonth;

    for (let dayNum = 1; dayNum <= maxDay; dayNum++) {
      const d = new Date(year, month, dayNum);
      const dayName = SHORT_DAY_FORMATTER.format(d);
      const label = `${dayNum} ${SHORT_MONTH_FORMATTER.format(d)}`;
      daysData.push(makeDayEntry(d, dayName, label));
    }
  } else if (filter === 'Custom' && customStart && customEnd) {
    try {
      const rawStart = parseDate(customStart);
      const rawEnd = parseDate(customEnd);
      if (rawStart.getTime() > 0 && rawEnd.getTime() > 0) {
        const start = new Date(rawStart);
        start.setHours(0, 0, 0, 0);
        const end = new Date(rawEnd);
        end.setHours(23, 59, 59, 999);

        const current = new Date(start);
        while (current <= end) {
          const d = new Date(current);
          const dayName = SHORT_DAY_FORMATTER.format(d);
          const label = `${d.getDate()} ${SHORT_MONTH_FORMATTER.format(d)}`;
          daysData.push(makeDayEntry(d, dayName, label));
          current.setDate(current.getDate() + 1);
        }
      }
    } catch {
      // Fallback to 7-day window below
    }
  }

  if (daysData.length === 0) {
    let targetEnd = new Date(now);
    if (latestTime > 0 && latestTime <= now.getTime()) {
      targetEnd = new Date(latestTime);
    }

    for (let i = 6; i >= 0; i--) {
      const d = new Date(targetEnd);
      d.setDate(targetEnd.getDate() - i);
      const dayName = SHORT_DAY_FORMATTER.format(d);
      daysData.push(makeDayEntry(d, dayName, dayName));
    }
  }

  return daysData;
}

export function computeChartSeries(
  daysData: DayChartEntry[],
  categoryColors: Record<string, string>,
  svgWidth: number = SVG_WIDTH
): {
  categories: ChartCategory[];
  maxVal: number;
  colStep: number;
  catPointsMap: Record<string, ChartPoint[]>;
} {
  const categories: ChartCategory[] = [
    { key: 'breakfast', label: 'Breakfast', color: categoryColors.breakfast },
    { key: 'lunch', label: 'Lunch', color: categoryColors.lunch },
    { key: 'dinner', label: 'Dinner', color: categoryColors.dinner },
    { key: 'utility', label: 'Utility', color: categoryColors.utility },
  ];

  let maxVal = 100;
  for (let i = 0; i < daysData.length; i++) {
    const totals = daysData[i].totals;
    for (let j = 0; j < categories.length; j++) {
      const val = totals[categories[j].key] || 0;
      if (val > maxVal) maxVal = val;
    }
  }

  const colStep = svgWidth / Math.max(daysData.length, 1);
  const catPointsMap: Record<string, ChartPoint[]> = {};

  for (let j = 0; j < categories.length; j++) {
    const c = categories[j];
    catPointsMap[c.key] = daysData.map((day, idx) => {
      const val = day.totals[c.key] || 0;
      const x = idx * colStep + colStep / 2;
      const y = CHART_BOTTOM - (val / maxVal) * CHART_MAX_HEIGHT;
      return { x, y, val, idx, day };
    });
  }

  return { categories, maxVal, colStep, catPointsMap };
}
