import { Navigate, Route, Routes } from 'react-router-dom';
import { useAuth } from '../context/AuthContext';
import AdminLayout from '../layouts/AdminLayout';
import AgentLayout from '../layouts/AgentLayout';
import Agents, { AgentProfile } from '../pages/agents/Agents';
import AuditLogs from '../pages/audit/AuditLogs';
import BankDeposits from '../pages/bank-deposits/BankDeposits';
import CashManagement from '../pages/cash-management/CashManagement';
import CustomerProfile from '../pages/customers/CustomerProfile';
import Customers from '../pages/customers/Customers';
import DailyCollections from '../pages/daily-collections/DailyCollections';
import Dashboard from '../pages/dashboard/Dashboard';
import FixedDeposits from '../pages/fd/FixedDeposits';
import LoanDetail from '../pages/pigmi/LoanDetail';
import PigmiLoans from '../pages/pigmi/PigmiLoans';
import RdCollections from '../pages/rd/RdCollections';
import Reports from '../pages/reports/Reports';
import CalculationRules from '../pages/settings/CalculationRules';
import Users from '../pages/users/Users';
import CashWithdrawals from '../pages/withdrawals/CashWithdrawals';
import NeftWithdrawals from '../pages/withdrawals/NeftWithdrawals';

// Route guards are for usability only; Firestore rules and Cloud Functions enforce access.
function Only({ roles, children }) {
  const { role } = useAuth();
  return roles.includes(role) ? children : <Navigate to="/" replace />;
}
const staff = (el) => <Only roles={['admin', 'accountant']}>{el}</Only>;

export default function AppRoutes() {
  const { role } = useAuth();
  return (
    <Routes>
      <Route element={role === 'agent' ? <AgentLayout /> : <AdminLayout />}>
        <Route index element={<Dashboard />} />
        <Route path="customers" element={<Customers />} />
        <Route path="customers/:id" element={<CustomerProfile />} />
        <Route path="agents" element={staff(<Agents />)} />
        <Route path="agents/:id" element={staff(<AgentProfile />)} />
        <Route path="pigmi" element={<PigmiLoans />} />
        <Route path="pigmi/:id" element={<LoanDetail />} />
        <Route path="rd" element={<RdCollections />} />
        <Route path="fd" element={<FixedDeposits />} />
        <Route path="daily-collections" element={<DailyCollections />} />
        <Route path="cash-withdrawals" element={<CashWithdrawals />} />
        <Route path="neft-withdrawals" element={<NeftWithdrawals />} />
        <Route path="bank-deposits" element={<BankDeposits />} />
        <Route path="cash-management" element={<CashManagement />} />
        <Route path="reports" element={<Reports />} />
        <Route path="reports/:type" element={<Reports />} />
        <Route path="rules" element={staff(<CalculationRules />)} />
        <Route path="users" element={<Only roles={['admin']}><Users /></Only>} />
        <Route path="audit" element={staff(<AuditLogs />)} />
        <Route path="*" element={<Navigate to="/" replace />} />
      </Route>
    </Routes>
  );
}
