import { FastifyInstance } from 'fastify';
import { authMiddleware } from '../auth/middleware';
import { prisma } from '../db';
import { pushLeadToContacts } from '../services/chatwoot-api';

const VALID_STAGES = ['new', 'contacted', 'proposal', 'won', 'lost'];

export async function pipelineRoutes(app: FastifyInstance) {
  app.patch<{ Params: { id: string } }>(
    '/api/leads/:id/stage',
    { preHandler: authMiddleware as any },
    async (req: any, reply: any) => {
      const { stage, notes } = req.body as { stage: string; notes?: string };
      if (!VALID_STAGES.includes(stage)) {
        return reply.status(400).send({ error: 'Estágio inválido' });
      }

      const { account_id } = req.chatwootUser;
      // Garante que o lead pertence à conta do usuário antes de alterar
      const owned = await prisma.lead.findFirst({
        where: { id: req.params.id, campaign: { accountId: account_id } },
        select: { id: true },
      });
      if (!owned) return reply.status(404).send({ error: 'Lead não encontrado' });

      const lead = await prisma.lead.update({
        where: { id: req.params.id },
        data: { stage, ...(notes !== undefined && { notes }) },
        include: { campaign: true },
      });

      if (stage === 'won') {
        await pushLeadToContacts(account_id, {
          cnpj: lead.cnpj,
          score: lead.score,
          band: lead.band,
          data: lead.data as Record<string, unknown>,
        });
      }

      return lead;
    }
  );

  app.post<{ Params: { id: string } }>(
    '/api/leads/:id/push-chatwoot',
    { preHandler: authMiddleware as any },
    async (req: any, reply: any) => {
      const { account_id } = req.chatwootUser;
      const lead = await prisma.lead.findFirst({
        where: { id: req.params.id, campaign: { accountId: account_id } },
      });
      if (!lead) return reply.status(404).send({ error: 'Lead não encontrado' });

      const contact = await pushLeadToContacts(account_id, {
        cnpj: lead.cnpj,
        score: lead.score,
        band: lead.band,
        data: lead.data as Record<string, unknown>,
      });

      if (!contact) {
        return reply.status(500).send({ error: 'Falha ao criar contato no Chatwoot' });
      }

      return { ok: true, chatwoot_contact_id: contact.id };
    }
  );

  app.get(
    '/api/dashboard/stats',
    { preHandler: authMiddleware as any },
    async (req: any) => {
      const { account_id } = req.chatwootUser;
      const campaigns = await prisma.campaign.findMany({
        where: { accountId: account_id },
        select: { id: true },
      });
      const campaignIds = campaigns.map((c) => c.id);
      if (campaignIds.length === 0) {
        return { hot: 0, warm: 0, cold: 0, total: 0, won: 0, campaigns: 0, conversion_rate: '0.0' };
      }

      const [hot, warm, cold, won, total] = await Promise.all([
        prisma.lead.count({ where: { campaignId: { in: campaignIds }, band: 'hot' } }),
        prisma.lead.count({ where: { campaignId: { in: campaignIds }, band: 'warm' } }),
        prisma.lead.count({ where: { campaignId: { in: campaignIds }, band: 'cold' } }),
        prisma.lead.count({ where: { campaignId: { in: campaignIds }, stage: 'won' } }),
        prisma.lead.count({ where: { campaignId: { in: campaignIds } } }),
      ]);

      return {
        hot, warm, cold, total, won,
        campaigns: campaigns.length,
        conversion_rate: total > 0 ? ((won / total) * 100).toFixed(1) : '0.0',
      };
    }
  );
}
