import { Eye, Printer } from 'lucide-react';
import { useState } from 'react';
import { formatINR, rupees } from '../../shared/finance.js';
import { KINDS, statusLabel } from '../../shared/model.js';
import { useAuth } from '../../context/AuthContext';
import { useLive } from '../../hooks/useData';
import { collectionName, editTransaction, matches, reverseTransaction, setTransactionStatus, total, transactionSpec } from '../../services/collectionService';
import { decorate, TXN_COLUMNS } from '../../services/reportService';
import { receiptPdf } from '../../utils/exporters';
import { ask, attempt, confirm } from '../../utils/notify';
import ExportButtons from '../common/ExportButtons';
import { Button, Card, Details, Modal, Notice, StatCard, Stats } from '../common/ui';
import Form from '../forms/Form';
import DataTable from './DataTable';
import Filters, { useFilters } from './Filters';

const LIMIT = 1000;
const when = (t) => (t?.toDate ? t.toDate().toLocaleString('en-IN') : t ? new Date(t).toLocaleString('en-IN') : '');

function History({ id }) {
  const log = useLive('auditLogs', { where: [['docId', '==', id]], order: [['at', 'desc']], limit: 50 });
  return <div className="mt-4"><h3 className="mb-2 text-sm font-semibold">Audit history</h3>
    <DataTable serial={false} {...log} rows={log.data} columns={[{ key: 'at', label: 'When', render: (r) => when(r.at) }, { key: 'action', label: 'Action' }, { key: 'byName', label: 'By' }, { key: 'reason', label: 'Reason' }]} /></div>;
}

export function TransactionActions({ kind, row }) {
  const { isStaff, isAdmin, user } = useAuth();
  const [mode, setMode] = useState('');
  const open = ['pending', 'processing'].includes(row.status);
  const live = !row.reversed && !row.reversalOf && row.status !== 'failed';
  const canEdit = live && (isStaff || row.createdBy === user.uid);

  const succeed = async () => {
    let utr = row.utr;
    if (row.paymentMode === 'NEFT') {
      utr = row.utr || (await ask('Confirm bank success', 'NEFT UTR number'));
      if (!utr) return;
    }
    if (await confirm('Mark as completed?', `${formatINR(row.amountPaise)} · ${row.receiptNo}. Confirm only after checking the bank record.`))
      attempt(() => setTransactionStatus(kind, { id: row.id, status: 'successful', utr }), 'Verified');
  };
  const failIt = async () => {
    const reason = await ask('Mark as failed / rejected', 'Reason');
    if (reason) attempt(() => setTransactionStatus(kind, { id: row.id, status: 'failed', reason }), 'Marked failed');
  };
  const reverse = async () => {
    const reason = await ask('Reverse this transaction', 'Reason');
    if (reason) attempt(() => reverseTransaction(kind, row.id, reason), 'Reversal entry posted');
  };

  return (
    <div className="flex flex-wrap justify-end gap-1">
      <Button variant="link" onClick={() => setMode('view')} aria-label="View"><Eye className="h-4 w-4" /></Button>
      <Button variant="link" onClick={() => attempt(() => receiptPdf(KINDS[kind].label, row, statusLabel(kind, row)), 'Receipt created')} aria-label="Receipt"><Printer className="h-4 w-4" /></Button>
      {canEdit && <Button variant="link" onClick={() => setMode('edit')}>Edit</Button>}
      {isStaff && row.status === 'pending' && kind === 'neftWithdrawal' && <Button variant="link" onClick={() => attempt(() => setTransactionStatus(kind, { id: row.id, status: 'processing' }), 'Processing')}>Process</Button>}
      {isStaff && open && <><Button variant="link" onClick={succeed}>{kind === 'deposit' ? 'Verify' : 'Success'}</Button><Button variant="link" onClick={failIt}>{kind === 'deposit' ? 'Reject' : 'Fail'}</Button></>}
      {(isStaff || isAdmin) && live && row.status === 'successful' && <Button variant="link" onClick={reverse}>Reverse</Button>}
      {mode === 'view' && (
        <Modal title={`${KINDS[kind].label} · ${row.receiptNo}`} onClose={() => setMode('')}>
          <div className="text-left">
            <Details items={[['Customer', row.customerName], ['Account', row.accountNumber], ['Amount', formatINR(row.amountPaise)], ['Date', row.date], ['Mode', row.paymentMode], ['Status', statusLabel(kind, row)], ['Agent', row.agentName], ['Recorded by', row.createdByName], ['Created at', when(row.createdAt)], ['UTR / Reference', row.utr || row.reference], ['Bank', row.bankName], ['Beneficiary', row.beneficiaryName], ['Beneficiary account', row.beneficiaryAccount], ['IFSC', row.ifsc], ['Remarks', row.remarks], ['Status note', row.statusReason], ['Transaction ID', row.id]]} />
            {isStaff && <History id={row.id} />}
          </div>
        </Modal>
      )}
      {mode === 'edit' && (
        <Modal title={`Edit ${row.receiptNo}`} onClose={() => setMode('')}>
          <div className="text-left">
            <p className="mb-3 text-sm text-slate-600">Staff can change amount or date: the entry is voided and replaced, and both stay in the history.</p>
            <Form submitLabel="Save change" onDone={() => setMode('')} success="Updated"
              initial={{ amountPaise: rupees(row.amountPaise), date: row.date, remarks: row.remarks || '', reference: row.reference || '', bankName: row.bankName || '', reason: '' }}
              onSubmit={(p, id) => {
                // only send amount / date when those inputs are actually offered
                const { amountPaise, date, ...rest } = p;
                const financial = typeof amountPaise === 'number' ? { amountPaise, date } : {};
                return editTransaction(kind, { ...rest, ...financial, id: row.id }, id);
              }}
              fields={[
                ...(['fd', 'disbursement'].includes(kind) || !isStaff ? [] : [{ name: 'amountPaise', label: 'Amount', type: 'money', required: true }, { name: 'date', label: 'Date', type: 'date', required: true }]),
                ...(kind === 'deposit' ? [{ name: 'reference', label: 'Slip / reference number' }, { name: 'bankName', label: 'Bank name' }] : []),
                { name: 'remarks', label: 'Remarks', type: 'textarea', wide: true }, { name: 'reason', label: 'Reason for change', required: true, wide: true },
              ]} />
          </div>
        </Modal>
      )}
    </div>
  );
}

