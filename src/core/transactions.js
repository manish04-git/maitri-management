import { addDays, arrears, isDate, todayIST } from '../shared/finance.js';
import { KINDS } from '../shared/model.js';
import { amount, audit, create, load, must, nextNumber, oneOf, release, requireRole, reserve, save, text } from './base.js';
import { bumpStats, cashDateAllowed, moveCash } from './cash.js';

const AGENT_BACKDATE_DAYS = 3;

export function kindOf(name) {
  const k = KINDS[name];
  must(k, 'Unknown transaction type.', 'invalid-argument');
  return k;
}

function authorise(ctx, kind, k) {
  if (ctx.user.role === 'admin') return;
  if (ctx.user.role === 'accountant') return must(kind === 'deposit', 'Accountants cannot record this transaction.', 'permission-denied');
  const needed = kind === 'fd' ? 'fd' : k.permission;
  must(!needed || ctx.user.permissions?.[needed], 'You are not authorised to record this transaction type.', 'permission-denied');
  must(kind !== 'disbursement', 'Only an administrator can disburse loans.', 'permission-denied');
}

export function businessDate(ctx, date) {
  const today = todayIST(ctx.date());
  must(isDate(date), 'Choose a valid transaction date.', 'invalid-argument');
  must(date <= today, 'Future-dated transactions are not allowed.', 'invalid-argument');
  must(ctx.user.role !== 'agent' || date >= addDays(today, -AGENT_BACKDATE_DAYS), `Agents can back-date by at most ${AGENT_BACKDATE_DAYS} days.`);
  return date;
}

// Physical cash moves when the record is made (deposits included, even while awaiting verification).
function cashChange(kind, txn) {
  if (txn.paymentMode !== 'CASH') return null;
  const k = KINDS[kind];
  if (k.flow === 'in') return { cashInPaise: txn.amountPaise };
  if (k.flow === 'out') return { cashOutPaise: txn.amountPaise };
  if (k.flow === 'deposit') return { depositedPaise: txn.amountPaise };
  return txn.fromAgentCash ? { adjustmentPaise: -txn.amountPaise } : null;
}
async function applyCash(ctx, kind, txn, sign = 1) {
  const c = cashChange(kind, txn);
  if (c) await moveCash(ctx, txn.agentId, txn.date, Object.fromEntries(Object.entries(c).map(([f, v]) => [f, v * sign])));
}

const depositStat = (txn) => (txn.paymentMode === 'CASH' ? 'depositCashPaise' : 'depositBankPaise');

function ledger(ctx, kind, id, txn) {
  const flow = KINDS[kind].flow;
  ctx.tx.set(`ledger/${ctx.newId()}`, {
    txnId: id, kind, collection: KINDS[kind].collection,
    direction: flow === 'in' ? 'CREDIT' : flow === 'deposit' ? 'TRANSFER' : 'DEBIT',
    amountPaise: txn.amountPaise, accountId: txn.accountId || '', customerId: txn.customerId || '', agentId: txn.agentId,
    date: txn.date, paymentMode: txn.paymentMode, reversalOf: txn.reversalOf || '', createdBy: ctx.user.uid, createdAt: ctx.now(),
  });
}

function refreshDue(account, asOf) {
  if (account.type !== 'RD' || !account.installments) return;
  account.nextDueDate = arrears({
    totalPaise: account.installmentPaise * account.installments, installmentPaise: account.installmentPaise,
    installments: account.installments, frequency: account.frequency, startDate: account.openedOn, paidPaise: account.collectedPaise,
  }, asOf).nextDueDate;
}

// Reserve funds / capacity while a NEFT instruction is unconfirmed (sign -1 releases it).
async function holdFunds(ctx, kind, txn, sign) {
  const k = KINDS[kind];
  const delta = txn.amountPaise * sign;
  if (kind === 'repayment') {
    const loan = await load(ctx, 'pigmiLoans', txn.loanId, 'loan');
    save(ctx, 'pigmiLoans', { ...loan, pendingPaise: loan.pendingPaise + delta });
  } else if (k.flow === 'out' || kind === 'rd') {
    const a = await load(ctx, 'accounts', txn.accountId, 'account');
    const field = k.flow === 'out' ? 'holdPaise' : 'pendingInPaise';
    save(ctx, 'accounts', { ...a, [field]: (a[field] || 0) + delta });
  }
}

