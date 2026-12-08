import { useRef, useState } from 'react';
import { toPaise } from '../../shared/finance.js';
import { alertError, confirm, toast } from '../../utils/notify';
import { Button } from '../common/ui';

const input = 'w-full min-h-[40px] rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm focus:border-orange focus:outline-none focus:ring-2 focus:ring-orange-light disabled:bg-slate-100';

export function Control({ field, value, onChange }) {
  const { name, type = 'text', options = [], required, disabled } = field;
  const common = { id: name, name, required, disabled, className: input, value: value ?? '', onChange: (e) => onChange(e.target.value) };
  if (type === 'select')
    return <select {...common}><option value="">{field.placeholder || 'Select…'}</option>{options.map(([v, l]) => <option key={v} value={v}>{l}</option>)}</select>;
  if (type === 'textarea') return <textarea {...common} rows={2} maxLength={500} />;
  if (type === 'checkbox') return <input id={name} type="checkbox" className="h-5 w-5 accent-orange" checked={!!value} disabled={disabled} onChange={(e) => onChange(e.target.checked)} />;
  if (type === 'money') return <input {...common} inputMode="decimal" placeholder="0.00" pattern={field.signed ? '-?\\d+(\\.\\d{1,2})?' : '\\d+(\\.\\d{1,2})?'} title="Amount with up to 2 decimals" />;
  return <input {...common} type={type} pattern={field.pattern} title={field.title} placeholder={field.placeholder} maxLength={field.maxLength || 200} step={type === 'number' ? 'any' : undefined} />;
}

export const Label = ({ field, children }) => (
  <div className={field.wide ? 'sm:col-span-2' : ''}>
    <label htmlFor={field.name} className="mb-1 block text-xs font-medium text-slate-600">{field.label}{field.required && <span className="text-orange"> *</span>}</label>
    {children}
    {field.help && <p className="mt-1 text-xs text-slate-500">{field.help}</p>}
  </div>
);

function convert(fields, values) {
  const out = { ...values };
  for (const f of fields) {
    if (f.show && !f.show(values)) { delete out[f.name]; continue; }
    if (f.type === 'money') {
      if (String(values[f.name] ?? '').trim() === '') delete out[f.name];
      else {
        out[f.name] = toPaise(values[f.name]);
        if (Number.isNaN(out[f.name])) throw new Error(`${f.label}: enter a valid amount.`);
      }
    }
    if (f.type === 'number' || f.numeric) out[f.name] = values[f.name] === '' || values[f.name] === undefined ? undefined : Number(values[f.name]);
  }
  return JSON.parse(JSON.stringify(out));
}

/**
 * Config-driven form. onSubmit(payload, requestId) must call the server.
 * The requestId stays the same while the payload is unchanged, so retries and double clicks cannot duplicate money.
 */
export default function Form({ fields, initial = {}, onSubmit, submitLabel = 'Save', success = 'Saved', onDone, confirmText, children }) {
  const [values, setValues] = useState(initial);
  const [busy, setBusy] = useState(false);
  const lock = useRef(false);
  const attempt = useRef({ key: '', id: '' });

  const send = async (payload) => {
    const key = JSON.stringify(payload);
    if (attempt.current.key !== key) attempt.current = { key, id: crypto.randomUUID() };
    try {
      return await onSubmit(payload, attempt.current.id);
    } catch (e) {
      if (e.reason === 'duplicate' && !payload.confirmDuplicate && (await confirm('Possible duplicate', e.message, 'Save anyway')))
        return send({ ...payload, confirmDuplicate: true });
      if (e.reason === 'duplicate') return null;
      throw e;
    }
  };

  const submit = async (event) => {
    event.preventDefault();
    if (lock.current) return;
    lock.current = true;
    setBusy(true);
    try {
      const payload = convert(fields, values);
      if (!confirmText || (await confirm('Please confirm', confirmText(values)))) {
        const result = await send(payload);
        if (result !== null) {
          attempt.current = { key: '', id: '' };
          setValues(initial);
          toast(result?.receiptNo ? `${success}: ${result.receiptNo}` : success);
          onDone?.(result);
        }
      }
    } catch (e) {
      alertError(e);
    } finally {
      lock.current = false;
      setBusy(false);
    }
  };

  return (
    <form onSubmit={submit} className="grid gap-3 sm:grid-cols-2">
      {fields.filter((f) => !f.show || f.show(values)).map((f) => (
        <Label key={f.name} field={f}>
          {f.render ? f.render(values[f.name], (v) => setValues((s) => ({ ...s, [f.name]: v })), values)
            : <Control field={f} value={values[f.name]} onChange={(v) => setValues((s) => ({ ...s, [f.name]: v }))} />}
        </Label>
      ))}
      {children && <div className="sm:col-span-2">{children(values)}</div>}
      <div className="sm:col-span-2"><Button type="submit" variant="accent" busy={busy} className="w-full sm:w-auto">{submitLabel}</Button></div>
    </form>
  );
}
