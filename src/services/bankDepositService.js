import { total } from './collectionService';
export { createTransaction, editTransaction, setTransactionStatus } from './collectionService';

export const depositTotals = (rows) => ({
  cashVerified: total(rows.filter((r) => r.paymentMode === 'CASH')),
  bankVerified: total(rows.filter((r) => r.paymentMode === 'BANK')),
  pending: rows.filter((r) => r.status === 'pending' || r.status === 'processing').reduce((s, r) => s + r.amountPaise, 0),
});
