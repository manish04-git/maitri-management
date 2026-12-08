import { useAuth } from '../context/AuthContext';
import AppShell from './AppShell';
export default function AdminLayout() {
  const { role } = useAuth();
  return <AppShell title={role === 'admin' ? 'Administration' : 'Accounts Desk'} />;
}
