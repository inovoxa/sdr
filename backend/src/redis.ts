import { Redis } from 'ioredis';

const redisOptions = {
  host: process.env.REDIS_HOST || 'localhost',
  port: parseInt(process.env.REDIS_PORT || '6379'),
  maxRetriesPerRequest: null,
};

// Cliente Redis usado para: estado da conversa do assistente IA (intake)
// e store do rate limiter.
export const redis = new Redis(redisOptions);

export { redisOptions };
