import { PageHeader } from '../../components/common/ui';
import TransactionForm from '../../components/forms/TransactionForm';
import TransactionList from '../../components/tables/TransactionList';

const columns = [
  { key: 'date', label: 'Date' }, { key: 'customerName', label: 'Customer' }, { key: 'accountNumber', label: 'Account' }, { key: 'amountPaise', label: 'Amount', money: true },
  { key: 'agentName', label: 'Agent' }, { key: 'receiptNo', label: 'Receipt' }, { key: 'remarks', label: 'Remarks' }, { key: 'statusText', label: 'Status' },
];
export default function CashWithdrawals() {
  return (
    <>
      <PageHeader title="Cash Withdrawals" subtitle="Physical cash paid to customers." />
      <TransactionForm kind="cashWithdrawal" />
      <TransactionList kind="cashWithdrawal" title="Cash Withdrawal" columns={columns} />
    </>
  );
}
