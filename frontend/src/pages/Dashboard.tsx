import { useQuery } from '@tanstack/react-query';
import { Flame, Thermometer, Snowflake, TrendingUp, Target, Users } from 'lucide-react';
import { fetchStats, fetchCampaigns } from '../lib/api';
import { useNavigate } from 'react-router-dom';

export default function Dashboard() {
  const navigate = useNavigate();
  const { data: stats, isLoading } = useQuery({ queryKey: ['stats'], queryFn: fetchStats });
  const { data: campaigns } = useQuery({ queryKey: ['campaigns'], queryFn: fetchCampaigns });

  if (isLoading) {
    return (
      <div className="p-8 flex items-center justify-center h-full">
        <div className="animate-spin w-8 h-8 border-2 border-indigo-600 border-t-transparent rounded-full" />
      </div>
    );
  }

  const kpis = [
    {
      label: 'Hot',
      value: stats?.hot ?? 0,
      icon: Flame,
      color: 'text-red-600',
      bg: 'bg-red-50',
      border: 'border-red-200',
    },
    {
      label: 'Warm',
      value: stats?.warm ?? 0,
      icon: Thermometer,
      color: 'text-amber-600',
      bg: 'bg-amber-50',
      border: 'border-amber-200',
    },
    {
      label: 'Cold',
      value: stats?.cold ?? 0,
      icon: Snowflake,
      color: 'text-blue-600',
      bg: 'bg-blue-50',
      border: 'border-blue-200',
    },
    {
      label: 'Conversão',
      value: `${stats?.conversion_rate ?? 0}%`,
      icon: TrendingUp,
      color: 'text-green-600',
      bg: 'bg-green-50',
      border: 'border-green-200',
    },
  ];

  return (
    <div className="p-8">
      <div className="flex items-center justify-between mb-8">
        <div>
          <h1 className="text-2xl font-bold text-gray-900 dark:text-gray-100">Dashboard</h1>
          <p className="text-gray-500 text-sm">Visão geral das suas prospecções</p>
        </div>
        <button onClick={() => navigate('/nova-campanha')} className="btn-primary flex items-center gap-2">
          <Target className="w-4 h-4" />
          Nova Campanha
        </button>
      </div>

      {/* KPI Cards */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-4 mb-8">
        {kpis.map(({ label, value, icon: Icon, color, bg, border }) => (
          <div key={label} className={`card ${border} border`}>
            <div className="flex items-center justify-between">
              <div>
                <p className="text-sm text-gray-500">{label}</p>
                <p className={`text-3xl font-bold ${color}`}>{value}</p>
              </div>
              <div className={`${bg} p-3 rounded-xl`}>
                <Icon className={`w-6 h-6 ${color}`} />
              </div>
            </div>
          </div>
        ))}
      </div>

      {/* Stats row */}
      <div className="grid grid-cols-3 gap-4 mb-8">
        <div className="card text-center">
          <p className="text-3xl font-bold text-indigo-600">{stats?.total ?? 0}</p>
          <p className="text-sm text-gray-500 mt-1">Total de Leads</p>
        </div>
        <div className="card text-center">
          <p className="text-3xl font-bold text-indigo-600">{stats?.won ?? 0}</p>
          <p className="text-sm text-gray-500 mt-1">Convertidos</p>
        </div>
        <div className="card text-center">
          <p className="text-3xl font-bold text-indigo-600">{stats?.campaigns ?? 0}</p>
          <p className="text-sm text-gray-500 mt-1">Campanhas</p>
        </div>
      </div>

      {/* Campanhas ativas */}
      {campaigns && campaigns.length > 0 && (
        <div className="card">
          <div className="flex items-center gap-2 mb-4">
            <Users className="w-5 h-5 text-gray-400" />
            <h2 className="font-semibold text-gray-900 dark:text-gray-100">Campanhas Ativas</h2>
          </div>
          <div className="space-y-3">
            {campaigns.slice(0, 5).map((c: {id: string; name: string; _count: {leads: number}}) => (
              <div
                key={c.id}
                className="flex items-center justify-between p-3 bg-gray-50 rounded-lg cursor-pointer hover:bg-gray-100 transition-colors dark:bg-gray-700/50 dark:hover:bg-gray-700"
                onClick={() => navigate(`/leads?campaign_id=${c.id}`)}
              >
                <div>
                  <p className="font-medium text-sm text-gray-900 dark:text-gray-100">{c.name}</p>
                </div>
                <div className="flex items-center gap-3">
                  <span className="text-sm text-gray-500">{c._count.leads} leads</span>
                  <span className="text-indigo-600 text-sm">Ver →</span>
                </div>
              </div>
            ))}
          </div>
        </div>
      )}

      {(!campaigns || campaigns.length === 0) && (
        <div className="card text-center py-12">
          <Target className="w-12 h-12 text-gray-300 mx-auto mb-4" />
          <p className="text-gray-500 font-medium">Nenhuma campanha ainda</p>
          <p className="text-gray-400 text-sm mb-4">Crie sua primeira campanha para começar a prospectar</p>
          <button onClick={() => navigate('/nova-campanha')} className="btn-primary">
            Criar Campanha
          </button>
        </div>
      )}
    </div>
  );
}
