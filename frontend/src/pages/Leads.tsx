import { useQuery } from '@tanstack/react-query';
import { useNavigate, useSearchParams } from 'react-router-dom';
import { Flame, Thermometer, Snowflake, ChevronRight } from 'lucide-react';
import { fetchLeads } from '../lib/api';
import { useState } from 'react';

const STAGES = [
  { value: '', label: 'Todos' },
  { value: 'new', label: 'Novo' },
  { value: 'contacted', label: 'Contatado' },
  { value: 'proposal', label: 'Proposta' },
  { value: 'won', label: 'Won' },
  { value: 'lost', label: 'Lost' },
];

const BANDS = [
  { value: '', label: 'Todos' },
  { value: 'hot', label: '🔴 Hot' },
  { value: 'warm', label: '🟡 Warm' },
  { value: 'cold', label: '🔵 Cold' },
];

function BandIcon({ band }: { band: string }) {
  if (band === 'hot') return <Flame className="w-4 h-4 text-red-500" />;
  if (band === 'warm') return <Thermometer className="w-4 h-4 text-amber-500" />;
  return <Snowflake className="w-4 h-4 text-blue-500" />;
}

function BandBadge({ band }: { band: string }) {
  const cls = band === 'hot' ? 'badge-hot' : band === 'warm' ? 'badge-warm' : 'badge-cold';
  return <span className={cls}>{band.toUpperCase()}</span>;
}

const STAGE_LABELS: Record<string, string> = {
  new: 'Novo',
  contacted: 'Contatado',
  proposal: 'Proposta',
  won: 'Won',
  lost: 'Lost',
};

export default function Leads() {
  const navigate = useNavigate();
  const [params] = useSearchParams();
  const campaignId = params.get('campaign_id') || '';
  const [band, setBand] = useState('');
  const [stage, setStage] = useState('');

  const { data, isLoading } = useQuery({
    queryKey: ['leads', campaignId, band, stage],
    queryFn: () =>
      fetchLeads({
        campaign_id: campaignId,
        ...(band && { band }),
        ...(stage && { stage }),
      }),
    enabled: !!campaignId,
  });

  return (
    <div className="p-8">
      <div className="mb-6">
        <h1 className="text-2xl font-bold text-gray-900 dark:text-gray-100">Leads</h1>
        <p className="text-gray-500 text-sm">{data?.total ?? 0} leads encontrados</p>
      </div>

      {!campaignId && (
        <div className="card text-center py-12">
          <p className="text-gray-500">Selecione uma campanha para ver os leads</p>
          <button onClick={() => navigate('/campanhas')} className="btn-primary mt-4">
            Ver Campanhas
          </button>
        </div>
      )}

      {campaignId && (
        <>
          {/* Filtros */}
          <div className="flex gap-3 mb-6 flex-wrap">
            <div className="flex gap-1 bg-white border border-gray-200 rounded-lg p-1 dark:bg-gray-800 dark:border-gray-700">
              {BANDS.map((b) => (
                <button
                  key={b.value}
                  onClick={() => setBand(b.value)}
                  className={`px-3 py-1 rounded text-sm font-medium transition-colors ${
                    band === b.value ? 'bg-indigo-600 text-white' : 'text-gray-600 hover:bg-gray-100 dark:text-gray-300 dark:hover:bg-gray-700'
                  }`}
                >
                  {b.label}
                </button>
              ))}
            </div>
            <select
              value={stage}
              onChange={(e) => setStage(e.target.value)}
              className="border border-gray-200 rounded-lg px-3 py-1.5 text-sm bg-white dark:bg-gray-800 dark:border-gray-700 dark:text-gray-100"
            >
              {STAGES.map((s) => (
                <option key={s.value} value={s.value}>
                  {s.label}
                </option>
              ))}
            </select>
          </div>

          {isLoading ? (
            <div className="flex justify-center py-12">
              <div className="animate-spin w-8 h-8 border-2 border-indigo-600 border-t-transparent rounded-full" />
            </div>
          ) : (
            <div className="space-y-2">
              {data?.leads?.map((lead: {
                id: string;
                cnpj: string;
                score: number;
                band: string;
                stage: string;
                data: Record<string, unknown>;
                _count: { messages: number };
              }) => {
                const d = lead.data as Record<string, unknown>;
                return (
                  <div
                    key={lead.id}
                    onClick={() => navigate(`/leads/${lead.id}`)}
                    className="card flex items-center justify-between cursor-pointer hover:border-indigo-300 transition-colors"
                  >
                    <div className="flex items-center gap-4">
                      <BandIcon band={lead.band} />
                      <div>
                        <p className="font-medium text-gray-900 dark:text-gray-100">
                          {(d.nomeFantasia as string) || (d.razaoSocial as string)}
                        </p>
                        <p className="text-sm text-gray-500">
                          {d.municipio as string}, {d.uf as string} · {d.cnaeDesc as string}
                        </p>
                      </div>
                    </div>
                    <div className="flex items-center gap-3">
                      <BandBadge band={lead.band} />
                      <span className="text-sm font-bold text-gray-700 dark:text-gray-200">{lead.score}</span>
                      <span className="text-xs text-gray-400 bg-gray-100 px-2 py-1 rounded dark:bg-gray-700 dark:text-gray-400">
                        {STAGE_LABELS[lead.stage] || lead.stage}
                      </span>
                      {lead._count.messages > 0 && (
                        <span className="text-xs text-indigo-600 bg-indigo-50 px-2 py-1 rounded">
                          {lead._count.messages} msg
                        </span>
                      )}
                      <ChevronRight className="w-4 h-4 text-gray-400" />
                    </div>
                  </div>
                );
              })}

              {(!data?.leads || data.leads.length === 0) && (
                <div className="card text-center py-12">
                  <p className="text-gray-500">Nenhum lead encontrado com esses filtros</p>
                </div>
              )}
            </div>
          )}
        </>
      )}
    </div>
  );
}