// Balance, loan, statistics and ledger effects of a completed (or reversal) transaction.
async function post(ctx, kind, id, txn) {
  const k = KINDS[kind];
  const v = txn.amountPaise;
  if (kind === 'disbursement') {
    const loan = await load(ctx, 'pigmiLoans', txn.loanId, 'loan');
    if (v > 0) {
      const nextDueDate = arrears({ ...loan, startDate: txn.date, paidPaise: 0 }, txn.date).nextDueDate;
      save(ctx, 'pigmiLoans', { ...loan, status: 'ACTIVE', disbursementDate: txn.date, disbursementMode: txn.paymentMode, outstandingPaise: loan.totalPaise, nextDueDate });
    } else {
      must(loan.paidPaise === 0 && loan.pendingPaise === 0, 'Reverse the repayments before reversing this disbursement.');
      save(ctx, 'pigmiLoans', { ...loan, status: 'APPROVED', disbursementDate: null, outstandingPaise: 0, nextDueDate: null });
    }
  } else if (kind === 'repayment') {
    const loan = await load(ctx, 'pigmiLoans', txn.loanId, 'loan');
    const paidPaise = loan.paidPaise + v;
    must(paidPaise >= 0 && paidPaise <= loan.totalPaise, 'Repayment exceeds the outstanding balance.');
    const nextDueDate = arrears({ ...loan, startDate: loan.disbursementDate, paidPaise }, txn.date).nextDueDate;
    save(ctx, 'pigmiLoans', { ...loan, paidPaise, outstandingPaise: loan.totalPaise - paidPaise, status: paidPaise === loan.totalPaise ? 'CLOSED' : 'ACTIVE', nextDueDate });
  } else if (k.flow !== 'deposit') {
    const a = await load(ctx, 'accounts', txn.accountId, 'account');
    const next = { ...a, balancePaise: a.balancePaise + (k.flow === 'in' ? v : -v) };
    must(next.balancePaise - (next.holdPaise || 0) >= 0, 'Insufficient available balance.');
    if (kind === 'rd') {
      next.collectedPaise = (a.collectedPaise || 0) + v;
      refreshDue(next, txn.date);
    }
    if (kind === 'fd') {
      const fd = await load(ctx, 'fdAccounts', txn.fdId, 'FD');
      must(v > 0 || (fd.status === 'ACTIVE' && next.balancePaise === 0), 'This FD can no longer be reversed.');
      save(ctx, 'fdAccounts', { ...fd, status: v > 0 ? 'ACTIVE' : 'CANCELLED' });
    }
    save(ctx, 'accounts', next);
  }
  if (k.stat) await bumpStats(ctx, txn.date, txn.agentId, { [k.stat]: v });
  ledger(ctx, kind, id, txn);
}

// Shared by every flow that writes a new transaction record.
export async function writeTxn(ctx, kind, base) {
  const k = kindOf(kind);
  const id = ctx.newId();
  const agent = await load(ctx, 'agents', base.agentId, 'agent');
  must(agent.status === 'ACTIVE', 'The agent is inactive.');
  const year = base.date.slice(0, 4);
  const receiptNo = `${k.prefix}-${year}-${agent.code}-${await nextNumber(ctx, `${k.prefix}_${year}_${agent.id}`)}`;
  const txn = {
    reversed: false, reversalOf: '', remarks: '', customerId: '', customerName: '', accountId: '', accountNumber: '',
    ...base, txnId: id, type: kind, agentName: agent.name, receiptNo, createdByName: ctx.user.name,
  };
  await applyCash(ctx, kind, txn);
  if (k.flow === 'deposit') await bumpStats(ctx, txn.date, txn.agentId, { [depositStat(txn)]: txn.amountPaise });
  if (txn.status === 'successful') await post(ctx, kind, id, txn);
  else await holdFunds(ctx, kind, txn, 1);
  const doc = create(ctx, k.collection, id, txn);
  create(ctx, 'receipts', receiptNo, { receiptNo, kind, txnId: id, agentId: txn.agentId, customerId: txn.customerId, amountPaise: txn.amountPaise, date: txn.date });
  audit(ctx, 'CREATE', k.collection, id, { after: doc, agentId: txn.agentId });
  return doc;
}

