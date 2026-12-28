import React, { useState, useEffect } from 'react';
import {
  Pressable,
  View,
  Text,
  TouchableOpacity,
  StyleSheet,
  ScrollView,
} from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { getThemeColors, AppColors, MIN_TOUCH_TARGET } from '../utils/theme';
import {
  calendarDayFormatter as dayFormatter,
  calendarMonthYearFormatter as monthNameFormatter,
} from '../utils/formatters';
import { useStore } from '../store/useStore';
import AccessibleModal, { AccessibleModalHeading } from './AccessibleModal';
import { IconButton } from './ui';

interface AppDatePickerModalProps {
  visible: boolean;
  initialDate?: Date;
  maximumDate?: Date;
  minimumDate?: Date;
  onConfirm: (date: Date) => void;
  onCancel: () => void;
  darkMode?: boolean;
  triggerRef?: React.RefObject<any>;
}

export default function AppDatePickerModal({
  visible,
  initialDate = new Date(),
  maximumDate = new Date(),
  minimumDate,
  onConfirm,
  onCancel,
  darkMode = false,
  triggerRef,
}: AppDatePickerModalProps) {
  const colors = getThemeColors(darkMode);
  const [selectedDate, setSelectedDate] = useState<Date>(initialDate);
  const [viewDate, setViewDate] = useState<Date>(initialDate);

  useEffect(() => {
    if (visible) {
      setSelectedDate(initialDate || new Date());
      setViewDate(initialDate || new Date());
    }
  }, [visible, initialDate]);

  if (!visible) return null;

  const year = viewDate.getFullYear();
  const month = viewDate.getMonth();

  const daysInMonth = new Date(year, month + 1, 0).getDate();
  const firstDayOfWeek = new Date(year, month, 1).getDay();

  const handlePrevMonth = () => {
    setViewDate(new Date(year, month - 1, 1));
  };

  const handleNextMonth = () => {
    setViewDate(new Date(year, month + 1, 1));
  };

  const isSameDay = (d1: Date, d2: Date) => {
    return (
      d1.getFullYear() === d2.getFullYear() &&
      d1.getMonth() === d2.getMonth() &&
      d1.getDate() === d2.getDate()
    );
  };

  const isDateDisabled = (targetDate: Date) => {
    if (maximumDate) {
      const maxEnd = new Date(maximumDate);
      maxEnd.setHours(23, 59, 59, 999);
      if (targetDate > maxEnd) return true;
    }
    if (minimumDate) {
      const minStart = new Date(minimumDate);
      minStart.setHours(0, 0, 0, 0);
      if (targetDate < minStart) return true;
    }
    return false;
  };

  const weekDays = ['S', 'M', 'T', 'W', 'T', 'F', 'S'];

  // Build grid slots
  const gridSlots: (number | null)[] = [];
  for (let i = 0; i < firstDayOfWeek; i++) {
    gridSlots.push(null);
  }
  for (let d = 1; d <= daysInMonth; d++) {
    gridSlots.push(d);
  }

  return (
    <AccessibleModal
      animationType="fade"
      transparent={true}
      visible={visible}
      onRequestClose={onCancel}
      title="Select date"
      triggerRef={triggerRef}
    >
      <View style={styles.overlay}>
        <Pressable
          style={StyleSheet.absoluteFill}
          onPress={onCancel}
          accessible={false}
          importantForAccessibility="no"
        />
        <View style={[styles.dialogCard, { backgroundColor: colors.cardBg }]}>
          <ScrollView bounces={false} showsVerticalScrollIndicator={false}>
            {/* Green Header */}
            <View style={[styles.header, { backgroundColor: AppColors.primaryDark }]}>
              <Text style={styles.headerYear}>{selectedDate.getFullYear()}</Text>
              <AccessibleModalHeading style={styles.headerDateText}>
                {dayFormatter.format(selectedDate)}
              </AccessibleModalHeading>
            </View>

            {/* Month Selector Row */}
            <View style={styles.monthRow}>
              <IconButton
                accessibilityLabel="Previous month"
                iconName="chevron-back"
                iconSize={20}
                iconColor={colors.textPrimary}
                onPress={handlePrevMonth}
                style={styles.navBtn}
              />
              <Text style={[styles.monthTitle, { color: colors.textPrimary }]}>
                {monthNameFormatter.format(viewDate)}
              </Text>
              <IconButton
                accessibilityLabel="Next month"
                iconName="chevron-forward"
                iconSize={20}
                iconColor={colors.textPrimary}
                onPress={handleNextMonth}
                style={styles.navBtn}
              />
            </View>

            {/* Weekday Labels */}
            <View style={styles.weekRow}>
              {weekDays.map((wd, i) => (
                <Text key={i} style={[styles.weekDayText, { color: colors.textTertiary }]}>
                  {wd}
                </Text>
              ))}
            </View>

            {/* Days Grid */}
            <View style={styles.daysGrid}>
              {gridSlots.map((dayNum, idx) => {
                if (dayNum === null) {
                  return <View key={idx} style={styles.daySlot} />;
                }

                const slotDate = new Date(year, month, dayNum);
                const selected = isSameDay(slotDate, selectedDate);
                const disabled = isDateDisabled(slotDate);
                const isToday = isSameDay(slotDate, new Date());

                return (
                  <TouchableOpacity
                    key={idx}
                    accessible={true}
                    accessibilityRole="button"
                    accessibilityLabel={slotDate.toLocaleDateString('en-US', {
                      weekday: 'long',
                      month: 'long',
                      day: 'numeric',
                      year: 'numeric',
                    })}
                    accessibilityState={{ selected, disabled }}
                    disabled={disabled}
                    style={styles.daySlot}
                    onPress={() => setSelectedDate(slotDate)}
                  >
                    <View
                      style={[
                        styles.dayCircle,
                        selected && { backgroundColor: AppColors.primaryDark },
                      ]}
                    >
                      <Text
                        style={[
                          styles.dayText,
                          { color: colors.textPrimary },
                          selected && { color: '#FFFFFF', fontWeight: 'bold' },
                          isToday && !selected && { color: AppColors.primaryDark, fontWeight: 'bold' },
                          disabled && { color: colors.textTertiary, opacity: 0.35 },
                        ]}
                      >
                        {dayNum}
                      </Text>
                    </View>
                  </TouchableOpacity>
                );
              })}
            </View>

            {/* Footer Actions */}
            <View style={styles.footerRow}>
              <TouchableOpacity
                accessibilityRole="button"
                accessibilityLabel="Cancel date selection"
                onPress={onCancel}
                style={styles.actionBtn}
              >
                <Text style={[styles.actionBtnText, { color: AppColors.primaryDark }]}>CANCEL</Text>
              </TouchableOpacity>
              <TouchableOpacity
                accessibilityRole="button"
                accessibilityLabel="Confirm selected date"
                onPress={() => onConfirm(selectedDate)}
                style={styles.actionBtn}
              >
                <Text style={[styles.actionBtnText, { color: AppColors.primaryDark, fontWeight: 'bold' }]}>OK</Text>
              </TouchableOpacity>
            </View>
          </ScrollView>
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
    maxHeight: '90%',
    borderRadius: 16,
    overflow: 'hidden',
    elevation: 8,
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 4 },
    shadowOpacity: 0.25,
    shadowRadius: 8,
  },
  header: {
    paddingHorizontal: 20,
    paddingVertical: 16,
  },
  headerYear: {
    fontSize: 14,
    color: '#E8F5E9',
    fontWeight: '500',
  },
  headerDateText: {
    fontSize: 24,
    fontWeight: 'bold',
    color: '#FFFFFF',
    marginTop: 4,
  },
  monthRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 8,
    paddingVertical: 6,
  },
  monthTitle: {
    fontSize: 15,
    fontWeight: 'bold',
  },
  navBtn: {
    borderRadius: 22,
  },
  weekRow: {
    flexDirection: 'row',
    justifyContent: 'space-around',
    paddingHorizontal: 12,
    marginBottom: 4,
  },
  weekDayText: {
    width: '14.2%',
    textAlign: 'center',
    fontSize: 12,
    fontWeight: '600',
  },
  daysGrid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    paddingHorizontal: 12,
    marginBottom: 8,
  },
  daySlot: {
    width: '14.2%',
    minHeight: MIN_TOUCH_TARGET,
    paddingVertical: 4,
    justifyContent: 'center',
    alignItems: 'center',
  },
  dayCircle: {
    minWidth: 32,
    minHeight: 32,
    paddingHorizontal: 4,
    paddingVertical: 2,
    borderRadius: 999,
    justifyContent: 'center',
    alignItems: 'center',
  },
  dayText: {
    fontSize: 13,
  },
  footerRow: {
    flexDirection: 'row',
    justifyContent: 'flex-end',
    paddingHorizontal: 16,
    paddingVertical: 12,
    gap: 12,
  },
  actionBtn: {
    minWidth: MIN_TOUCH_TARGET,
    minHeight: MIN_TOUCH_TARGET,
    paddingHorizontal: 12,
    justifyContent: 'center',
    alignItems: 'center',
  },
  actionBtnText: {
    fontSize: 14,
    fontWeight: '600',
  },
});
