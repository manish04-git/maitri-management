import { Bar, BarChart, CartesianGrid, Legend, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts';
import { Card, Empty, Skeleton } from '../common/ui';

const COLORS = { Collection: '#062540', Withdrawal: '#F26A1B' };
const inr = (v) => `₹${Number(v).toLocaleString('en-IN')}`;
const compact = (v) => new Intl.NumberFormat('en-IN', { notation: 'compact' }).format(v);

export default function ChartCard({ title, data, series = ['Collection'], loading }) {
  return (
    <Card title={title}>
      {loading ? <Skeleton rows={4} /> : !data.length ? <Empty message="No transactions in this period." /> : (
        <div className="h-64">
          <ResponsiveContainer width="100%" height="100%">
            <BarChart data={data}>
              <CartesianGrid strokeDasharray="3 3" vertical={false} />
              <XAxis dataKey="name" fontSize={11} /><YAxis fontSize={11} tickFormatter={compact} />
              <Tooltip formatter={inr} />{series.length > 1 && <Legend />}
              {series.map((s) => <Bar key={s} dataKey={s} fill={COLORS[s]} radius={[4, 4, 0, 0]} />)}
            </BarChart>
          </ResponsiveContainer>
        </div>
      )}
    </Card>
  );
}
