import { useState } from 'react';
import { todayIST } from '../../shared/finance.js';
import { Button, Card, PageHeader } from '../../components/common/ui';
import TransactionForm from '../../components/forms/TransactionForm';
import DataTable from '../../components/tables/DataTable';
import TransactionList from '../../components/tables/TransactionList';
import { useAuth } from '../../context/AuthContext';
import { useAsync } from '../../hooks/useData';
import { fetchAll } from '../../services/api';

const columns = [
  { key: 'date', label: 'Collection Date' }, { key: 'customerName', label: 'Customer' }, { key: 'accountNumber', label: 'Account Number' },
  { key: 'amountPaise', label: 'Amount', money: true }, { key: 'agentName', label: 'Agent' }, { key: 'paymentMode', label: 'Mode' },
  { key: 'receiptNo', label: 'Receipt' }, { key: 'remarks', label: 'Remarks' }, { key: 'statusText', label: 'Status' },
];

function PendingToday() {
  const { scope } = useAuth();
  const [version, setVersion] = useState(0);
  const result = useAsync(async () => {
    const today = todayIST();
    const mine = scope ? [['agentId', '==', scope]] : [];
    const [accounts, done] = await Promise.all([
      fetchAll('accounts', { where: [...mine, ['type', '==', 'DAILY']], order: [['accountNumber', 'asc']] }),
      fetchAll('dailyCollections', { where: [...mine, ['date', '==', today]] }),
    ]);
    const net = {};
    done.filter((t) => t.status !== 'failed').forEach((t) => (net[t.accountId] = (net[t.accountId] || 0) + t.amountPaise));
    return accounts.filter((a) => a.status === 'ACTIVE' && a.openedOn <= today && !(net[a.id] > 0));
  }, [scope, version]);
  return (
    <Card title={`Pending today (${result.data?.length ?? '…'})`} actions={<Button variant="ghost" onClick={() => setVersion(version + 1)}>Refresh</Button>}>
      <DataTable loading={result.loading} error={result.error} rows={result.data || []} pageSize={10} empty="Every active daily account has a collection today."
        columns={[{ key: 'customerName', label: 'Customer' }, { key: 'accountNumber', label: 'Account' }, { key: 'balancePaise', label: 'Balance', money: true }]} />
    </Card>
  );
}

export default function DailyCollections() {
  return (
    <>
      <PageHeader title="Daily Collections" subtitle="Customer-wise, agent-wise and date-wise collections." />
      <TransactionForm kind="daily" />
      <TransactionList kind="daily" title="Daily Collection" columns={columns} preset="today" modes={[['CASH', 'Cash'], ['NEFT', 'NEFT']]} />
      <PendingToday />
    </>
  );
}
