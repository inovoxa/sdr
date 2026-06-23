import { useEffect, useState } from 'react';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { User, Building2, Sparkles, Check, Info } from 'lucide-react';
import { fetchSettings, saveSettings, Settings as TSettings } from '../lib/api';

const EMPTY: TSettings = {
  senderName: '',
  senderRole: '',
  senderPhone: '',
  senderEmail: '',
  companyName: '',
  companyWebsite: '',
  promptExtra: '',
};

function Field({
  label,
  value,
  onChange,
  placeholder,
  type = 'text',
}: {
  label: string;
  value: string;
  onChange: (v: string) => void;
  placeholder?: string;
  type?: string;
}) {
  return (
    <div>
      <label className="block text-xs font-medium text-gray-500 dark:text-gray-400 mb-1">{label}</label>
      <input
        type={type}
        value={value}
        onChange={(e) => onChange(e.target.value)}
        placeholder={placeholder}
        className="w-full px-3 py-2 text-sm rounded-lg border border-gray-200 bg-white text-gray-900 focus:outline-none focus:ring-2 focus:ring-indigo-500 dark:bg-gray-700 dark:border-gray-600 dark:text-gray-100"
      />
    </div>
  );
}

export default function Settings() {
  const qc = useQueryClient();
  const [form, setForm] = useState<TSettings>(EMPTY);
  const [saved, setSaved] = useState(false);

  const { data, isLoading } = useQuery({ queryKey: ['settings'], queryFn: fetchSettings });

  useEffect(() => {
    if (data) {
      setForm({
        senderName: data.senderName ?? '',
        senderRole: data.senderRole ?? '',
        senderPhone: data.senderPhone ?? '',
        senderEmail: data.senderEmail ?? '',
        companyName: data.companyName ?? '',
        companyWebsite: data.companyWebsite ?? '',
        promptExtra: data.promptExtra ?? '',
      });
    }
  }, [data]);

  const mut = useMutation({
    mutationFn: () => saveSettings(form),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ['settings'] });
      setSaved(true);
      setTimeout(() => setSaved(false), 2500);
    },
  });

  const set = (k: keyof TSettings) => (v: string) => setForm((f) => ({ ...f, [k]: v }));

  if (isLoading) {
    return (
      <div className="p-8 flex items-center justify-center">
        <div className="animate-spin w-8 h-8 border-2 border-indigo-600 border-t-transparent rounded-full" />
      </div>
    );
  }

  return (
    <div className="p-8 max-w-3xl">
      <div className="mb-6">
        <h1 className="text-2xl font-bold text-gray-900 dark:text-gray-100">Configurações</h1>
        <p className="text-sm text-gray-500 dark:text-gray-400">
          Seus dados aqui alimentam as mensagens geradas por IA (assinatura e identificação).
        </p>
      </div>

      {data?._suggested && (
        <div className="mb-6 flex items-start gap-2 rounded-lg bg-indigo-50 border border-indigo-100 px-4 py-3 text-sm text-indigo-700 dark:bg-indigo-500/10 dark:border-indigo-500/20 dark:text-indigo-300">
          <Info className="w-4 h-4 mt-0.5 shrink-0" />
          <span>
            Pré-preenchemos nome e e-mail com sua conta do Chatwoot. Revise, complete e clique em
            <strong> Salvar</strong> para começar a usar.
          </span>
        </div>
      )}

      <form
        onSubmit={(e) => {
          e.preventDefault();
          mut.mutate();
        }}
        className="space-y-6"
      >
        {/* Remetente */}
        <div className="card">
          <h3 className="font-semibold text-gray-900 dark:text-gray-100 mb-4 flex items-center gap-2">
            <User className="w-4 h-4" /> Seus dados (remetente)
          </h3>
          <div className="grid grid-cols-2 gap-4">
            <Field label="Nome" value={form.senderName ?? ''} onChange={set('senderName')} placeholder="Ex: Fabrício Muaca" />
            <Field label="Cargo" value={form.senderRole ?? ''} onChange={set('senderRole')} placeholder="Ex: Consultor de Vendas" />
            <Field label="Telefone / WhatsApp" value={form.senderPhone ?? ''} onChange={set('senderPhone')} placeholder="Ex: (11) 99999-9999" />
            <Field label="E-mail de retorno" value={form.senderEmail ?? ''} onChange={set('senderEmail')} placeholder="contato@inovoxa.com.br" type="email" />
          </div>
        </div>

        {/* Empresa */}
        <div className="card">
          <h3 className="font-semibold text-gray-900 dark:text-gray-100 mb-4 flex items-center gap-2">
            <Building2 className="w-4 h-4" /> Sua empresa
          </h3>
          <div className="grid grid-cols-2 gap-4">
            <Field label="Nome da empresa" value={form.companyName ?? ''} onChange={set('companyName')} placeholder="Ex: Inovoxa" />
            <Field label="Site da empresa" value={form.companyWebsite ?? ''} onChange={set('companyWebsite')} placeholder="https://inovoxa.com.br" />
          </div>
        </div>

        {/* Prompt */}
        <div className="card">
          <h3 className="font-semibold text-gray-900 dark:text-gray-100 mb-2 flex items-center gap-2">
            <Sparkles className="w-4 h-4" /> Instruções personalizadas (prompt)
          </h3>
          <p className="text-xs text-gray-500 dark:text-gray-400 mb-3">
            Texto livre adicionado ao prompt toda vez que a IA gera um email, WhatsApp ou script.
            Use para definir tom, proposta de valor, oferta ou call-to-action padrão.
          </p>
          <textarea
            value={form.promptExtra ?? ''}
            onChange={(e) => set('promptExtra')(e.target.value)}
            rows={5}
            placeholder={'Ex: Sempre mencione que oferecemos 7 dias grátis. Tom consultivo, sem ser insistente. Feche convidando para uma call de 15 minutos.'}
            className="w-full px-3 py-2 text-sm rounded-lg border border-gray-200 bg-white text-gray-900 focus:outline-none focus:ring-2 focus:ring-indigo-500 dark:bg-gray-700 dark:border-gray-600 dark:text-gray-100"
          />
        </div>

        <div className="flex items-center gap-3">
          <button type="submit" disabled={mut.isPending} className="btn-primary disabled:opacity-50">
            {mut.isPending ? 'Salvando...' : 'Salvar'}
          </button>
          {saved && (
            <span className="flex items-center gap-1 text-sm text-green-600 dark:text-green-400">
              <Check className="w-4 h-4" /> Salvo!
            </span>
          )}
          {mut.isError && <span className="text-sm text-red-600">Erro ao salvar. Tente novamente.</span>}
        </div>
      </form>
    </div>
  );
}
