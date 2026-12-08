import { useState } from 'react';
import { Link, useParams, useSearchParams } from 'react-router-dom';
import { KINDS } from '../../shared/model.js';
import ExportButtons from '../../components/common/ExportButtons';
import { Button, Card, PageHeader, StatCard, Stats } from '../../components/common/ui';
import DataTable from '../../components/tables/DataTable';
import Filters, { useFilters } from '../../components/tables/Filters';
import { useAuth } from '../../context/AuthContext';
import { useAsync } from '../../hooks/useData';
import { REPORTS } from '../../services/reportService';

function Report({ id }) {
  const { scope } = useAuth();
  const report = REPORTS[id];
  const [params] = useSearchParams();
  const wide = ['pigmi', 'outstanding', 'fd'].includes(id);
  const [filters, set] = useFilters(wide ? 'custom' : 'month', { agentId: params.get('agent') || '' });
  const [applied, setApplied] = useState(filters);
  const result = useAsync(() => {
    if (!applied.from || !applied.to || applied.from > applied.to) return Promise.reject(new Error('Choose a valid start and end date.'));
    return report.run(applied, scope);
  }, [applied, scope]);
  const data = result.data;
  const typeOptions = id === 'pending' ? [['Pigmi Loan', 'Pigmi Loan'], ['RD', 'RD']] : (report.kinds || []).map((k) => [k, KINDS[k].label]);
  const extra = typeOptions.length > 1 ? [{ name: 'type', label: 'Transaction type', type: 'select', placeholder: 'All types', options: typeOptions }] : [];
  const modes = id === 'deposit' ? [['CASH', 'Cash'], ['BANK', 'Bank']] : ['closing', 'pending'].includes(id) ? undefined : [['CASH', 'Cash'], ['NEFT', 'NEFT']];
  const show = id === 'closing' ? ['agent'] : id === 'deposit' ? ['agent'] : ['agent', 'customer', 'account'];
  return (
    <Card title={report.title} actions={<ExportButtons disabled={!data?.rows.length || result.loading} build={() => ({ title: report.title, subtitle: report.asOf ? `As of ${applied.to}.` : `${applied.from} to ${applied.to}.`, columns: report.columns, ...data })} />}>
      <Filters filters={filters} set={set} show={show} modes={modes} extra={extra} />
      <Button variant="accent" className="mb-3" busy={result.loading} onClick={() => setApplied({ ...filters })}>Run report</Button>
      {report.asOf && <p className="mb-2 text-xs text-slate-500">Shows instalments overdue as of the end date.</p>}
      {data && !result.loading && <div className="mb-3"><Stats>{data.totals.map(([l, v]) => <StatCard key={l} label={l} value={v} />)}<StatCard label="Rows" value={data.rows.length} /></Stats></div>}
      <DataTable loading={result.loading} error={result.error} rows={data?.rows || []} columns={report.columns} />
    </Card>
  );
}

export default function Reports() {
  const { type = 'daily' } = useParams();
  const id = REPORTS[type] ? type : 'daily';
  return (
    <>
      <PageHeader title="Financial Reports" subtitle="Totals include completed entries net of reversals." />
      <nav className="flex gap-2 overflow-x-auto pb-1">
        {Object.entries(REPORTS).map(([k, r]) => <Link key={k} to={`/reports/${k}`} className={`whitespace-nowrap rounded-full px-3 py-2 text-sm ${k === id ? 'bg-navy text-white' : 'bg-white text-navy ring-1 ring-slate-200'}`}>{r.title.replace(' Report', '')}</Link>)}
      </nav>
      <Report key={id} id={id} />
    </>
  );
}
