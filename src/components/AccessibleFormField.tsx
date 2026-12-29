import React, { forwardRef, useEffect, useId, useRef } from 'react';
import {
  AccessibilityInfo,
  Platform,
  StyleProp,
  StyleSheet,
  Text,
  TextInput,
  TextInputProps,
  TextStyle,
  View,
  ViewStyle,
} from 'react-native';
import { useStore } from '../store/useStore';
import { getThemeColors } from '../utils/theme';

export type AutofillPreset = 'email' | 'password' | 'newPassword' | 'name' | 'phone' | 'none';

export type FormFieldVariant = 'default' | 'hero' | 'compact';

export interface AccessibleFormFieldProps extends Omit<TextInputProps, 'style'> {
  label: string;
  error?: string;
  helperText?: string;
  required?: boolean;
  autofill?: AutofillPreset;
  variant?: FormFieldVariant;
  darkMode?: boolean;
  id?: string;
  leftElement?: React.ReactNode;
  rightElement?: React.ReactNode;
  containerStyle?: StyleProp<ViewStyle>;
  labelStyle?: StyleProp<TextStyle>;
  inputWrapperStyle?: StyleProp<ViewStyle>;
  inputStyle?: StyleProp<TextStyle>;
  errorStyle?: StyleProp<TextStyle>;
}

interface AutofillPresetProps {
  autoComplete?: TextInputProps['autoComplete'];
  textContentType?: TextInputProps['textContentType'];
  keyboardType?: TextInputProps['keyboardType'];
  autoCapitalize?: TextInputProps['autoCapitalize'];
}

export const AUTOFILL_PRESETS: Record<AutofillPreset, AutofillPresetProps> = {
  email: {
    autoComplete: 'email',
    textContentType: 'emailAddress',
    keyboardType: 'email-address',
    autoCapitalize: 'none',
  },
  password: {
    autoComplete: 'password',
    textContentType: 'password',
    autoCapitalize: 'none',
  },
  newPassword: {
    autoComplete: 'new-password',
    textContentType: 'newPassword',
    autoCapitalize: 'none',
  },
  name: {
    autoComplete: 'name',
    textContentType: 'name',
  },
  phone: {
    autoComplete: 'tel',
    textContentType: 'telephoneNumber',
    keyboardType: 'phone-pad',
  },
  none: {
    autoComplete: 'off',
    textContentType: 'none',
  },
};

export const AccessibleFormField = forwardRef<TextInput, AccessibleFormFieldProps>(
  function AccessibleFormField(
    {
      label,
      error,
      helperText,
      required = false,
      autofill,
      variant = 'default',
      darkMode: darkModeProp,
      id,
      leftElement,
      rightElement,
      containerStyle,
      labelStyle,
      inputWrapperStyle,
      inputStyle,
      errorStyle,
      accessibilityLabel,
      accessibilityHint,
      autoComplete,
      textContentType,
      keyboardType,
      autoCapitalize,
      placeholderTextColor,
      ...textInputProps
    },
    ref
  ) {
    const storeDarkMode = useStore((state) => state.darkMode);
    const darkMode = darkModeProp !== undefined ? darkModeProp : storeDarkMode;
    const colors = getThemeColors(darkMode);
    const styles = getStyles(colors);

    const reactId = useId();
    const baseId = id || `field-${reactId.replace(/[^a-zA-Z0-9_-]/g, '')}`;
    const labelId = `${baseId}-label`;
    const errorId = `${baseId}-error`;

    const prevErrorRef = useRef<string | undefined>(undefined);

    useEffect(() => {
      const trimmedError = error?.trim();
      if (trimmedError && trimmedError !== prevErrorRef.current) {
        AccessibilityInfo.announceForAccessibility?.(`${label}: ${trimmedError}`);
      }
      prevErrorRef.current = trimmedError || undefined;
    }, [error, label]);

    const preset = autofill ? AUTOFILL_PRESETS[autofill] : undefined;
    const resolvedAutoComplete = autoComplete ?? preset?.autoComplete;
    const resolvedTextContentType = textContentType ?? preset?.textContentType;
    const resolvedKeyboardType = keyboardType ?? preset?.keyboardType;
    const resolvedAutoCapitalize = autoCapitalize ?? preset?.autoCapitalize;

    const resolvedAccessibilityLabel = (accessibilityLabel || label).trim();
    const resolvedAccessibilityHint =
      accessibilityHint ||
      (error ? `Error: ${error}` : helperText || undefined);

    const hasError = Boolean(error && error.trim().length > 0);
    const isHero = variant === 'hero';
    const isCompact = variant === 'compact';

    return (
      <View
        style={[
          styles.container,
          isHero && styles.heroContainer,
          isCompact && styles.compactContainer,
          containerStyle,
        ]}
      >
        <Text
          nativeID={labelId}
          style={[
            styles.label,
            isHero && styles.heroLabel,
            isCompact && styles.compactLabel,
            hasError && styles.labelError,
            labelStyle,
          ]}
        >
          {label}
          {required ? ' *' : ''}
        </Text>

        <View
          style={[
            isHero
              ? styles.heroInputWrapper
              : isCompact
                ? styles.compactInputWrapper
                : styles.inputWrapper,
            !isHero && !isCompact && hasError && styles.inputWrapperError,
            inputWrapperStyle,
          ]}
        >
          {leftElement ? <View style={styles.leftElement}>{leftElement}</View> : null}

          <TextInput
            ref={ref}
            style={[
              isHero
                ? styles.heroInput
                : isCompact
                  ? styles.compactInput
                  : styles.input,
              inputStyle,
            ]}
            placeholderTextColor={
              placeholderTextColor ?? (isCompact ? colors.textTertiary : colors.textSecondary)
            }
            accessibilityLabel={resolvedAccessibilityLabel}
            accessibilityHint={resolvedAccessibilityHint}
            accessibilityLabelledBy={Platform.OS === 'android' ? labelId : undefined}
            autoComplete={resolvedAutoComplete}
            textContentType={resolvedTextContentType}
            keyboardType={resolvedKeyboardType}
            autoCapitalize={resolvedAutoCapitalize}
            {...textInputProps}
          />

          {rightElement ? <View style={styles.rightElement}>{rightElement}</View> : null}
        </View>

        {helperText && !hasError ? (
          <Text style={[styles.helperText, isHero && styles.centeredText]}>{helperText}</Text>
        ) : null}

        {hasError ? (
          <Text
            nativeID={errorId}
            accessibilityLiveRegion="polite"
            accessibilityRole="alert"
            style={[styles.errorText, isHero && styles.centeredText, errorStyle]}
          >
            {error}
          </Text>
        ) : null}
      </View>
    );
  }
);

