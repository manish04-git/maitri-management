import { Plus } from 'lucide-react';
import { useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import { formatINR, todayIST } from '../../shared/finance.js';
import { Button, Card, Details, Empty, Modal, PageHeader, Skeleton, StatCard, Stats } from '../../components/common/ui';
import Form from '../../components/forms/Form';
import { customerField } from '../../components/forms/Pickers';
import DataTable from '../../components/tables/DataTable';
import Filters, { useFilters } from '../../components/tables/Filters';
import { useAuth } from '../../context/AuthContext';
import { useAgents, useAsync, useDoc, useLive } from '../../hooks/useData';
import { fetchAll, fetchDoc } from '../../services/api';
import { saveAgent } from '../../services/agentService';
import { saveCustomer } from '../../services/customerService';
import { sumStats } from '../../components/dashboard/stats';

function AgentForm({ agent, onDone }) {
  return (
    <Form initial={agent || { joiningDate: todayIST(), status: 'ACTIVE' }} onDone={onDone} success="Agent saved" onSubmit={(p, id) => saveAgent({ ...p, id: agent?.id }, id)}
      fields={[
        { name: 'name', label: 'Agent name', required: true }, { name: 'mobile', label: 'Mobile number', type: 'tel', required: true, pattern: '[6-9][0-9]{9}' },
        { name: 'email', label: 'Email', type: 'email' }, { name: 'joiningDate', label: 'Joining date', type: 'date', required: true },
        { name: 'status', label: 'Status', type: 'select', required: true, options: [['ACTIVE', 'Active'], ['INACTIVE', 'Inactive']], help: 'Deactivating also disables the linked login.' },
        { name: 'address', label: 'Address', type: 'textarea', wide: true },
      ]} />
  );
}

export default function Agents() {
  const { isAdmin } = useAuth();
  const agents = useAgents();
  const [editing, setEditing] = useState(null);
  return (
    <>
      <PageHeader title="Collection Agents" subtitle="Create logins for agents under Users.">
        {isAdmin && <Button variant="accent" onClick={() => setEditing({})}><Plus className="h-4 w-4" />Add agent</Button>}
      </PageHeader>
      {editing && <Modal title={editing.id ? 'Edit agent' : 'Add agent'} onClose={() => setEditing(null)}><AgentForm agent={editing.id ? editing : null} onDone={() => setEditing(null)} /></Modal>}
      <Card>
        <DataTable {...agents} rows={agents.data} columns={[
          { key: 'code', label: 'Code' }, { key: 'name', label: 'Name', render: (a) => <Link className="font-medium text-orange underline" to={`/agents/${a.id}`}>{a.name}</Link> },
          { key: 'mobile', label: 'Mobile' }, { key: 'email', label: 'Email' }, { key: 'customerCount', label: 'Customers' }, { key: 'joiningDate', label: 'Joined' }, { key: 'status', label: 'Status' },
          ...(isAdmin ? [{ key: 'x', label: 'Actions', render: (a) => <Button variant="link" onClick={() => setEditing(a)}>Edit</Button> }] : []),
        ]} />
      </Card>
    </>
  );
}

export function AgentProfile() {
  const { id } = useParams();
  const { isAdmin } = useAuth();
  const agent = useDoc('agents', id);
  const [filters, set] = useFilters('month');
  const stats = useAsync(() => fetchAll('dailyStats', { where: [['agentId', '==', id], ['date', '>=', filters.from], ['date', '<=', filters.to]], order: [['date', 'asc']] }), [id, filters.from, filters.to]);
  const customers = useLive('customers', { where: [['agentId', '==', id]], order: [['nameLower', 'asc']], limit: 500 });
  if (agent.loading) return <Skeleton />;
  const a = agent.data;
  if (!a) return <Empty message="Agent not found." />;
  const t = sumStats(stats.data || []);
  const assign = async (p, rid) => {
    const c = await fetchDoc('customers', p.customerId);
    if (!c) throw new Error('Select a customer from the search results.');
    const keep = ['id', 'code', 'name', 'mobile', 'altMobile', 'address', 'city', 'state', 'pincode', 'joiningDate', 'status'];
    return saveCustomer({ ...Object.fromEntries(keep.map((k) => [k, c[k]])), agentId: id }, rid);
  };
  return (
    <>
      <PageHeader title={a.name} subtitle={`Agent code ${a.code}`}>
        {['agentCollection', 'agentWithdrawal', 'deposit', 'closing'].map((r, i) => <Link key={r} to={`/reports/${r}?agent=${id}`} className="rounded-lg border bg-white px-3 py-2 text-sm text-navy">{['Collection', 'Withdrawal', 'Deposit', 'Daily closing'][i]} report</Link>)}
      </PageHeader>
      <Card title="Profile"><Details items={[['Agent ID', a.id], ['Mobile', a.mobile], ['Email', a.email], ['Address', a.address], ['Login user ID', a.loginUserId], ['Joining date', a.joiningDate], ['Status', a.status]]} /></Card>
      <Card title="Performance summary">
        <Filters filters={filters} set={set} show={[]} />
        <Stats>
          {[['Total collection', t.collection], ['Pigmi', t.pigmiPaise], ['RD', t.rdPaise], ['FD', t.fdPaise], ['Daily', t.dailyPaise], ['Withdrawals', t.withdrawal], ['Deposits recorded', t.deposit]].map(([l, v]) => <StatCard key={l} label={l} value={formatINR(v)} loading={stats.loading} />)}
          <StatCard label="Active days" value={(stats.data || []).length} loading={stats.loading} />
        </Stats>
      </Card>
      {isAdmin && a.status === 'ACTIVE' && <Card title="Assign a customer to this agent"><Form submitLabel="Assign" success="Customer assigned" fields={[customerField()]} initial={{ customerId: '' }} onSubmit={assign} /></Card>}
      <Card title={`Assigned customers (${a.customerCount || 0})`}>
        <DataTable {...customers} rows={customers.data} columns={[{ key: 'code', label: 'Code' }, { key: 'name', label: 'Name', render: (c) => <Link className="text-orange underline" to={`/customers/${c.id}`}>{c.name}</Link> }, { key: 'mobile', label: 'Mobile' }, { key: 'status', label: 'Status' }]} />
      </Card>
    </>
  );
}
