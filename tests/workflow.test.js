import { test } from 'node:test';
import assert from 'node:assert/strict';
import { dispatch } from '../src/core/dispatch.js';
import { addDays, addMonths, calculateFd, calculateLoan, schedule, toPaise, todayIST } from '../src/shared/finance.js';
import { memoryStore } from './memoryStore.js';

const today = todayIST();
const yesterday = addDays(today, -1);

async function setup() {
  const store = memoryStore();
  store.docs.set('users/admin', { name: 'Admin', role: 'admin', active: true });
  store.docs.set('users/acc', { name: 'Accountant', role: 'accountant', active: true });
  let seq = 0;
  const auth = { createUser: async () => `uid${++seq}`, updateUser: async () => {}, deleteUser: async () => {} };
  const call = (uid, action, payload, requestId = `request-${++seq}`) => dispatch(store, auth, uid, { action, payload, requestId });
  const { id: agentId } = await call('admin', 'saveAgent', { name: 'Ravi', mobile: '9876543210', joiningDate: '2025-01-01', status: 'ACTIVE' });
  const { id: other } = await call('admin', 'saveAgent', { name: 'Meena', mobile: '9876543211', joiningDate: '2025-01-01', status: 'ACTIVE' });
  const user = (name, a, permissions = {}) => call('admin', 'saveUser', { name, email: `${name}@x.in`, password: 'password-123', role: 'agent', agentId: a, active: true, permissions });
  const { id: ravi } = await user('ravi', agentId, { cashWithdrawal: true, neftWithdrawal: true, fd: true });
  const { id: meena } = await user('meena', other);
  const customer = { code: 'C001', name: 'Asha Patil', mobile: '9123456780', agentId, joiningDate: '2025-01-01', status: 'ACTIVE' };
  const { id: customerId } = await call('admin', 'saveCustomer', customer);
  const account = async (type, accountNumber, extra = {}) => (await call('admin', 'createAccount', { type, accountNumber, customerId, openedOn: '2026-01-01', ...extra })).id;
  const daily = await account('DAILY', 'DA-1');
  return { store, call, agentId, other, ravi, meena, customerId, customer, daily, account };
}
const txn = (kind, accountId, rupeeAmount, extra = {}) => ({ kind, accountId, amountPaise: rupeeAmount * 100, date: today, paymentMode: 'CASH', ...extra });

test('money helpers', () => {
  assert.equal(toPaise('1234.5'), 123450);
  assert.ok(Number.isNaN(toPaise('1.234')));
  assert.equal(addMonths('2026-01-31', 1), '2026-02-28');
});

test('loan and FD calculations follow the chosen rule', () => {
  const rule = { method: 'FLAT', rounding: 'NEAREST_RUPEE', dayCountBasis: 365 };
  const loan = calculateLoan({ principalPaise: 1000000, ratePct: 12, installments: 12, frequency: 'MONTHLY', rule });
  assert.equal(loan.totalPaise, 1120000);
  const rows = schedule({ ...loan, installments: 12, frequency: 'MONTHLY', startDate: '2026-01-01' });
  assert.equal(rows.reduce((s, r) => s + r.amountPaise, 0), loan.totalPaise);
  const reducing = calculateLoan({ principalPaise: 1000000, ratePct: 12, installments: 12, frequency: 'MONTHLY', rule: { ...rule, method: 'REDUCING', rounding: 'NEAREST_PAISA' } });
  assert.equal(reducing.installmentPaise, 88849);
  const fd = calculateFd({ principalPaise: 10000000, ratePct: 8, depositDate: '2026-01-01', tenure: 12, tenureUnit: 'MONTHS', rule: { method: 'COMPOUND', compoundsPerYear: 4, rounding: 'NEAREST_PAISA', dayCountBasis: 365 } });
  assert.equal(fd.maturityPaise, 10824322);
});

