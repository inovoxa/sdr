import Fastify from 'fastify';
import cors from '@fastify/cors';
import rateLimit from '@fastify/rate-limit';
import { Redis } from 'ioredis';
import { redisOptions } from './redis';
import { healthRoutes } from './routes/health';
import { intakeRoutes } from './routes/intake';
import { campaignRoutes } from './routes/campaigns';
import { leadRoutes } from './routes/leads';
import { pipelineRoutes } from './routes/pipeline';
import { messageRoutes } from './routes/messages';
import { settingsRoutes } from './routes/settings';
import { accountRoutes } from './routes/account';

async function start() {
  const app = Fastify({
    logger: {
      level: process.env.LOG_LEVEL || 'info',
    },
    bodyLimit: 10485760,
  });

  // CORS por allowlist: CORS_ORIGIN aceita lista separada por vírgula
  // (ex.: "https://sdr.inovoxa.com.br,https://crm.inovoxa.com.br").
  // "*" continua válido p/ dev, mas evite em produção.
  const corsOrigins = (process.env.CORS_ORIGIN || '*')
    .split(',')
    .map((o) => o.trim())
    .filter(Boolean);
  await app.register(cors, {
    origin: corsOrigins.includes('*') ? true : corsOrigins,
    methods: ['GET', 'POST', 'PATCH', 'DELETE', 'OPTIONS'],
    allowedHeaders: ['Content-Type', 'Authorization'],
  });

  // Rate limit global desligado (max alto); cada rota de IA define seu próprio
  // limite via config.rateLimit. Store no Redis para funcionar entre réplicas.
  await app.register(rateLimit, {
    global: false,
    redis: new Redis({ ...redisOptions, connectionName: 'sdr-ratelimit' }),
    keyGenerator: (req) => {
      const auth = req.headers.authorization || '';
      return auth ? auth.slice(7, 27) : req.ip; // identifica por token (prefixo) ou IP
    },
  });

  await app.register(healthRoutes);
  await app.register(intakeRoutes);
  await app.register(campaignRoutes);
  await app.register(leadRoutes);
  await app.register(pipelineRoutes);
  await app.register(messageRoutes);
  await app.register(settingsRoutes);
  await app.register(accountRoutes);

  const port = parseInt(process.env.PORT || '3000');

  try {
    await app.listen({ port, host: '0.0.0.0' });
    app.log.info(`SDR Backend rodando na porta ${port}`);
  } catch (err) {
    app.log.error(err);
    process.exit(1);
  }
}

start();
