export const amountFormatter = new Intl.NumberFormat('en-PK', {
  maximumFractionDigits: 0,
});

export const formatCurrencyAmount = (currency: string, val: number): string => {
  return `${currency} ${amountFormatter.format(val)}`;
};

export const shortDayFormatter = new Intl.DateTimeFormat('en-US', {
  weekday: 'short',
});

export const shortMonthFormatter = new Intl.DateTimeFormat('en-US', {
  month: 'short',
});

export const calendarDayFormatter = new Intl.DateTimeFormat('en-US', {
  weekday: 'short',
  month: 'short',
  day: 'numeric',
});

export const calendarMonthYearFormatter = new Intl.DateTimeFormat('en-US', {
  month: 'long',
  year: 'numeric',
});