export async function createTxn(ctx, p) {
  const kind = p.kind;
  const k = kindOf(kind);
  must(!['fd', 'disbursement'].includes(kind), 'Use the FD or loan screen for this transaction.');
  requireRole(ctx, 'admin', 'accountant', 'agent');
  authorise(ctx, kind, k);
  const value = amount(p.amountPaise);
  const date = businessDate(ctx, p.date);
  const paymentMode = kind === 'cashWithdrawal' ? 'CASH' : kind === 'neftWithdrawal' ? 'NEFT'
    : oneOf(p.paymentMode, kind === 'deposit' ? ['CASH', 'BANK'] : ['CASH', 'NEFT'], 'Payment mode');
  const base = { amountPaise: value, date, paymentMode, remarks: text(p.remarks, 'Remarks', { max: 500 }), status: paymentMode === 'NEFT' ? 'pending' : 'successful' };

  if (kind === 'deposit') {
    base.agentId = ctx.user.role === 'agent' ? ctx.user.agentId : p.agentId;
    base.status = 'pending';
    base.bankName = text(p.bankName, 'Bank name', { max: 100 });
    base.reference = text(p.reference, 'Reference number', { max: 60 });
  } else {
    const account = await load(ctx, 'accounts', p.accountId, 'account');
    must(ctx.user.role !== 'agent' || account.agentId === ctx.user.agentId, 'This customer is not assigned to you.', 'permission-denied');
    must(account.status === 'ACTIVE', 'The account is not active.');
    must(k.accountTypes.includes(account.type), `${k.label} is not allowed on a ${account.type} account.`);
    const customer = await load(ctx, 'customers', account.customerId, 'customer');
    must(customer.status === 'ACTIVE', 'The customer is inactive.');
    must(date >= account.openedOn, 'The date is before the account was opened.');
    Object.assign(base, { accountId: account.id, accountNumber: account.accountNumber, customerId: customer.id, customerName: customer.name, agentId: account.agentId });
    if (kind === 'repayment') {
      const loan = await load(ctx, 'pigmiLoans', account.loanId, 'loan');
      must(loan.status === 'ACTIVE', 'The loan is not active.');
      must(date >= loan.disbursementDate, 'Repayment cannot be before disbursement.');
      must(value <= loan.totalPaise - loan.paidPaise - loan.pendingPaise, 'Repayment exceeds the outstanding balance.');
      base.loanId = loan.id;
    }
    if (kind === 'rd' && account.installments)
      must(value <= account.installmentPaise * account.installments - (account.collectedPaise || 0) - (account.pendingInPaise || 0), 'Amount exceeds the remaining RD instalments.');
    if (k.flow === 'out') {
      must(value <= account.balancePaise - (account.holdPaise || 0), 'Insufficient available balance.');
      if (account.type === 'FD') {
        const fd = await load(ctx, 'fdAccounts', account.fdId, 'FD');
        must(fd.status === 'MATURED', 'An FD can be withdrawn only after maturity is posted.');
      }
    }
    if (!p.confirmDuplicate) {
      const same = await ctx.tx.query(k.collection, [['agentId', '==', account.agentId], ['accountId', '==', account.id], ['date', '==', date]], { limit: 50 });
      must(!same.some((t) => t.amountPaise === value && !t.reversed && t.status !== 'failed'),
        'A transaction with the same account, date and amount already exists.', 'duplicate');
    }
  }
  if (kind === 'neftWithdrawal') {
    base.beneficiaryName = text(p.beneficiaryName, 'Beneficiary name', { required: true, max: 100 });
    base.beneficiaryAccount = text(p.beneficiaryAccount, 'Beneficiary account', { required: true, pattern: /^[A-Za-z0-9]{6,34}$/ });
    base.ifsc = text(String(p.ifsc || '').toUpperCase(), 'IFSC code', { required: true, pattern: /^[A-Z]{4}0[A-Z0-9]{6}$/ });
    base.bankName = text(p.bankName, 'Bank name', { required: true, max: 100 });
  }
  if (paymentMode === 'NEFT') {
    base.utr = text(String(p.utr || '').toUpperCase(), 'UTR number', { pattern: /^[A-Z0-9]{8,30}$/ });
  }
  const doc = await writeTxn(ctx, kind, base);
  if (base.utr) await reserve(ctx, 'utr', base.utr, doc.id, 'This UTR / reference number is already recorded.');
  return { id: doc.id, receiptNo: doc.receiptNo, status: doc.status };
}

