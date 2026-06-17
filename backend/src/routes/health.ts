import { FastifyInstance } from 'fastify';
import { prisma } from '../db';

export async function healthRoutes(app: FastifyInstance) {
  app.get('/health', async () => {
    try {
      await prisma.$queryRaw`SELECT 1`;
      return { status: 'ok', db: 'ok', timestamp: new Date().toISOString() };
    } catch {
      return { status: 'degraded', db: 'error', timestamp: new Date().toISOString() };
    }
  });
}
