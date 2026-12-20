export function paymentSignal(daysOverdue: number | null) {
  if (daysOverdue === null) return "unknown";
  if (daysOverdue >= 30) return "red";
  if (daysOverdue >= 7) return "orange";
  return "normal";
}
