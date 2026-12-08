import { AlertTriangle, Inbox, Loader2, X } from 'lucide-react';
import { useEffect } from 'react';

const styles = {
  primary: 'bg-navy text-white hover:bg-navy/90',
  accent: 'bg-orange text-white hover:bg-orange-soft',
  ghost: 'border border-slate-300 bg-white text-navy hover:bg-slate-50',
  link: 'text-orange hover:underline !min-h-0 !px-1 !py-1',
};
export function Button({ variant = 'primary', busy, children, className = '', ...props }) {
  return (
    <button type="button" {...props} disabled={busy || props.disabled}
      className={`inline-flex min-h-[40px] items-center justify-center gap-2 rounded-lg px-4 py-2 text-sm font-medium transition disabled:cursor-not-allowed disabled:opacity-50 ${styles[variant]} ${className}`}>
      {busy && <Loader2 className="h-4 w-4 animate-spin" />}{children}
    </button>
  );
}
export const Card = ({ title, actions, children, className = '' }) => (
  <section className={`rounded-xl bg-white p-4 shadow-sm ring-1 ring-slate-200 ${className}`}>
    {(title || actions) && (
      <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
        <h2 className="font-semibold text-navy">{title}</h2><div className="flex flex-wrap gap-2">{actions}</div>
      </div>
    )}
    {children}
  </section>
);
export const PageHeader = ({ title, subtitle, children }) => (
  <div className="flex flex-wrap items-end justify-between gap-3">
    <div><h1 className="text-xl font-bold text-navy sm:text-2xl">{title}</h1>{subtitle && <p className="text-sm text-slate-500">{subtitle}</p>}</div>
    <div className="flex flex-wrap gap-2">{children}</div>
  </div>
);
export const StatCard = ({ label, value, icon: Icon, hint, loading }) => (
  <div className="rounded-xl border-l-4 border-orange bg-white p-4 shadow-sm">
    <div className="flex items-center justify-between gap-2"><p className="text-xs font-medium uppercase tracking-wide text-slate-500">{label}</p>{Icon && <Icon className="h-4 w-4 text-orange" />}</div>
    {loading ? <div className="mt-2 h-7 w-24 animate-pulse rounded bg-slate-200" /> : <p className="mt-1 break-words text-xl font-bold tabular-nums text-navy">{value}</p>}
    {hint && <p className="mt-1 text-xs text-slate-500">{hint}</p>}
  </div>
);
export const Stats = ({ children }) => <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">{children}</div>;

const tones = { green: 'bg-emerald-100 text-emerald-800', amber: 'bg-amber-100 text-amber-800', red: 'bg-red-100 text-red-800', gray: 'bg-slate-100 text-slate-700' };
export function Badge({ children }) {
  const t = String(children).toLowerCase();
  const tone = /pending|processing|submitted|approved|disbursing|open/.test(t) ? 'amber' : /fail|reject|cancel|inactive|overdue/.test(t) ? 'red'
    : /revers|closed/.test(t) ? 'gray' : 'green';
  return <span className={`inline-block whitespace-nowrap rounded-full px-2 py-0.5 text-xs font-medium ${tones[tone]}`}>{children}</span>;
}
export const Skeleton = ({ rows = 5 }) => (
  <div className="space-y-2" aria-label="Loading">{Array.from({ length: rows }, (_, i) => <div key={i} className="h-9 animate-pulse rounded bg-slate-200" />)}</div>
);
export const Empty = ({ message = 'No records found.' }) => (
  <div className="flex flex-col items-center gap-2 py-10 text-slate-500"><Inbox className="h-8 w-8" /><p className="text-sm">{message}</p></div>
);
export const ErrorState = ({ error }) => (
  <div role="alert" className="flex items-start gap-2 rounded-lg bg-red-50 p-4 text-sm text-red-800">
    <AlertTriangle className="h-5 w-5 shrink-0" /><span className="break-all">Could not load data. {error?.message}</span>
  </div>
);
export const Notice = ({ children }) => (
  <div className="flex items-start gap-2 rounded-lg bg-amber-50 p-3 text-sm text-amber-900"><AlertTriangle className="h-4 w-4 shrink-0" /><div>{children}</div></div>
);
export function Modal({ title, onClose, children }) {
  useEffect(() => {
    const key = (e) => e.key === 'Escape' && onClose();
    window.addEventListener('keydown', key);
    return () => window.removeEventListener('keydown', key);
  }, [onClose]);
  return (
    <div className="fixed inset-0 z-40 flex items-end justify-center bg-navy/60 sm:items-center sm:p-4" role="dialog" aria-modal="true" aria-label={title}>
      <div className="max-h-[92vh] w-full max-w-2xl overflow-y-auto rounded-t-2xl bg-white p-5 sm:rounded-2xl">
        <div className="mb-4 flex items-center justify-between"><h2 className="text-lg font-semibold text-navy">{title}</h2>
          <button type="button" onClick={onClose} aria-label="Close" className="p-2"><X className="h-5 w-5" /></button></div>
        {children}
      </div>
    </div>
  );
}
export const Details = ({ items }) => (
  <dl className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
    {items.map(([k, v]) => <div key={k}><dt className="text-xs uppercase text-slate-500">{k}</dt><dd className="break-words text-sm font-medium text-navy">{v || '—'}</dd></div>)}
  </dl>
);
