import { FastifyInstance } from 'fastify';
import { authMiddleware } from '../auth/middleware';
import { prisma } from '../db';

export async function campaignRoutes(app: FastifyInstance) {
  app.get(
    '/api/campaigns',
    { preHandler: authMiddleware as any },
    async (req: any) => {
      const { account_id } = req.chatwootUser;
      return prisma.campaign.findMany({
        where: { accountId: account_id },
        orderBy: { createdAt: 'desc' },
        include: { _count: { select: { leads: true } } },
      });
    }
  );

  app.delete<{ Params: { id: string } }>(
    '/api/campaigns/:id',
    { preHandler: authMiddleware as any },
    async (req: any, reply: any) => {
      const { account_id } = req.chatwootUser;
      const campaign = await prisma.campaign.findFirst({
        where: { id: req.params.id, accountId: account_id },
      });
      if (!campaign) return reply.status(404).send({ error: 'Campanha não encontrada' });
      await prisma.campaign.delete({ where: { id: req.params.id } });
      return { ok: true };
    }
  );
}
