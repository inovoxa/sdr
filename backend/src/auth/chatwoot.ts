import { Pool } from 'pg';

const chatwootPool = new Pool({
  connectionString: process.env.CHATWOOT_DATABASE_URL,
  max: 5,
  idleTimeoutMillis: 30000,
});

export interface ChatwootUser {
  id: number;
  name: string;
  email: string;
  account_id: number;
  role: string;
}

export async function validateChatwootToken(token: string): Promise<ChatwootUser | null> {
  try {
    // O Chatwoot guarda o token de acesso na tabela polimórfica access_tokens
    // (owner_type='User', owner_id=users.id, token=...), NÃO em users.access_token.
    const result = await chatwootPool.query<ChatwootUser>(
      `SELECT u.id, u.name, u.email, au.account_id, au.role
       FROM access_tokens at
       INNER JOIN users u ON u.id = at.owner_id AND at.owner_type = 'User'
       INNER JOIN account_users au ON au.user_id = u.id
       WHERE at.token = $1
         AND u.confirmed_at IS NOT NULL
       LIMIT 1`,
      [token.trim()]
    );
    const row = result.rows[0];
    if (!row) return null;
    // node-pg retorna bigint como string — força os campos numéricos para Int
    return {
      ...row,
      id: Number(row.id),
      account_id: Number(row.account_id),
    };
  } catch (err) {
    console.error('[chatwoot-auth] DB error:', err);
    return null;
  }
}
