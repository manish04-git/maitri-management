import { createContext, useContext, useEffect, useState } from 'react';
import { watchDoc } from '../services/api';
import { logout, observeAuth } from '../services/authService';

const Ctx = createContext(null);
export const useAuth = () => useContext(Ctx);

export function AuthProvider({ children }) {
  const [state, setState] = useState({ loading: true, user: null, profile: null, error: '' });
  useEffect(() => {
    let stop = () => {};
    const unsubscribe = observeAuth((user) => {
      stop();
      if (!user) return setState({ loading: false, user: null, profile: null, error: '' });
      setState((s) => ({ ...s, loading: true, user }));
      stop = watchDoc('users', user.uid,
        (profile) => setState({ loading: false, user, profile, error: profile?.active ? '' : 'This login has no active profile. Contact your administrator.' }),
        (e) => setState({ loading: false, user, profile: null, error: e.message }));
    });
    return () => { stop(); unsubscribe(); };
  }, []);

  const p = state.profile;
  const value = {
    ...state,
    logout,
    role: p?.role,
    isAdmin: p?.role === 'admin',
    isStaff: p?.role === 'admin' || p?.role === 'accountant',
    scope: p?.role === 'agent' ? p.agentId : '',
    can: (permission) => p?.role === 'admin' || !!p?.permissions?.[permission],
  };
  return <Ctx.Provider value={value}>{children}</Ctx.Provider>;
}