export async function setStatus(ctx, p) {
  requireRole(ctx, 'admin', 'accountant');
  const k = kindOf(p.kind);
  const txn = await load(ctx, k.collection, p.id, 'transaction');
  const status = oneOf(p.status, ['processing', 'successful', 'failed'], 'Status');
  must(['pending', 'processing'].includes(txn.status), 'This transaction is already final.');
  const reason = text(p.reason, 'Reason', { required: status === 'failed' });
  const next = { ...txn, status, statusReason: reason, statusBy: ctx.user.uid, statusByName: ctx.user.name, statusAt: ctx.now() };
  if (status === 'successful') {
    if (txn.paymentMode === 'NEFT') {
      next.utr = text(String(p.utr || txn.utr || '').toUpperCase(), 'UTR number', { required: true, pattern: /^[A-Z0-9]{8,30}$/ });
      if (txn.utr && txn.utr !== next.utr) release(ctx, 'utr', txn.utr);
      await reserve(ctx, 'utr', next.utr, txn.id, 'This UTR / reference number is already recorded.');
    }
    await holdFunds(ctx, p.kind, txn, -1);
    await post(ctx, p.kind, txn.id, next);
  } else if (status === 'failed') {
    await holdFunds(ctx, p.kind, txn, -1);
    await applyCash(ctx, p.kind, txn, -1);
    if (k.flow === 'deposit') await bumpStats(ctx, txn.date, txn.agentId, { [depositStat(txn)]: -txn.amountPaise });
    if (txn.utr) release(ctx, 'utr', txn.utr);
    if (p.kind === 'fd') save(ctx, 'fdAccounts', { ...(await load(ctx, 'fdAccounts', txn.fdId, 'FD')), status: 'CANCELLED' });
    if (p.kind === 'disbursement') save(ctx, 'pigmiLoans', { ...(await load(ctx, 'pigmiLoans', txn.loanId, 'loan')), status: 'APPROVED' });
  }
  save(ctx, k.collection, next);
  audit(ctx, `STATUS_${status.toUpperCase()}`, k.collection, txn.id, { before: txn, after: next, reason, agentId: txn.agentId });
  return { status };
}

