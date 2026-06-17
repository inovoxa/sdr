import { LeadsMaster } from '@prisma/client';

interface IcpFilters {
  segment?: string[];
  city?: string;
  state?: string;
  company_size?: string[];
  employee_range?: { min?: number; max?: number };
  company_age_years_min?: number;
}

interface ScoreResult {
  score: number;
  band: 'hot' | 'warm' | 'cold';
  breakdown: Record<string, number>;
}

const SEGMENT_ADJACENCY: Record<string, string[]> = {
  saude: ['odontologia', 'farmacia', 'clinica_medica', 'veterinaria'],
  juridico: ['advocacia', 'consultoria_juridica', 'cartorio'],
  educacao: ['escola', 'curso_livre', 'idiomas', 'coaching'],
  tecnologia: ['software', 'ti', 'consultoria_ti', 'startup'],
  comercio: ['varejo', 'atacado', 'ecommerce', 'franquia'],
  servicos: ['consultoria', 'marketing', 'publicidade', 'rh'],
};

// Remove acentos e normaliza para minúsculas com underscore.
// Ex: "Serviços Advocatícios" → "servicos_advocaticios"
function normalize(s: string): string {
  return s
    .toLowerCase()
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .replace(/[^a-z0-9]+/g, '_')
    .replace(/^_|_$/g, '');
}

// Match por stem: compara a raiz (>=5 chars) de cada termo.
// Resolve "advocacia" vs "advocaticios" (ambos têm stem "advoca").
function stemMatch(a: string, b: string): boolean {
  if (a.includes(b) || b.includes(a)) return true;
  const tokensA = a.split('_').filter((t) => t.length >= 5);
  const tokensB = b.split('_').filter((t) => t.length >= 5);
  for (const ta of tokensA) {
    for (const tb of tokensB) {
      const stem = ta.slice(0, 6);
      const stemB = tb.slice(0, 6);
      if (stem.length >= 5 && (tb.startsWith(stem) || ta.startsWith(stemB))) return true;
    }
  }
  return false;
}

function isAdjacentSegment(leadSegment: string, icpSegments: string[]): boolean {
  const normalizedLead = normalize(leadSegment);
  for (const icpSegRaw of icpSegments) {
    const icpSeg = normalize(icpSegRaw);
    // Verifica adjacência em ambos os sentidos, com stem match nos itens
    const adjacent = SEGMENT_ADJACENCY[icpSeg] || [];
    if (adjacent.some((adj) => stemMatch(normalize(adj), normalizedLead))) return true;
    const reverseAdjacent = SEGMENT_ADJACENCY[normalizedLead] || [];
    if (reverseAdjacent.some((adj) => stemMatch(normalize(adj), icpSeg))) return true;
  }
  return false;
}

function yearsActive(dataAbertura: Date | null): number {
  if (!dataAbertura) return 0;
  const now = new Date();
  return (now.getTime() - dataAbertura.getTime()) / (1000 * 60 * 60 * 24 * 365);
}

export function calculateScore(lead: LeadsMaster, filters: IcpFilters): ScoreResult {
  const breakdown: Record<string, number> = {};
  let total = 0;

  // A: Segmento (0-30)
  const leadCnae = normalize(lead.cnaeDesc || '');
  const icpSegs = (filters.segment || []).map((s) => normalize(s));
  if (icpSegs.length > 0) {
    if (icpSegs.some((s) => stemMatch(leadCnae, s))) {
      breakdown.segment = 30;
    } else if (isAdjacentSegment(lead.cnaeDesc || '', icpSegs)) {
      breakdown.segment = 15;
    } else {
      breakdown.segment = 0;
    }
  } else {
    breakdown.segment = 15; // sem filtro de segmento → neutro
  }
  total += breakdown.segment;

  // B: Porte (0-25)
  const icpSizes = (filters.company_size || []).map((s) => s.toUpperCase());
  if (icpSizes.length > 0 && lead.porte) {
    if (icpSizes.includes(lead.porte.toUpperCase())) {
      breakdown.porte = 25;
    } else {
      const adjacent: Record<string, string[]> = {
        ME: ['EPP', 'MEI'],
        EPP: ['ME', 'MEDIO'],
        MEDIO: ['EPP', 'GRANDE'],
      };
      const adj = adjacent[lead.porte.toUpperCase()] || [];
      breakdown.porte = icpSizes.some((s) => adj.includes(s)) ? 12 : 0;
    }
  } else {
    breakdown.porte = 12;
  }
  total += breakdown.porte;

  // C: Localização (0-20)
  const leadCity = (lead.municipio || '').toLowerCase().trim();
  const leadState = (lead.uf || '').toUpperCase().trim();
  const targetCity = (filters.city || '').toLowerCase().trim();
  const targetState = (filters.state || '').toUpperCase().trim();

  if (targetCity && leadCity === targetCity) {
    breakdown.localizacao = 20;
  } else if (targetState && leadState === targetState) {
    breakdown.localizacao = 5;
  } else if (!targetCity && !targetState) {
    breakdown.localizacao = 10;
  } else {
    breakdown.localizacao = 0;
  }
  total += breakdown.localizacao;

  // D: Contatos (0-15)
  breakdown.contatos = 0;
  if (lead.telefone1) breakdown.contatos += 6;
  if (lead.emailComercial) breakdown.contatos += 5;
  if (lead.whatsappConfirmed) breakdown.contatos += 4;
  total += breakdown.contatos;

  // E: Sinais de atividade (0-10)
  breakdown.atividade = 0;
  const anos = yearsActive(lead.dataAbertura);
  const minYears = filters.company_age_years_min || 1;
  if (anos >= minYears) breakdown.atividade += 5;
  if (lead.websiteUrl) breakdown.atividade += 3;
  if ((lead.funcionariosCount || 0) > 0) breakdown.atividade += 2;
  total += breakdown.atividade;

  let band: 'hot' | 'warm' | 'cold' = total >= 70 ? 'hot' : total >= 40 ? 'warm' : 'cold';

  // GATE DE SEGMENTO: prospecção exige fit de segmento.
  // Se o ICP define segmento e o lead não tem nenhum fit (nem adjacente),
  // ele nunca passa de "cold" — evita falsos positivos (ex: dentista para
  // ICP de software jurídico) só por ter bons sinais genéricos.
  if (icpSegs.length > 0 && breakdown.segment === 0) {
    breakdown.segment_gate = 1; // marca que o gate foi aplicado
    band = 'cold';
  }

  return { score: total, band, breakdown };
}
