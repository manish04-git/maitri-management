import { useEffect, useRef, useState } from 'react';
import { useAuth } from '../context/AuthContext';
import { watchDoc, watchQuery } from '../services/api';

const idle = { data: [], loading: true, error: null };
const strip = ({ data, loading, error }) => ({ data, loading, error }); // safe to spread into components

// Real-time query. Pass spec = null to skip.
export function useLive(name, spec) {
  const key = spec ? `${name}:${JSON.stringify(spec)}` : '';
  const [state, setState] = useState({ ...idle, key: '' });
  useEffect(() => {
    if (!spec) return setState({ data: [], loading: false, error: null, key });
    return watchQuery(name, spec,
      (data) => setState({ data, loading: false, error: null, key }),
      (error) => setState({ data: [], loading: false, error, key }));
  }, [key]); // eslint-disable-line react-hooks/exhaustive-deps
  return state.key === key ? strip(state) : idle; // never show rows belonging to a previous filter
}

export function useDoc(name, id) {
  const [state, setState] = useState({ data: null, loading: true, error: null });
  useEffect(() => {
    if (!id) return setState({ data: null, loading: false, error: null });
    setState({ data: null, loading: true, error: null });
    return watchDoc(name, id, (data) => setState({ data, loading: false, error: null }), (error) => setState({ data: null, loading: false, error }));
  }, [name, id]);
  return state;
}

// One-off async load (aggregates, reports).
export function useAsync(fn, deps) {
  const [state, setState] = useState({ data: null, loading: true, error: null });
  const run = useRef(0);
  useEffect(() => {
    const mine = ++run.current;
    setState((s) => ({ ...s, loading: true, error: null }));
    fn().then((data) => mine === run.current && setState({ data, loading: false, error: null }))
      .catch((error) => mine === run.current && setState({ data: null, loading: false, error }));
  }, deps); // eslint-disable-line react-hooks/exhaustive-deps
  return state;
}

export function useAgents() {
  const { isStaff, scope } = useAuth();
  const all = useLive('agents', isStaff ? { order: [['nameLower', 'asc']], limit: 500 } : null);
  const own = useDoc('agents', scope);
  const data = isStaff ? all.data : own.data ? [own.data] : [];
  return { data, loading: isStaff ? all.loading : own.loading, error: isStaff ? all.error : own.error };
}
export const agentOptions = (agents, activeOnly = true) =>
  agents.filter((a) => !activeOnly || a.status === 'ACTIVE').map((a) => [a.id, `${a.name} (${a.code})`]);
export const useRules = (product) => useLive('calcRules', { where: [['product', '==', product]], limit: 100 });
