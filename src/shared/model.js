// Transaction kinds and permissions shared by the web app and Cloud Functions.
export const KINDS = {
  daily: { collection: 'dailyCollections', label: 'Daily Collection', prefix: 'DC', accountTypes: ['DAILY', 'SAVINGS'], flow: 'in', stat: 'dailyPaise' },
  rd: { collection: 'rdCollections', label: 'RD Collection', prefix: 'RD', accountTypes: ['RD'], flow: 'in', stat: 'rdPaise' },
  fd: { collection: 'fdTransactions', label: 'FD Deposit', prefix: 'FD', accountTypes: ['FD'], flow: 'in', stat: 'fdPaise' },
  repayment: { collection: 'pigmiRepayments', label: 'Pigmi Repayment', prefix: 'PR', accountTypes: ['PIGMI'], flow: 'in', stat: 'pigmiPaise' },
  cashWithdrawal: { collection: 'cashWithdrawals', label: 'Cash Withdrawal', prefix: 'CW', accountTypes: ['DAILY', 'SAVINGS', 'RD', 'FD'], flow: 'out', stat: 'cashWdPaise', permission: 'cashWithdrawal' },
  neftWithdrawal: { collection: 'neftWithdrawals', label: 'NEFT Withdrawal', prefix: 'NW', accountTypes: ['DAILY', 'SAVINGS', 'RD', 'FD'], flow: 'out', stat: 'neftWdPaise', permission: 'neftWithdrawal' },
  deposit: { collection: 'bankDeposits', label: 'Bank Deposit', prefix: 'BD', accountTypes: null, flow: 'deposit' },
  disbursement: { collection: 'loanDisbursements', label: 'Loan Disbursement', prefix: 'LD', accountTypes: ['PIGMI'], flow: 'loan' },
};

export const ACCOUNT_TYPES = ['DAILY', 'SAVINGS', 'RD', 'FD', 'PIGMI'];
export const ROLES = ['admin', 'accountant', 'agent'];
export const AGENT_PERMISSIONS = { fd: 'Record FD deposits', cashWithdrawal: 'Record cash withdrawals', neftWithdrawal: 'Record NEFT withdrawals' };
export const STATUS_LABEL = { pending: 'Pending', processing: 'Processing', successful: 'Successful', failed: 'Failed' };

export function statusLabel(kind, row) {
  if (row.reversalOf) return 'Reversal';
  if (row.reversed) return 'Reversed';
  if (kind === 'deposit') return { pending: 'Pending verification', successful: 'Verified', failed: 'Rejected' }[row.status] || row.status;
  if (row.status === 'successful' && row.paymentMode === 'CASH') return 'Completed';
  return STATUS_LABEL[row.status] || row.status;
}
