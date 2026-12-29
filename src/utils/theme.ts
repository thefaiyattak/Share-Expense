export const AppColors = {
  primary: '#2E7D32',
  primaryDark: '#1B5E20',
  primaryLight: '#E8F5E9',
  onPrimary: '#FFFFFF',
  error: '#C62828',
  onError: '#FFFFFF',
  warning: '#9A4D00',
  onWarning: '#FFFFFF',
  info: '#01579B',
  onInfo: '#FFFFFF',
  surface: '#FFFFFF',
  background: '#F5F5F5',
  textPrimary: '#2D2D2D',
  textSecondary: '#595959',
  textMuted: '#616161',
  textTertiary: '#616161',
  divider: '#EEEEEE',

  // Dark Theme variations
  darkBackground: '#121212',
  darkSurface: '#1E1E1E',
  darkTextPrimary: '#FFFFFF',
  darkTextSecondary: '#CCCCCC',
  darkDivider: '#2D2D2D',
};

// WCAG 2.2 AA calibrated default category colors (pass >= 4.5:1 on light cards & 10% tint badges)
export const DEFAULT_CATEGORY_COLORS: Record<string, string> = {
  breakfast: '#9E4700',
  lunch: '#256B29',
  dinner: '#3949AB',
  utility: '#B71C1C',
};

// Dark-mode calibrated category colors (pass >= 4.5:1 on dark cards & 10% tint badges)
export const DARK_CATEGORY_COLORS: Record<string, string> = {
  breakfast: '#FFB74D',
  lunch: '#81C784',
  dinner: '#9FA8DA',
  utility: '#EF9A9A',
};

// Strict App-Wide Signature Color System for Financial Categories (Light Mode)
export const FINANCIAL_COLORS = {
  walletDeposit: '#1B5E20',
  walletDepositLight: '#E8F5E9',
  spent: '#C62828',
  spentLight: '#FFEBEE',
  calculatedShare: '#1565C0',
  calculatedShareLight: '#E3F2FD',
  walletLeft: '#8C3B00',
  walletLeftLight: '#FFF9C4',
  deficit: '#B71C1C',
  deficitLight: '#FFEBEE',
};

export const lightThemeCache = {
  // Semantic foreground & surface pairs
  primary: '#2E7D32',
  onPrimary: '#FFFFFF',
  primarySurface: '#E8F5E9',
  onPrimarySurface: '#1B5E20',

  error: '#C62828',
  onError: '#FFFFFF',
  errorSurface: '#FFEBEE',
  onErrorSurface: '#B71C1C',

  warning: '#9A4D00',
  onWarning: '#FFFFFF',
  warningSurface: '#FFF3E0',
  onWarningSurface: '#8C3B00',

  info: '#01579B',
  onInfo: '#FFFFFF',
  infoSurface: '#E3F2FD',
  onInfoSurface: '#0D47A1',

  // Brand action pairs (WCAG AA >= 4.5:1)
  brandWhatsApp: '#147A3C',
  onBrandWhatsApp: '#FFFFFF',
  brandGoogle: '#1967D2',
  onBrandGoogle: '#FFFFFF',

  // Surfaces & text
  surface: AppColors.surface,
  background: AppColors.background,
  cardBg: '#FFFFFF',
  inputBg: '#F8F9FA',
  textPrimary: AppColors.textPrimary,
  textSecondary: AppColors.textSecondary,
  textMuted: '#616161',

  // Decorative/structural borders & dividers (subtle hairlines matching master)
  border: '#E9ECEF',
  divider: '#EEEEEE',

  // Interactive UI control boundaries (WCAG SC 1.4.11 >= 3.0:1)
  inputBorder: '#767676',
  borderStrong: '#5E666E',

  // Deprecated aliases preserved for backward compatibility
  primaryDark: '#1B5E20',
  primaryLight: '#E8F5E9',
  textTertiary: '#616161',

  categories: {
    breakfast: DEFAULT_CATEGORY_COLORS.breakfast,
    lunch: DEFAULT_CATEGORY_COLORS.lunch,
    dinner: DEFAULT_CATEGORY_COLORS.dinner,
    utility: DEFAULT_CATEGORY_COLORS.utility,
  },

  financial: {
    walletDeposit: FINANCIAL_COLORS.walletDeposit,
    walletDepositLight: FINANCIAL_COLORS.walletDepositLight,
    spent: FINANCIAL_COLORS.spent,
    spentLight: FINANCIAL_COLORS.spentLight,
    calculatedShare: FINANCIAL_COLORS.calculatedShare,
    calculatedShareLight: FINANCIAL_COLORS.calculatedShareLight,
    walletLeft: FINANCIAL_COLORS.walletLeft,
    walletLeftLight: FINANCIAL_COLORS.walletLeftLight,
    deficit: FINANCIAL_COLORS.deficit,
    deficitLight: FINANCIAL_COLORS.deficitLight,
  },
};

