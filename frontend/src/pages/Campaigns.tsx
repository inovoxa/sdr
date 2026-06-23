import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { useNavigate } from 'react-router-dom';
import { Plus, Trash2, Search, Target } from 'lucide-react';
import { fetchCampaigns, deleteCampaign, searchLeads, apiErrorMessage } from '../lib/api';
import { useState } from 'react';

export default function Campaigns() {
  const navigate = useNavigate();
  const qc = useQueryClient();
  const [searchingId, setSearchingId] = useState<string | null>(null);

  const { data: campaigns, isLoading } = useQuery({
    queryKey: ['campaigns'],
    queryFn: fetchCampaigns,
  });

  const deleteMut = useMutation({
    mutationFn: deleteCampaign,
    onSuccess: () => qc.invalidateQueries({ queryKey: ['campaigns'] }),
  });

  async function handleSearch(id: string) {
    setSearchingId(id);
    try {
      const result = await searchLeads(id);
      alert(`✅ ${result.total} leads encontrados (${result.hot} Hot)`);
      qc.invalidateQueries({ queryKey: ['campaigns'] });
      qc.invalidateQueries({ queryKey: ['account'] }); // atualiza o uso no badge
      navigate(`/leads?campaign_id=${id}`);
    } catch (err) {
      alert(apiErrorMessage(err, 'Erro ao buscar leads'));
    } finally {
      setSearchingId(null);
    }
  }

  if (isLoading) {
    return (
      <div className="p-8 flex items-center justify-center">
        <div className="animate-spin w-8 h-8 border-2 border-indigo-600 border-t-transparent rounded-full" />
      </div>
    );
  }

  return (
    <div className="p-8">
      <div className="flex items-center justify-between mb-8">
        <div>
          <h1 className="text-2xl font-bold text-gray-900 dark:text-gray-100">Campanhas</h1>
          <p className="text-gray-500 text-sm">Gerencie suas campanhas de prospecção</p>
        </div>
        <button onClick={() => navigate('/nova-campanha')} className="btn-primary flex items-center gap-2">
          <Plus className="w-4 h-4" />
          Nova Campanha
        </button>
      </div>

      {campaigns && campaigns.length > 0 ? (
        <div className="space-y-3">
          {campaigns.map((c: {id: string; name: string; createdAt: string; _count: {leads: number}; filters: Record<string, unknown>}) => {
            const filters = (c.filters as Record<string, unknown>) || {};
            const icp = (filters.icp as Record<string, unknown>) || {};
            return (
              <div key={c.id} className="card flex items-center justify-between">
                <div className="flex items-center gap-4">
                  <div className="w-10 h-10 bg-indigo-100 rounded-xl flex items-center justify-center">
                    <Target className="w-5 h-5 text-indigo-600" />
                  </div>
                  <div>
                    <p className="font-semibold text-gray-900 dark:text-gray-100">{c.name}</p>
                    <p className="text-sm text-gray-500">
                      {(icp.city as string) || '—'} {(icp.state as string) || ''} · {c._count.leads} leads
                    </p>
                    <p className="text-xs text-gray-400">
                      {new Date(c.createdAt).toLocaleDateString('pt-BR')}
                    </p>
                  </div>
                </div>

                <div className="flex items-center gap-2">
                  <button
                    onClick={() => navigate(`/leads?campaign_id=${c.id}`)}
                    className="btn-secondary text-sm"
                  >
                    Ver Leads
                  </button>
                  <button
                    onClick={() => handleSearch(c.id)}
                    disabled={searchingId === c.id}
                    className="btn-primary text-sm flex items-center gap-1 disabled:opacity-50"
                  >
                    <Search className="w-3 h-3" />
                    {searchingId === c.id ? 'Buscando...' : 'Buscar'}
                  </button>
                  <button
                    onClick={() => {
                      if (confirm('Excluir campanha e todos os leads?')) deleteMut.mutate(c.id);
                    }}
                    className="p-2 text-gray-400 hover:text-red-500 transition-colors"
                  >
                    <Trash2 className="w-4 h-4" />
                  </button>
                </div>
              </div>
            );
          })}
        </div>
      ) : (
        <div className="card text-center py-16">
          <Target className="w-12 h-12 text-gray-300 mx-auto mb-4" />
          <p className="text-gray-500 font-medium">Nenhuma campanha</p>
          <p className="text-gray-400 text-sm mb-4">Crie sua primeira campanha com o assistente IA</p>
          <button onClick={() => navigate('/nova-campanha')} className="btn-primary">
            Criar Campanha
          </button>
        </div>
      )}
    </div>
  );
}
