import { useState } from 'react';
import { useParams } from 'react-router-dom';
import { arrears, formatINR, schedule, todayIST } from '../../shared/finance.js';
import { statusLabel } from '../../shared/model.js';
import ExportButtons from '../../components/common/ExportButtons';
import { Badge, Button, Card, Details, Empty, ErrorState, Modal, PageHeader, Skeleton, StatCard, Stats } from '../../components/common/ui';
import Form from '../../components/forms/Form';
import TransactionForm from '../../components/forms/TransactionForm';
import DataTable from '../../components/tables/DataTable';
import { TransactionActions } from '../../components/tables/TransactionList';
import { useAuth } from '../../context/AuthContext';
import { useDoc, useLive } from '../../hooks/useData';
import { cancelLoan, disburseLoan } from '../../services/pigmiService';
import { ask, attempt } from '../../utils/notify';

export default function LoanDetail() {
  const { id } = useParams();
  const { isAdmin, scope } = useAuth();
  const { data: loan, loading, error } = useDoc('pigmiLoans', id);
  const payments = useLive('pigmiRepayments', loan ? { where: [...(scope ? [['agentId', '==', scope]] : []), ['accountNumber', '==', loan.accountNumber]], order: [['date', 'desc']], limit: 1000 } : null);
  const [disbursing, setDisbursing] = useState(false);
  if (loading) return <Skeleton />;
  if (error) return <ErrorState error={error} />;
  if (!loan) return <Empty message="Loan not found." />;
  const today = todayIST();
  const started = !!loan.disbursementDate;
  const plan = started ? schedule({ ...loan, startDate: loan.disbursementDate }).map((r) => ({
    ...r, id: r.number, balancePaise: r.amountPaise - r.paidPaise,
    state: r.paidPaise >= r.amountPaise ? 'Paid' : r.dueDate < today ? 'Overdue' : r.paidPaise ? 'Part paid (open)' : 'Open',
  })) : [];
  const due = started ? arrears({ ...loan, startDate: loan.disbursementDate }, today) : { count: 0, amountPaise: 0 };
  const history = payments.data.map((r) => ({ ...r, statusText: statusLabel('repayment', r) }));
  const statement = () => ({
    title: `Loan Statement ${loan.loanNo}`, subtitle: `${loan.customerName}, A/c ${loan.accountNumber}.`,
    columns: [{ key: 'date', label: 'Date' }, { key: 'receiptNo', label: 'Receipt' }, { key: 'paymentMode', label: 'Mode' }, { key: 'statusText', label: 'Status' }, { key: 'amountPaise', label: 'Amount', money: true }],
    rows: history,
    totals: [['Loan amount', formatINR(loan.principalPaise)], ['Total payable', formatINR(loan.totalPaise)], ['Paid', formatINR(loan.paidPaise)], ['Outstanding', formatINR(loan.outstandingPaise)], ['Overdue', formatINR(due.amountPaise)]],
  });
  return (
    <>
      <PageHeader title={`${loan.loanNo} · ${loan.customerName}`} subtitle={`Account ${loan.accountNumber}`}>
        <Badge>{loan.status}</Badge>
        {isAdmin && loan.status === 'APPROVED' && <>
          <Button variant="accent" onClick={() => setDisbursing(true)}>Disburse</Button>
          <Button variant="ghost" onClick={async () => { const r = await ask('Cancel loan', 'Reason'); if (r) attempt(() => cancelLoan(loan.id, r), 'Loan cancelled'); }}>Cancel loan</Button></>}
        <ExportButtons build={statement} />
      </PageHeader>
      {disbursing && (
        <Modal title={`Disburse ${formatINR(loan.principalPaise)}`} onClose={() => setDisbursing(false)}>
          <Form submitLabel="Record disbursement" success="Disbursement recorded" initial={{ date: today }} onDone={() => setDisbursing(false)}
            onSubmit={(p, rid) => disburseLoan({ ...p, id: loan.id }, rid)}
            fields={[
              { name: 'date', label: 'Disbursement date', type: 'date', required: true },
              { name: 'paymentMode', label: 'Disbursement mode', type: 'select', required: true, options: [['CASH', 'Cash'], ['NEFT', 'NEFT']] },
              { name: 'fromAgentCash', label: "Paid out of the agent's field cash", type: 'checkbox', show: (v) => v.paymentMode === 'CASH', help: 'Posts an approved negative cash adjustment for the agent. Leave unticked if paid at the branch counter.' },
              { name: 'remarks', label: 'Remarks', type: 'textarea', wide: true },
            ]} />
        </Modal>
      )}
      <Stats>
        <StatCard label="Total payable" value={formatINR(loan.totalPaise)} />
        <StatCard label="Paid" value={formatINR(loan.paidPaise)} />
        <StatCard label="Outstanding" value={formatINR(loan.outstandingPaise)} />
        <StatCard label="Overdue" value={formatINR(due.amountPaise)} hint={`${due.count} instalment(s)`} />
      </Stats>
      <Card title="Terms"><Details items={[['Loan amount', formatINR(loan.principalPaise)], ['Interest rate', `${loan.ratePct}%`], ['Calculation rule', loan.ruleName], ['Duration', `${loan.installments} ${loan.frequency.toLowerCase()} instalments`], ['Instalment', formatINR(loan.installmentPaise)], ['Disbursed on', loan.disbursementDate], ['Disbursement mode', loan.disbursementMode], ['Repayments pending confirmation', formatINR(loan.pendingPaise)]]} /></Card>
      {loan.status === 'ACTIVE' && <TransactionForm kind="repayment" accountId={loan.accountId} title="Record repayment for this loan" />}
      <Card title="Repayment history"><DataTable {...payments} rows={history} columns={[...statement().columns, { key: 'actions', label: 'Actions', render: (r) => <TransactionActions kind="repayment" row={r} /> }]} /></Card>
      <Card title="Instalment schedule"><DataTable serial={false} rows={plan} empty="The schedule starts after disbursement." columns={[{ key: 'number', label: '#' }, { key: 'dueDate', label: 'Due date' }, { key: 'amountPaise', label: 'Instalment', money: true }, { key: 'paidPaise', label: 'Paid', money: true }, { key: 'balancePaise', label: 'Balance', money: true }, { key: 'state', label: 'State', render: (r) => <Badge>{r.state}</Badge> }]} /></Card>
    </>
  );
}
