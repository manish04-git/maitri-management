import { Plus } from 'lucide-react';
import { useState } from 'react';
import { AGENT_PERMISSIONS } from '../../shared/model.js';
import { Button, Card, Modal, PageHeader } from '../../components/common/ui';
import Form from '../../components/forms/Form';
import DataTable from '../../components/tables/DataTable';
import { agentOptions, useAgents, useLive } from '../../hooks/useData';
import { saveUser } from '../../services/agentService';
import { resetPassword } from '../../services/authService';
import { attempt, confirm } from '../../utils/notify';

function UserForm({ user, onDone }) {
  const agents = useAgents();
  const isAgent = (v) => v.role === 'agent';
  const initial = user ? { ...user, ...Object.fromEntries(Object.keys(AGENT_PERMISSIONS).map((k) => [`perm_${k}`, !!user.permissions?.[k]])) } : { active: true };
  return (
    <Form initial={initial} onDone={onDone} success="User saved"
      onSubmit={(p, id) => {
        const permissions = Object.fromEntries(Object.keys(AGENT_PERMISSIONS).map((k) => [k, !!p[`perm_${k}`]]));
        return saveUser({ id: user?.id, name: p.name, email: p.email, role: p.role, agentId: p.agentId, active: !!p.active, password: p.password, permissions }, id);
      }}
      fields={[
        { name: 'name', label: 'Name', required: true },
        { name: 'email', label: 'Email (login ID)', type: 'email', required: true, disabled: !!user },
        { name: 'password', label: 'Temporary password', type: 'password', required: true, show: () => !user, help: 'At least 10 characters. Existing users change it with the reset email.' },
        { name: 'role', label: 'Role', type: 'select', required: true, options: [['admin', 'Admin'], ['accountant', 'Accountant'], ['agent', 'Collection agent']] },
        { name: 'agentId', label: 'Linked agent', type: 'select', required: true, show: isAgent, options: agentOptions(agents.data, false) },
        ...Object.entries(AGENT_PERMISSIONS).map(([k, label]) => ({ name: `perm_${k}`, label, type: 'checkbox', show: isAgent })),
        { name: 'active', label: 'Login active', type: 'checkbox' },
      ]} />
  );
}

export default function Users() {
  const users = useLive('users', { limit: 500 });
  const [editing, setEditing] = useState(null);
  return (
    <>
      <PageHeader title="Users & Permissions"><Button variant="accent" onClick={() => setEditing({})}><Plus className="h-4 w-4" />Add user</Button></PageHeader>
      {editing && <Modal title={editing.id ? 'Edit user' : 'Add user'} onClose={() => setEditing(null)}><UserForm user={editing.id ? editing : null} onDone={() => setEditing(null)} /></Modal>}
      <Card>
        <DataTable {...users} rows={users.data.map((u) => ({ ...u, status: u.active ? 'Active' : 'Inactive' }))} columns={[
          { key: 'name', label: 'Name' }, { key: 'email', label: 'Email' }, { key: 'role', label: 'Role' },
          { key: 'perms', label: 'Extra permissions', render: (u) => Object.keys(AGENT_PERMISSIONS).filter((k) => u.permissions?.[k]).map((k) => AGENT_PERMISSIONS[k]).join(', ') || '—' },
          { key: 'status', label: 'Status' },
          { key: 'x', label: 'Actions', render: (u) => <div className="flex justify-end gap-1"><Button variant="link" onClick={() => setEditing(u)}>Edit</Button>
            <Button variant="link" onClick={async () => (await confirm('Send password reset email?', u.email)) && attempt(() => resetPassword(u.email), 'Email sent')}>Reset password</Button></div> },
        ]} />
      </Card>
    </>
  );
}
