import { FastifyInstance } from 'fastify';
import { authMiddleware } from '../auth/middleware';
import { streamIntakeMessage } from '../services/llm';
import { redis } from '../redis';
import { prisma } from '../db';
import { randomUUID } from 'crypto';

interface MessageBody {
  session_id?: string;
  message: string;
}

export async function intakeRoutes(app: FastifyInstance) {
  app.post<{ Body: MessageBody }>(
    '/api/intake/message',
    {
      preHandler: authMiddleware as any,
      config: { rateLimit: { max: 30, timeWindow: '1 minute' } },
    },
    async (req, reply) => {
      const { session_id, message } = req.body as MessageBody;
      const user = (req as any).chatwootUser;
      const { account_id, id: userId } = user;

      const sessionId = session_id || randomUUID();
      const redisKey = `sdr:intake:${sessionId}`;

      const raw = await redis.get(redisKey);
      const history: Array<{ role: 'user' | 'assistant'; content: string }> = raw
        ? JSON.parse(raw)
        : [];

      reply.raw.setHeader('Content-Type', 'text/event-stream');
      reply.raw.setHeader('Cache-Control', 'no-cache');
      reply.raw.setHeader('Connection', 'keep-alive');
      reply.raw.setHeader('X-Session-Id', sessionId);
      reply.raw.flushHeaders();

      let fullResponse = '';

      try {
        for await (const chunk of streamIntakeMessage(history, message)) {
          fullResponse += chunk;
          reply.raw.write(`data: ${JSON.stringify({ chunk })}\n\n`);
        }

        history.push({ role: 'user', content: message });
        history.push({ role: 'assistant', content: fullResponse });
        await redis.set(redisKey, JSON.stringify(history), 'EX', 1800);

        const filtersMatch = fullResponse.match(/<filters>([\s\S]*?)<\/filters>/);
        if (filtersMatch) {
          try {
            const filters = JSON.parse(filtersMatch[1]);
            const campaign = await prisma.campaign.create({
              data: {
                accountId: account_id,
                userId,
                name: filters.campaign_name || 'Nova Campanha',
                filters,
              },
            });
            reply.raw.write(
              `data: ${JSON.stringify({ done: true, campaign_id: campaign.id, filters })}\n\n`
            );
            await redis.del(redisKey);
          } catch {
            reply.raw.write(`data: ${JSON.stringify({ done: true })}\n\n`);
          }
        } else {
          reply.raw.write(`data: ${JSON.stringify({ done: true, session_id: sessionId })}\n\n`);
        }
      } catch {
        reply.raw.write(`data: ${JSON.stringify({ error: 'Erro ao processar mensagem' })}\n\n`);
      }

      reply.raw.end();
    }
  );
}
