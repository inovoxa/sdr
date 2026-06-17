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

export async function pushLeadToContacts(
  accountId: number,
  lead: Record<string, unknown>
): Promise<{ id: number } | null> {
  if (!CHATWOOT_URL || !CHATWOOT_TOKEN) {
    console.warn('[chatwoot-api] CHATWOOT_API_URL ou CHATWOOT_API_TOKEN não configurados');
    return null;
  }

  const data = lead.data as Record<string, unknown>;

  const payload: ContactPayload = {
    name: (data.nomeFantasia as string) || (data.razaoSocial as string) || 'Lead SDR',
    phone_number: (data.telefone1 as string) || undefined,
    email: (data.emailComercial as string) || undefined,
    company_name: (data.razaoSocial as string) || undefined,
    identifier: `cnpj-${lead.cnpj}`,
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
      console.error('[chatwoot-api] Erro ao criar contato:', resp.status, text);
      return null;
    }

    const json = await resp.json() as { id: number };
    return json;
  } catch (err) {
    console.error('[chatwoot-api] Erro de rede:', err);
    return null;
  }
}
