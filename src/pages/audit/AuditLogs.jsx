import { useState } from 'react';
import { Button, Card, Details, Modal, PageHeader } from '../../components/common/ui';
import DataTable from '../../components/tables/DataTable';
import { useLive } from '../../hooks/useData';

const when = (t) => (t?.toDate ? t.toDate() : new Date(t)).toLocaleString('en-IN');

export default function AuditLogs() {
  const [size, setSize] = useState(100);
  const [open, setOpen] = useState(null);
  const logs = useLive('auditLogs', { order: [['at', 'desc']], limit: size });
  return (
    <>
      <PageHeader title="Audit Log" subtitle="Every change, written by the server. Entries cannot be edited or deleted from the app." />
      {open && <Modal title={`${open.action} · ${open.collection}`} onClose={() => setOpen(null)}>
        <Details items={[['Record', open.docId], ['By', `${open.byName} (${open.role})`], ['Reason', open.reason]]} />
        {['before', 'after'].map((k) => <div key={k}><h3 className="mt-3 text-sm font-semibold capitalize">{k}</h3><pre className="max-h-48 overflow-auto rounded bg-canvas p-2 text-xs">{JSON.stringify(open[k], null, 2)}</pre></div>)}
      </Modal>}
      <Card>
        <DataTable {...logs} rows={logs.data} pageSize={50} columns={[
          { key: 'at', label: 'When', render: (r) => when(r.at) }, { key: 'action', label: 'Action' }, { key: 'collection', label: 'Record type' },
          { key: 'byName', label: 'By' }, { key: 'reason', label: 'Reason' }, { key: 'x', label: 'Details', render: (r) => <Button variant="link" onClick={() => setOpen(r)}>View</Button> },
        ]} />
        {logs.data.length >= size && size < 1000 && <Button variant="ghost" className="mt-3" onClick={() => setSize(size + 100)}>Load older</Button>}
      </Card>
    </>
  );
}
