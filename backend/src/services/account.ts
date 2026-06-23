import { prisma } from '../db';

// Definição dos planos. Os limites são copiados (snapshot) para a tabela Account
// quando a conta é provisionada/atualizada — assim mudar um plano aqui não altera
// retroativamente quem já está em outro, e o enforcement lê direto da Account.
export const PLANS = {
  trial: { maxCampaigns: 1, maxLeadsMonth: 200, maxAiMessagesMonth: 100, maxSearchesMonth: 20 },
  starter: { maxCampaigns: 5, maxLeadsMonth: 2000, maxAiMessagesMonth: 1000, maxSearchesMonth: 200 },
  pro: { maxCampaigns: 50, maxLeadsMonth: 20000, maxAiMessagesMonth: 10000, maxSearchesMonth: 2000 },
} as const;

export type PlanName = keyof typeof PLANS;

const TRIAL_DAYS = parseInt(process.env.TRIAL_DAYS || '14');

/** Contas com poderes de super-admin (sua conta Inovoxa). Ex: ADMIN_ACCOUNT_IDS="1,2". */
const ADMIN_IDS = new Set(
  (process.env.ADMIN_ACCOUNT_IDS || '')
    .split(',')
    .map((s) => parseInt(s.trim()))
    .filter((n) => !Number.isNaN(n))
);

export function isAdmin(accountId: number): boolean {
  return ADMIN_IDS.has(accountId);
}

/**
 * Garante que a conta existe; provisiona em "trial" no 1o acesso.
 * Idempotente — chamada barata em todas as rotas com cota.
 */
export async function ensureAccount(accountId: number) {
  const existing = await prisma.account.findUnique({ where: { accountId } });
  if (existing) return existing;
  return prisma.account.create({
    data: {
      accountId,
      plan: 'trial',
      status: 'active',
      trialEndsAt: new Date(Date.now() + TRIAL_DAYS * 86_400_000),
      ...PLANS.trial,
    },
  });
}

/** Período de cobrança atual no formato "YYYY-MM" (UTC). */
export function currentPeriod(): string {
  const d = new Date();
  return `${d.getUTCFullYear()}-${String(d.getUTCMonth() + 1).padStart(2, '0')}`;
}

export type QuotaMetric = 'aiMessages' | 'searches' | 'leadsCreated';

export async function getUsage(accountId: number) {
  const period = currentPeriod();
  const usage = await prisma.usageCounter.findUnique({
    where: { accountId_period: { accountId, period } },
  });
  return usage ?? { accountId, period, aiMessages: 0, searches: 0, leadsCreated: 0 };
}

export async function incrementUsage(accountId: number, metric: QuotaMetric, by = 1) {
  const period = currentPeriod();
  await prisma.usageCounter.upsert({
    where: { accountId_period: { accountId, period } },
    create: { accountId, period, [metric]: by },
    update: { [metric]: { increment: by } },
  });
}

/** Verifica o limite de campanhas (contagem total, não mensal). */
export async function checkCampaignQuota(accountId: number) {
  const account = await ensureAccount(accountId);
  const used = await prisma.campaign.count({ where: { accountId } });
  return { ok: used < account.maxCampaigns, limit: account.maxCampaigns, used };
}
