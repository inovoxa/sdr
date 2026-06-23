import { useParams, useNavigate } from 'react-router-dom';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import {
  ArrowLeft, Flame, Thermometer, Snowflake, Phone, Mail,
  Globe, Instagram, Star, MessageSquare, Send, ChevronRight,
} from 'lucide-react';
import { fetchLead, updateStage, generateMessage, pushToChatwoot, fetchSettings, apiErrorMessage } from '../lib/api';
import { Link } from 'react-router-dom';
import { useState } from 'react';

const STAGES = [
  { value: 'new', label: 'Novo' },
  { value: 'contacted', label: 'Contatado' },
  { value: 'proposal', label: 'Proposta' },
  { value: 'won', label: 'Won' },
  { value: 'lost', label: 'Lost' },
];

const MSG_TYPES = [
  { value: 'email', label: '✉️ Email' },
  { value: 'whatsapp', label: '📱 WhatsApp' },
  { value: 'call_script', label: '📞 Script Ligação' },
];

function BandIcon({ band }: { band: string }) {
  if (band === 'hot') return <Flame className="w-5 h-5 text-red-500" />;
  if (band === 'warm') return <Thermometer className="w-5 h-5 text-amber-500" />;
  return <Snowflake className="w-5 h-5 text-blue-500" />;
}

