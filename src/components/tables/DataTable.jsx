import { useEffect, useState } from 'react';
import { formatINR } from '../../shared/finance.js';
import { Badge, Button, Empty, ErrorState, Skeleton } from '../common/ui';

const show = (c, r, i) => {
  if (c.render) return c.render(r, i);
  if (c.money) return r[c.key] == null ? '—' : formatINR(r[c.key]);
  if (/status/i.test(c.key) && r[c.key]) return <Badge>{r[c.key]}</Badge>;
  return r[c.key] === 0 ? 0 : r[c.key] || '—';
};

// Table on desktop, stacked cards on phones.
export default function DataTable({ columns, rows, loading, error, empty, pageSize = 25, serial = true }) {
  const [page, setPage] = useState(0);
  const pages = Math.max(1, Math.ceil(rows.length / pageSize));
  useEffect(() => { if (page >= pages) setPage(0); }, [page, pages]);
  if (error) return <ErrorState error={error} />;
  if (loading) return <Skeleton />;
  if (!rows.length) return <Empty message={empty} />;
  const start = page * pageSize;
  const visible = rows.slice(start, start + pageSize);
  const all = serial ? [{ key: '_n', label: 'Sr. No.', render: (_, i) => i + 1 }, ...columns] : columns;
  return (
    <div>
      <div className="hidden overflow-x-auto md:block">
        <table className="w-full text-sm">
          <thead><tr className="bg-navy text-left text-white">{all.map((c) => <th key={c.key} className={`whitespace-nowrap px-3 py-2 font-medium ${c.money ? 'text-right' : ''}`}>{c.label}</th>)}</tr></thead>
          <tbody>{visible.map((r, i) => (
            <tr key={`${r.kind || ''}${r.id}`} className="border-b border-slate-100 hover:bg-slate-50">
              {all.map((c) => <td key={c.key} className={`px-3 py-2 ${c.money ? 'whitespace-nowrap text-right tabular-nums' : ''}`}>{show(c, r, start + i)}</td>)}
            </tr>))}
          </tbody>
        </table>
      </div>
      <ul className="space-y-2 md:hidden">{visible.map((r, i) => (
        <li key={`${r.kind || ''}${r.id}`} className="rounded-lg border border-slate-200 p-3 text-sm">
          {columns.map((c) => <div key={c.key} className="flex justify-between gap-3 py-0.5"><span className="text-slate-500">{c.label}</span><span className="break-all text-right">{show(c, r, start + i)}</span></div>)}
        </li>))}
      </ul>
      <div className="mt-3 flex items-center justify-between text-sm text-slate-600">
        <span>{start + 1}–{start + visible.length} of {rows.length}</span>
        <div className="flex gap-2"><Button variant="ghost" disabled={!page} onClick={() => setPage(page - 1)}>Previous</Button>
          <Button variant="ghost" disabled={page >= pages - 1} onClick={() => setPage(page + 1)}>Next</Button></div>
      </div>
    </div>
  );
}
