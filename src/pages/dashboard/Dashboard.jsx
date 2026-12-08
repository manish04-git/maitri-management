import { ArrowDownCircle, ArrowUpCircle, Banknote, Building2, CalendarClock, HandCoins, Landmark, PiggyBank, Send, UserCog, Users, Wallet } from 'lucide-react';
import { Link } from 'react-router-dom';
import { formatINR, todayIST } from '../../shared/finance.js';
import { KINDS } from '../../shared/model.js';
import { Card, ErrorState, Notice, PageHeader, StatCard, Stats } from '../../components/common/ui';
import ChartCard from '../../components/dashboard/Charts';
import { groupStats, sumStats } from '../../components/dashboard/stats';
import DataTable from '../../components/tables/DataTable';
import Filters, { useFilters } from '../../components/tables/Filters';
import { useAuth } from '../../context/AuthContext';
import { useAgents, useAsync, useLive } from '../../hooks/useData';
import { countOf, fetchAll, sumOf } from '../../services/api';
import { decorate, pendingInstallments, TXN_COLUMNS } from '../../services/reportService';
import { monthsBack } from '../../utils/dates';

const cols = TXN_COLUMNS.filter((c) => ['date', 'typeLabel', 'customerName', 'agentName', 'statusText', 'amountPaise'].includes(c.key));

