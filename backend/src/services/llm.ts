import OpenAI from 'openai';

// Provedor de LLM: "openai" (padrão) ou "openrouter".
// OpenRouter é compatível com a API da OpenAI — basta trocar baseURL + key.
const PROVIDER = (process.env.LLM_PROVIDER || 'openai').toLowerCase();

const PROVIDER_CONFIG = {
  openai: {
    apiKey: process.env.OPENAI_API_KEY,
    baseURL: undefined as string | undefined,
    defaultModel: 'gpt-4o-mini',
  },
  openrouter: {
    apiKey: process.env.OPENROUTER_API_KEY,
    baseURL: 'https://openrouter.ai/api/v1',
    defaultModel: 'openai/gpt-4o-mini',
  },
};

const active = PROVIDER_CONFIG[PROVIDER as keyof typeof PROVIDER_CONFIG] || PROVIDER_CONFIG.openai;

const openai = new OpenAI({
  apiKey: active.apiKey,
  baseURL: active.baseURL,
  defaultHeaders:
    PROVIDER === 'openrouter'
      ? {
          'HTTP-Referer': process.env.SDR_DOMAIN
            ? `https://${process.env.SDR_DOMAIN}`
            : 'https://sdr.inovoxa.com.br',
          'X-Title': 'SDR Inovoxa',
        }
      : undefined,
});

const MODEL = process.env.LLM_MODEL || process.env.OPENAI_MODEL || active.defaultModel;

const INTAKE_SYSTEM_PROMPT = `Você é um assistente SDR especializado em prospecção B2B no Brasil.
Seu trabalho é conduzir uma entrevista rápida (máximo 6 perguntas) para entender o produto/serviço,
o perfil do cliente ideal (ICP) e os critérios de busca.

Seja direto e objetivo. Use linguagem informal e profissional em PT-BR.

Perguntas obrigatórias (adapte conforme o que já foi respondido):
1. O que você vende? (produto ou serviço, em uma frase)
2. Para que tipo de empresa você vende? (segmento/setor)
3. Em qual cidade e estado você quer prospectar?
4. Qual o porte ideal? (MEI, ME, EPP, médio, grande)
5. Qual o ticket médio da sua venda?
6. Existe algum critério que ELIMINA um lead? (ex: empresas com menos de 1 ano)

Regras:
- Se o usuário já informou algum dado, não repita a pergunta.
- Seja empático e mostre que entendeu a resposta antes de fazer a próxima pergunta.
- Quando tiver todas as informações necessárias (mínimo: produto + segmento + cidade),
  encerre com o JSON entre as tags <filters> e </filters>.
- O JSON deve seguir exatamente este formato:
{
  "campaign_name": "string descritiva",
  "product_description": "string",
  "icp": {
    "segment": ["array", "de", "segmentos"],
    "city": "string",
    "state": "UF",
    "company_size": ["ME", "EPP"],
    "company_age_years_min": 1
  },
  "ticket": {
    "avg_brl": 0,
    "model": "avulso|recorrente_mensal|recorrente_anual"
  }
}`;

export async function* streamIntakeMessage(
  history: Array<{ role: 'user' | 'assistant'; content: string }>,
  userMessage: string
): AsyncGenerator<string> {
  const messages = [
    { role: 'system' as const, content: INTAKE_SYSTEM_PROMPT },
    ...history,
    { role: 'user' as const, content: userMessage },
  ];

  const stream = await openai.chat.completions.create({
    model: MODEL,
    messages,
    stream: true,
    temperature: 0.7,
    max_tokens: 600,
  });

  for await (const chunk of stream) {
    const delta = chunk.choices[0]?.delta?.content || '';
    if (delta) yield delta;
  }
}

export async function generateMessage(
  type: 'email' | 'whatsapp' | 'call_script',
  leadData: Record<string, unknown>,
  campaignContext: Record<string, unknown>
): Promise<string> {
  const typeInstructions = {
    email: `Escreva um email B2B de primeiro contato. Tom profissional mas próximo.
             Máximo 120 palavras. Inclua: assunto na primeira linha (Assunto: ...), depois o corpo.`,
    whatsapp: `Escreva uma mensagem de WhatsApp de primeiro contato. Tom informal.
                Máximo 3 linhas. Use emoji com moderação.`,
    call_script: `Escreva um script de ligação. Formato: Abertura → Gancho → Proposta →
                   2 Objeções comuns com respostas → CTA. Tom consultivo.`,
  };

  const prompt = `
Você é um SDR especialista em vendas B2B no Brasil.
Use APENAS os dados fornecidos. Nunca invente informações.

DADOS DO LEAD:
${JSON.stringify(leadData, null, 2)}

PRODUTO/CONTEXTO:
${JSON.stringify(campaignContext, null, 2)}

INSTRUÇÃO: ${typeInstructions[type]}
`;

  const response = await openai.chat.completions.create({
    model: MODEL,
    messages: [{ role: 'user', content: prompt }],
    temperature: 0.8,
    max_tokens: 500,
  });

  return response.choices[0]?.message?.content || '';
}
