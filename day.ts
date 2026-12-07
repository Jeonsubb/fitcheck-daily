import { themeFor } from '../../shared/wardrobe';
import type { DayInfo } from '../../shared/api';

// Fit Check #1 is 2026-12-07 (UTC). Each day closes at 00:00 UTC.
const EPOCH = Date.UTC(2026, 11, 7);
const DAY_MS = 86_400_000;

export const dayNumberFor = (ms: number) => Math.max(1, Math.floor((ms - EPOCH) / DAY_MS) + 1);
export const todayNumber = () => dayNumberFor(Date.now());

export const dayInfo = (day: number): DayInfo => ({
  day,
  dateLabel: new Date(EPOCH + (day - 1) * DAY_MS).toLocaleDateString('en-US', {
    month: 'short',
    day: 'numeric',
    year: 'numeric',
    timeZone: 'UTC',
  }),
  theme: themeFor(day),
  closesAt: EPOCH + day * DAY_MS,
});