export default function LeadCard() {
  const { id } = useParams<{ id: string }>();
  const navigate = useNavigate();
  const qc = useQueryClient();
  const [generatingType, setGeneratingType] = useState<string | null>(null);
  const [expandedMsg, setExpandedMsg] = useState<string | null>(null);
  const [pushingChatwoot, setPushingChatwoot] = useState(false);

  const { data: lead, isLoading } = useQuery({
    queryKey: ['lead', id],
    queryFn: () => fetchLead(id!),
    enabled: !!id,
  });

  const { data: settings } = useQuery({ queryKey: ['settings'], queryFn: fetchSettings });
  // Perfil "vazio" = ainda não salvo (sugestão do Chatwoot) ou sem nome/empresa.
  const profileIncomplete = !settings || settings._suggested || (!settings.senderName && !settings.companyName);

  const stageMut = useMutation({
    mutationFn: ({ stage }: { stage: string }) => updateStage(id!, stage),
    onSuccess: () => qc.invalidateQueries({ queryKey: ['lead', id] }),
  });

  async function handleGenerate(type: string) {
    setGeneratingType(type);
    try {
      await generateMessage(id!, type);
      qc.invalidateQueries({ queryKey: ['lead', id] });
      qc.invalidateQueries({ queryKey: ['account'] }); // atualiza o uso no badge
    } catch (err) {
      alert(apiErrorMessage(err, 'Erro ao gerar mensagem'));
    } finally {
      setGeneratingType(null);
    }
  }

  async function handlePushChatwoot() {
    setPushingChatwoot(true);
    try {
      await pushToChatwoot(id!);
      alert('✅ Lead enviado para o Chatwoot como contato!');
    } catch {
      alert('Erro ao enviar para Chatwoot');
    } finally {
      setPushingChatwoot(false);
    }
  }

  if (isLoading) {
    return (
      <div className="p-8 flex items-center justify-center">
        <div className="animate-spin w-8 h-8 border-2 border-indigo-600 border-t-transparent rounded-full" />
      </div>
    );
  }

  if (!lead) return <div className="p-8">Lead não encontrado</div>;

  const d = lead.data as Record<string, unknown>;

  return (
    <div className="p-8 max-w-4xl">
      {/* Header */}
      <div className="flex items-start gap-4 mb-8">
        <button onClick={() => navigate(-1)} className="p-2 hover:bg-gray-100 rounded-lg dark:hover:bg-gray-700">
          <ArrowLeft className="w-5 h-5 text-gray-600 dark:text-gray-300" />
        </button>
        <div className="flex-1">
          <div className="flex items-center gap-3 mb-1">
            <BandIcon band={lead.band} />
            <h1 className="text-2xl font-bold text-gray-900 dark:text-gray-100">
              {(d.nomeFantasia as string) || (d.razaoSocial as string)}
            </h1>
            <span className="text-2xl font-bold text-gray-300">{lead.score}/100</span>
          </div>
          <p className="text-gray-500">
            {d.razaoSocial as string} · CNPJ: {lead.cnpj}
          </p>
        </div>
        <button
          onClick={handlePushChatwoot}
          disabled={pushingChatwoot}
          className="btn-primary flex items-center gap-2 disabled:opacity-50"
        >
          <Send className="w-4 h-4" />
          {pushingChatwoot ? 'Enviando...' : 'Enviar ao Chatwoot'}
        </button>
      </div>

      <div className="grid grid-cols-3 gap-6">
        {/* Coluna principal */}
        <div className="col-span-2 space-y-6">
          {/* Contatos */}
          <div className="card">
            <h3 className="font-semibold text-gray-900 dark:text-gray-100 mb-4">Contatos</h3>
            <div className="grid grid-cols-2 gap-3">
              {d.telefone1 && (
                <div className="flex items-center gap-2 text-sm">
                  <Phone className="w-4 h-4 text-gray-400" />
                  <span>{d.telefone1 as string}</span>
                </div>
              )}
              {d.emailComercial && (
                <div className="flex items-center gap-2 text-sm">
                  <Mail className="w-4 h-4 text-gray-400" />
                  <span className="truncate">{d.emailComercial as string}</span>
                </div>
              )}
              {d.websiteUrl && (
                <div className="flex items-center gap-2 text-sm">
                  <Globe className="w-4 h-4 text-gray-400" />
                  <a
                    href={d.websiteUrl as string}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="text-indigo-600 hover:underline truncate"
                  >
                    {d.websiteUrl as string}
                  </a>
                </div>
              )}
              {d.instagramHandle && (
                <div className="flex items-center gap-2 text-sm">
                  <Instagram className="w-4 h-4 text-gray-400" />
                  <span>{d.instagramHandle as string}</span>
                </div>
              )}
              {d.googleMapsRating && (
                <div className="flex items-center gap-2 text-sm">
                  <Star className="w-4 h-4 text-amber-400" />
                  <span>
                    {d.googleMapsRating as number} ⭐ ({d.googleMapsReviews as number} avaliações)
                  </span>
                </div>
              )}
            </div>
          </div>

          {/* Dados da empresa */}
          <div className="card">
            <h3 className="font-semibold text-gray-900 dark:text-gray-100 mb-4">Empresa</h3>
            <div className="grid grid-cols-2 gap-3 text-sm">
              <div>
                <p className="text-gray-500 text-xs">Segmento</p>
                <p className="font-medium">{String(d.cnaeDesc ?? '—')}</p>
              </div>
              <div>
                <p className="text-gray-500 text-xs">Porte</p>
                <p className="font-medium">{String(d.porte ?? '—')}</p>
              </div>
              <div>
                <p className="text-gray-500 text-xs">Localização</p>
                <p className="font-medium">
                  {d.bairro ? `${String(d.bairro)}, ` : ''}{String(d.municipio ?? '')} - {String(d.uf ?? '')}
                </p>
              </div>
              <div>
                <p className="text-gray-500 text-xs">Funcionários</p>
                <p className="font-medium">{String(d.funcionariosFaixa ?? '—')}</p>
              </div>
              {d.socioNome1 && (
                <div>
                  <p className="text-gray-500 text-xs">Sócio Principal</p>
                  <p className="font-medium">
                    {String(d.socioNome1)} · {String(d.socioQualificacao1 ?? '')}
                  </p>
                </div>
              )}
            </div>
          </div>

          {/* Mensagens geradas */}
          <div className="card">
            <div className="flex items-center justify-between mb-4">
              <h3 className="font-semibold text-gray-900 dark:text-gray-100 flex items-center gap-2">
                <MessageSquare className="w-4 h-4" />
                Mensagens com IA
              </h3>
            </div>

            {profileIncomplete && (
              <div className="mb-4 text-xs text-amber-700 bg-amber-50 border border-amber-100 rounded-lg px-3 py-2 dark:bg-amber-500/10 dark:border-amber-500/20 dark:text-amber-400">
                As mensagens vão sair sem assinatura.{' '}
                <Link to="/configuracoes" className="font-medium underline">
                  Preencha seu perfil em Configurações
                </Link>{' '}
                para personalizar.
              </div>
            )}

            <div className="flex gap-2 mb-4">
              {MSG_TYPES.map(({ value, label }) => (
                <button
                  key={value}
                  onClick={() => handleGenerate(value)}
                  disabled={generatingType !== null}
                  className="btn-secondary text-sm disabled:opacity-50"
                >
                  {generatingType === value ? 'Gerando...' : `+ ${label}`}
                </button>
              ))}
            </div>

            {lead.messages && lead.messages.length > 0 ? (
              <div className="space-y-2">
                {lead.messages.map((msg: { id: string; type: string; content: string; createdAt: string }) => (
                  <div key={msg.id} className="border border-gray-200 rounded-lg overflow-hidden dark:border-gray-700">
                    <button
                      onClick={() => setExpandedMsg(expandedMsg === msg.id ? null : msg.id)}
                      className="w-full flex items-center justify-between px-4 py-3 bg-gray-50 text-sm font-medium text-gray-700 hover:bg-gray-100 dark:bg-gray-700/50 dark:text-gray-200 dark:hover:bg-gray-700"
                    >
                      <span>
                        {msg.type === 'email'
                          ? '✉️ Email'
                          : msg.type === 'whatsapp'
                          ? '📱 WhatsApp'
                          : '📞 Script'}{' '}
                        · {new Date(msg.createdAt).toLocaleDateString('pt-BR')}
                      </span>
                      <ChevronRight
                        className={`w-4 h-4 transition-transform ${
                          expandedMsg === msg.id ? 'rotate-90' : ''
                        }`}
                      />
                    </button>
                    {expandedMsg === msg.id && (
                      <div className="px-4 py-3">
                        <pre className="text-sm text-gray-700 whitespace-pre-wrap font-sans dark:text-gray-300">
                          {msg.content}
                        </pre>
                        <button
                          onClick={() => navigator.clipboard.writeText(msg.content)}
                          className="mt-2 text-xs text-indigo-600 hover:underline"
                        >
                          Copiar
                        </button>
                      </div>
                    )}
                  </div>
                ))}
              </div>
            ) : (
              <p className="text-sm text-gray-400">
                Nenhuma mensagem gerada. Clique em um botão acima.
              </p>
            )}
          </div>
        </div>

        {/* Coluna lateral */}
        <div className="space-y-6">
          {/* Pipeline */}
          <div className="card">
            <h3 className="font-semibold text-gray-900 dark:text-gray-100 mb-4">Pipeline</h3>
            <div className="space-y-2">
              {STAGES.map(({ value, label }) => (
                <button
                  key={value}
                  onClick={() => stageMut.mutate({ stage: value })}
                  className={`w-full text-left px-3 py-2 rounded-lg text-sm font-medium transition-colors ${
                    lead.stage === value
                      ? 'bg-indigo-600 text-white'
                      : 'bg-gray-100 text-gray-600 hover:bg-gray-200 dark:bg-gray-700 dark:text-gray-300 dark:hover:bg-gray-600'
                  }`}
                >
                  {label}
                </button>
              ))}
            </div>
          </div>

          {/* Score breakdown */}
          <div className="card">
            <h3 className="font-semibold text-gray-900 dark:text-gray-100 mb-3">Score</h3>
            <div className="space-y-2">
              <div className="flex justify-between text-sm">
                <span className="text-gray-500">Total</span>
                <span className="font-bold text-lg text-gray-900 dark:text-gray-100">{lead.score}/100</span>
              </div>
              <div className="w-full bg-gray-200 rounded-full h-2 dark:bg-gray-700">
                <div
                  className={`h-2 rounded-full ${
                    lead.band === 'hot'
                      ? 'bg-red-500'
                      : lead.band === 'warm'
                      ? 'bg-amber-500'
                      : 'bg-blue-500'
                  }`}
                  style={{ width: `${lead.score}%` }}
                />
              </div>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
