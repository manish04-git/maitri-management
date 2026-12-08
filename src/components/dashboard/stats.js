const FIELDS = ['dailyPaise', 'rdPaise', 'fdPaise', 'pigmiPaise', 'cashWdPaise', 'neftWdPaise', 'depositCashPaise', 'depositBankPaise'];

export function sumStats(rows) {
  const t = Object.fromEntries(FIELDS.map((f) => [f, rows.reduce((s, r) => s + (r[f] || 0), 0)]));
  t.collection = t.dailyPaise + t.rdPaise + t.fdPaise + t.pigmiPaise;
  t.withdrawal = t.cashWdPaise + t.neftWdPaise;
  t.deposit = t.depositCashPaise + t.depositBankPaise;
  return t;
}
export function groupStats(rows, keyOf) {
  const groups = new Map();
  rows.forEach((r) => groups.set(keyOf(r), [...(groups.get(keyOf(r)) || []), r]));
  return [...groups].sort(([a], [b]) => a.localeCompare(b)).map(([name, list]) => {
    const t = sumStats(list);
    return { name, Collection: t.collection / 100, Withdrawal: t.withdrawal / 100 };
  });
}
