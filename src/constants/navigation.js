import { Banknote, BarChart3, Building2, CalendarCheck, Calculator, HandCoins, History, Landmark, LayoutDashboard, PiggyBank, Send, ShieldCheck, UserCog, Users, Wallet } from 'lucide-react';

const ALL = ['admin', 'accountant', 'agent'];
const STAFF = ['admin', 'accountant'];

export const NAV = [
  { to: '/', label: 'Dashboard', icon: LayoutDashboard, roles: ALL },
  { to: '/customers', label: 'Customers', icon: Users, roles: ALL },
  { to: '/agents', label: 'Agents', icon: UserCog, roles: STAFF },
  { to: '/pigmi', label: 'Pigmi Loans', icon: HandCoins, roles: ALL },
  { to: '/rd', label: 'RD Collections', icon: PiggyBank, roles: ALL },
  { to: '/fd', label: 'Fixed Deposits', icon: Landmark, roles: ALL },
  { to: '/daily-collections', label: 'Daily Collections', icon: Wallet, roles: ALL },
  { to: '/cash-withdrawals', label: 'Cash Withdrawals', icon: Banknote, roles: ALL },
  { to: '/neft-withdrawals', label: 'NEFT Withdrawals', icon: Send, roles: ALL },
  { to: '/bank-deposits', label: 'Bank Deposits', icon: Building2, roles: ALL },
  { to: '/cash-management', label: 'Cash Closing', icon: CalendarCheck, roles: ALL },
  { to: '/reports', label: 'Reports', icon: BarChart3, roles: ALL },
  { to: '/rules', label: 'Calculation Rules', icon: Calculator, roles: STAFF },
  { to: '/users', label: 'Users', icon: ShieldCheck, roles: ['admin'] },
  { to: '/audit', label: 'Audit Log', icon: History, roles: STAFF },
];
