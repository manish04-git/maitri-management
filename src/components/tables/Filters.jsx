import { useState } from 'react';
import { useAuth } from '../../context/AuthContext';
import { agentOptions, useAgents } from '../../hooks/useData';
import { PRESETS, range } from '../../utils/dates';
import { Control, Label } from '../forms/Form';
import { CustomerPicker } from '../forms/Pickers';

export function useFilters(preset = 'month', initial = {}) {
  const [filters, setFilters] = useState(() => ({ preset, ...range(preset), ...initial }));
  const set = (name, value) => setFilters((f) => (name === 'preset' ? { ...f, preset: value, ...(value && value !== 'custom' ? range(value) : {}) } : { ...f, [name]: value }));
  return [filters, set];
}

export default function Filters({ filters, set, show = ['agent', 'search'], statuses, modes, extra = [] }) {
  const { isStaff } = useAuth();
  const agents = useAgents();
  const fields = [
    { name: 'preset', label: 'Period', type: 'select', options: Object.entries(PRESETS) },
    ...(filters.preset === 'custom' ? [{ name: 'from', label: 'Start date', type: 'date' }, { name: 'to', label: 'End date', type: 'date' }] : []),
    ...(show.includes('agent') && isStaff ? [{ name: 'agentId', label: 'Agent', type: 'select', placeholder: 'All agents', options: agentOptions(agents.data, false) }] : []),
    ...(show.includes('search') ? [{ name: 'search', label: 'Search', placeholder: 'Name, account, receipt…' }] : []),
    ...(show.includes('account') ? [{ name: 'accountNumber', label: 'Account number (exact)' }] : []),
    ...(show.includes('utr') ? [{ name: 'utr', label: 'UTR number (exact)' }] : []),
    ...(modes ? [{ name: 'paymentMode', label: 'Payment mode', type: 'select', placeholder: 'All modes', options: modes }] : []),
    ...(statuses ? [{ name: 'status', label: 'Status', type: 'select', placeholder: 'All statuses', options: statuses }] : []),
    ...extra,
  ];
  return (
    <div className="mb-3 grid gap-2 sm:grid-cols-3 lg:grid-cols-5">
      {fields.map((f) => <Label key={f.name} field={f}><Control field={f} value={filters[f.name]} onChange={(v) => set(f.name, v)} /></Label>)}
      {show.includes('customer') && <Label field={{ name: 'filterCustomer', label: 'Customer' }}><CustomerPicker id="filterCustomer" value={filters.customerId} onChange={(v) => set('customerId', v)} /></Label>}
    </div>
  );
}
