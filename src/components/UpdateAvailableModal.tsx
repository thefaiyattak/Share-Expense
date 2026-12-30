import React, { useMemo } from 'react';
import {
  Modal,
  View,
  Text,
  TouchableOpacity,
  ActivityIndicator,
  StyleSheet,
} from 'react-native';
import Ionicons from '@expo/vector-icons/Ionicons';
import { getThemeColors } from '../utils/theme';

type ThemeColors = ReturnType<typeof getThemeColors>;

export interface UpdateAvailableModalProps {
  visible: boolean;
  darkMode: boolean;
  storeVersion?: string | null;
  updating?: boolean;
  onUpdateNow: () => void;
  onUpdateLater: () => void;
}

/**
 * Theme-aware Update Available prompt modal offering "Update Now" and "Update Later".
 */
export const UpdateAvailableModal: React.FC<UpdateAvailableModalProps> = ({
  visible,
  darkMode,
  storeVersion,
  updating = false,
  onUpdateNow,
  onUpdateLater,
}) => {
  const colors = getThemeColors(darkMode);
  const styles = useMemo(() => getStyles(colors, darkMode), [colors, darkMode]);

  const formattedVersion = storeVersion
    ? storeVersion.startsWith('v')
      ? storeVersion
      : `v${storeVersion}`
    : null;

  return (
    <Modal
      animationType="fade"
      transparent
      statusBarTranslucent
      visible={visible}
      onRequestClose={() => {
        if (!updating) onUpdateLater();
      }}
    >
      <View style={styles.overlay}>
        <View style={styles.card}>
          <View style={styles.iconBadge}>
            <Ionicons name="cloud-download-outline" size={30} color={colors.primary} />
          </View>

          <Text style={styles.title}>Update Available</Text>

          <Text style={styles.message}>
            A newer version of Share Expense
            {formattedVersion ? ` (${formattedVersion})` : ''} is available on Google Play Store with the latest improvements and fixes.
          </Text>

          <View style={styles.actions}>
            <TouchableOpacity
              style={[styles.primaryBtn, updating && styles.btnDisabled]}
              disabled={updating}
              onPress={onUpdateNow}
              activeOpacity={0.85}
              accessibilityRole="button"
              accessibilityLabel="Update Now"
            >
              {updating ? (
                <ActivityIndicator size="small" color="#FFFFFF" />
              ) : (
                <>
                  <Ionicons name="download-outline" size={18} color="#FFFFFF" style={styles.btnIcon} />
                  <Text style={styles.primaryBtnText}>Update Now</Text>
                </>
              )}
            </TouchableOpacity>

            <TouchableOpacity
              style={[styles.secondaryBtn, updating && styles.btnDisabled]}
              disabled={updating}
              onPress={onUpdateLater}
              activeOpacity={0.75}
              accessibilityRole="button"
              accessibilityLabel="Update Later"
            >
              <Text style={styles.secondaryBtnText}>Update Later</Text>
            </TouchableOpacity>
          </View>
        </View>
      </View>
    </Modal>
  );
};

const getStyles = (colors: ThemeColors, darkMode: boolean) =>
  StyleSheet.create({
    overlay: {
      flex: 1,
      backgroundColor: darkMode ? 'rgba(0, 0, 0, 0.72)' : 'rgba(0, 0, 0, 0.5)',
      justifyContent: 'center',
      alignItems: 'center',
      paddingHorizontal: 24,
    },
    card: {
      backgroundColor: colors.surface,
      borderRadius: 24,
      padding: 24,
      width: '100%',
      maxWidth: 340,
      alignItems: 'center',
      borderWidth: 1,
      borderColor: darkMode ? colors.border : colors.divider,
      shadowColor: '#000',
      shadowOffset: { width: 0, height: 8 },
      shadowOpacity: darkMode ? 0.45 : 0.18,
      shadowRadius: 16,
      elevation: 10,
    },
    iconBadge: {
      width: 58,
      height: 58,
      borderRadius: 29,
      backgroundColor: `${colors.primary}1A`,
      borderWidth: 1,
      borderColor: `${colors.primary}33`,
      alignItems: 'center',
      justifyContent: 'center',
      marginBottom: 14,
    },
    title: {
      fontSize: 18,
      fontWeight: '700',
      color: colors.textPrimary,
      marginBottom: 6,
      textAlign: 'center',
    },
    message: {
      fontSize: 13.5,
      color: colors.textSecondary,
      textAlign: 'center',
      lineHeight: 20,
      marginBottom: 20,
    },
    actions: {
      width: '100%',
      gap: 10,
    },
    primaryBtn: {
      backgroundColor: colors.primary,
      paddingVertical: 13,
      borderRadius: 12,
      width: '100%',
      alignItems: 'center',
      justifyContent: 'center',
      flexDirection: 'row',
      minHeight: 46,
    },
    primaryBtnText: {
      color: '#FFFFFF',
      fontWeight: '700',
      fontSize: 14.5,
    },
    secondaryBtn: {
      backgroundColor: colors.background,
      borderWidth: 1,
      borderColor: colors.border,
      paddingVertical: 12,
      borderRadius: 12,
      width: '100%',
      alignItems: 'center',
      justifyContent: 'center',
      minHeight: 44,
    },
    secondaryBtnText: {
      color: colors.textSecondary,
      fontWeight: '600',
      fontSize: 14,
    },
    btnIcon: {
      marginRight: 6,
    },
    btnDisabled: {
      opacity: 0.7,
    },
  });
