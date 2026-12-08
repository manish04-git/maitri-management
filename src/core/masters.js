import { FD_METHODS, LOAN_METHODS, ROUNDING, arrears, calculateFd, calculateLoan, isDate, todayIST } from '../shared/finance.js';
import { amount, audit, create, load, must, nextNumber, oneOf, release, requireRole, reserve, save, text } from './base.js';
import { businessDate, writeTxn } from './transactions.js';

const MOBILE = /^[6-9]\d{9}$/;
const date = (v, label) => {
  must(isDate(v), `${label} is not a valid date.`, 'invalid-argument');
  return v;
};

export async function saveAgent(ctx, p) {
  requireRole(ctx, 'admin');
  const before = p.id ? await load(ctx, 'agents', p.id, 'agent') : null;
  const data = {
    name: text(p.name, 'Agent name', { required: true, max: 100 }),
    mobile: text(p.mobile, 'Mobile number', { required: true, pattern: MOBILE }),
    email: text(p.email, 'Email', { pattern: /^\S+@\S+\.\S+$/ }),
    address: text(p.address, 'Address', { max: 300 }),
    joiningDate: date(p.joiningDate, 'Joining date'),
    status: oneOf(p.status, ['ACTIVE', 'INACTIVE'], 'Status'),
  };
  data.nameLower = data.name.toLowerCase();
  const id = before?.id || ctx.newId();
  await reserve(ctx, 'agentMobile', data.mobile, id, 'Another agent already uses this mobile number.');
  if (before && before.mobile !== data.mobile) release(ctx, 'agentMobile', before.mobile);
  if (before) save(ctx, 'agents', { ...before, ...data });
  else create(ctx, 'agents', id, { ...data, code: `A${await nextNumber(ctx, 'agent', 3)}`, loginUserId: '', customerCount: 0 });
  if (before?.loginUserId) {
    const u = await ctx.tx.get(`users/${before.loginUserId}`);
    if (u && data.status === 'INACTIVE') ctx.tx.set(`users/${before.loginUserId}`, { ...u, active: false });
  }
  audit(ctx, before ? 'UPDATE' : 'CREATE', 'agents', id, { before, after: data, agentId: id });
  return { id };
}

async function adjustCount(ctx, agentId, delta) {
  if (!agentId) return;
  const a = await load(ctx, 'agents', agentId, 'agent');
  save(ctx, 'agents', { ...a, customerCount: (a.customerCount || 0) + delta });
}

// Reassigning or renaming a customer updates their accounts; past transactions keep their original snapshot.
async function syncAccounts(ctx, customer, agentId, name) {
  const accounts = await ctx.tx.query('accounts', [['customerId', '==', customer.id]], { limit: 200 });
  if (customer.agentId !== agentId) {
    await adjustCount(ctx, customer.agentId, -1);
    await adjustCount(ctx, agentId, 1);
  }
  for (const a of accounts) {
    save(ctx, 'accounts', { ...a, agentId, customerName: name });
    const linked = a.loanId ? ['pigmiLoans', a.loanId] : a.fdId ? ['fdAccounts', a.fdId] : null;
    if (linked) save(ctx, linked[0], { ...(await load(ctx, linked[0], linked[1], 'record')), agentId, customerName: name });
  }
}

