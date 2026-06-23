import { FastifyInstance } from 'fastify';
import { authMiddleware } from '../auth/middleware';
import { ensureAccount, getUsage, currentPeriod, isAdmin } from '../services/account';

export async function accountRoutes(app: FastifyInstance) {
  // Plano + uso do mês da própria conta. Usado pela UI p/ mostrar "X de Y".
  app.get(
    '/api/account',
    { preHandler: authMiddleware as any },
    async (req: any) => {
      const { account_id } = req.chatwootUser;
      const account = await ensureAccount(account_id);
      const usage = await getUsage(account_id);
      return {
        accountId: account.accountId,
        plan: account.plan,
        status: account.status,
        trialEndsAt: account.trialEndsAt,
        isAdmin: isAdmin(account_id),
        period: currentPeriod(),
        limits: {
          campaigns: account.maxCampaigns,
          leadsMonth: account.maxLeadsMonth,
          aiMessagesMonth: account.maxAiMessagesMonth,
          searchesMonth: account.maxSearchesMonth,
        },
        usage: {
          aiMessages: usage.aiMessages,
          searches: usage.searches,
          leadsCreated: usage.leadsCreated,
        },
      };
    }
  );
}
