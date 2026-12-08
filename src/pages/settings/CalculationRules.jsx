import { useState } from 'react';
import { FD_METHODS, LOAN_METHODS, formatINR } from '../../shared/finance.js';
import { Button, Card, Notice, PageHeader } from '../../components/common/ui';
import Form from '../../components/forms/Form';
import DataTable from '../../components/tables/DataTable';
import { useAuth } from '../../context/AuthContext';
import { useLive } from '../../hooks/useData';
import { saveRule } from '../../services/pigmiService';
import { attempt, confirm } from '../../utils/notify';

export default function CalculationRules() {
  const { isAdmin } = useAuth();
  const rules = useLive('calcRules', { limit: 200 });
  const [product, setProduct] = useState('LOAN');
  const methods = product === 'LOAN' ? LOAN_METHODS : FD_METHODS;
  return (
    <>
      <PageHeader title="Calculation Rules" subtitle="Record only bank-approved methods. The application ships with none." />
      <Notice>Check each rule against a worked example from your approved policy before using it. Saved terms cannot be edited; deactivate the rule and add a new one.</Notice>
      {isAdmin && <Card title="New rule" actions={['LOAN', 'FD'].map((p) => <Button key={p} variant={p === product ? 'primary' : 'ghost'} onClick={() => setProduct(p)}>{p === 'LOAN' ? 'Pigmi loan' : 'Fixed deposit'}</Button>)}>
        <Form key={product} submitLabel="Save approved rule" success="Rule saved" initial={{}} onSubmit={(p, id) => saveRule({ ...p, product }, id)}
          confirmText={() => 'Confirm this method is approved by the bank. Terms cannot be edited later.'}
          fields={[
            { name: 'name', label: 'Rule name', required: true }, { name: 'approvalReference', label: 'Approval reference (resolution / circular)', required: true },
            { name: 'method', label: 'Calculation method', type: 'select', required: true, options: Object.entries(methods) },
            { name: 'rounding', label: 'Rounding', type: 'select', required: true, options: [['NEAREST_PAISA', 'Nearest paisa'], ['NEAREST_RUPEE', 'Nearest rupee'], ['UP_RUPEE', 'Round up to rupee'], ['DOWN_RUPEE', 'Round down to rupee']] },
            { name: 'dayCountBasis', label: 'Days in a year', type: 'select', numeric: true, required: true, options: [[360, '360'], [364, '364 (52 weeks)'], [365, '365']] },
            { name: 'compoundsPerYear', label: 'Compounding', type: 'select', numeric: true, required: true, show: (v) => v.method === 'COMPOUND', options: [[1, 'Yearly'], [2, 'Half-yearly'], [4, 'Quarterly'], [12, 'Monthly']] },
            { name: 'fixedChargePaise', label: 'Fixed interest amount per loan', type: 'money', required: true, show: (v) => v.method === 'FIXED_CHARGE' },
          ]} />
      </Card>}
      <Card title="Rules">
        <DataTable {...rules} rows={rules.data.map((r) => ({ ...r, status: r.active ? 'Active' : 'Inactive', methodText: (r.product === 'LOAN' ? LOAN_METHODS : FD_METHODS)[r.method] }))} columns={[
          { key: 'product', label: 'Product' }, { key: 'name', label: 'Name' }, { key: 'methodText', label: 'Method' }, { key: 'rounding', label: 'Rounding' }, { key: 'dayCountBasis', label: 'Day basis' },
          { key: 'fixed', label: 'Fixed charge', render: (r) => (r.fixedChargePaise ? formatINR(r.fixedChargePaise) : '—') }, { key: 'approvalReference', label: 'Approval' }, { key: 'status', label: 'Status' },
          ...(isAdmin ? [{ key: 'x', label: 'Actions', render: (r) => <Button variant="link" onClick={async () => (await confirm(`${r.active ? 'Deactivate' : 'Activate'} rule?`, r.name)) && attempt(() => saveRule({ id: r.id, product: r.product, active: !r.active }), 'Updated')}>{r.active ? 'Deactivate' : 'Activate'}</Button> }] : []),
        ]} />
      </Card>
    </>
  );
}
