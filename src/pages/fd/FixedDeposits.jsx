import { Plus, Printer } from 'lucide-react';
import { useState } from 'react';
import { addDays, calculateFd, formatINR, toPaise, todayIST } from '../../shared/finance.js';
import ExportButtons from '../../components/common/ExportButtons';
import { Button, Card, Modal, Notice, PageHeader, StatCard, Stats } from '../../components/common/ui';
import Form, { Control } from '../../components/forms/Form';
import { customerField } from '../../components/forms/Pickers';
import DataTable from '../../components/tables/DataTable';
import TransactionList from '../../components/tables/TransactionList';
import { useAuth } from '../../context/AuthContext';
import { useLive, useRules } from '../../hooks/useData';
import { createFd, matureFd } from '../../services/fdService';
import { exportPdf } from '../../utils/exporters';
import { attempt, confirm } from '../../utils/notify';

function FdForm({ onDone }) {
  const rules = useRules('FD');
  const active = rules.data.filter((r) => r.active);
  if (!rules.loading && !active.length) return <Notice>No approved FD rule exists. An administrator must first add one under Calculation Rules.</Notice>;
  const preview = (v) => {
    const rule = active.find((r) => r.id === v.ruleId);
    if (!rule || !v.principalPaise || !v.tenure || !v.tenureUnit || !v.ratePct) return null;
    try {
      const r = calculateFd({ principalPaise: toPaise(v.principalPaise), ratePct: Number(v.ratePct), depositDate: v.openedOn, tenure: Number(v.tenure), tenureUnit: v.tenureUnit, rule, manualMaturityPaise: toPaise(v.manualMaturityPaise || '') });
      return <p className="rounded-lg bg-canvas p-3 text-sm">Maturity <b>{r.maturityDate}</b> · Maturity amount <b>{formatINR(r.maturityPaise)}</b></p>;
    } catch (e) { return <p className="text-sm text-red-700">{e.message}</p>; }
  };
  return (
    <Form submitLabel="Create FD" success="FD created" onDone={onDone} initial={{ openedOn: todayIST() }} onSubmit={createFd}
      fields={[
        customerField(), { name: 'accountNumber', label: 'FD account number', required: true },
        { name: 'ruleId', label: 'Approved interest rule', type: 'select', required: true, options: active.map((r) => [r.id, r.name]) },
        { name: 'principalPaise', label: 'Principal amount', type: 'money', required: true },
        { name: 'ratePct', label: 'Interest rate (% per year)', type: 'number', required: true },
        { name: 'openedOn', label: 'Deposit date', type: 'date', required: true },
        { name: 'tenure', label: 'Tenure', type: 'number', required: true },
        { name: 'tenureUnit', label: 'Tenure unit', type: 'select', required: true, options: [['DAYS', 'Days'], ['MONTHS', 'Months']] },
        { name: 'paymentMode', label: 'Payment mode', type: 'select', required: true, options: [['CASH', 'Cash'], ['NEFT', 'NEFT']] },
        { name: 'manualMaturityPaise', label: 'Maturity amount (approved)', type: 'money', required: true, show: (v) => active.find((r) => r.id === v.ruleId)?.method === 'MANUAL' },
      ]}>{preview}</Form>
  );
}

const statement = (f) => ({
  title: `FD Statement ${f.accountNumber}`, subtitle: f.customerName,
  columns: [{ key: 'k', label: 'Particular' }, { key: 'v', label: 'Details' }],
  rows: [['Deposit date', f.date], ['Principal', formatINR(f.principalPaise)], ['Interest rate', `${f.ratePct}%`], ['Rule', f.ruleName], ['Tenure', `${f.tenure} ${f.tenureUnit.toLowerCase()}`], ['Maturity date', f.maturityDate], ['Maturity amount', formatINR(f.maturityPaise)], ['Payment mode', f.paymentMode], ['Status', f.status]].map(([k, v]) => ({ id: k, k, v })),
});

