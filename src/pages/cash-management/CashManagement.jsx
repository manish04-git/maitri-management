import { useState } from 'react';
import { formatINR, todayIST } from '../../shared/finance.js';
import ExportButtons from '../../components/common/ExportButtons';
import { Badge, Button, Card, Details, Modal, Notice, PageHeader, StatCard, Stats } from '../../components/common/ui';
import Form from '../../components/forms/Form';
import DataTable from '../../components/tables/DataTable';
import Filters, { useFilters } from '../../components/tables/Filters';
import { useAuth } from '../../context/AuthContext';
import { agentOptions, useAgents, useLive } from '../../hooks/useData';
import { addAdjustment, openDay, returnDay, submitDay, verifyDay } from '../../services/cashService';
import { transactionSpec } from '../../services/collectionService';
import { REPORTS } from '../../services/reportService';
import { ask, attempt, confirm } from '../../utils/notify';

export default function CashManagement() {
  const { isStaff, scope } = useAuth();
  const agents = useAgents();
  const [filters, set] = useFilters('month');
  const [modal, setModal] = useState(null);
  const spec = filters.from && filters.to ? { ...transactionSpec({ from: filters.from, to: filters.to, agentId: filters.agentId }, scope), limit: 1000 } : null;
  const closings = useLive('cashClosings', spec);
  const adjustments = useLive('cashAdjustments', spec);
  // NEFT is reconciled on its own and never enters the physical cash formula
  const stats = useLive('dailyStats', filters.from && filters.to ? { where: [...(scope || filters.agentId ? [['agentId', '==', scope || filters.agentId]] : []), ['date', '>=', filters.from], ['date', '<=', filters.to]], order: [['date', 'asc']], limit: 1000 } : null);
  const neftOut = useLive('neftWithdrawals', spec);
  const neftIn = [useLive('dailyCollections', spec), useLive('rdCollections', spec), useLive('pigmiRepayments', spec), useLive('fdTransactions', spec)];
  const neftSum = (rows, statuses) => rows.filter((r) => r.paymentMode === 'NEFT' && statuses.includes(r.status)).reduce((s, r) => s + r.amountPaise, 0);
  const inRows = neftIn.flatMap((q) => q.data);
  const rows = closings.data;
  const mismatched = rows.filter((r) => r.mismatchPaise);
  const agentField = scope ? [] : [{ name: 'agentId', label: 'Agent', type: 'select', required: true, options: agentOptions(agents.data) }];

  const actions = (c) => (
    <div className="flex justify-end gap-1">
      <Button variant="link" onClick={() => setModal({ type: 'view', c })}>View</Button>
      {c.status === 'OPEN' && <Button variant="link" onClick={() => setModal({ type: 'submit', c })}>Submit</Button>}
      {isStaff && c.status === 'SUBMITTED' && <>
        <Button variant="link" onClick={async () => (await confirm('Verify closing?', `${c.agentName} ${c.date}: ${formatINR(c.closingPaise)}`)) && attempt(() => verifyDay(c.id), 'Closing verified')}>Verify</Button>
        <Button variant="link" onClick={() => setModal({ type: 'adjust', c })}>Adjust</Button>
        <Button variant="link" onClick={async () => { const r = await ask('Return closing to agent', 'Reason'); if (r) attempt(() => returnDay(c.id, r), 'Returned'); }}>Return</Button></>}
    </div>
  );

  return (
    <>
      <PageHeader title="Cash Management & Daily Closing" subtitle="Closing = Opening + Cash collection − Cash withdrawals − Cash deposited + Adjustments">
        <Button variant="accent" onClick={() => setModal({ type: 'open' })}>Open day</Button>
        {isStaff && <Button variant="ghost" onClick={() => setModal({ type: 'adjust' })}>Cash adjustment</Button>}
      </PageHeader>

      {modal?.type === 'open' && <Modal title="Open cash day" onClose={() => setModal(null)}>
        <p className="mb-3 text-sm text-slate-600">Opening cash carries forward from the last verified closing. The first closing for an agent must be opened by the accountant or administrator.</p>
        <Form submitLabel="Open day" success="Day opened" initial={{ date: todayIST() }} onDone={() => setModal(null)} onSubmit={(p, id) => openDay(p, id)}
          fields={[...agentField, { name: 'date', label: 'Date', type: 'date', required: true }, ...(isStaff ? [{ name: 'openingPaise', label: 'Opening cash (first closing only)', type: 'money' }] : [])]} />
      </Modal>}
      {modal?.type === 'submit' && <Modal title={`Submit closing ${modal.c.date}`} onClose={() => setModal(null)}>
        <p className="mb-3 text-sm">Expected cash: <b>{formatINR(modal.c.closingPaise)}</b></p>
        <Form submitLabel="Submit closing" success="Closing submitted" onDone={() => setModal(null)} confirmText={() => 'After submission no more cash entries can be recorded for this day.'}
          onSubmit={(p, id) => submitDay({ ...p, id: modal.c.id }, id)}
          fields={[{ name: 'countedPaise', label: 'Physically counted cash', type: 'money', required: true }, { name: 'remarks', label: 'Remarks', type: 'textarea', wide: true }]} />
      </Modal>}
      {modal?.type === 'adjust' && <Modal title="Approved cash adjustment" onClose={() => setModal(null)}>
        <Form submitLabel="Approve adjustment" success="Adjustment posted" onDone={() => setModal(null)}
          initial={{ agentId: modal.c?.agentId || '', date: modal.c?.date || todayIST(), amountPaise: '' }} onSubmit={(p, id) => addAdjustment(p, id)}
          fields={[...agentField, { name: 'date', label: 'Date', type: 'date', required: true },
            { name: 'amountPaise', label: 'Amount (negative reduces cash)', type: 'money', signed: true, required: true }, { name: 'reason', label: 'Reason / approval', required: true, wide: true }]} />
      </Modal>}
      {modal?.type === 'view' && <Modal title={`${modal.c.agentName} · ${modal.c.date}`} onClose={() => setModal(null)}>
        <Details items={[['Status', modal.c.status], ['Opening cash', formatINR(modal.c.openingPaise)], ['Cash collection', formatINR(modal.c.cashInPaise)], ['Cash withdrawals paid', formatINR(modal.c.cashOutPaise)], ['Cash deposited', formatINR(modal.c.depositedPaise)], ['Adjustments', formatINR(modal.c.adjustmentPaise)], ['Closing cash', formatINR(modal.c.closingPaise)], ['Counted cash', modal.c.countedPaise == null ? '' : formatINR(modal.c.countedPaise)], ['Mismatch', modal.c.mismatchPaise == null ? '' : formatINR(modal.c.mismatchPaise)], ['Verified by', modal.c.verifiedByName], ['Remarks', modal.c.remarks]]} />
      </Modal>}

      {mismatched.map((m) => <Notice key={m.id}>Cash mismatch: {m.agentName} on {m.date} — counted differs by <b>{formatINR(m.mismatchPaise)}</b>.</Notice>)}
      <Card title="Daily closings" actions={<ExportButtons disabled={!rows.length || rows.length >= 1000} build={() => ({ title: REPORTS.closing.title, subtitle: `${filters.from} to ${filters.to}.`, columns: REPORTS.closing.columns, rows })} />}>
        <Filters filters={filters} set={set} show={['agent']} />
        <DataTable {...closings} rows={rows} columns={[...REPORTS.closing.columns.map((c) => (c.key === 'status' ? { ...c, render: (r) => <Badge>{r.status}</Badge> } : c)), { key: 'actions', label: 'Actions', render: actions }]} />
      </Card>
      <Card title="NEFT reconciliation (not part of physical cash)">
        <Stats>
          <StatCard label="NEFT received" value={formatINR(neftSum(inRows, ['successful']))} />
          <StatCard label="NEFT receipts pending" value={formatINR(neftSum(inRows, ['pending', 'processing']))} />
          <StatCard label="NEFT paid out" value={formatINR(neftSum(neftOut.data, ['successful']))} />
          <StatCard label="NEFT payouts pending" value={formatINR(neftSum(neftOut.data, ['pending', 'processing']))} />
        </Stats>
        {[...neftIn, neftOut].some((q) => q.data.length >= 1000) && <Notice>Period too large for complete NEFT totals; narrow the dates.</Notice>}
        {stats.error && <Notice>{stats.error.message}</Notice>}
        <p className="mt-2 text-xs text-slate-500">{stats.data.filter((s) => s.hasCash).length} agent-day(s) had physical cash movement in this period.</p>
      </Card>
      <Card title="Approved cash adjustments">
        <DataTable {...adjustments} rows={adjustments.data} columns={[{ key: 'date', label: 'Date' }, { key: 'agent', label: 'Agent', render: (r) => agents.data.find((a) => a.id === r.agentId)?.name || r.agentId }, { key: 'amountPaise', label: 'Amount', money: true }, { key: 'reason', label: 'Reason' }, { key: 'approvedByName', label: 'Approved by' }]} />
      </Card>
    </>
  );
}
