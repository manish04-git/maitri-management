// Pure money / date / interest logic shared by the web app and Cloud Functions.
// All money is stored and computed as integer paise. Business dates are 'YYYY-MM-DD' (IST).

export function toPaise(value) {
  const s = String(value ?? '').trim();
  if (!/^-?\d+(\.\d{1,2})?$/.test(s)) return NaN;
  const neg = s.startsWith('-');
  const [r, p = ''] = s.replace('-', '').split('.');
  const n = Number(r) * 100 + Number(p.padEnd(2, '0'));
  return neg ? -n : n;
}

export const rupees = (paise) => (Number(paise || 0) / 100).toFixed(2);

export const formatINR = (paise) =>
  new Intl.NumberFormat('en-IN', { style: 'currency', currency: 'INR' }).format(Number(paise || 0) / 100);

export const todayIST = (now = new Date()) =>
  new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Kolkata', year: 'numeric', month: '2-digit', day: '2-digit' }).format(now);

export function isDate(s) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(s || '')) return false;
  const d = new Date(`${s}T00:00:00Z`);
  return !Number.isNaN(d.getTime()) && d.toISOString().slice(0, 10) === s;
}

export function addDays(date, n) {
  const d = new Date(`${date}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() + n);
  return d.toISOString().slice(0, 10);
}

// Month arithmetic clamps to month end (31 Jan + 1 month = 28/29 Feb).
export function addMonths(date, n) {
  const [y, m, d] = date.split('-').map(Number);
  const last = new Date(Date.UTC(y, m - 1 + n + 1, 0)).getUTCDate();
  return new Date(Date.UTC(y, m - 1 + n, Math.min(d, last))).toISOString().slice(0, 10);
}

export const daysBetween = (a, b) => Math.round((Date.parse(`${b}T00:00:00Z`) - Date.parse(`${a}T00:00:00Z`)) / 86400000);

export function dueDate(startDate, frequency, index) {
  if (frequency === 'DAILY') return addDays(startDate, index);
  if (frequency === 'WEEKLY') return addDays(startDate, index * 7);
  return addMonths(startDate, index);
}

export function roundPaise(value, mode) {
  const unit = mode.endsWith('RUPEE') ? 100 : 1;
  const fn = mode.startsWith('UP') ? Math.ceil : mode.startsWith('DOWN') ? Math.floor : Math.round;
  // toFixed removes binary floating noise before rounding up/down
  return fn(Number((value / unit).toFixed(6))) * unit;
}

export const ROUNDING = ['NEAREST_PAISA', 'NEAREST_RUPEE', 'UP_RUPEE', 'DOWN_RUPEE'];
export const LOAN_METHODS = {
  FLAT: 'Flat interest on full principal',
  REDUCING: 'Reducing balance (equal instalments)',
  FIXED_CHARGE: 'Fixed interest amount per rule',
  MANUAL: 'Total payable entered from approved sheet',
};
export const FD_METHODS = {
  SIMPLE: 'Simple interest',
  COMPOUND: 'Compound interest',
  MANUAL: 'Maturity amount entered from approved sheet',
};

const periodsPerYear = (frequency, basis) => (frequency === 'DAILY' ? basis : frequency === 'WEEKLY' ? basis / 7 : 12);

// rule = {method, rounding, dayCountBasis, fixedChargePaise?}
export function calculateLoan({ principalPaise, ratePct, installments, frequency, rule, manualTotalPaise }) {
  if (!(principalPaise > 0) || !Number.isInteger(installments) || installments < 1 || installments > 1000)
    throw new Error('Enter a valid loan amount and number of instalments (1-1000).');
  if (!['DAILY', 'WEEKLY', 'MONTHLY'].includes(frequency)) throw new Error('Select an instalment frequency.');
  if (!(ratePct >= 0 && ratePct <= 100)) throw new Error('Interest rate must be between 0 and 100.');
  const perYear = periodsPerYear(frequency, rule.dayCountBasis);
  let total;
  if (rule.method === 'FLAT') total = principalPaise + (principalPaise * ratePct * (installments / perYear)) / 100;
  else if (rule.method === 'REDUCING') {
    const r = ratePct / 100 / perYear;
    total = r === 0 ? principalPaise : ((principalPaise * r) / (1 - (1 + r) ** -installments)) * installments;
  } else if (rule.method === 'FIXED_CHARGE') total = principalPaise + (rule.fixedChargePaise || 0);
  else if (rule.method === 'MANUAL') {
    if (!(manualTotalPaise >= principalPaise)) throw new Error('Total payable cannot be less than the loan amount.');
    total = manualTotalPaise;
  } else throw new Error('Unknown loan calculation method.');
  const totalPaise = roundPaise(total, rule.rounding);
  const installmentPaise = roundPaise(totalPaise / installments, rule.rounding);
  if (installmentPaise <= 0 || totalPaise - installmentPaise * (installments - 1) <= 0)
    throw new Error('These terms cannot be split into valid instalments with this rounding rule.');
  return { totalPaise, installmentPaise, interestPaise: totalPaise - principalPaise };
}

export function schedule({ totalPaise, installmentPaise, installments, frequency, startDate, paidPaise = 0 }) {
  let remaining = paidPaise;
  return Array.from({ length: installments }, (_, i) => {
    const amount = i === installments - 1 ? totalPaise - installmentPaise * (installments - 1) : installmentPaise;
    const paid = Math.max(0, Math.min(amount, remaining));
    remaining -= paid;
    return { number: i + 1, dueDate: dueDate(startDate, frequency, i + 1), amountPaise: amount, paidPaise: paid };
  });
}

export function arrears(plan, asOf) {
  if (!plan.startDate || !plan.installments) return { count: 0, amountPaise: 0, nextDueDate: null };
  const rows = schedule(plan);
  const overdue = rows.filter((r) => r.dueDate < asOf && r.paidPaise < r.amountPaise);
  return {
    count: overdue.length,
    amountPaise: overdue.reduce((s, r) => s + r.amountPaise - r.paidPaise, 0),
    nextDueDate: rows.find((r) => r.paidPaise < r.amountPaise)?.dueDate ?? null,
  };
}

export function calculateFd({ principalPaise, ratePct, depositDate, tenure, tenureUnit, rule, manualMaturityPaise }) {
  if (!(principalPaise > 0) || !Number.isInteger(tenure) || tenure < 1 || !isDate(depositDate))
    throw new Error('Enter a valid principal, deposit date and tenure.');
  if (!(ratePct >= 0 && ratePct <= 100)) throw new Error('Interest rate must be between 0 and 100.');
  const maturityDate = tenureUnit === 'DAYS' ? addDays(depositDate, tenure) : addMonths(depositDate, tenure);
  const years = tenureUnit === 'DAYS' ? tenure / rule.dayCountBasis : tenure / 12;
  let m;
  if (rule.method === 'SIMPLE') m = principalPaise * (1 + (ratePct / 100) * years);
  else if (rule.method === 'COMPOUND') {
    const n = rule.compoundsPerYear;
    if (!n) throw new Error('The FD rule has no compounding frequency.');
    // whole compounding periods compound; any broken period earns simple interest
    const periods = Number((years * n).toFixed(8));
    const whole = Math.floor(periods);
    m = principalPaise * (1 + ratePct / 100 / n) ** whole * (1 + (ratePct / 100 / n) * (periods - whole));
  } else if (rule.method === 'MANUAL') {
    if (!(manualMaturityPaise >= principalPaise)) throw new Error('Maturity amount cannot be less than principal.');
    m = manualMaturityPaise;
  } else throw new Error('Unknown FD calculation method.');
  return { maturityDate, maturityPaise: roundPaise(m, rule.rounding) };
}

export const closingCash = (c) =>
  (c.openingPaise || 0) + (c.cashInPaise || 0) - (c.cashOutPaise || 0) - (c.depositedPaise || 0) + (c.adjustmentPaise || 0);
