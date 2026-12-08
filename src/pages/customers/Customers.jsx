import { Plus } from 'lucide-react';
import { useState } from 'react';
import { Link } from 'react-router-dom';
import { todayIST } from '../../shared/finance.js';
import { Button, Card, Modal, PageHeader } from '../../components/common/ui';
import Form, { Control } from '../../components/forms/Form';
import DataTable from '../../components/tables/DataTable';
import { useAuth } from '../../context/AuthContext';
import { agentOptions, useAgents, useLive } from '../../hooks/useData';
import { customerSpec, saveCustomer } from '../../services/customerService';

export function CustomerForm({ customer, onDone }) {
  const agents = useAgents();
  return (
    <Form initial={customer || { joiningDate: todayIST(), status: 'ACTIVE' }} onDone={onDone} success="Customer saved"
      onSubmit={(p, id) => saveCustomer({ ...p, id: customer?.id }, id)}
      fields={[
        { name: 'code', label: 'Customer code', required: true, pattern: '[A-Za-z0-9\\/\\-]{2,20}' }, { name: 'name', label: 'Customer name', required: true },
        { name: 'mobile', label: 'Mobile number', type: 'tel', required: true, pattern: '[6-9][0-9]{9}', title: '10 digit mobile' },
        { name: 'altMobile', label: 'Alternate mobile', type: 'tel', pattern: '[6-9][0-9]{9}' },
        { name: 'address', label: 'Address', type: 'textarea', wide: true }, { name: 'city', label: 'City' }, { name: 'state', label: 'State' },
        { name: 'pincode', label: 'Pincode', pattern: '[0-9]{6}', maxLength: 6 },
        { name: 'agentId', label: 'Assigned agent', type: 'select', required: true, options: agentOptions(agents.data) },
        { name: 'joiningDate', label: 'Joining date', type: 'date', required: true },
        { name: 'status', label: 'Status', type: 'select', required: true, options: [['ACTIVE', 'Active'], ['INACTIVE', 'Inactive']] },
      ]} />
  );
}

const PAGE = 50;
export default function Customers() {
  const { isAdmin, isStaff, scope } = useAuth();
  const agents = useAgents();
  const [q, setQ] = useState({ field: 'nameLower', term: '', agentId: '', size: PAGE });
  const [editing, setEditing] = useState(null);
  const set = (k) => (v) => setQ((s) => ({ ...s, [k]: v, ...(k === 'size' ? {} : { size: PAGE }) }));
  const list = useLive('customers', customerSpec({ ...q, field: q.field || 'nameLower', scope }));
  const name = (id) => agents.data.find((a) => a.id === id)?.name || '—';
  return (
    <>
      <PageHeader title="Customers" subtitle={isAdmin ? 'Add, assign and manage customers.' : 'Customer directory.'}>
        {isAdmin && <Button variant="accent" onClick={() => setEditing({})}><Plus className="h-4 w-4" />Add customer</Button>}
      </PageHeader>
      {editing && <Modal title={editing.id ? 'Edit customer' : 'Add customer'} onClose={() => setEditing(null)}><CustomerForm customer={editing.id ? editing : null} onDone={() => setEditing(null)} /></Modal>}
      <Card>
        <div className="mb-3 grid gap-2 sm:grid-cols-3">
          <Control field={{ name: 'field', type: 'select', placeholder: 'Search by name', options: [['mobile', 'Search by mobile'], ['code', 'Search by customer code']] }} value={q.field === 'nameLower' ? '' : q.field} onChange={(v) => set('field')(v || 'nameLower')} />
          <Control field={{ name: 'term', placeholder: 'Starts with…' }} value={q.term} onChange={set('term')} />
          {isStaff && <Control field={{ name: 'agentFilter', type: 'select', placeholder: 'All agents', options: agentOptions(agents.data, false) }} value={q.agentId} onChange={set('agentId')} />}
        </div>
        <DataTable {...list} rows={list.data} pageSize={q.size} columns={[
          { key: 'code', label: 'Code' }, { key: 'name', label: 'Name', render: (r) => <Link className="font-medium text-orange underline" to={`/customers/${r.id}`}>{r.name}</Link> },
          { key: 'mobile', label: 'Mobile' }, { key: 'city', label: 'City' },
          ...(isStaff ? [{ key: 'agent', label: 'Agent', render: (r) => name(r.agentId) }] : []),
          { key: 'status', label: 'Status' },
          ...(isAdmin ? [{ key: 'edit', label: 'Actions', render: (r) => <Button variant="link" onClick={() => setEditing(r)}>Edit</Button> }] : []),
        ]} />
        {list.data.length >= q.size && q.size < 1000 && <Button variant="ghost" className="mt-3" onClick={() => set('size')(q.size + PAGE)}>Load more</Button>}
      </Card>
    </>
  );
}
