import { FastifyInstance } from 'fastify';
import { authMiddleware } from '../auth/middleware';
import { prisma } from '../db';

// Campos editáveis do perfil do remetente. Filtramos o body por esta lista
// para nunca aceitar accountId/id vindos do cliente.
const FIELDS = [
  'senderName',
  'senderRole',
  'senderPhone',
  'senderEmail',
  'companyName',
  'companyWebsite',
  'promptExtra',
] as const;

function pick(body: Record<string, unknown>) {
  const out: Record<string, string | null> = {};
  for (const f of FIELDS) {
    if (f in body) {
      const v = body[f];
      out[f] = v == null || v === '' ? null : String(v).slice(0, 4000);
    }
  }
  return out;
}

export async function settingsRoutes(app: FastifyInstance) {
  app.get(
    '/api/settings',
    { preHandler: authMiddleware as any },
    async (req: any) => {
      const { account_id, name, email } = req.chatwootUser;
      const existing = await prisma.settings.findUnique({ where: { accountId: account_id } });
      if (existing) return existing;

      // Sem perfil ainda: devolve sugestões pré-preenchidas com o usuário do
      // Chatwoot logado (não persiste — só facilita o primeiro preenchimento).
      return {
        accountId: account_id,
        senderName: name || null,
        senderRole: null,
        senderPhone: null,
        senderEmail: email || null,
        companyName: null,
        companyWebsite: null,
        promptExtra: null,
        _suggested: true,
      };
    }
  );

  app.put(
    '/api/settings',
    { preHandler: authMiddleware as any },
    async (req: any) => {
      const { account_id } = req.chatwootUser;
      const data = pick((req.body || {}) as Record<string, unknown>);
      return prisma.settings.upsert({
        where: { accountId: account_id },
        create: { accountId: account_id, ...data },
        update: data,
      });
    }
  );
}
