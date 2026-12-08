// Regenerates firestore.indexes.json from the query shapes used by the app: node scripts/make-indexes.js
import { writeFileSync } from 'node:fs';
import { KINDS } from '../src/shared/model.js';

const idx = [];
const add = (collectionGroup, ...fields) =>
  idx.push({ collectionGroup, queryScope: 'COLLECTION', fields: fields.map(([fieldPath, order = 'ASCENDING']) => ({ fieldPath, order })) });
const DESC = 'DESCENDING';

const dated = [...Object.values(KINDS).map((k) => k.collection), 'pigmiLoans', 'fdAccounts', 'cashClosings', 'cashAdjustments'];
for (const c of dated) {
  add(c, ['agentId'], ['date', DESC]);
  add(c, ['customerId'], ['date', DESC]);
  add(c, ['accountNumber'], ['date', DESC]);
  add(c, ['agentId'], ['customerId'], ['date', DESC]);
  add(c, ['agentId'], ['accountNumber'], ['date', DESC]);
}
for (const f of ['utr']) {
  add('neftWithdrawals', [f], ['date', DESC]);
  add('neftWithdrawals', ['agentId'], [f], ['date', DESC]);
}
add('dailyStats', ['agentId'], ['date']);
add('dailyStats', ['agentId'], ['hasCash'], ['date']);
add('customers', ['agentId'], ['nameLower']);
add('customers', ['agentId'], ['code']);
add('customers', ['agentId'], ['mobile']);
add('accounts', ['agentId'], ['accountNumber']);
add('accounts', ['agentId'], ['type'], ['accountNumber']);
add('accounts', ['type'], ['accountNumber']);
add('accounts', ['type'], ['status'], ['nextDueDate']);
add('accounts', ['agentId'], ['type'], ['status'], ['nextDueDate']);
add('pigmiLoans', ['status'], ['nextDueDate']);
add('pigmiLoans', ['agentId'], ['status'], ['nextDueDate']);
add('pigmiLoans', ['status'], ['outstandingPaise']);
add('pigmiLoans', ['agentId'], ['status'], ['outstandingPaise']);
add('fdAccounts', ['status'], ['maturityDate']);
add('fdAccounts', ['agentId'], ['status'], ['maturityDate']);
for (const k of ['neftWithdrawals', 'bankDeposits', 'dailyCollections', 'rdCollections', 'pigmiRepayments', 'fdTransactions', 'loanDisbursements']) {
  add(k, ['status'], ['date', DESC]);
  add(k, ['agentId'], ['status'], ['date', DESC]);
}
add('bankDeposits', ['agentId'], ['date'], ['status']);
add('auditLogs', ['docId'], ['at', DESC]);

writeFileSync(new URL('../firestore.indexes.json', import.meta.url), JSON.stringify({ indexes: idx, fieldOverrides: [] }, null, 2) + '\n');
console.log(idx.length, 'indexes');
