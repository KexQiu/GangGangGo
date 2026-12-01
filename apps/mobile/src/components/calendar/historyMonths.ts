export function historyMonths(firstMonth: string, previousMonths: number) {
  const [year, month] = firstMonth.split('-').map(Number);
  const start = year * 12 + month - 1;
  return Array.from({ length: previousMonths + 1 }, (_, index) => {
    const ordinal = start + index;
    return `${Math.floor(ordinal / 12)}-${String((ordinal % 12) + 1).padStart(2, '0')}`;
  });
}

export function historyMonthIndex(months: string[], date: string) {
  const wanted = date.slice(0, 7);
  const index = months.findIndex((month) => month >= wanted);
  return index < 0 ? months.length - 1 : index;
}
