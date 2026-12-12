export function reminderShift<T extends { id: string; date: string; startsAt: string; endsAt: string }>(
  shifts: T[],
  selectedId: string,
  day: string,
  today: string,
  now: string,
): T | undefined {
  if (selectedId) return shifts.find((shift) => shift.id === selectedId && shift.date === day)
  if (day !== today) return undefined
  const running = shifts.filter((shift) => shift.startsAt <= now && now < shift.endsAt)
  return running.length === 1 ? running[0] : undefined
}