export async function saveCustomer(ctx, p) {
  requireRole(ctx, 'admin');
  const before = p.id ? await load(ctx, 'customers', p.id, 'customer') : null;
  const data = {
    code: text(String(p.code || '').toUpperCase(), 'Customer code', { required: true, pattern: /^[A-Z0-9\-/]{2,20}$/ }),
    name: text(p.name, 'Customer name', { required: true, max: 100 }),
    mobile: text(p.mobile, 'Mobile number', { required: true, pattern: MOBILE }),
    altMobile: text(p.altMobile, 'Alternate mobile', { pattern: MOBILE }),
    address: text(p.address, 'Address', { max: 300 }),
    city: text(p.city, 'City', { max: 60 }),
    state: text(p.state, 'State', { max: 60 }),
    pincode: text(p.pincode, 'Pincode', { pattern: /^\d{6}$/ }),
    agentId: text(p.agentId, 'Assigned agent', { required: true }),
    joiningDate: date(p.joiningDate, 'Joining date'),
    status: oneOf(p.status, ['ACTIVE', 'INACTIVE'], 'Status'),
  };
  data.nameLower = data.name.toLowerCase();
  const agent = await load(ctx, 'agents', data.agentId, 'agent');
  must(agent.status === 'ACTIVE' || before?.agentId === agent.id, 'Assign an active agent.');
  const id = before?.id || ctx.newId();
  await reserve(ctx, 'customerCode', data.code, id, `Customer code ${data.code} is already in use.`);
  if (before && before.code !== data.code) release(ctx, 'customerCode', before.code);
  if (!p.confirmDuplicate && before?.mobile !== data.mobile) {
    const same = await ctx.tx.query('customers', [['mobile', '==', data.mobile]], { limit: 1 });
    must(!same.length, `Mobile number already belongs to ${same[0]?.name} (${same[0]?.code}).`, 'duplicate');
  }
  if (before) {
    if (before.agentId !== data.agentId || before.name !== data.name) await syncAccounts(ctx, before, data.agentId, data.name);
    save(ctx, 'customers', { ...before, ...data });
  } else {
    await adjustCount(ctx, data.agentId, 1);
    create(ctx, 'customers', id, data);
  }
  audit(ctx, before ? 'UPDATE' : 'CREATE', 'customers', id, { before, after: data, agentId: data.agentId });
  return { id };
}

async function newAccount(ctx, p, type, extra = {}) {
  const customer = await load(ctx, 'customers', p.customerId, 'customer');
  must(customer.status === 'ACTIVE', 'The customer is inactive.');
  const accountNumber = text(String(p.accountNumber || '').toUpperCase(), 'Account number', { required: true, pattern: /^[A-Z0-9\-/]{3,30}$/ });
  const id = ctx.newId();
  await reserve(ctx, 'account', accountNumber, id, `Account number ${accountNumber} already exists.`);
  const doc = create(ctx, 'accounts', id, {
    accountNumber, type, customerId: customer.id, customerName: customer.name, agentId: customer.agentId, status: 'ACTIVE',
    openedOn: date(p.openedOn, 'Opening date'), balancePaise: 0, holdPaise: 0, ...extra,
  });
  audit(ctx, 'CREATE', 'accounts', id, { after: doc, agentId: customer.agentId });
  return { doc, customer };
}

export async function createAccount(ctx, p) {
  requireRole(ctx, 'admin');
  const type = oneOf(p.type, ['DAILY', 'SAVINGS', 'RD'], 'Account type');
  const extra = {};
  if (type === 'RD') {
    extra.installmentPaise = amount(p.installmentPaise, 'RD instalment');
    extra.installments = p.installments;
    must(Number.isInteger(p.installments) && p.installments > 0 && p.installments <= 1000, 'Enter the number of instalments.', 'invalid-argument');
    extra.frequency = oneOf(p.frequency, ['DAILY', 'WEEKLY', 'MONTHLY'], 'Frequency');
    extra.collectedPaise = 0;
    extra.pendingInPaise = 0;
    extra.nextDueDate = arrears({ totalPaise: extra.installmentPaise * extra.installments, installmentPaise: extra.installmentPaise,
      installments: extra.installments, frequency: extra.frequency, startDate: date(p.openedOn, 'Opening date') }, p.openedOn).nextDueDate;
  }
  const { doc } = await newAccount(ctx, p, type, extra);
  return { id: doc.id };
}

export async function setAccountStatus(ctx, p) {
  requireRole(ctx, 'admin');
  const a = await load(ctx, 'accounts', p.id, 'account');
  const status = oneOf(p.status, ['ACTIVE', 'CLOSED'], 'Status');
  must(status === 'ACTIVE' || (a.balancePaise === 0 && !a.holdPaise && !a.pendingInPaise), 'Only an account with zero balance and nothing pending can be closed.');
  must(!a.loanId && !a.fdId, 'Loan and FD accounts follow the loan / FD status.');
  save(ctx, 'accounts', { ...a, status });
  audit(ctx, 'STATUS', 'accounts', a.id, { before: { status: a.status }, after: { status }, agentId: a.agentId });
  return {};
}

