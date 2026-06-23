import { Outlet, NavLink, useNavigate } from 'react-router-dom';
import { LayoutDashboard, Target, Plus, Users, Settings, LogOut } from 'lucide-react';
import { useQuery } from '@tanstack/react-query';
import { clearToken } from '../lib/auth';
import { fetchAccount } from '../lib/api';

const navItems = [
  { to: '/', icon: LayoutDashboard, label: 'Dashboard', end: true },
  { to: '/campanhas', icon: Target, label: 'Campanhas' },
  { to: '/nova-campanha', icon: Plus, label: 'Nova Campanha' },
  { to: '/leads', icon: Users, label: 'Leads' },
  { to: '/configuracoes', icon: Settings, label: 'Configurações' },
];

const PLAN_LABEL: Record<string, string> = {
  trial: 'Trial',
  starter: 'Starter',
  pro: 'Pro',
};

function UsageBar({ label, used, limit }: { label: string; used: number; limit: number }) {
  const pct = limit > 0 ? Math.min(100, Math.round((used / limit) * 100)) : 0;
  const color = used >= limit ? 'bg-red-500' : pct >= 80 ? 'bg-amber-500' : 'bg-indigo-500';
  return (
    <div>
      <div className="flex justify-between text-[11px] text-gray-500 dark:text-gray-400 mb-0.5">
        <span>{label}</span>
        <span>{used}/{limit}</span>
      </div>
      <div className="w-full bg-gray-200 rounded-full h-1.5 dark:bg-gray-700">
        <div className={`h-1.5 rounded-full ${color}`} style={{ width: `${pct}%` }} />
      </div>
    </div>
  );
}

function PlanCard() {
  const { data } = useQuery({ queryKey: ['account'], queryFn: fetchAccount, staleTime: 60_000 });
  if (!data) return null;

  const trialDaysLeft =
    data.plan === 'trial' && data.trialEndsAt
      ? Math.max(0, Math.ceil((new Date(data.trialEndsAt).getTime() - Date.now()) / 86_400_000))
      : null;

  return (
    <div className="px-3 py-3 rounded-lg bg-gray-50 border border-gray-200 dark:bg-gray-700/40 dark:border-gray-700 space-y-2.5">
      <div className="flex items-center justify-between">
        <span className="text-xs font-semibold text-gray-700 dark:text-gray-200">
          Plano {PLAN_LABEL[data.plan] || data.plan}
        </span>
        {data.status !== 'active' ? (
          <span className="text-[10px] font-medium px-1.5 py-0.5 rounded bg-red-100 text-red-700 dark:bg-red-500/15 dark:text-red-400">
            {data.status === 'suspended' ? 'Suspensa' : 'Inativa'}
          </span>
        ) : trialDaysLeft !== null ? (
          <span className="text-[10px] font-medium px-1.5 py-0.5 rounded bg-amber-100 text-amber-700 dark:bg-amber-500/15 dark:text-amber-400">
            {trialDaysLeft}d restantes
          </span>
        ) : null}
      </div>
      <UsageBar label="Mensagens IA" used={data.usage.aiMessages} limit={data.limits.aiMessagesMonth} />
      <UsageBar label="Buscas" used={data.usage.searches} limit={data.limits.searchesMonth} />
    </div>
  );
}

export default function Layout() {
  const navigate = useNavigate();

  function handleLogout() {
    clearToken();
    navigate('/login');
  }

  return (
    <div className="min-h-screen flex">
      {/* Sidebar */}
      <aside className="w-64 bg-white border-r border-gray-200 flex flex-col dark:bg-gray-800 dark:border-gray-700">
        <div className="p-6 border-b border-gray-200 dark:border-gray-700">
          <div className="flex items-center gap-2">
            <div className="w-8 h-8 bg-indigo-600 rounded-lg flex items-center justify-center">
              <Target className="w-4 h-4 text-white" />
            </div>
            <div>
              <p className="font-bold text-gray-900 text-sm dark:text-gray-100">SDR Inovoxa</p>
              <p className="text-xs text-gray-500 dark:text-gray-400">Prospecção com IA</p>
            </div>
          </div>
        </div>

        <nav className="flex-1 p-4 space-y-1">
          {navItems.map(({ to, icon: Icon, label, end }) => (
            <NavLink
              key={to}
              to={to}
              end={end}
              className={({ isActive }) =>
                `flex items-center gap-3 px-3 py-2 rounded-lg text-sm font-medium transition-colors ${
                  isActive
                    ? 'bg-indigo-50 text-indigo-700 dark:bg-indigo-500/15 dark:text-indigo-300'
                    : 'text-gray-600 hover:bg-gray-100 hover:text-gray-900 dark:text-gray-400 dark:hover:bg-gray-700 dark:hover:text-gray-100'
                }`
              }
            >
              <Icon className="w-4 h-4" />
              {label}
            </NavLink>
          ))}
        </nav>

        <div className="p-4 border-t border-gray-200 dark:border-gray-700 space-y-3">
          <PlanCard />
          <button
            onClick={handleLogout}
            className="flex items-center gap-3 px-3 py-2 rounded-lg text-sm font-medium text-gray-600 hover:bg-gray-100 hover:text-gray-900 transition-colors w-full dark:text-gray-400 dark:hover:bg-gray-700 dark:hover:text-gray-100"
          >
            <LogOut className="w-4 h-4" />
            Sair
          </button>
        </div>
      </aside>

      {/* Content */}
      <main className="flex-1 overflow-auto">
        <Outlet />
      </main>
    </div>
  );
}
