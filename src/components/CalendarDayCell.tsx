import React from 'react';
import { TouchableOpacity, View, Text, StyleSheet } from 'react-native';

export interface CalendarDayCellProps {
  date: Date;
  dayLabel: string;
  isToday: boolean;
  isSelected: boolean;
  isDisabled: boolean;
  onPress: () => void;
  primaryColor: string;
  textPrimaryColor: string;
  textTertiaryColor: string;
  width?: number;
}

const CalendarDayCell: React.FC<CalendarDayCellProps> = ({
  date,
  dayLabel,
  isToday,
  isSelected,
  isDisabled,
  onPress,
  primaryColor,
  textPrimaryColor,
  textTertiaryColor,
  width = 44,
}) => {
  const formattedDate = date.toLocaleDateString('en-US', {
    weekday: 'long',
    month: 'long',
    day: 'numeric',
  });
  const a11yLabel = [
    formattedDate,
    isToday ? 'Today' : null,
    isSelected ? 'Selected' : null,
    isDisabled ? 'Unavailable' : null,
  ]
    .filter(Boolean)
    .join(', ');

  return (
    <TouchableOpacity
      disabled={isDisabled}
      onPress={onPress}
      accessibilityRole="button"
      accessibilityLabel={a11yLabel}
      accessibilityState={{ selected: isSelected, disabled: isDisabled }}
      style={[styles.dayCol, { width, opacity: isDisabled ? 0.35 : 1 }]}
    >
      <Text
        style={[
          styles.dayLabel,
          { color: isDisabled ? textTertiaryColor : textTertiaryColor },
          isToday && {
            color: primaryColor,
            fontWeight: '800',
            textDecorationLine: 'underline',
          },
        ]}
      >
        {dayLabel}
      </Text>

      <View
        style={[
          styles.dateCircle,
          isToday && !isDisabled && {
            borderWidth: 2,
            borderColor: primaryColor,
          },
          isSelected && {
            backgroundColor: primaryColor,
            borderColor: isToday ? textPrimaryColor : primaryColor,
          },
          isDisabled && { backgroundColor: 'transparent', borderWidth: 0 },
        ]}
      >
        <Text
          style={[
            styles.dateText,
            { color: isDisabled ? textTertiaryColor : textPrimaryColor },
            isToday && !isDisabled && styles.todayDateText,
            isSelected && styles.dateTextSelected,
          ]}
        >
          {date.getDate()}
        </Text>
        {isToday && !isDisabled && (
          <View
            style={[
              styles.todayUnderline,
              { backgroundColor: isSelected ? '#FFFFFF' : primaryColor },
            ]}
          />
        )}
      </View>
    </TouchableOpacity>
  );
};

const styles = StyleSheet.create({
  dayCol: {
    alignItems: 'center',
  },
  dayLabel: {
    fontSize: 11,
    marginBottom: 4,
  },
  dateCircle: {
    width: 32,
    height: 32,
    borderRadius: 16,
    justifyContent: 'center',
    alignItems: 'center',
  },
  dateText: {
    fontSize: 12,
  },
  todayDateText: {
    fontWeight: '800',
  },
  dateTextSelected: {
    color: '#FFFFFF',
    fontWeight: 'bold',
  },
  todayUnderline: {
    width: 14,
    height: 2.5,
    borderRadius: 1.25,
    marginTop: 1,
  },
});

export default CalendarDayCell;