test('customer to collection, withdrawal, deposit, reconciliation', async () => {
  const s = await setup();
  const { call, store, ravi, agentId, daily } = s;
  await call('acc', 'openDay', { agentId, date: today, openingPaise: 100000 });
  await call(ravi, 'createTxn', txn('daily', daily, 5000));
  await call(ravi, 'createTxn', txn('cashWithdrawal', daily, 1000));
  const neft = await call(ravi, 'createTxn', txn('daily', daily, 700, { paymentMode: 'NEFT' }));
  assert.equal(neft.status, 'pending');
  assert.equal(store.get(`accounts/${daily}`).balancePaise, 400000);
  const dep = await call(ravi, 'createTxn', { kind: 'deposit', amountPaise: 200000, date: today, paymentMode: 'CASH' });
  await call(ravi, 'createTxn', { kind: 'deposit', amountPaise: 99900, date: today, paymentMode: 'BANK' });
  const closingId = `${today}_${agentId}`;
  // 1000 opening + 5000 collected - 1000 paid - 2000 deposited; NEFT and bank-mode deposits excluded
  assert.equal(store.get(`cashClosings/${closingId}`).closingPaise, 300000);
  assert.equal((await call(ravi, 'submitDay', { id: closingId, countedPaise: 290000 })).mismatchPaise, -10000);
  await assert.rejects(call('acc', 'verifyDay', { id: closingId }), /does not match/);
  await assert.rejects(call(ravi, 'createTxn', txn('daily', daily, 10)), /closed/);
  await call('acc', 'addAdjustment', { agentId, date: today, amountPaise: -10000, reason: 'Shortage approved' });
  await assert.rejects(call('acc', 'verifyDay', { id: closingId }), /pending cash deposits/);
  await call('acc', 'setStatus', { kind: 'deposit', id: dep.id, status: 'successful' });
  await call('acc', 'verifyDay', { id: closingId });
  await call('acc', 'setStatus', { kind: 'daily', id: neft.id, status: 'successful', utr: 'UTR000000001' });
  assert.equal(store.get(`accounts/${daily}`).balancePaise, 470000);
  const stats = store.get(`dailyStats/${today}_${agentId}`);
  assert.equal(stats.dailyPaise, 570000);
  assert.equal(stats.depositCashPaise, 200000);
});

test('NEFT withdrawal holds funds and is never successful on creation', async () => {
  const { call, store, ravi, daily } = await setup();
  await call(ravi, 'createTxn', txn('daily', daily, 1000));
  const w = { beneficiaryName: 'A', beneficiaryAccount: '123456789', ifsc: 'SBIN0001234', bankName: 'SBI' };
  const n = await call(ravi, 'createTxn', txn('neftWithdrawal', daily, 800, w));
  assert.equal(n.status, 'pending');
  assert.equal(store.get(`accounts/${daily}`).balancePaise, 100000);
  await assert.rejects(call(ravi, 'createTxn', txn('cashWithdrawal', daily, 300)), /Insufficient/);
  await assert.rejects(call(ravi, 'setStatus', { kind: 'neftWithdrawal', id: n.id, status: 'successful', utr: 'ABCDEFGH1' }), /not authorised/);
  await assert.rejects(call('acc', 'setStatus', { kind: 'neftWithdrawal', id: n.id, status: 'successful' }), /UTR number is required/);
  await call('acc', 'setStatus', { kind: 'neftWithdrawal', id: n.id, status: 'failed', reason: 'Rejected by bank' });
  assert.equal(store.get(`accounts/${daily}`).holdPaise, 0);
});

test('duplicates, double clicks, assignment and permissions', async () => {
  const s = await setup();
  const { call, store, ravi, meena, daily, customer } = s;
  const first = await call(ravi, 'createTxn', txn('daily', daily, 100), 'same-request-1');
  const again = await call(ravi, 'createTxn', txn('daily', daily, 100), 'same-request-1');
  assert.deepEqual(first, again);
  assert.equal(store.query('dailyCollections').length, 1);
  await assert.rejects(call(ravi, 'createTxn', txn('daily', daily, 100)), /already exists/);
  const second = await call(ravi, 'createTxn', txn('daily', daily, 100, { confirmDuplicate: true }));
  assert.notEqual(second.receiptNo, first.receiptNo);
  await assert.rejects(call(meena, 'createTxn', txn('daily', daily, 5)), /not assigned/);
  await assert.rejects(call(meena, 'saveCustomer', customer), /not authorised/);
  await assert.rejects(call('admin', 'saveCustomer', { ...customer, mobile: '9000000000' }), /already in use/);
  await assert.rejects(call(ravi, 'reverseTxn', { kind: 'daily', id: first.id, reason: 'x' }), /not authorised/);
});

test('corrections append reversal entries', async () => {
  const { call, store, ravi, daily, agentId } = await setup();
  const t = await call(ravi, 'createTxn', txn('daily', daily, 500));
  await call('admin', 'editTxn', { kind: 'daily', id: t.id, amountPaise: 45000, reason: 'Wrong amount' });
  const rows = store.query('dailyCollections');
  assert.equal(rows.length, 3);
  assert.equal(rows.reduce((s, r) => s + r.amountPaise, 0), 45000);
  assert.equal(store.get(`accounts/${daily}`).balancePaise, 45000);
  assert.equal(store.get(`dailyStats/${today}_${agentId}`).cashInPaise, 45000);
  assert.equal(store.query('ledger').length, 3);
  await assert.rejects(call('admin', 'reverseTxn', { kind: 'daily', id: t.id, reason: 'again' }), /unreversed/);
});

