import { FastifyInstance } from 'fastify';
import { authMiddleware } from '../auth/middleware';
import { quotaMiddleware } from '../auth/quota';
import { incrementUsage } from '../services/account';
import { prisma } from '../db';
import { calculateScore } from '../services/scoring';
import { searchCompanies, cnpjSourceEnabled, IcpFilters } from '../services/cnpjSource';
import { enrichWithPlaces, placesEnabled } from '../services/placesEnrich';

// Quantos dos melhores leads enriquecer via Places por busca (controla custo).
const ENRICH_ON_SEARCH = process.env.SEARCH_ENRICH === 'true';
const ENRICH_LIMIT = parseInt(process.env.SEARCH_ENRICH_LIMIT || '20');

export async function leadRoutes(app: FastifyInstance) {
  app.post<{ Params: { id: string } }>(
    '/api/campaigns/:id/search',
    { preHandler: [authMiddleware, quotaMiddleware('searches')] as any },
    async (req: any, reply: any) => {
      const { account_id } = req.chatwootUser;
      const campaign = await prisma.campaign.findFirst({
        where: { id: req.params.id, accountId: account_id },
      });
      if (!campaign) return reply.status(404).send({ error: 'Campanha não encontrada' });

      const filters = campaign.filters as Record<string, unknown>;
      const icp = (filters.icp || {}) as Record<string, unknown>;
      const icpScore = {
        segment: icp.segment as string[],
        city: icp.city as string,
        state: icp.state as string,
        company_size: icp.company_size as string[],
        company_age_years_min: icp.company_age_years_min as number,
      };

      // 1) Candidatos. Se a API de CNPJ estiver configurada, busca SOB DEMANDA
      //    e cacheia em LeadsMaster. Senão (ou se falhar/vier vazio), usa a base local.
      let masterLeads: any[] | null = null;
      let source: 'on-demand' | 'local' = 'local';

      if (cnpjSourceEnabled() && (icp.city || icp.state)) {
        try {
          const found = await searchCompanies(icp as IcpFilters);
          if (found.length > 0) {
            await Promise.allSettled(
              found.map((l) =>
                prisma.leadsMaster.upsert({ where: { cnpj: l.cnpj }, update: l as any, create: l as any })
              )
            );
            masterLeads = await prisma.leadsMaster.findMany({
              where: { cnpj: { in: found.map((l) => l.cnpj) } },
            });
            source = 'on-demand';
          }
        } catch (err) {
          req.log.error({ err }, 'Busca on-demand falhou; usando base local');
        }
      }

      if (!masterLeads || masterLeads.length === 0) {
        const where: Record<string, unknown> = { situacao: 'ATIVA' };
        if (icp.city) where.municipio = { contains: icp.city as string, mode: 'insensitive' };
        if (icp.state) where.uf = (icp.state as string).toUpperCase();
        if (Array.isArray(icp.company_size) && icp.company_size.length > 0) {
          where.porte = { in: icp.company_size };
        }
        masterLeads = await prisma.leadsMaster.findMany({ where, take: 200 });
        source = 'local';
      }

      // 2) Pontua e fica com os 100 melhores.
      let scored = masterLeads
        .map((lead) => {
          const { score, band } = calculateScore(lead, icpScore);
          return { lead, score, band };
        })
        .sort((a, b) => b.score - a.score)
        .slice(0, 100);

      // 3) Enriquecimento opcional via Places nos N melhores (preenche site/nota
      //    e recalcula o score com os novos sinais). Controlado por SEARCH_ENRICH.
      let enriched = 0;
      if (ENRICH_ON_SEARCH && placesEnabled()) {
        const top = scored.slice(0, ENRICH_LIMIT);
        for (const item of top) {
          const l = item.lead;
          if (l.websiteUrl) continue; // já tem dados, pula
          const data = await enrichWithPlaces({
            nome: l.nomeFantasia || l.razaoSocial,
            municipio: l.municipio,
            uf: l.uf,
          });
          if (data.websiteUrl || data.googleMapsRating != null || data.telefone1) {
            const patch = {
              websiteUrl: data.websiteUrl ?? l.websiteUrl,
              telefone1: l.telefone1 || data.telefone1 || null,
              googleMapsRating: data.googleMapsRating ?? l.googleMapsRating,
              googleMapsReviews: data.googleMapsReviews ?? l.googleMapsReviews,
            };
            await prisma.leadsMaster.update({ where: { cnpj: l.cnpj }, data: patch });
            Object.assign(l, patch);
            const rescored = calculateScore(l, icpScore);
            item.score = rescored.score;
            item.band = rescored.band;
            enriched++;
          }
        }
        if (enriched > 0) scored = scored.sort((a, b) => b.score - a.score);
      }

      // 4) Persiste os leads da campanha.
      await Promise.allSettled(
        scored.map(({ lead, score, band }) =>
          prisma.lead.upsert({
            where: { campaignId_cnpj: { campaignId: campaign.id, cnpj: lead.cnpj } },
            update: { score, band, data: lead as any },
            create: { campaignId: campaign.id, cnpj: lead.cnpj, score, band, data: lead as any },
          })
        )
      );

      // Consome cota: 1 busca + os leads efetivamente persistidos no mês.
      await incrementUsage(account_id, 'searches');
      if (scored.length > 0) await incrementUsage(account_id, 'leadsCreated', scored.length);

      return {
        ok: true,
        source,
        enriched,
        total: scored.length,
        hot: scored.filter((l) => l.band === 'hot').length,
      };
    }
  );

  app.get(
    '/api/leads',
    { preHandler: authMiddleware as any },
    async (req: any) => {
      const { account_id } = req.chatwootUser;
      const { campaign_id, band, stage, cursor, limit } = req.query;
      const take = Math.min(parseInt(limit || '50'), 100);

      const campaign = await prisma.campaign.findFirst({
        where: { id: campaign_id, accountId: account_id },
      });
      if (!campaign) return { leads: [], total: 0 };

      const where = {
        campaignId: campaign_id,
        ...(band && { band }),
        ...(stage && { stage }),
      };

      const [leads, total] = await Promise.all([
        prisma.lead.findMany({
          where,
          take,
          ...(cursor && { skip: 1, cursor: { id: cursor } }),
          orderBy: { score: 'desc' },
          select: {
            id: true,
            cnpj: true,
            score: true,
            band: true,
            stage: true,
            data: true,
            createdAt: true,
            _count: { select: { messages: true } },
          },
        }),
        prisma.lead.count({ where }),
      ]);

      const nextCursor = leads.length === take ? leads[leads.length - 1]?.id : null;
      return { leads, total, nextCursor };
    }
  );

  app.get<{ Params: { id: string } }>(
    '/api/leads/:id',
    { preHandler: authMiddleware as any },
    async (req: any, reply: any) => {
      const { account_id } = req.chatwootUser;
      const lead = await prisma.lead.findFirst({
        where: { id: req.params.id, campaign: { accountId: account_id } },
        include: { messages: { orderBy: { createdAt: 'desc' } } },
      });
      if (!lead) return reply.status(404).send({ error: 'Lead não encontrado' });
      return lead;
    }
  );
}
