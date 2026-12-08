import { PageHeader } from '../../components/common/ui';
import TransactionForm from '../../components/forms/TransactionForm';
import TransactionList from '../../components/tables/TransactionList';
import { depositTotals } from '../../services/bankDepositService';

const columns = [
  { key: 'date', label: 'Deposit Date' }, { key: 'amountPaise', label: 'Deposit Amount', money: true }, { key: 'paymentMode', label: 'Deposit Mode' },
  { key: 'agentName', label: 'Agent Name' }, { key: 'reference', label: 'Reference Number' }, { key: 'statusText', label: 'Status' },
];
const summary = (rows) => {
  const t = depositTotals(rows);
  return [['Total verified deposits', t.cashVerified + t.bankVerified], ['Cash mode (verified)', t.cashVerified], ['Bank mode (verified)', t.bankVerified], ['Pending verification', t.pending]];
};
export default function BankDeposits() {
  return (
    <>
      <PageHeader title="Bank Deposits" subtitle="Deposits count as verified only after an accountant or administrator confirms them." />
      <TransactionForm kind="deposit" title="Bank deposit entry" />
      <TransactionList kind="deposit" title="Bank Deposit" columns={columns} summary={summary} show={['agent', 'search']}
        modes={[['CASH', 'Cash'], ['BANK', 'Bank']]} statuses={[['pending', 'Pending verification'], ['successful', 'Verified'], ['failed', 'Rejected']]} />
    </>
  );
}
