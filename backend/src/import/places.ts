/**
 * Enriquecimento de leads via Google Places API (legado).
 *
 * Para cada empresa em LeadsMaster sem site, busca no Places por
 * "nome + município + UF" e preenche website, telefone, nota e avaliações.
 *
 * Requer GOOGLE_MAPS_API_KEY (com Places API + billing ativos).
 * É PAGO — controle o volume com ENRICH_LIMIT.
 *
 *   GOOGLE_MAPS_API_KEY=... ENRICH_LIMIT=200 npm run enrich:places
 *
 * Variáveis:
 *   GOOGLE_MAPS_API_KEY  (obrigatório)
 *   ENRICH_LIMIT         máximo de leads a enriquecer nesta rodada (default 100)
 *   ENRICH_ONLY_BAND     opcional: só enriquece leads de uma band (hot|warm|cold)
 *   ENRICH_DELAY_MS      pausa entre chamadas (default 200ms)
 */
import { prisma } from '../db';

const rawKey = process.env.GOOGLE_MAPS_API_KEY || '';
const API_KEY = rawKey.startsWith('COLE_') ? '' : rawKey;
const LIMIT = parseInt(process.env.ENRICH_LIMIT || '100');
const DELAY = parseInt(process.env.ENRICH_DELAY_MS || '200');

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

interface PlaceDetails {
  website?: string;
  formatted_phone_number?: string;
  rating?: number;
  user_ratings_total?: number;
}

async function findPlaceId(query: string): Promise<string | null> {
  const url =
    'https://maps.googleapis.com/maps/api/place/textsearch/json' +
    `?query=${encodeURIComponent(query)}&region=br&language=pt-BR&key=${API_KEY}`;
  const res = await fetch(url);
  const json: any = await res.json();
  if (json.status !== 'OK' && json.status !== 'ZERO_RESULTS') {
    throw new Error(`Places TextSearch: ${json.status} ${json.error_message || ''}`);
  }
  return json.results?.[0]?.place_id || null;
}

async function getDetails(placeId: string): Promise<PlaceDetails | null> {
  const fields = 'website,formatted_phone_number,rating,user_ratings_total';
  const url =
    'https://maps.googleapis.com/maps/api/place/details/json' +
    `?place_id=${placeId}&fields=${fields}&language=pt-BR&key=${API_KEY}`;
  const res = await fetch(url);
  const json: any = await res.json();
  if (json.status !== 'OK') return null;
  return json.result as PlaceDetails;
}

async function main() {
  if (!API_KEY) {
    console.error('Defina GOOGLE_MAPS_API_KEY para usar o enriquecimento.');
    process.exit(1);
  }

  const where: any = { websiteUrl: null, situacao: 'ATIVA' };
  const leads = await prisma.leadsMaster.findMany({ where, take: LIMIT });
  console.log(`Enriquecendo ${leads.length} leads (limite ${LIMIT})...`);

  let updated = 0;
  for (const lead of leads) {
    const nome = lead.nomeFantasia || lead.razaoSocial;
    const query = [nome, lead.municipio, lead.uf].filter(Boolean).join(' ');
    try {
      const placeId = await findPlaceId(query);
      if (!placeId) {
        await sleep(DELAY);
        continue;
      }
      const det = await getDetails(placeId);
      if (det) {
        await prisma.leadsMaster.update({
          where: { cnpj: lead.cnpj },
          data: {
            websiteUrl: det.website || lead.websiteUrl,
            telefone1: lead.telefone1 || det.formatted_phone_number || null,
            googleMapsRating: det.rating ?? lead.googleMapsRating,
            googleMapsReviews: det.user_ratings_total ?? lead.googleMapsReviews,
          },
        });
        updated++;
      }
    } catch (err) {
      console.error(`\n[${lead.cnpj}] ${(err as Error).message}`);
    }
    process.stdout.write(`\r  processados: ${leads.indexOf(lead) + 1}/${leads.length} | atualizados: ${updated}`);
    await sleep(DELAY);
  }
  process.stdout.write('\n');
  console.log(`Concluído: ${updated} leads enriquecidos.`);
  await prisma.$disconnect();
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
