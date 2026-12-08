import { addDays, addMonths, todayIST } from '../shared/finance.js';

export const PRESETS = { today: 'Today', yesterday: 'Yesterday', week: 'Last 7 Days', month: 'This Month', custom: 'Custom Date Range' };

export function range(preset) {
  const t = todayIST();
  if (preset === 'yesterday') return { from: addDays(t, -1), to: addDays(t, -1) };
  if (preset === 'custom') return { from: '2000-01-01', to: t };
  if (preset === 'week') return { from: addDays(t, -6), to: t };
  if (preset === 'month') return { from: `${t.slice(0, 7)}-01`, to: t };
  return { from: t, to: t };
}
export const monthsBack = (n) => `${addMonths(`${todayIST().slice(0, 7)}-01`, -n)}`;