export const darkThemeCache = {
  // Semantic foreground & surface pairs
  primary: '#66BB6A',
  onPrimary: '#0A240E',
  primarySurface: '#1B3B2B',
  onPrimarySurface: '#A5D6A7',

  error: '#EF9A9A',
  onError: '#3B0A0A',
  errorSurface: '#3E1F1F',
  onErrorSurface: '#FFCDD2',

  warning: '#FFB74D',
  onWarning: '#2B1700',
  warningSurface: '#3E2E1F',
  onWarningSurface: '#FFE0B2',

  info: '#64B5F6',
  onInfo: '#061E33',
  infoSurface: '#1F2E3E',
  onInfoSurface: '#BBDEFB',

  // Brand action pairs (WCAG AA >= 4.5:1)
  brandWhatsApp: '#147A3C',
  onBrandWhatsApp: '#FFFFFF',
  brandGoogle: '#1967D2',
  onBrandGoogle: '#FFFFFF',

  // Surfaces & text
  surface: AppColors.darkSurface,
  background: AppColors.darkBackground,
  cardBg: '#1E1E1E',
  inputBg: '#262626',
  textPrimary: '#FFFFFF',
  textSecondary: '#CCCCCC',
  textMuted: '#A6A6A6',

  // Decorative/structural borders & dividers (subtle hairlines matching master)
  border: '#333333',
  divider: '#2A2A2A',

  // Interactive UI control boundaries (WCAG SC 1.4.11 >= 3.0:1)
  inputBorder: '#787878',
  borderStrong: '#8E8E8E',

  // Deprecated aliases preserved for backward compatibility
  primaryDark: '#A5D6A7',
  primaryLight: '#1B3B2B',
  textTertiary: '#A6A6A6',

  categories: {
    breakfast: DARK_CATEGORY_COLORS.breakfast,
    lunch: DARK_CATEGORY_COLORS.lunch,
    dinner: DARK_CATEGORY_COLORS.dinner,
    utility: DARK_CATEGORY_COLORS.utility,
  },

  financial: {
    walletDeposit: '#81C784',
    walletDepositLight: '#1B3B2B',
    spent: '#FF8A80',
    spentLight: '#3E1F1F',
    calculatedShare: '#64B5F6',
    calculatedShareLight: '#1F2E3E',
    walletLeft: '#FFD54F',
    walletLeftLight: '#3E341F',
    deficit: '#FF8A80',
    deficitLight: '#3E1F1F',
  },
};

export type ThemeColors = typeof lightThemeCache;

export const getThemeColors = (darkMode: boolean): ThemeColors => {
  return darkMode ? darkThemeCache : lightThemeCache;
};

export function createThemedStyles<T>(
  factory: (colors: ThemeColors, darkMode: boolean) => T
): (darkMode: boolean) => T {
  let lightStyles: T | null = null;
  let darkStyles: T | null = null;

  return (darkMode: boolean): T => {
    if (darkMode) {
      if (!darkStyles) {
        darkStyles = factory(darkThemeCache, true);
      }
      return darkStyles;
    }
    if (!lightStyles) {
      lightStyles = factory(lightThemeCache, false);
    }
    return lightStyles;
  };
}

/**
 * Resolves a category color for the active theme. In dark mode, default
 * light-calibrated category colors are mapped to dark-calibrated equivalents
 * so category badges and icons maintain >= 4.5:1 contrast on dark cards.
 */
export const getAccessibleCategoryColor = (
  categoryKey: string,
  storedColor: string | undefined,
  darkMode: boolean
): string => {
  const key = categoryKey.toLowerCase();
  const lightDefault = DEFAULT_CATEGORY_COLORS[key];
  const darkDefault = DARK_CATEGORY_COLORS[key];

  if (!storedColor) {
    return darkMode ? (darkDefault || darkThemeCache.textMuted) : (lightDefault || lightThemeCache.textMuted);
  }

  if (darkMode && darkDefault && lightDefault && storedColor.toLowerCase() === lightDefault.toLowerCase()) {
    return darkDefault;
  }

  return storedColor;
};

export const MIN_TOUCH_TARGET = 44;
export const WCAG_MIN_TARGET = 24;
export const MIN_TARGET_GAP = 8;

export const AppTheme = {
  colors: AppColors,
  touchTargets: {
    minTouchTarget: MIN_TOUCH_TARGET,
    wcagMinTarget: WCAG_MIN_TARGET,
    minTargetGap: MIN_TARGET_GAP,
  },
  fonts: {
    regular: 'Poppins-Regular',
    medium: 'Poppins-Medium',
    bold: 'Poppins-Bold',
  },
};
