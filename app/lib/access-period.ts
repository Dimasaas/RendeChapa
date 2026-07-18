export function calculateAccessWindow(currentExpiry: Date | null, approvedAt: Date, durationDays = 30) {
  const startsAt = currentExpiry && currentExpiry > approvedAt ? currentExpiry : approvedAt;
  const endsAt = new Date(startsAt.getTime() + durationDays * 24 * 60 * 60 * 1000);
  return { startsAt, endsAt };
}