// Bank-approved calculation rules. Nothing is preset: an administrator must record them.
export async function saveRule(ctx, p) {
  requireRole(ctx, 'admin');
  const product = oneOf(p.product, ['LOAN', 'FD'], 'Product');
  const before = p.id ? await load(ctx, 'calcRules', p.id, 'rule') : null;
  if (before) {
    // terms are immutable once saved, so existing loans/FDs stay explainable
    const next = { ...before, active: !!p.active };
    save(ctx, 'calcRules', next);
    audit(ctx, 'UPDATE', 'calcRules', before.id, { before, after: next });
    return { id: before.id };
  }
  const data = {
    product, active: true,
    name: text(p.name, 'Rule name', { required: true, max: 80 }),
    approvalReference: text(p.approvalReference, 'Approval reference', { required: true, max: 120 }),
    method: oneOf(p.method, Object.keys(product === 'LOAN' ? LOAN_METHODS : FD_METHODS), 'Method'),
    rounding: oneOf(p.rounding, ROUNDING, 'Rounding'),
    dayCountBasis: oneOf(p.dayCountBasis, [360, 364, 365], 'Day count basis'),
  };
  if (data.method === 'COMPOUND') data.compoundsPerYear = oneOf(p.compoundsPerYear, [1, 2, 4, 12], 'Compounding frequency');
  if (data.method === 'FIXED_CHARGE') data.fixedChargePaise = amount(p.fixedChargePaise, 'Fixed charge');
  const id = ctx.newId();
  create(ctx, 'calcRules', id, data);
  audit(ctx, 'CREATE', 'calcRules', id, { after: data });
  return { id };
}

async function activeRule(ctx, id, product) {
  const rule = await load(ctx, 'calcRules', id, 'approved calculation rule');
  must(rule.product === product && rule.active, 'Select an active approved rule.');
  return rule;
}

export async function createLoan(ctx, p) {
  requireRole(ctx, 'admin');
  const rule = await activeRule(ctx, p.ruleId, 'LOAN');
  const principalPaise = amount(p.principalPaise, 'Loan amount');
  const terms = calculateLoan({ principalPaise, ratePct: p.ratePct, installments: p.installments, frequency: p.frequency, rule, manualTotalPaise: p.manualTotalPaise });
  const loanId = ctx.newId();
  const { doc: account, customer } = await newAccount(ctx, p, 'PIGMI', { loanId });
  const loanNo = `PL-${p.openedOn.slice(0, 4)}-${await nextNumber(ctx, 'loan')}`;
  const loan = create(ctx, 'pigmiLoans', loanId, {
    loanNo, accountId: account.id, accountNumber: account.accountNumber, customerId: customer.id, customerName: customer.name, agentId: customer.agentId,
    principalPaise, ratePct: p.ratePct, ruleId: rule.id, ruleName: rule.name, method: rule.method, installments: p.installments, frequency: p.frequency,
    ...terms, paidPaise: 0, pendingPaise: 0, outstandingPaise: 0, status: 'APPROVED', date: p.openedOn, disbursementDate: null, disbursementMode: '', nextDueDate: null,
  });
  audit(ctx, 'CREATE', 'pigmiLoans', loanId, { after: loan, agentId: loan.agentId });
  return { id: loanId, loanNo };
}

export async function cancelLoan(ctx, p) {
  requireRole(ctx, 'admin');
  const loan = await load(ctx, 'pigmiLoans', p.id, 'loan');
  must(loan.status === 'APPROVED', 'Only an undisbursed loan can be cancelled.');
  const reason = text(p.reason, 'Reason', { required: true });
  save(ctx, 'pigmiLoans', { ...loan, status: 'CANCELLED' });
  save(ctx, 'accounts', { ...(await load(ctx, 'accounts', loan.accountId, 'account')), status: 'CLOSED' });
  audit(ctx, 'CANCEL', 'pigmiLoans', loan.id, { before: loan, reason, agentId: loan.agentId });
  return {};
}

