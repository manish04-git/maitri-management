import { Plus } from 'lucide-react';
import { useState } from 'react';
import { Link } from 'react-router-dom';
import { arrears, calculateLoan, formatINR, toPaise, todayIST } from '../../shared/finance.js';
import { Button, Card, Modal, Notice, PageHeader, StatCard, Stats } from '../../components/common/ui';
import Form, { Control } from '../../components/forms/Form';
import { customerField } from '../../components/forms/Pickers';
import TransactionForm from '../../components/forms/TransactionForm';
import DataTable from '../../components/tables/DataTable';
import TransactionList from '../../components/tables/TransactionList';
import { useAuth } from '../../context/AuthContext';
import { useLive, useRules } from '../../hooks/useData';
import { createLoan } from '../../services/pigmiService';

function LoanForm({ onDone }) {
  const rules = useRules('LOAN');
  const active = rules.data.filter((r) => r.active);
  const manual = (v) => active.find((r) => r.id === v.ruleId)?.method === 'MANUAL';
  if (!rules.loading && !active.length) return <Notice>No approved loan rule exists. An administrator must first add one under <Link className="underline" to="/rules">Calculation Rules</Link>.</Notice>;
  const preview = (v) => {
    const rule = active.find((r) => r.id === v.ruleId);
    if (!rule || !v.principalPaise || !v.installments || !v.frequency || v.ratePct === undefined || v.ratePct === '') return null;
    try {
      const t = calculateLoan({ principalPaise: toPaise(v.principalPaise), ratePct: Number(v.ratePct), installments: Number(v.installments), frequency: v.frequency, rule, manualTotalPaise: toPaise(v.manualTotalPaise || '') });
      return <p className="rounded-lg bg-canvas p-3 text-sm">Total payable <b>{formatINR(t.totalPaise)}</b> · Interest {formatINR(t.interestPaise)} · Instalment <b>{formatINR(t.installmentPaise)}</b> (last instalment absorbs rounding)</p>;
    } catch (e) { return <p className="text-sm text-red-700">{e.message}</p>; }
  };
  return (
    <Form submitLabel="Create loan" success="Loan created" onDone={onDone} initial={{ openedOn: todayIST() }} onSubmit={createLoan}
      fields={[
        customerField(),
        { name: 'accountNumber', label: 'Loan account number', required: true },
        { name: 'openedOn', label: 'Sanction date', type: 'date', required: true },
        { name: 'ruleId', label: 'Approved calculation rule (interest type)', type: 'select', required: true, options: active.map((r) => [r.id, r.name]) },
        { name: 'principalPaise', label: 'Loan amount', type: 'money', required: true },
        { name: 'ratePct', label: 'Interest rate (% per year)', type: 'number', required: true, help: 'Recorded for reference only under Fixed charge / Manual rules.' },
        { name: 'frequency', label: 'Instalment frequency', type: 'select', required: true, options: [['DAILY', 'Daily'], ['WEEKLY', 'Weekly'], ['MONTHLY', 'Monthly']] },
        { name: 'installments', label: 'Duration (number of instalments)', type: 'number', required: true },
        { name: 'manualTotalPaise', label: 'Total payable (approved)', type: 'money', required: true, show: manual },
      ]}>{preview}</Form>
  );
}

export default function PigmiLoans() {
  const { isAdmin, scope } = useAuth();
  const [adding, setAdding] = useState(false);
  const [status, setStatus] = useState('ACTIVE');
  const [search, setSearch] = useState('');
  const loans = useLive('pigmiLoans', { where: [...(scope ? [['agentId', '==', scope]] : []), ...(status ? [['status', '==', status]] : [])], limit: 1000 });
  const today = todayIST();
  const rows = loans.data
    .filter((l) => `${l.customerName} ${l.accountNumber} ${l.loanNo}`.toLowerCase().includes(search.toLowerCase()))
    .map((l) => ({ ...l, overdue: l.status === 'ACTIVE' ? arrears({ ...l, startDate: l.disbursementDate }, today).amountPaise : 0 }))
    .sort((a, b) => b.date.localeCompare(a.date));
  const sum = (k) => rows.reduce((s, r) => s + (r[k] || 0), 0);
  return (
    <>
      <PageHeader title="Pigmi Loans" subtitle="Pigmi is a small loan product, repaid by instalments.">
        {isAdmin && <Button variant="accent" onClick={() => setAdding(true)}><Plus className="h-4 w-4" />New loan</Button>}
      </PageHeader>
      {adding && <Modal title="Create Pigmi loan" onClose={() => setAdding(false)}><LoanForm onDone={() => setAdding(false)} /></Modal>}
      <Stats>
        <StatCard label="Loans shown" value={rows.length} loading={loans.loading} />
        <StatCard label="Principal" value={formatINR(sum('principalPaise'))} loading={loans.loading} />
        <StatCard label="Outstanding" value={formatINR(sum('outstandingPaise'))} loading={loans.loading} />
        <StatCard label="Overdue" value={formatINR(sum('overdue'))} loading={loans.loading} />
      </Stats>
      <Card title="Loans">
        {loans.data.length >= 1000 && <Notice>Only 1000 loans are loaded. Use Reports for complete totals.</Notice>}
        <div className="mb-3 grid gap-2 sm:grid-cols-3">
          <Control field={{ name: 'loanStatus', type: 'select', placeholder: 'All statuses', options: [['APPROVED', 'Awaiting disbursement'], ['DISBURSING', 'NEFT disbursement pending'], ['ACTIVE', 'Active'], ['CLOSED', 'Completed'], ['CANCELLED', 'Cancelled']] }} value={status} onChange={setStatus} />
          <Control field={{ name: 'loanSearch', placeholder: 'Search name, account or loan number' }} value={search} onChange={setSearch} />
        </div>
        <DataTable {...loans} rows={rows} columns={[
          { key: 'loanNo', label: 'Loan', render: (r) => <Link className="font-medium text-orange underline" to={`/pigmi/${r.id}`}>{r.loanNo}</Link> },
          { key: 'customerName', label: 'Customer' }, { key: 'accountNumber', label: 'Account' }, { key: 'principalPaise', label: 'Loan amount', money: true },
          { key: 'totalPaise', label: 'Payable', money: true }, { key: 'paidPaise', label: 'Paid', money: true }, { key: 'outstandingPaise', label: 'Outstanding', money: true },
          { key: 'overdue', label: 'Overdue', money: true }, { key: 'status', label: 'Status' },
        ]} />
      </Card>
      <TransactionForm kind="repayment" title="Record repayment" />
      <TransactionList kind="repayment" title="Pigmi Repayment" modes={[['CASH', 'Cash'], ['NEFT', 'NEFT']]} columns={[
        { key: 'date', label: 'Collection Date' }, { key: 'customerName', label: 'Customer' }, { key: 'accountNumber', label: 'Account' }, { key: 'amountPaise', label: 'Amount', money: true },
        { key: 'agentName', label: 'Agent' }, { key: 'paymentMode', label: 'Mode' }, { key: 'receiptNo', label: 'Receipt' }, { key: 'statusText', label: 'Status' }]} />
      <TransactionList kind="disbursement" title="Loan Disbursement" columns={[
        { key: 'date', label: 'Date' }, { key: 'customerName', label: 'Customer' }, { key: 'accountNumber', label: 'Account' }, { key: 'amountPaise', label: 'Amount', money: true },
        { key: 'paymentMode', label: 'Mode' }, { key: 'utr', label: 'UTR' }, { key: 'statusText', label: 'Status' }]} />
    </>
  );
}
