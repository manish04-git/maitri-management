import { Button, Skeleton } from './components/common/ui';
import { useAuth } from './context/AuthContext';
import Login from './pages/authentication/Login';
import AppRoutes from './routes/AppRoutes';

export default function App() {
  const { loading, user, profile, error, logout } = useAuth();
  if (loading) return <div className="mx-auto max-w-md p-10"><Skeleton /></div>;
  if (!user) return <Login />;
  if (!profile?.active) return <div className="mx-auto max-w-md space-y-4 p-10 text-center"><p>{error}</p><Button onClick={logout}>Sign out</Button></div>;
  return <AppRoutes />;
}
