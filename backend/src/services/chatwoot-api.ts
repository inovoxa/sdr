const CHATWOOT_URL = process.env.CHATWOOT_API_URL || '';
const CHATWOOT_TOKEN = process.env.CHATWOOT_API_TOKEN || '';

interface ContactPayload {
  name: string;
  phone_number?: string;
  email?: string;
  company_name?: string;
  identifier?: string;
  additional_attributes?: Record<string, unknown>;
}

/**
 * Normaliza telefone para o formato E.164 que o Chatwoot exige (+55DDDNUMERO).
 * Aceita formatos brasileiros comuns ("(19) 3232-1234", "11 99999-8888", etc).
 * Retorna undefined se não der pra normalizar com segurança — melhor mandar
 * sem telefone do que tomar 422 e perder o contato inteiro.
 */
function toE164BR(raw?: string): string | undefined {
  if (!raw) return undefined;
  let digits = raw.replace(/\D/g, '');
  if (!digits) return undefined;
  // já vem com código do país (55 + DDD + 8/9 dígitos = 12 ou 13)
  if (digits.startsWith('55') && (digits.length === 12 || digits.length === 13)) {
    // ok, mantém
  } else if (digits.length === 10 || digits.length === 11) {
    // DDD + número (fixo 10, celular 11) -> prefixa 55
    digits = '55' + digits;
  } else {
    return undefined; // tamanho inesperado: não arrisca
  }
  return '+' + digits;
}

/** Busca um contato existente pelo identifier (usado quando o create dá 422 de duplicado). */
async function findContactByIdentifier(
  accountId: number,
  identifier: string
): Promise<{ id: number } | null> {
  try {
    const url = `${CHATWOOT_URL}/api/v1/accounts/${accountId}/contacts/search?q=${encodeURIComponent(identifier)}`;
    const resp = await fetch(url, {
      headers: { 'api_access_token': CHATWOOT_TOKEN },
    });
    if (!resp.ok) return null;
    const json = await resp.json() as { payload?: Array<{ id: number; identifier?: string }> };
    const match = (json.payload || []).find((c) => c.identifier === identifier);
    return match ? { id: match.id } : null;
  } catch {
    return null;
  }
}

export async function pushLeadToContacts(
  accountId: number,
  lead: Record<string, unknown>
): Promise<{ id: number } | null> {
  if (!CHATWOOT_URL || !CHATWOOT_TOKEN) {
    console.warn('[chatwoot-api] CHATWOOT_API_URL ou CHATWOOT_API_TOKEN não configurados');
    return null;
  }

  const data = lead.data as Record<string, unknown>;
  const identifier = `cnpj-${lead.cnpj}`;

  const payload: ContactPayload = {
    name: (data.nomeFantasia as string) || (data.razaoSocial as string) || 'Lead SDR',
    phone_number: toE164BR(data.telefone1 as string),
    email: (data.emailComercial as string) || undefined,
    company_name: (data.razaoSocial as string) || undefined,
    identifier,
    additional_attributes: {
      cnpj: lead.cnpj,
      municipio: data.municipio,
      uf: data.uf,
      score: lead.score,
      band: lead.band,
      fonte: 'SDR Module',
    },
  };

  try {
    const resp = await fetch(`${CHATWOOT_URL}/api/v1/accounts/${accountId}/contacts`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'api_access_token': CHATWOOT_TOKEN,
      },
      body: JSON.stringify(payload),
    });

    if (!resp.ok) {
      const text = await resp.text();
      // 422 costuma ser duplicado (identifier/telefone já cadastrado): trata como
      // sucesso idempotente, devolvendo o contato que já existe.
      if (resp.status === 422) {
        const existing = await findContactByIdentifier(accountId, identifier);
        if (existing) return existing;
      }
      console.error('[chatwoot-api] Erro ao criar contato:', resp.status, text);
      return null;
    }

    const json = await resp.json() as { payload?: { contact?: { id: number } }; id?: number };
    const id = json.payload?.contact?.id ?? json.id;
    if (typeof id !== 'number') {
      console.error('[chatwoot-api] Resposta sem id de contato:', JSON.stringify(json));
      return null;
    }
    return { id };
  } catch (err) {
    console.error('[chatwoot-api] Erro de rede:', err);
    return null;
  }
}