export default function Dashboard() {
  const { scope, isStaff, profile } = useAuth();
  const agents = useAgents();
  const [filters, set] = useFilters('today');
  const agent = scope || filters.agentId;
  const mine = agent ? [['agentId', '==', agent]] : [];
  const today = todayIST();

  const stats = useLive('dailyStats', filters.from && filters.to ? { where: [...mine, ['date', '>=', filters.from], ['date', '<=', filters.to]], order: [['date', 'asc']], limit: 1000 } : null);
  const todayStats = useLive('dailyStats', { where: [...mine, ['date', '==', today]], limit: 1000 });
  // refresh derived figures whenever today's live statistics change
  const pulse = JSON.stringify(todayStats.data);
  const monthly = useAsync(() => fetchAll('dailyStats', { where: [...mine, ['date', '>=', monthsBack(11)]], order: [['date', 'asc']] }), [agent, pulse]);
  const totals = useAsync(async () => {
    const [customers, agentCount, outstanding, pending] = await Promise.all([
      countOf('customers', { where: mine }),
      isStaff ? countOf('agents') : 1,
      sumOf('pigmiLoans', { where: [...mine, ['status', '==', 'ACTIVE']] }, 'outstandingPaise'),
      pendingInstallments(today, scope, { agentId: agent }),
    ]);
    return { customers, agentCount, outstanding, pending };
  }, [agent, pulse]);

  const useRecent = (kind, extra = []) => useLive(KINDS[kind].collection, { where: [...mine, ...extra], order: [['date', 'desc']], limit: 8 });
  const recentSources = { daily: useRecent('daily'), rd: useRecent('rd'), fd: useRecent('fd'), repayment: useRecent('repayment'), cashWithdrawal: useRecent('cashWithdrawal'), neftWithdrawal: useRecent('neftWithdrawal') };
  const deposits = useRecent('deposit');
  const pendingNeft = useRecent('neftWithdrawal', [['status', '==', 'pending']]);
  const pendingDeposits = useRecent('deposit', [['status', '==', 'pending']]);
  const pendingDaily = useRecent('daily', [['status', '==', 'pending']]);
  const pendingRd = useRecent('rd', [['status', '==', 'pending']]);
  const pendingRepay = useRecent('repayment', [['status', '==', 'pending']]);

  const millis = (r) => r.createdAt?.toMillis?.() ?? Date.parse(r.createdAt) ?? 0;
  const recent = Object.entries(recentSources).flatMap(([k, q]) => q.data.map(decorate(k)))
    .sort((a, b) => b.date.localeCompare(a.date) || millis(b) - millis(a)).slice(0, 10);
  const t = sumStats(stats.data);
  const d = sumStats(todayStats.data);
  const rd = totals.data?.pending.filter((p) => p.product === 'RD') || [];
  const alerts = [
    [pendingNeft, '/neft-withdrawals', 'NEFT withdrawals awaiting bank confirmation'],
    [pendingDeposits, '/bank-deposits', 'bank deposits awaiting verification'],
    [pendingDaily, '/daily-collections', 'daily NEFT collections to verify'],
    [pendingRd, '/rd', 'RD NEFT collections to verify'],
    [pendingRepay, '/pigmi', 'NEFT repayments to verify'],
  ].filter(([q]) => q.data.length);
  const loadError = stats.error || totals.error || Object.values(recentSources).find((q) => q.error)?.error;
  const money = (label, value, icon, loading = stats.loading, hint) => <StatCard label={label} value={formatINR(value)} icon={icon} loading={loading} hint={hint} />;
  const agentName = (id) => agents.data.find((a) => a.id === id)?.name || id;
  const period = `${filters.from} to ${filters.to}`;

  return (
    <>
      <PageHeader title="Dashboard" subtitle={`Welcome, ${profile.name}`} />
      {loadError && <ErrorState error={loadError} />}
      <Stats>
        <StatCard label={isStaff ? 'Total Customers' : 'My Customers'} value={totals.data?.customers ?? '—'} icon={Users} loading={totals.loading && !totals.data} />
        <StatCard label="Collection Agents" value={totals.data?.agentCount ?? '—'} icon={UserCog} loading={totals.loading && !totals.data} />
        {money("Today's Total Collection", d.collection, Wallet, todayStats.loading)}
        {money("Today's Pigmi Collection", d.pigmiPaise, HandCoins, todayStats.loading)}
        {money("Today's RD Collection", d.rdPaise, PiggyBank, todayStats.loading)}
        {money("Today's FD Collection", d.fdPaise, Landmark, todayStats.loading)}
        {money('Outstanding Pigmi Loans', totals.data?.outstanding || 0, Banknote, totals.loading && !totals.data, 'All active loans')}
        <StatCard label="Pending RD Installments" value={rd.reduce((s, r) => s + r.count, 0)} icon={CalendarClock} loading={totals.loading && !totals.data} hint={formatINR(rd.reduce((s, r) => s + r.amountPaise, 0))} />
      </Stats>
      <Card title="Selected period">
        <Filters filters={filters} set={set} show={['agent']} />
        {stats.data.length >= 1000 && <Notice>This selection exceeds 1000 daily records; narrow it or use Reports.</Notice>}
        <Stats>
          {money('Total Collection', t.collection, ArrowDownCircle, stats.loading, period)}
          {money('Total Withdrawals', t.withdrawal, ArrowUpCircle, stats.loading, period)}
          {money('Cash Withdrawals', t.cashWdPaise, Banknote, stats.loading, period)}
          {money('NEFT Withdrawals', t.neftWdPaise, Send, stats.loading, 'Successful only')}
          {money('Total Bank Deposits', t.deposit, Building2, stats.loading, 'Includes pending verification')}
        </Stats>
      </Card>
      <Card title="Pending transaction alerts">
        {!alerts.length && !totals.data?.pending.length ? <p className="text-sm text-slate-500">Nothing pending.</p> : (
          <ul className="space-y-1 text-sm">
            {alerts.map(([q, to, label]) => <li key={label}><Link className="text-orange underline" to={to}>{q.data.length >= 8 ? '8+' : q.data.length} {label}</Link></li>)}
            {!!totals.data?.pending.length && <li><Link className="text-orange underline" to="/reports/pending">{totals.data.pending.length} accounts with overdue instalments</Link></li>}
          </ul>
        )}
      </Card>
      <div className="grid gap-4 xl:grid-cols-2">
        <ChartCard title="Daily collection" loading={stats.loading} data={groupStats(stats.data, (r) => r.date)} />
        <ChartCard title="Monthly collection (12 months)" loading={monthly.loading && !monthly.data} data={groupStats(monthly.data || [], (r) => r.date.slice(0, 7))} />
        <ChartCard title="Agent-wise collection" loading={stats.loading} data={groupStats(stats.data, (r) => agentName(r.agentId))} />
        <ChartCard title="Collection vs withdrawal" loading={stats.loading} series={['Collection', 'Withdrawal']} data={groupStats(stats.data, (r) => r.date)} />
      </div>
      <Card title="Recent transactions"><DataTable rows={recent} columns={cols} loading={Object.values(recentSources).some((q) => q.loading)} pageSize={10} /></Card>
      <div className="grid gap-4 xl:grid-cols-2">
        <Card title="Latest bank deposits"><DataTable {...deposits} rows={deposits.data.map(decorate('deposit'))} columns={cols.filter((c) => !['typeLabel', 'customerName'].includes(c.key))} /></Card>
        <Card title="Latest loan repayments"><DataTable {...recentSources.repayment} rows={recentSources.repayment.data.map(decorate('repayment'))} columns={cols.filter((c) => c.key !== 'typeLabel')} /></Card>
      </div>
    </>
  );
}
