import { useWindowDimensions } from 'react-native';

export interface ResponsiveLayout {
  width: number;
  height: number;
  fontScale: number;
  isLandscape: boolean;
  isLargeText: boolean;
}

export const LARGE_TEXT_SCALE_THRESHOLD = 1.35;

export function useResponsiveLayout(): ResponsiveLayout {
  const { width, height, fontScale } = useWindowDimensions();

  return {
    width,
    height,
    fontScale,
    isLandscape: width > height,
    isLargeText: fontScale >= LARGE_TEXT_SCALE_THRESHOLD,
  };
}