export async function disburseLoan(ctx, p) {
  requireRole(ctx, 'admin');
  const loan = await load(ctx, 'pigmiLoans', p.id, 'loan');
  must(loan.status === 'APPROVED', 'This loan has already been disbursed or cancelled.');
  const mode = oneOf(p.paymentMode, ['CASH', 'NEFT'], 'Disbursement mode');
  must(date(p.date, 'Disbursement date') >= loan.date && p.date <= todayIST(ctx.date()), 'Disbursement date must be between approval and today.');
  save(ctx, 'pigmiLoans', { ...loan, status: 'DISBURSING' });
  const txn = await writeTxn(ctx, 'disbursement', {
    amountPaise: loan.principalPaise, date: p.date, paymentMode: mode, status: mode === 'CASH' ? 'successful' : 'pending',
    fromAgentCash: mode === 'CASH' && !!p.fromAgentCash, loanId: loan.id, accountId: loan.accountId, accountNumber: loan.accountNumber,
    customerId: loan.customerId, customerName: loan.customerName, agentId: loan.agentId, remarks: text(p.remarks, 'Remarks'),
  });
  return { id: txn.id, receiptNo: txn.receiptNo };
}

export async function createFd(ctx, p) {
  requireRole(ctx, 'admin', 'agent');
  must(ctx.user.role === 'admin' || ctx.user.permissions?.fd, 'You are not authorised to record FDs.', 'permission-denied');
  const rule = await activeRule(ctx, p.ruleId, 'FD');
  const principalPaise = amount(p.principalPaise, 'Principal');
  const paymentMode = oneOf(p.paymentMode, ['CASH', 'NEFT'], 'Payment mode');
  const depositDate = date(p.openedOn, 'Deposit date');
  businessDate(ctx, depositDate);
  const tenureUnit = oneOf(p.tenureUnit, ['DAYS', 'MONTHS'], 'Tenure unit');
  const result = calculateFd({ principalPaise, ratePct: p.ratePct, depositDate, tenure: p.tenure, tenureUnit, rule, manualMaturityPaise: p.manualMaturityPaise });
  const fdId = ctx.newId();
  const { doc: account, customer } = await newAccount(ctx, p, 'FD', { fdId });
  must(ctx.user.role === 'admin' || customer.agentId === ctx.user.agentId, 'This customer is not assigned to you.', 'permission-denied');
  create(ctx, 'fdAccounts', fdId, {
    accountId: account.id, accountNumber: account.accountNumber, customerId: customer.id, customerName: customer.name, agentId: customer.agentId,
    principalPaise, ratePct: p.ratePct, ruleId: rule.id, ruleName: rule.name, method: rule.method, date: depositDate, tenure: p.tenure, tenureUnit,
    ...result, paymentMode, status: paymentMode === 'CASH' ? 'ACTIVE' : 'PENDING',
  });
  const txn = await writeTxn(ctx, 'fd', {
    amountPaise: principalPaise, date: depositDate, paymentMode, status: paymentMode === 'CASH' ? 'successful' : 'pending', fdId,
    accountId: account.id, accountNumber: account.accountNumber, customerId: customer.id, customerName: customer.name, agentId: customer.agentId,
  });
  return { id: fdId, receiptNo: txn.receiptNo };
}

export async function matureFd(ctx, p) {
  requireRole(ctx, 'admin', 'accountant');
  const fd = await load(ctx, 'fdAccounts', p.id, 'FD');
  const today = todayIST(ctx.date());
  must(fd.status === 'ACTIVE', 'Only an active FD can be matured.');
  must(fd.maturityDate <= today, `This FD matures on ${fd.maturityDate}.`);
  const interest = fd.maturityPaise - fd.principalPaise;
  const account = await load(ctx, 'accounts', fd.accountId, 'account');
  save(ctx, 'accounts', { ...account, balancePaise: account.balancePaise + interest });
  save(ctx, 'fdAccounts', { ...fd, status: 'MATURED', maturedOn: today });
  ctx.tx.set(`ledger/${ctx.newId()}`, { txnId: fd.id, kind: 'fdInterest', collection: 'fdAccounts', direction: 'CREDIT', amountPaise: interest,
    accountId: fd.accountId, customerId: fd.customerId, agentId: fd.agentId, date: today, paymentMode: 'INTERNAL', createdBy: ctx.user.uid, createdAt: ctx.now() });
  audit(ctx, 'MATURE', 'fdAccounts', fd.id, { before: fd, after: { status: 'MATURED', interestPaise: interest }, agentId: fd.agentId });
  return {};
}

