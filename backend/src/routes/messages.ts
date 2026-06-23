import { FastifyInstance } from 'fastify';
import { authMiddleware } from '../auth/middleware';
import { quotaMiddleware } from '../auth/quota';
import { incrementUsage } from '../services/account';
import { prisma } from '../db';
import { generateMessage } from '../services/llm';

export async function messageRoutes(app: FastifyInstance) {
  app.post(
    '/api/messages/generate',
    {
      preHandler: [authMiddleware, quotaMiddleware('aiMessages')] as any,
      config: { rateLimit: { max: 20, timeWindow: '1 minute' } },
    },
    async (req: any, reply: any) => {
      const { lead_id, type } = req.body as { lead_id: string; type: string };
      if (!['email', 'whatsapp', 'call_script'].includes(type)) {
        return reply.status(400).send({ error: 'Tipo inválido' });
      }

      const { account_id } = req.chatwootUser;
      const lead = await prisma.lead.findFirst({
        where: { id: lead_id, campaign: { accountId: account_id } },
        include: { campaign: true },
      });
      if (!lead) return reply.status(404).send({ error: 'Lead não encontrado' });

      // Perfil do remetente (tela de Configurações) para personalizar a mensagem
      // e a assinatura. Pode não existir ainda — a geração lida com isso.
      const settings = await prisma.settings.findUnique({ where: { accountId: account_id } });

      const content = await generateMessage(
        type as 'email' | 'whatsapp' | 'call_script',
        lead.data as Record<string, unknown>,
        lead.campaign.filters as Record<string, unknown>,
        settings ?? undefined
      );

      const message = await prisma.message.create({ data: { leadId: lead_id, type, content } });
      // Só consome cota após o LLM responder com sucesso.
      await incrementUsage(account_id, 'aiMessages');
      return message;
    }
  );

  app.get<{ Params: { leadId: string } }>(
    '/api/messages/:leadId',
    { preHandler: authMiddleware as any },
    async (req: any, reply: any) => {
      const { account_id } = req.chatwootUser;
      // Confirma posse do lead antes de devolver as mensagens
      const owned = await prisma.lead.findFirst({
        where: { id: req.params.leadId, campaign: { accountId: account_id } },
        select: { id: true },
      });
      if (!owned) return reply.status(404).send({ error: 'Lead não encontrado' });

      return prisma.message.findMany({
        where: { leadId: req.params.leadId },
        orderBy: { createdAt: 'desc' },
      });
    }
  );
}
