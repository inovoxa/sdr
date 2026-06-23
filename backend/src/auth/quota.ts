import { FastifyRequest, FastifyReply } from 'fastify';
import { ensureAccount, getUsage } from '../services/account';

// Mapeia a métrica mensal -> campo de limite na Account.
const LIMIT_FIELD = {
  aiMessages: 'maxAiMessagesMonth',
  searches: 'maxSearchesMonth',
} as const;

type MeteredMetric = keyof typeof LIMIT_FIELD;

/**
 * preHandler que (1) provisiona a conta, (2) bloqueia conta inativa/suspensa e
 * (3) barra a requisição se a cota mensal da métrica já estourou. Use APÓS o
 * authMiddleware (depende de req.chatwootUser). NÃO incrementa — o incremento é
 * feito na rota só quando a operação dá certo (evita queimar cota em erro).
 */
export function quotaMiddleware(metric: MeteredMetric) {
  return async (req: FastifyRequest, reply: FastifyReply) => {
    const { account_id } = (req as any).chatwootUser;
    const account = await ensureAccount(account_id);

    if (account.status !== 'active') {
      return reply.status(402).send({
        error: 'Conta suspensa ou inativa. Verifique sua assinatura.',
        status: account.status,
      });
    }

    const usage = await getUsage(account_id);
    const limit = (account as any)[LIMIT_FIELD[metric]] as number;
    const used = (usage as any)[metric] as number;
    if (used >= limit) {
      return reply.status(429).send({
        error: 'Limite do plano atingido para este mês.',
        metric,
        limit,
        used,
        plan: account.plan,
      });
    }
  };
}
