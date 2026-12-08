import { arrears, daysBetween, formatINR } from '../shared/finance.js';
import { KINDS, statusLabel } from '../shared/model.js';
import { fetchAll } from './api';
import { matches, transactionSpec } from './collectionService';
import { rdArrears } from './rdService';

const COLLECTIONS = ['daily', 'rd', 'fd', 'repayment'];
const WITHDRAWALS = ['cashWithdrawal', 'neftWithdrawal'];
const col = (key, label, extra = {}) => ({ key, label, ...extra });
const money = (key, label) => col(key, label, { money: true });

export const TXN_COLUMNS = [
  col('date', 'Date'), col('receiptNo', 'Receipt'), col('typeLabel', 'Type'), col('customerName', 'Customer'), col('accountNumber', 'Account'),
  col('agentName', 'Agent'), col('paymentMode', 'Mode'), col('reference', 'UTR / Ref'), col('statusText', 'Status'), money('amountPaise', 'Amount'),
];
export const decorate = (kind) => (r) => ({ ...r, kind, typeLabel: KINDS[kind].label, statusText: statusLabel(kind, r), reference: r.utr || r.reference || '' });

async function transactions(kinds, f, scope) {
  const wanted = kinds.filter((k) => !f.type || f.type === k);
  const lists = await Promise.all(wanted.map(async (k) => (await fetchAll(KINDS[k].collection, transactionSpec({ ...f, utr: '' }, scope))).map(decorate(k))));
  return lists.flat().filter((r) => matches(r, f)).sort((a, b) => b.date.localeCompare(a.date));
}
const sumDone = (rows) => rows.filter((r) => r.status === 'successful').reduce((s, r) => s + r.amountPaise, 0);

const txnReport = (title, kinds) => ({
  title, kinds, columns: TXN_COLUMNS,
  run: async (f, scope) => {
    const rows = await transactions(kinds, f, scope);
    const pending = rows.filter((r) => ['pending', 'processing'].includes(r.status)).reduce((s, r) => s + r.amountPaise, 0);
    return { rows, totals: [['Total (completed, net of reversals)', formatINR(sumDone(rows))], ['Awaiting confirmation (excluded)', formatINR(pending)]] };
  },
});

const grouped = (title, kinds, keyOf, keyLabel) => ({
  title, kinds,
  columns: [col('group', keyLabel), ...kinds.map((k) => money(k, KINDS[k].label)), col('count', 'Entries'), money('total', 'Total')],
  run: async (f, scope) => {
    const map = new Map();
    for (const r of (await transactions(kinds, f, scope)).filter((x) => x.status === 'successful')) {
      const g = keyOf(r);
      const row = map.get(g) || { id: g, group: g, count: 0, total: 0, ...Object.fromEntries(kinds.map((k) => [k, 0])) };
      row[r.kind] += r.amountPaise;
      row.total += r.amountPaise;
      row.count += 1;
      map.set(g, row);
    }
    const rows = [...map.values()].sort((a, b) => a.group.localeCompare(b.group));
    return { rows, totals: [['Grand total', formatINR(rows.reduce((s, r) => s + r.total, 0))]] };
  },
});

const records = async (name, f, scope) => (await fetchAll(name, transactionSpec({ ...f, utr: '' }, scope)))
  .filter((r) => (!f.customerId || r.customerId === f.customerId) && (!f.paymentMode || (r.paymentMode || r.disbursementMode) === f.paymentMode));
const add = (rows, k) => rows.reduce((s, r) => s + (r[k] || 0), 0);

const loanColumns = [col('date', 'Date'), col('loanNo', 'Loan'), col('customerName', 'Customer'), col('accountNumber', 'Account'), col('status', 'Status'),
  money('principalPaise', 'Principal'), money('totalPaise', 'Payable'), money('paidPaise', 'Paid'), money('outstandingPaise', 'Outstanding')];
const loanReport = (title, only) => ({
  title, columns: loanColumns,
  run: async (f, scope) => {
    const rows = (await records('pigmiLoans', f, scope)).filter((r) => !only || (r.status === 'ACTIVE' && r.outstandingPaise > 0));
    const live = rows.filter((r) => r.status !== 'CANCELLED');
    return { rows, totals: [['Principal', formatINR(add(live, 'principalPaise'))], ['Paid', formatINR(add(live, 'paidPaise'))], ['Outstanding', formatINR(add(live, 'outstandingPaise'))]] };
  },
});

