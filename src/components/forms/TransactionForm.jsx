import { formatINR, toPaise, todayIST } from '../../shared/finance.js';
import { KINDS } from '../../shared/model.js';
import { useAuth } from '../../context/AuthContext';
import { agentOptions, useAgents } from '../../hooks/useData';
import { createTransaction } from '../../services/collectionService';
import { Card, Notice } from '../common/ui';
import Form from './Form';
import { accountField } from './Pickers';

const isNeft = (v) => v.paymentMode === 'NEFT';

// Entry form for collections, repayments, withdrawals and deposits.
export default function TransactionForm({ kind, title, accountId }) {
  const { role, can, isAdmin } = useAuth();
  const agents = useAgents();
  const k = KINDS[kind];
  const allowed = isAdmin || (role === 'accountant' ? kind === 'deposit' : !k.permission || can(k.permission));
  if (!allowed) return role === 'agent' ? <Notice>You are not authorised to record {k.label.toLowerCase()} entries.</Notice> : null;

  const deposit = kind === 'deposit';
  const fields = [
    ...(deposit || accountId ? [] : [accountField(k.accountTypes)]),
    ...(deposit && role !== 'agent' ? [{ name: 'agentId', label: 'Agent', type: 'select', required: true, options: agentOptions(agents.data) }] : []),
    { name: 'amountPaise', label: deposit ? 'Deposit amount' : 'Amount', type: 'money', required: true },
    { name: 'date', label: deposit ? 'Deposit date' : kind === 'neftWithdrawal' ? 'Transaction date' : 'Date', type: 'date', required: true },
    ...(deposit ? [{ name: 'paymentMode', label: 'Deposit mode', type: 'select', required: true, options: [['CASH', 'Cash'], ['BANK', 'Bank']], help: 'Cash reduces physical cash in hand. Settlement is confirmed separately by verification.' }]
      : k.flow === 'in' ? [{ name: 'paymentMode', label: 'Payment mode', type: 'select', required: true, options: [['CASH', 'Cash'], ['NEFT', 'NEFT']] }] : []),
    ...(k.flow === 'in' ? [{ name: 'utr', label: 'NEFT UTR (if known)', show: isNeft }] : []),
    ...(kind === 'neftWithdrawal' ? [
      { name: 'beneficiaryName', label: 'Beneficiary name', required: true },
      { name: 'beneficiaryAccount', label: 'Beneficiary account number', required: true, pattern: '[A-Za-z0-9]{6,34}' },
      { name: 'ifsc', label: 'IFSC code', required: true, pattern: '[A-Za-z]{4}0[A-Za-z0-9]{6}', maxLength: 11 },
      { name: 'bankName', label: 'Bank name', required: true },
      { name: 'utr', label: 'NEFT reference / UTR (if known)' },
    ] : []),
    ...(deposit ? [{ name: 'bankName', label: 'Bank name' }, { name: 'reference', label: 'Deposit slip / reference number' }] : []),
    { name: 'remarks', label: 'Remarks', type: 'textarea', wide: true },
  ];
  return (
    <Card title={title || `New ${k.label}`}>
      <Form fields={fields} initial={{ date: todayIST(), paymentMode: '', accountId: accountId || '' }} success="Saved"
        confirmText={(v) => `Record ${k.label} of ${formatINR(toPaise(v.amountPaise) || 0)} dated ${v.date}?`}
        onSubmit={(p, id) => {
          if (!deposit && !p.accountId) throw new Error('Select a customer account from the search results.');
          return createTransaction(kind, p, id);
        }} />
      {(kind === 'neftWithdrawal' || k.flow === 'in') && <p className="mt-2 text-xs text-slate-500">NEFT entries stay Pending until an accountant or administrator confirms them with a UTR.</p>}
    </Card>
  );
}
