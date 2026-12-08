import { STATUS_LABEL } from '../../shared/model.js';
import { PageHeader } from '../../components/common/ui';
import TransactionForm from '../../components/forms/TransactionForm';
import TransactionList from '../../components/tables/TransactionList';

const columns = [
  { key: 'date', label: 'Date' }, { key: 'customerName', label: 'Customer' }, { key: 'accountNumber', label: 'Account' }, { key: 'amountPaise', label: 'Amount', money: true },
  { key: 'beneficiaryName', label: 'Beneficiary' }, { key: 'beneficiaryAccount', label: 'Beneficiary A/c' }, { key: 'ifsc', label: 'IFSC' },
  { key: 'utr', label: 'UTR' }, { key: 'agentName', label: 'Agent' }, { key: 'statusText', label: 'Status' },
];
export default function NeftWithdrawals() {
  return (
    <>
      <PageHeader title="NEFT Withdrawals" subtitle="Funds are held while Pending or Processing and debited only on confirmed success." />
      <TransactionForm kind="neftWithdrawal" />
      <TransactionList kind="neftWithdrawal" title="NEFT Withdrawal" columns={columns} show={['agent', 'search', 'customer', 'utr']} statuses={Object.entries(STATUS_LABEL)} />
    </>
  );
}
