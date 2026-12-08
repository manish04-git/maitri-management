import { Landmark } from 'lucide-react';
import { useState } from 'react';
import { Button } from '../../components/common/ui';
import { Control, Label } from '../../components/forms/Form';
import { login, resetPassword } from '../../services/authService';

export default function Login() {
  const [form, setForm] = useState({ email: '', password: '' });
  const [state, setState] = useState({ busy: false, error: '', info: '' });
  const submit = async (e) => {
    e.preventDefault();
    setState({ busy: true, error: '', info: '' });
    try {
      await login(form.email, form.password);
    } catch (err) {
      setState({ busy: false, info: '', error: err.code === 'auth/network-request-failed' ? 'Network error. Try again.' : err.code === 'auth/too-many-requests' ? 'Too many attempts. Wait and try again.' : 'Email or password is incorrect.' });
    }
  };
  const forgot = async () => {
    if (!form.email) return setState({ busy: false, info: '', error: 'Enter your email first.' });
    try { await resetPassword(form.email); } catch { /* do not reveal whether the account exists */ }
    setState({ busy: false, error: '', info: 'If the account exists, a reset email has been sent.' });
  };
  return (
    <main className="flex min-h-screen items-center justify-center bg-navy p-4">
      <form onSubmit={submit} className="w-full max-w-sm space-y-4 rounded-2xl bg-white p-6 shadow-xl">
        <div className="flex items-center gap-3"><span className="rounded-xl bg-orange p-2 text-white"><Landmark /></span>
          <div><h1 className="font-bold text-navy">{import.meta.env.VITE_BANK_NAME || 'Cooperative Bank'}</h1><p className="text-xs text-slate-500">Collection & Agent Management</p></div></div>
        {['email', 'password'].map((k) => {
          const field = { name: k, label: k === 'email' ? 'Email' : 'Password', type: k, required: true };
          return <Label key={k} field={field}><Control field={field} value={form[k]} onChange={(v) => setForm({ ...form, [k]: v })} /></Label>;
        })}
        {state.error && <p role="alert" className="text-sm text-red-700">{state.error}</p>}
        {state.info && <p className="text-sm text-emerald-700">{state.info}</p>}
        <Button type="submit" variant="accent" busy={state.busy} className="w-full">Sign in</Button>
        <button type="button" onClick={forgot} className="w-full text-sm text-navy underline">Forgot password?</button>
      </form>
    </main>
  );
}
