import React from 'react';
import { Platform, Text, TextProps } from 'react-native';

export type HeadingLevel = 1 | 2 | 3;

export interface HeadingTextProps extends TextProps {
  level?: HeadingLevel;
}

export default function HeadingText({
  level = 2,
  accessibilityRole = 'header',
  ...rest
}: HeadingTextProps) {
  const webA11yProps =
    Platform.OS === 'web'
      ? ({ role: 'heading', 'aria-level': level } as Partial<TextProps>)
      : {};

  return (
    <Text
      accessibilityRole={accessibilityRole}
      {...webA11yProps}
      {...rest}
    />
  );
}