export async function pendingInstallments(asOf, scope, f = {}) {
  const agent = scope || f.agentId;
  const base = agent ? [['agentId', '==', agent]] : [];
  const [loans, rds] = await Promise.all([
    fetchAll('pigmiLoans', { where: [...base, ['status', '==', 'ACTIVE'], ['nextDueDate', '<', asOf]], order: [['nextDueDate', 'asc']] }),
    fetchAll('accounts', { where: [...base, ['type', '==', 'RD'], ['status', '==', 'ACTIVE'], ['nextDueDate', '<', asOf]], order: [['nextDueDate', 'asc']] }),
  ]);
  const row = (r, product, a) => ({ id: r.id, product, customerId: r.customerId, customerName: r.customerName, accountNumber: r.accountNumber, since: a.nextDueDate, days: daysBetween(a.nextDueDate, asOf), count: a.count, amountPaise: a.amountPaise });
  return [
    ...loans.map((l) => row(l, 'Pigmi Loan', arrears({ ...l, startDate: l.disbursementDate }, asOf))),
    ...rds.map((a) => row(a, 'RD', rdArrears(a, asOf))),
  ].filter((r) => r.count > 0 && (!f.customerId || r.customerId === f.customerId) && (!f.accountNumber || r.accountNumber === f.accountNumber.trim().toUpperCase())
    && (!f.type || r.product === f.type));
}

export const REPORTS = {
  daily: txnReport('Daily Collection Report', COLLECTIONS),
  monthly: grouped('Monthly Collection Report', COLLECTIONS, (r) => r.date.slice(0, 7), 'Month'),
  pigmi: loanReport('Pigmi Loan Report', false),
  rd: txnReport('RD Collection Report', ['rd']),
  fd: {
    title: 'FD Report',
    columns: [col('date', 'Deposit date'), col('accountNumber', 'FD account'), col('customerName', 'Customer'), col('ratePct', 'Rate %'), col('maturityDate', 'Maturity'), col('status', 'Status'), money('principalPaise', 'Principal'), money('maturityPaise', 'Maturity amount')],
    run: async (f, scope) => {
      const rows = await records('fdAccounts', f, scope);
      const live = rows.filter((r) => r.status !== 'CANCELLED');
      return { rows, totals: [['Principal', formatINR(add(live, 'principalPaise'))], ['Maturity value', formatINR(add(live, 'maturityPaise'))]] };
    },
  },
  cashWithdrawal: txnReport('Cash Withdrawal Report', ['cashWithdrawal']),
  neftWithdrawal: txnReport('NEFT Withdrawal Report', ['neftWithdrawal']),
  deposit: txnReport('Bank Deposit Report', ['deposit']),
  agentCollection: grouped('Agent-wise Collection Report', COLLECTIONS, (r) => r.agentName, 'Agent'),
  agentWithdrawal: grouped('Agent-wise Withdrawal Report', WITHDRAWALS, (r) => r.agentName, 'Agent'),
  customer: {
    ...txnReport('Customer-wise Transaction Report', [...COLLECTIONS, ...WITHDRAWALS, 'disbursement']),
    run: async (f, scope) => {
      const rows = await transactions([...COLLECTIONS, ...WITHDRAWALS, 'disbursement'], f, scope);
      const of = (kinds) => formatINR(sumDone(rows.filter((r) => kinds.includes(r.kind))));
      return { rows: rows.sort((a, b) => a.customerName.localeCompare(b.customerName) || b.date.localeCompare(a.date)), totals: [['Collections', of(COLLECTIONS)], ['Withdrawals', of(WITHDRAWALS)], ['Loans disbursed', of(['disbursement'])]] };
    },
  },
  closing: {
    title: 'Daily Cash Closing Report',
    columns: [col('date', 'Date'), col('agentName', 'Agent'), money('openingPaise', 'Opening'), money('cashInPaise', 'Collected'), money('cashOutPaise', 'Withdrawn'), money('depositedPaise', 'Deposited'), money('adjustmentPaise', 'Adjustments'), money('closingPaise', 'Closing'), money('countedPaise', 'Counted'), money('mismatchPaise', 'Mismatch'), col('status', 'Status')],
    run: async (f, scope) => {
      const rows = await fetchAll('cashClosings', transactionSpec({ from: f.from, to: f.to, agentId: f.agentId }, scope));
      return { rows, totals: [['Cash collected', formatINR(add(rows, 'cashInPaise'))], ['Cash withdrawn', formatINR(add(rows, 'cashOutPaise'))], ['Cash deposited', formatINR(add(rows, 'depositedPaise'))], ['Net mismatch', formatINR(add(rows, 'mismatchPaise'))]] };
    },
  },
  outstanding: loanReport('Outstanding Loan Report', true),
  pending: {
    title: 'Pending Installment Report', asOf: true,
    columns: [col('product', 'Product'), col('customerName', 'Customer'), col('accountNumber', 'Account'), col('since', 'Oldest due'), col('days', 'Days late'), col('count', 'Instalments'), money('amountPaise', 'Overdue amount')],
    run: async (f, scope) => {
      const rows = await pendingInstallments(f.to, scope, f);
      return { rows, totals: [['Instalments overdue', String(add(rows, 'count'))], ['Overdue amount', formatINR(add(rows, 'amountPaise'))]] };
    },
  },
};
