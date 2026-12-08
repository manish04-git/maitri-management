import { LogOut, Menu, X } from 'lucide-react';
import { useEffect, useState } from 'react';
import { NavLink, Outlet, useLocation } from 'react-router-dom';
import ErrorBoundary from '../components/common/ErrorBoundary';
import { Notice } from '../components/common/ui';
import { NAV } from '../constants/navigation';
import { useAuth } from '../context/AuthContext';

export default function AppShell({ title }) {
  const { profile, role, logout } = useAuth();
  const { pathname } = useLocation();
  const [open, setOpen] = useState(false);
  const [online, setOnline] = useState(navigator.onLine);
  useEffect(() => setOpen(false), [pathname]);
  useEffect(() => {
    const update = () => setOnline(navigator.onLine);
    window.addEventListener('online', update);
    window.addEventListener('offline', update);
    return () => { window.removeEventListener('online', update); window.removeEventListener('offline', update); };
  }, []);
  return (
    <div className="min-h-screen bg-canvas text-slate-800">
      {open && <div className="fixed inset-0 z-20 bg-black/40 lg:hidden" onClick={() => setOpen(false)} />}
      <aside className={`fixed inset-y-0 left-0 z-30 flex w-64 flex-col bg-navy text-white transition-transform lg:translate-x-0 ${open ? 'translate-x-0' : '-translate-x-full'}`}>
        <div className="flex items-center justify-between p-4">
          <span className="font-bold">{import.meta.env.VITE_BANK_NAME || 'Cooperative Bank'}</span>
          <button type="button" className="p-2 lg:hidden" onClick={() => setOpen(false)} aria-label="Close menu"><X className="h-5 w-5" /></button>
        </div>
        <nav className="flex-1 space-y-1 overflow-y-auto px-2 pb-4">
          {NAV.filter((n) => n.roles.includes(role)).map(({ to, label, icon: Icon }) => (
            <NavLink key={to} to={to} end={to === '/'} className={({ isActive }) => `flex items-center gap-3 rounded-lg px-3 py-2.5 text-sm ${isActive ? 'bg-orange font-semibold' : 'hover:bg-white/10'}`}>
              <Icon className="h-4 w-4" />{label}
            </NavLink>))}
        </nav>
      </aside>
      <div className="lg:pl-64">
        <header className="sticky top-0 z-10 flex items-center gap-3 border-b border-slate-200 bg-white px-4 py-2">
          <button type="button" className="p-2 lg:hidden" onClick={() => setOpen(true)} aria-label="Open menu"><Menu /></button>
          <span className="text-sm font-semibold text-navy">{title}</span>
          <div className="ml-auto text-right text-xs"><p className="font-semibold">{profile.name}</p><p className="capitalize text-slate-500">{role}</p></div>
          <button type="button" onClick={logout} className="flex items-center gap-1 rounded-lg border px-3 py-2 text-sm" aria-label="Logout"><LogOut className="h-4 w-4" /><span className="hidden sm:inline">Logout</span></button>
        </header>
        <main className="mx-auto max-w-7xl space-y-4 p-3 sm:p-6">
          {!online && <Notice>You are offline. Entries cannot be saved until the connection returns.</Notice>}
          <ErrorBoundary key={pathname}><Outlet /></ErrorBoundary>
        </main>
      </div>
    </div>
  );
}
