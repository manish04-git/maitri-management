import { KINDS } from '../shared/model.js';
import { callApi } from './api';

export const createTransaction = (kind, payload, id) => callApi('createTxn', { ...payload, kind }, id);
export const editTransaction = (kind, payload, id) => callApi('editTxn', { ...payload, kind }, id);
export const setTransactionStatus = (kind, payload) => callApi('setStatus', { ...payload, kind });
export const reverseTransaction = (kind, id, reason) => callApi('reverseTxn', { kind, id, reason });

// The server query uses the agent scope plus at most one selective key (matching firestore.indexes.json).
// Remaining filters are applied to the returned rows.
export function transactionSpec(f, scope, size) {
  const agent = scope || f.agentId;
  const key = f.utr ? ['utr', f.utr.trim().toUpperCase()] : f.accountNumber ? ['accountNumber', f.accountNumber.trim().toUpperCase()]
    : f.customerId ? ['customerId', f.customerId] : null;
  return {
    where: [...(agent ? [['agentId', '==', agent]] : []), ...(key ? [[key[0], '==', key[1]]] : []), ['date', '>=', f.from], ['date', '<=', f.to]],
    order: [['date', 'desc']],
    ...(size ? { limit: size } : {}),
  };
}

export function matches(row, f) {
  const has = (v, q) => !q || String(v || '').toLowerCase().includes(q.trim().toLowerCase());
  return (!f.customerId || row.customerId === f.customerId)
    && (!f.paymentMode || row.paymentMode === f.paymentMode)
    && (!f.status || row.status === f.status)
    && (!f.search || [row.customerName, row.accountNumber, row.receiptNo, row.utr, row.reference, row.agentName].some((v) => has(v, f.search)));
}

export const collectionName = (kind) => KINDS[kind].collection;
export const total = (rows) => rows.filter((r) => r.status === 'successful').reduce((s, r) => s + r.amountPaise, 0);
