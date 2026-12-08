import { PageHeader } from '../../components/common/ui';
import TransactionForm from '../../components/forms/TransactionForm';
import TransactionList from '../../components/tables/TransactionList';

const columns = [
  { key: 'customerName', label: 'Customer Name' }, { key: 'accountNumber', label: 'Account Number' }, { key: 'amountPaise', label: 'Amount', money: true },
  { key: 'date', label: 'Collection Date' }, { key: 'agentName', label: 'Agent Name' }, { key: 'paymentMode', label: 'Payment Mode' },
  { key: 'receiptNo', label: 'Receipt Number' }, { key: 'statusText', label: 'Status' },
];

export default function RdCollections() {
  return (
    <>
      <PageHeader title="RD Collections" subtitle="Recurring deposit instalments. Open RD accounts from the customer profile." />
      <TransactionForm kind="rd" />
      <TransactionList kind="rd" title="RD Collection" columns={columns} modes={[['CASH', 'Cash'], ['NEFT', 'NEFT']]} />
    </>
  );
}