// Completed records are never edited or deleted: an equal and opposite entry is appended.
export async function reverseTxn(ctx, p) {
  requireRole(ctx, 'admin', 'accountant');
  const k = kindOf(p.kind);
  const txn = await load(ctx, k.collection, p.id, 'transaction');
  const reason = text(p.reason, 'Reason', { required: true });
  must(txn.status === 'successful' && !txn.reversed && !txn.reversalOf, 'Only a completed, unreversed transaction can be reversed.');
  let date = txn.date;
  if (cashChange(p.kind, txn) && !(await cashDateAllowed(ctx, txn.agentId, date))) date = todayIST(ctx.date());
  const id = ctx.newId();
  const receiptNo = `REV-${txn.receiptNo}`;
  const rev = { ...txn, txnId: id, amountPaise: -txn.amountPaise, date, receiptNo, reversalOf: txn.id, remarks: reason, createdByName: ctx.user.name };
  delete rev.id;
  await applyCash(ctx, p.kind, rev);
  if (k.flow === 'deposit') await bumpStats(ctx, date, txn.agentId, { [depositStat(txn)]: -txn.amountPaise });
  await post(ctx, p.kind, id, rev);
  create(ctx, k.collection, id, rev);
  save(ctx, k.collection, { ...txn, reversed: true, reversedBy: id });
  audit(ctx, 'REVERSE', k.collection, txn.id, { before: txn, after: rev, reason, agentId: txn.agentId });
  return { id, receiptNo };
}

// "Edit": remarks / references change in place (audited); amount or date changes void the record and append a replacement.
export async function editTxn(ctx, p) {
  const k = kindOf(p.kind);
  const txn = await load(ctx, k.collection, p.id, 'transaction');
  const reason = text(p.reason, 'Reason for change', { required: true });
  const staff = ['admin', 'accountant'].includes(ctx.user.role);
  must(staff || txn.createdBy === ctx.user.uid, 'You can edit only your own entries.', 'permission-denied');
  must(!txn.reversed && !txn.reversalOf && txn.status !== 'failed', 'This record can no longer be edited.');
  const value = p.amountPaise === undefined ? txn.amountPaise : amount(p.amountPaise);
  const date = p.date === undefined ? txn.date : p.date;
  const meta = { remarks: p.remarks === undefined ? txn.remarks : text(p.remarks, 'Remarks', { max: 500 }) };
  if (p.kind === 'deposit') {
    meta.bankName = p.bankName === undefined ? txn.bankName : text(p.bankName, 'Bank name', { max: 100 });
    meta.reference = p.reference === undefined ? txn.reference : text(p.reference, 'Reference number', { max: 60 });
  }
  must(staff || (value === txn.amountPaise && date === txn.date), 'Ask the accountant to change the amount or date.', 'permission-denied');
  if (value === txn.amountPaise && date === txn.date) {
    const next = { ...txn, ...meta };
    save(ctx, k.collection, next);
    audit(ctx, 'EDIT', k.collection, txn.id, { before: txn, after: next, reason, agentId: txn.agentId });
    return { id: txn.id };
  }
  must(!['fd', 'disbursement'].includes(p.kind), 'Reverse this entry and record it again from the FD or loan screen.');
  businessDate(ctx, date);
  if (txn.status === 'successful') await reverseTxn(ctx, { kind: p.kind, id: txn.id, reason });
  else {
    must(txn.status === 'pending', 'A processing instruction cannot be changed.');
    must(staff || txn.paymentMode !== 'CASH' || (await cashDateAllowed(ctx, txn.agentId, txn.date)), 'That cash day is closed.');
    await holdFunds(ctx, p.kind, txn, -1);
    await applyCash(ctx, p.kind, txn, -1);
    if (k.flow === 'deposit') await bumpStats(ctx, txn.date, txn.agentId, { [depositStat(txn)]: -txn.amountPaise });
    save(ctx, k.collection, { ...txn, status: 'failed', statusReason: `Replaced: ${reason}` });
    if (txn.utr) release(ctx, 'utr', txn.utr);
  }
  const role = ctx.user.role === 'accountant' ? { ...ctx.user, role: 'admin' } : ctx.user;
  const input = { ...txn, ...meta, kind: p.kind, amountPaise: value, date, confirmDuplicate: true, utr: txn.status === 'successful' ? '' : txn.utr };
  const result = await createTxn({ ...ctx, user: role }, input);
  audit(ctx, 'CORRECT', k.collection, txn.id, { before: txn, after: { replacementId: result.id, amountPaise: value, date }, reason, agentId: txn.agentId });
  return result;
}