test('editing a pending NEFT keeps its UTR and holds consistent', async () => {
  const { call, store, ravi, daily } = await setup();
  const t = await call(ravi, 'createTxn', txn('daily', daily, 500, { paymentMode: 'NEFT', utr: 'UTRAAAA0001' }));
  await assert.rejects(call(ravi, 'editTxn', { kind: 'daily', id: t.id, amountPaise: 60000, reason: 'typo' }), /accountant/);
  const r = await call('acc', 'editTxn', { kind: 'daily', id: t.id, amountPaise: 60000, reason: 'typo' });
  assert.equal(r.status, 'pending');
  assert.equal(store.get(`dailyCollections/${t.id}`).status, 'failed');
  assert.equal(store.get(`dailyCollections/${r.id}`).utr, 'UTRAAAA0001');
});

test('Pigmi loan lifecycle', async () => {
  const s = await setup();
  const { call, store, ravi, customerId } = s;
  const { id: ruleId } = await call('admin', 'saveRule', { product: 'LOAN', name: 'Flat', approvalReference: 'Board 12', method: 'FLAT', rounding: 'NEAREST_RUPEE', dayCountBasis: 365 });
  const { id } = await call('admin', 'createLoan', { ruleId, customerId, accountNumber: 'PG-1', openedOn: yesterday, principalPaise: 1000000, ratePct: 10, installments: 100, frequency: 'DAILY' });
  const accountId = store.get(`pigmiLoans/${id}`).accountId;
  await assert.rejects(call(ravi, 'createTxn', txn('repayment', accountId, 100)), /not active/);
  await call('admin', 'disburseLoan', { id, paymentMode: 'CASH', date: yesterday });
  const { totalPaise } = store.get(`pigmiLoans/${id}`);
  await assert.rejects(call(ravi, 'createTxn', txn('repayment', accountId, totalPaise / 100 + 1)), /exceeds/);
  const pay = await call(ravi, 'createTxn', { ...txn('repayment', accountId, 0), amountPaise: totalPaise });
  assert.equal(store.get(`pigmiLoans/${id}`).status, 'CLOSED');
  await call('acc', 'reverseTxn', { kind: 'repayment', id: pay.id, reason: 'bounced' });
  assert.equal(store.get(`pigmiLoans/${id}`).outstandingPaise, totalPaise);
  assert.equal(store.get(`pigmiLoans/${id}`).status, 'ACTIVE');
});

test('RD schedule and FD maturity', async () => {
  const s = await setup();
  const { call, store, ravi, customerId, account } = s;
  const rd = await account('RD', 'RD-1', { installmentPaise: 100000, installments: 12, frequency: 'MONTHLY' });
  await call(ravi, 'createTxn', txn('rd', rd, 1000));
  assert.equal(store.get(`accounts/${rd}`).nextDueDate, '2026-03-01');
  await assert.rejects(call(ravi, 'createTxn', txn('rd', rd, 11001)), /remaining/);
  const { id: ruleId } = await call('admin', 'saveRule', { product: 'FD', name: 'S', approvalReference: 'B1', method: 'SIMPLE', rounding: 'NEAREST_PAISA', dayCountBasis: 365 });
  const { id } = await call(ravi, 'createFd', { ruleId, customerId, accountNumber: 'FD-1', openedOn: today, principalPaise: 5000000, ratePct: 7, tenure: 12, tenureUnit: 'MONTHS', paymentMode: 'CASH' });
  const fd = store.get(`fdAccounts/${id}`);
  assert.equal(fd.maturityPaise, 5350000);
  await assert.rejects(call(ravi, 'createTxn', txn('cashWithdrawal', fd.accountId, 100)), /after maturity/);
  await assert.rejects(call('acc', 'matureFd', { id }), /matures on/);
});

test('reassigning a customer moves accounts', async () => {
  const { call, store, other, customer, customerId, daily } = await setup();
  await call('admin', 'saveCustomer', { ...customer, id: customerId, agentId: other });
  assert.equal(store.get(`accounts/${daily}`).agentId, other);
  assert.equal(store.get(`agents/${other}`).customerCount, 1);
});