export default function TransactionList({ kind, title, columns, show = ['agent', 'search', 'customer', 'account'], modes, statuses, preset = 'month', summary }) {
  const { scope } = useAuth();
  const [filters, set] = useFilters(preset);
  const query = useLive(collectionName(kind), filters.from && filters.to ? transactionSpec(filters, scope, LIMIT) : null);
  const rows = query.data.filter((r) => matches(r, filters)).map(decorate(kind));
  const truncated = query.data.length >= LIMIT;
  const pending = rows.filter((r) => ['pending', 'processing'].includes(r.status));
  const cards = summary ? summary(rows) : [[`Total ${title}`, total(rows)], ['Awaiting confirmation', pending.reduce((s, r) => s + r.amountPaise, 0)]];
  return (
    <>
      <Stats>{cards.map(([label, value]) => <StatCard key={label} label={label} value={formatINR(value)} loading={query.loading} hint={`${filters.from} to ${filters.to}`} />)}</Stats>
      <Card title={`${title} list`} actions={<ExportButtons disabled={truncated || !rows.length} build={() => ({ title: `${title} Report`, subtitle: `${filters.from} to ${filters.to}.`, columns: TXN_COLUMNS, rows, totals: cards.map(([l, v]) => [l, formatINR(v)]) })} />}>
        <Filters filters={filters} set={set} show={show} modes={modes} statuses={statuses} />
        {truncated && <Notice>Only the latest {LIMIT} records are loaded, so totals are incomplete and export is disabled. Narrow the period, or use Reports.</Notice>}
        <DataTable {...query} rows={rows} columns={[...columns, { key: 'actions', label: 'Actions', render: (r) => <TransactionActions kind={kind} row={r} /> }]} />
      </Card>
    </>
  );
}
