import { useEffect, useState } from 'react';
import { formatINR } from '../../shared/finance.js';
import { useAuth } from '../../context/AuthContext';
import { searchAccounts, searchCustomers } from '../../services/customerService';
import { Control } from './Form';

function Search({ id, selected, onSelect, find, label, placeholder, required }) {
  const [term, setTerm] = useState('');
  const [results, setResults] = useState(null);
  const [error, setError] = useState('');
  useEffect(() => {
    if (term.trim().length < 2) return setResults(null);
    let live = true;
    const timer = setTimeout(() => find(term).then((r) => live && (setResults(r), setError(''))).catch((e) => live && setError(e.message)), 300);
    return () => { live = false; clearTimeout(timer); };
  }, [term]); // eslint-disable-line react-hooks/exhaustive-deps
  if (selected)
    return (
      <div className="flex min-h-[40px] items-center justify-between gap-2 rounded-lg border border-orange-light bg-orange-light/20 px-3 text-sm">
        <span>{label(selected)}</span><button type="button" className="font-medium text-orange" onClick={() => { setTerm(''); onSelect(null); }}>Change</button>
      </div>
    );
  return (
    <div className="relative">
      <input id={id} value={term} onChange={(e) => setTerm(e.target.value)} placeholder={placeholder} autoComplete="off" required={required}
        className="min-h-[40px] w-full rounded-lg border border-slate-300 px-3 text-sm focus:border-orange focus:outline-none" />
      {error && <p className="text-xs text-red-700">{error}</p>}
      {results && (
        <ul className="absolute z-20 mt-1 max-h-60 w-full overflow-auto rounded-lg border bg-white shadow-lg">
          {results.length === 0 && <li className="p-3 text-sm text-slate-500">No match</li>}
          {results.map((r) => <li key={r.id}><button type="button" className="w-full px-3 py-2 text-left text-sm hover:bg-slate-100" onClick={() => onSelect(r)}>{label(r)}</button></li>)}
        </ul>
      )}
    </div>
  );
}

const accountLabel = (a) => `${a.customerName} · ${a.accountNumber} (${a.type}${a.type === 'PIGMI' ? '' : `, bal ${formatINR(a.balancePaise)}`})`;

export function AccountPicker({ id, value, onChange, types }) {
  const { scope } = useAuth();
  const [selected, setSelected] = useState(null);
  useEffect(() => { if (!value) setSelected(null); }, [value]);
  return <Search id={id} required selected={selected} label={accountLabel} placeholder="Type customer name or account number"
    find={(t) => searchAccounts(t, types, scope)} onSelect={(a) => { setSelected(a); onChange(a?.id || ''); }} />;
}
export const accountField = (types) => ({
  name: 'accountId', label: 'Customer / Account', required: true, wide: true,
  render: (v, set) => <AccountPicker id="accountId" value={v} onChange={set} types={types} />,
});

export function CustomerPicker({ id = 'customerId', value, onChange, required }) {
  const { scope } = useAuth();
  const [selected, setSelected] = useState(null);
  useEffect(() => { if (!value) setSelected(null); }, [value]);
  return <Search id={id} required={required} selected={selected} label={(c) => `${c.name} (${c.code})`} placeholder="Type customer name"
    find={(t) => searchCustomers(t, scope)} onSelect={(c) => { setSelected(c); onChange(c?.id || ''); }} />;
}
export const customerField = () => ({
  name: 'customerId', label: 'Customer', required: true, wide: true,
  render: (v, set) => <CustomerPicker value={v} onChange={set} required />,
});
export { Control };
