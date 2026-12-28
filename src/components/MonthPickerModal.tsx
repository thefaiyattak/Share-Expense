import React, { useState } from 'react';
import {
  Pressable,
  View,
  Text,
  TouchableOpacity,
  StyleSheet,
} from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { getThemeColors, AppColors } from '../utils/theme';
import AccessibleModal, { AccessibleModalHeading } from './AccessibleModal';
import { IconButton } from './ui';

interface MonthPickerModalProps {
  visible: boolean;
  selectedDate: Date;
  minDate?: Date;
  maxDate?: Date;
  onSelect: (date: Date) => void;
  onClose: () => void;
  darkMode?: boolean;
  triggerRef?: React.RefObject<any>;
}

const MONTH_NAMES = [
  'January', 'February', 'March', 'April', 'May', 'June',
  'July', 'August', 'September', 'October', 'November', 'December'
];

export default function MonthPickerModal({
  visible,
  selectedDate,
  minDate,
  maxDate,
  onSelect,
  onClose,
  darkMode = false,
  triggerRef,
}: MonthPickerModalProps) {
  const colors = getThemeColors(darkMode);
  const [viewYear, setViewYear] = useState<number>(() => selectedDate.getFullYear());

  React.useEffect(() => {
    if (visible) {
      setViewYear(selectedDate.getFullYear());
    }
  }, [visible, selectedDate]);

  if (!visible) return null;

  const currentYear = new Date().getFullYear();
  const currentMonth = new Date().getMonth();

  const isMonthDisabled = (monthIndex: number) => {
    const d = new Date(viewYear, monthIndex, 1);
    const endOfMonth = new Date(viewYear, monthIndex + 1, 0, 23, 59, 59);

    if (maxDate && d > maxDate) return true;
    if (minDate && endOfMonth < minDate) return true;
    return false;
  };

  const handleSelectMonth = (monthIndex: number) => {
    const newDate = new Date(viewYear, monthIndex, 1);
    onSelect(newDate);
    onClose();
  };

  return (
    <AccessibleModal
      animationType="fade"
      transparent={true}
      visible={visible}
      onRequestClose={onClose}
      title="Select settlement month"
      triggerRef={triggerRef}
    >
      <View style={styles.overlay}>
        <Pressable
          style={StyleSheet.absoluteFill}
          onPress={onClose}
          accessible={false}
          importantForAccessibility="no"
        />
        <View style={[styles.dialogCard, { backgroundColor: colors.cardBg, borderColor: colors.border }]}>
          {/* Header */}
          <View style={[styles.header, { backgroundColor: AppColors.primaryDark }]}>
            <Text style={styles.headerSubtitle}>SELECT SETTLEMENT MONTH</Text>
            <AccessibleModalHeading style={styles.headerTitle}>
              {MONTH_NAMES[selectedDate.getMonth()]} {selectedDate.getFullYear()}
            </AccessibleModalHeading>
          </View>

          {/* Year Navigation */}
          <View style={styles.yearRow}>
            <IconButton
              accessibilityLabel="Previous year"
              iconName="chevron-back"
              iconSize={20}
              iconColor={colors.textPrimary}
              onPress={() => setViewYear(prev => prev - 1)}
              style={styles.yearNavBtn}
              hitSlop={{ top: 10, bottom: 10, left: 10, right: 10 }}
            />
            <Text style={[styles.yearText, { color: colors.textPrimary }]}>{viewYear}</Text>
            <IconButton
              accessibilityLabel="Next year"
              iconName="chevron-forward"
              iconSize={20}
              iconColor={maxDate && viewYear >= maxDate.getFullYear() ? colors.textTertiary : colors.textPrimary}
              onPress={() => setViewYear(prev => prev + 1)}
              style={styles.yearNavBtn}
              disabled={Boolean(maxDate && viewYear >= maxDate.getFullYear())}
              hitSlop={{ top: 10, bottom: 10, left: 10, right: 10 }}
            />
          </View>

              {/* Months Grid */}
              <View style={styles.monthsGrid}>
                {MONTH_NAMES.map((name, index) => {
                  const isSelected = selectedDate.getFullYear() === viewYear && selectedDate.getMonth() === index;
                  const isCurrent = currentYear === viewYear && currentMonth === index;
                  const disabled = isMonthDisabled(index);

                  return (
                    <TouchableOpacity
                      key={name}
                      accessible={true}
                      accessibilityRole="button"
                      accessibilityLabel={`${name} ${viewYear}`}
                      accessibilityState={{ selected: isSelected, disabled }}
                      style={[
                        styles.monthCell,
                        isSelected && { backgroundColor: AppColors.primaryDark },
                        !isSelected && isCurrent && { borderColor: AppColors.primaryDark, borderWidth: 1.5 },
                        disabled && { opacity: 0.35 }
                      ]}
                      disabled={disabled}
                      onPress={() => handleSelectMonth(index)}
                      activeOpacity={0.7}
                    >
                      <Text
                        style={[
                          styles.monthText,
                          { color: colors.textPrimary },
                          isSelected && { color: '#FFFFFF', fontWeight: 'bold' },
                          !isSelected && isCurrent && { color: AppColors.primaryDark, fontWeight: '700' },
                        ]}
                      >
                        {name.substring(0, 3)}
                      </Text>
                    </TouchableOpacity>
                  );
                })}
              </View>

              {/* Footer */}
              <View style={styles.footerRow}>
                <TouchableOpacity
                  accessibilityRole="button"
                  accessibilityLabel="Cancel month selection"
                  onPress={onClose}
                  style={styles.cancelBtn}
                >
                  <Text style={[styles.cancelBtnText, { color: AppColors.primaryDark }]}>CANCEL</Text>
                </TouchableOpacity>
              </View>
        </View>
      </View>
    </AccessibleModal>
  );
}

const styles = StyleSheet.create({
  overlay: {
    flex: 1,
    backgroundColor: 'rgba(0,0,0,0.5)',
    justifyContent: 'center',
    alignItems: 'center',
    padding: 20,
  },
  dialogCard: {
    width: '90%',
    maxWidth: 340,
    borderRadius: 16,
    overflow: 'hidden',
    elevation: 8,
    borderWidth: 1,
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 4 },
    shadowOpacity: 0.25,
    shadowRadius: 8,
  },
  header: {
    paddingHorizontal: 20,
    paddingVertical: 16,
  },
  headerSubtitle: {
    fontSize: 11,
    fontWeight: '700',
    color: '#E8F5E9',
    letterSpacing: 0.6,
  },
  headerTitle: {
    fontSize: 22,
    fontWeight: 'bold',
    color: '#FFFFFF',
    marginTop: 4,
  },
  yearRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    paddingHorizontal: 20,
    paddingVertical: 14,
  },
  yearNavBtn: {
    padding: 6,
  },
  yearText: {
    fontSize: 16,
    fontWeight: 'bold',
  },
  monthsGrid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    paddingHorizontal: 12,
    paddingBottom: 10,
  },
  monthCell: {
    width: '30%',
    margin: '1.66%',
    paddingVertical: 12,
    borderRadius: 10,
    alignItems: 'center',
    justifyContent: 'center',
  },
  monthText: {
    fontSize: 13,
    fontWeight: '600',
  },
  footerRow: {
    flexDirection: 'row',
    justifyContent: 'flex-end',
    paddingHorizontal: 16,
    paddingVertical: 12,
  },
  cancelBtn: {
    paddingHorizontal: 12,
    paddingVertical: 6,
  },
  cancelBtnText: {
    fontSize: 14,
    fontWeight: 'bold',
  },
});
