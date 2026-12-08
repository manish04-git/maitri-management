import { useState } from 'react';
import { useParams } from 'react-router-dom';
import { formatINR, todayIST } from '../../shared/finance.js';
import ExportButtons from '../../components/common/ExportButtons';
import { Button, Card, Details, Empty, ErrorState, Modal, PageHeader, Skeleton, StatCard, Stats } from '../../components/common/ui';
import Form, { Control } from '../../components/forms/Form';
import DataTable from '../../components/tables/DataTable';
import { useAuth } from '../../context/AuthContext';
import { useAsync, useDoc, useLive } from '../../hooks/useData';
import { createAccount, setAccountStatus } from '../../services/customerService';
import { REPORTS, TXN_COLUMNS } from '../../services/reportService';
import { attempt, confirm } from '../../utils/notify';
import { CustomerForm } from './Customers';

function AccountForm({ customerId, onDone }) {
  const rd = (v) => v.type === 'RD';
  return (
    <Form initial={{ openedOn: todayIST() }} onDone={onDone} success="Account opened" onSubmit={(p, id) => createAccount({ ...p, customerId }, id)}
      fields={[
        { name: 'type', label: 'Account type', type: 'select', required: true, options: [['DAILY', 'Daily collection'], ['SAVINGS', 'Savings'], ['RD', 'Recurring deposit']], help: 'Pigmi loan and FD accounts are created from their own screens.' },
        { name: 'accountNumber', label: 'Account number', required: true }, { name: 'openedOn', label: 'Opening date', type: 'date', required: true },
        { name: 'installmentPaise', label: 'RD instalment amount', type: 'money', required: true, show: rd },
        { name: 'installments', label: 'Number of instalments', type: 'number', required: true, show: rd },
        { name: 'frequency', label: 'Frequency', type: 'select', required: true, show: rd, options: [['DAILY', 'Daily'], ['WEEKLY', 'Weekly'], ['MONTHLY', 'Monthly']] },
      ]} />
  );
}

export default function CustomerProfile() {
  const { id } = useParams();
  const { isAdmin, scope } = useAuth();
  const customer = useDoc('customers', id);
  const agent = useDoc('agents', customer.data?.agentId);
  const accounts = useLive('accounts', { where: [...(scope ? [['agentId', '==', scope]] : []), ['customerId', '==', id]], limit: 200 });
  const [modal, setModal] = useState('');
  const [type, setType] = useState('');
  const [period, setPeriod] = useState({ from: '2000-01-01', to: todayIST() });
  const [version, setVersion] = useState(0);
  const history = useAsync(() => REPORTS.customer.run({ ...period, customerId: id, type }, scope), [id, scope, type, period.from, period.to, version]);
  if (customer.loading) return <Skeleton />;
  if (customer.error) return <ErrorState error={customer.error} />;
  const c = customer.data;
  if (!c) return <Empty message="Customer not found." />;
  return (
    <>
      <PageHeader title={c.name} subtitle={`Customer code ${c.code}`}>
        {isAdmin && <><Button variant="ghost" onClick={() => setModal('edit')}>Edit profile</Button><Button variant="accent" onClick={() => setModal('account')}>Open account</Button></>}
      </PageHeader>
      {modal === 'edit' && <Modal title="Edit customer" onClose={() => setModal('')}><CustomerForm customer={c} onDone={() => setModal('')} /></Modal>}
      {modal === 'account' && <Modal title="Open account" onClose={() => setModal('')}><AccountForm customerId={id} onDone={() => setModal('')} /></Modal>}
      <Card title="Profile"><Details items={[['Customer ID', c.id], ['Mobile', c.mobile], ['Alternate mobile', c.altMobile], ['Address', c.address], ['City', c.city], ['State', c.state], ['Pincode', c.pincode], ['Assigned agent', agent.data?.name], ['Joining date', c.joiningDate], ['Status', c.status]]} /></Card>
      <Card title="Accounts">
        <DataTable {...accounts} rows={accounts.data} empty="No accounts yet." columns={[
          { key: 'accountNumber', label: 'Account' }, { key: 'type', label: 'Type' }, { key: 'openedOn', label: 'Opened' }, { key: 'balancePaise', label: 'Balance', money: true }, { key: 'holdPaise', label: 'On hold', money: true }, { key: 'status', label: 'Status' },
          ...(isAdmin ? [{ key: 'a', label: 'Actions', render: (a) => !a.loanId && !a.fdId && <Button variant="link" onClick={async () => { const next = a.status === 'ACTIVE' ? 'CLOSED' : 'ACTIVE'; if (await confirm(`Mark account ${next}?`, a.accountNumber)) attempt(() => setAccountStatus(a.id, next), 'Updated'); }}>{a.status === 'ACTIVE' ? 'Close' : 'Reopen'}</Button> }] : []),
        ]} />
      </Card>
      <Card title="Transaction history" actions={<><Button variant="ghost" onClick={() => setVersion(version + 1)}>Refresh</Button><ExportButtons disabled={!history.data?.rows.length} build={() => ({ title: `Transaction History ${c.code}`, subtitle: c.name, columns: TXN_COLUMNS, ...history.data })} /></>}>
        <div className="mb-3 grid gap-2 sm:grid-cols-3">
          <Control field={{ name: 'type', type: 'select', placeholder: 'All collections and withdrawals', options: [['daily', 'Daily collections'], ['rd', 'RD'], ['fd', 'FD'], ['repayment', 'Pigmi repayments'], ['cashWithdrawal', 'Cash withdrawals'], ['neftWithdrawal', 'NEFT withdrawals'], ['disbursement', 'Loan disbursements']] }} value={type} onChange={setType} />
          <Control field={{ name: 'from', type: 'date' }} value={period.from} onChange={(from) => setPeriod({ ...period, from })} />
          <Control field={{ name: 'to', type: 'date' }} value={period.to} onChange={(to) => setPeriod({ ...period, to })} />
        </div>
        {history.data && <div className="mb-3"><Stats>{history.data.totals.map(([l, v]) => <StatCard key={l} label={l} value={v} />)}</Stats></div>}
        <DataTable loading={history.loading} error={history.error} rows={history.data?.rows || []} columns={TXN_COLUMNS.filter((x) => x.key !== 'customerName')} />
      </Card>
      <p className="text-xs text-slate-500">Balances: {formatINR(accounts.data.reduce((s, a) => s + (a.balancePaise || 0), 0))} across all accounts.</p>
    </>
  );
}
