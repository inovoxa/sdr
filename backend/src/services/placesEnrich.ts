/**
 * Enriquecimento de um lead via Google Places API (legado), reutilizável.
 * Usado na busca on-demand para preencher website, telefone, nota e avaliações.
 * Requer GOOGLE_MAPS_API_KEY. Sem a chave, vira no-op (retorna {}).
 */

const rawKey = process.env.GOOGLE_MAPS_API_KEY || '';
// Trata placeholders "COLE_..." do sdr.yaml como não configurado.
const API_KEY = rawKey.startsWith('COLE_') ? '' : rawKey;

export function placesEnabled(): boolean {
  return Boolean(API_KEY);
}

export interface PlacesData {
  websiteUrl?: string | null;
  telefone1?: string | null;
  googleMapsRating?: number | null;
  googleMapsReviews?: number | null;
}

async function findPlaceId(query: string): Promise<string | null> {
  const url =
    'https://maps.googleapis.com/maps/api/place/textsearch/json' +
    `?query=${encodeURIComponent(query)}&region=br&language=pt-BR&key=${API_KEY}`;
  const res = await fetch(url);
  const json: any = await res.json();
  return json?.results?.[0]?.place_id || null;
}

export async function enrichWithPlaces(opts: {
  nome: string;
  municipio?: string | null;
  uf?: string | null;
}): Promise<PlacesData> {
  if (!API_KEY) return {};
  const query = [opts.nome, opts.municipio, opts.uf].filter(Boolean).join(' ');
  try {
    const placeId = await findPlaceId(query);
    if (!placeId) return {};
    const fields = 'website,formatted_phone_number,rating,user_ratings_total';
    const url =
      'https://maps.googleapis.com/maps/api/place/details/json' +
      `?place_id=${placeId}&fields=${fields}&language=pt-BR&key=${API_KEY}`;
    const res = await fetch(url);
    const json: any = await res.json();
    const r = json?.result;
    if (!r) return {};
    return {
      websiteUrl: r.website || null,
      telefone1: r.formatted_phone_number || null,
      googleMapsRating: typeof r.rating === 'number' ? r.rating : null,
      googleMapsReviews: typeof r.user_ratings_total === 'number' ? r.user_ratings_total : null,
    };
  } catch {
    return {};
  }
}