export default function FixedDeposits() {
  const { can, isStaff, isAdmin, scope } = useAuth();
  const [adding, setAdding] = useState(false);
  const [view, setView] = useState('');
  const [search, setSearch] = useState('');
  const fds = useLive('fdAccounts', { where: scope ? [['agentId', '==', scope]] : [], order: [['date', 'desc']], limit: 1000 });
  const today = todayIST();
  const soon = addDays(today, 30);
  const rows = fds.data.filter((f) => `${f.customerName} ${f.accountNumber}`.toLowerCase().includes(search.toLowerCase()))
    .filter((f) => !view || (view === 'due' ? f.status === 'ACTIVE' && f.maturityDate <= soon : f.status === view));
  const live = fds.data.filter((f) => f.status === 'ACTIVE');
  const columns = [
    { key: 'accountNumber', label: 'FD account' }, { key: 'customerName', label: 'Customer' }, { key: 'principalPaise', label: 'Principal', money: true }, { key: 'ratePct', label: 'Rate %' },
    { key: 'date', label: 'Deposit date' }, { key: 'maturityDate', label: 'Maturity date' }, { key: 'maturityPaise', label: 'Maturity amount', money: true }, { key: 'paymentMode', label: 'Mode' }, { key: 'status', label: 'Status' },
  ];
  return (
    <>
      <PageHeader title="Fixed Deposits" subtitle="Maturity follows the approved rule chosen at creation.">
        {(isAdmin || can('fd')) && <Button variant="accent" onClick={() => setAdding(true)}><Plus className="h-4 w-4" />New FD</Button>}
        <ExportButtons disabled={!rows.length} build={() => ({ title: 'Fixed Deposit Register', columns, rows })} />
      </PageHeader>
      {adding && <Modal title="Create Fixed Deposit" onClose={() => setAdding(false)}><FdForm onDone={() => setAdding(false)} /></Modal>}
      <Stats>
        <StatCard label="Active FDs" value={live.length} loading={fds.loading} />
        <StatCard label="Active principal" value={formatINR(live.reduce((s, f) => s + f.principalPaise, 0))} loading={fds.loading} />
        <StatCard label="Due within 30 days" value={live.filter((f) => f.maturityDate <= soon).length} loading={fds.loading} />
      </Stats>
      <Card title="FD records">
        {fds.data.length >= 1000 && <Notice>Only the latest 1000 FDs are loaded. Use Reports for complete totals.</Notice>}
        <div className="mb-3 grid gap-2 sm:grid-cols-3">
          <Control field={{ name: 'fdSearch', placeholder: 'Search customer or account number' }} value={search} onChange={setSearch} />
          <Control field={{ name: 'fdView', type: 'select', placeholder: 'All', options: [['due', 'Maturity due (30 days)'], ['ACTIVE', 'Active'], ['PENDING', 'Pending NEFT'], ['MATURED', 'Matured'], ['CANCELLED', 'Cancelled']] }} value={view} onChange={setView} />
        </div>
        <DataTable {...fds} rows={rows} columns={[...columns, { key: 'actions', label: 'Actions', render: (f) => (
          <div className="flex justify-end gap-1">
            <Button variant="link" aria-label="Statement" onClick={() => attempt(() => exportPdf(statement(f)), 'Statement created')}><Printer className="h-4 w-4" /></Button>
            {isStaff && f.status === 'ACTIVE' && f.maturityDate <= today && <Button variant="link" onClick={async () => (await confirm('Post maturity?', `Credit interest of ${formatINR(f.maturityPaise - f.principalPaise)}.`)) && attempt(() => matureFd(f.id), 'Maturity posted')}>Post maturity</Button>}
          </div>) }]} />
      </Card>
      <TransactionList kind="fd" title="FD Deposit" modes={[['CASH', 'Cash'], ['NEFT', 'NEFT']]} columns={[
        { key: 'date', label: 'Date' }, { key: 'customerName', label: 'Customer' }, { key: 'accountNumber', label: 'FD account' }, { key: 'amountPaise', label: 'Amount', money: true },
        { key: 'paymentMode', label: 'Mode' }, { key: 'receiptNo', label: 'Receipt' }, { key: 'statusText', label: 'Status' }]} />
      <p className="text-xs text-slate-500">After maturity is posted, pay the customer from Cash or NEFT Withdrawals against the FD account.</p>
    </>
  );
}
