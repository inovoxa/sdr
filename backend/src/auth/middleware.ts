import { FastifyRequest, FastifyReply } from 'fastify';
import { validateChatwootToken, ChatwootUser } from './chatwoot';

declare module 'fastify' {
  interface FastifyRequest {
    chatwootUser: ChatwootUser;
  }
}

export async function authMiddleware(req: FastifyRequest, reply: FastifyReply) {
  const auth = req.headers.authorization;
  if (!auth || !auth.startsWith('Bearer ')) {
    return reply.status(401).send({ error: 'Token não fornecido' });
  }

  const token = auth.slice(7);
  const user = await validateChatwootToken(token);
  if (!user) {
    return reply.status(401).send({ error: 'Token inválido ou usuário não confirmado' });
  }

  req.chatwootUser = user;
}