const getStyles = (colors: ReturnType<typeof getThemeColors>) =>
  StyleSheet.create({
    container: {
      width: '100%',
      marginBottom: 12,
    },
    heroContainer: {
      alignItems: 'center',
      marginBottom: 0,
    },
    compactContainer: {
      marginBottom: 0,
    },
    label: {
      fontSize: 12,
      fontWeight: '700',
      color: colors.textSecondary,
      marginBottom: 6,
      marginLeft: 2,
    },
    heroLabel: {
      fontSize: 10.5,
      fontWeight: '800',
      color: colors.textTertiary,
      letterSpacing: 0.8,
      textTransform: 'uppercase',
      marginBottom: 4,
      marginLeft: 0,
      textAlign: 'center',
    },
    compactLabel: {
      fontSize: 9.5,
      fontWeight: '800',
      color: colors.textTertiary,
      letterSpacing: 0.5,
      textTransform: 'uppercase',
      marginBottom: 2,
      marginLeft: 0,
    },
    labelError: {
      color: colors.error,
    },
    inputWrapper: {
      flexDirection: 'row',
      alignItems: 'center',
      backgroundColor: colors.inputBg,
      borderRadius: 12,
      borderWidth: 1,
      borderColor: colors.inputBorder,
      paddingHorizontal: 14,
      width: '100%',
    },
    inputWrapperError: {
      borderColor: colors.error,
      borderWidth: 1.5,
    },
    heroInputWrapper: {
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'center',
    },
    compactInputWrapper: {
      flexDirection: 'row',
      alignItems: 'center',
      width: '100%',
    },
    input: {
      flex: 1,
      paddingVertical: 12,
      fontSize: 14,
      color: colors.textPrimary,
    },
    heroInput: {
      fontSize: 18,
      fontWeight: '800',
      color: colors.textPrimary,
      paddingVertical: 4,
      paddingHorizontal: 2,
      minWidth: 64,
      textAlign: 'center',
    },
    compactInput: {
      flex: 1,
      fontSize: 13,
      fontWeight: '600',
      color: colors.textPrimary,
      padding: 0,
    },
    leftElement: {
      marginRight: 6,
    },
    rightElement: {
      marginLeft: 8,
    },
    helperText: {
      fontSize: 11,
      color: colors.textSecondary,
      marginTop: 4,
      marginLeft: 2,
    },
    errorText: {
      fontSize: 12,
      fontWeight: '600',
      color: colors.error,
      marginTop: 4,
      marginLeft: 2,
    },
    centeredText: {
      textAlign: 'center',
      marginLeft: 0,
    },
  });

export default AccessibleFormField;
