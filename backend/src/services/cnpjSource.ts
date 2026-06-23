/**
 * Busca de empresas SOB DEMANDA numa API de CNPJ (provedor configurável).
 *
 * Default: CNPJá (https://cnpja.com/api). Ativa-se definindo CNPJ_API_TOKEN.
 * Env:
 *   CNPJ_API_URL    base da API (default https://api.cnpja.com)
 *   CNPJ_API_TOKEN  token do provedor (obrigatório p/ ativar on-demand)
 *   CNPJ_API_MAX    máx. de empresas por busca (default 100)
 *
 * Mapeia o ICP (segmento texto + cidade/UF + porte) para os filtros da API.
 * Segmento livre -> prefixos de CNAE via dicionário (SEGMENT_CNAE). Sem match,
 * busca sem filtro de CNAE e deixa o scoring (cnaeDesc) ranquear.
 *
 * OBS: o mapeamento de campos segue o schema documentado do CNPJá. Se você usar
 * outro provedor, ajuste buildUrl()/mapRecord() — estão isolados de propósito.
 */

export interface NormalizedLead {
  cnpj: string;
  razaoSocial: string;
  nomeFantasia: string | null;
  cnaeCode: string | null;
  cnaeDesc: string | null;
  porte: string | null;
  dataAbertura: Date | null;
  situacao: string;
  municipio: string | null;
  uf: string | null;
  bairro: string | null;
  logradouro: string | null;
  telefone1: string | null;
  telefone2: string | null;
  emailComercial: string | null;
  capitalSocial: number | null;
  socioNome1: string | null;
  socioQualificacao1: string | null;
}

export interface IcpFilters {
  segment?: string[];
  city?: string;
  state?: string;
  company_size?: string[];
  cnae?: string[]; // códigos CNAE explícitos (opcional, têm precedência)
}

const API_URL = (process.env.CNPJ_API_URL || 'https://api.cnpja.com').replace(/\/$/, '');
// Trata placeholders "COLE_..." do sdr.yaml como não configurado.
const rawToken = process.env.CNPJ_API_TOKEN || '';
const API_TOKEN = rawToken.startsWith('COLE_') ? '' : rawToken;
const API_MAX = parseInt(process.env.CNPJ_API_MAX || '100');

export function cnpjSourceEnabled(): boolean {
  return Boolean(API_TOKEN);
}

// Dicionário segmento (texto livre) -> prefixos de CNAE (7 dígitos sem máscara).
// Chaves são STEMS (raízes) p/ casar variações/plurais via includes() nos dois
// sentidos. Use prefixo de 4 dígitos p/ agrupar uma classe inteira.
const SEGMENT_CNAE: Record<string, string[]> = {
  // --- Saúde ---
  odonto: ['8630504'],
  dentist: ['8630504'],
  saude: ['86'],
  'clinica medica': ['8630501', '8610'],
  medic: ['8630501', '8610'],
  hospital: ['8610'],
  fisiotera: ['8650004'],
  psicolog: ['8650003'],
  psicanal: ['8650003'],
  nutri: ['8650005'],
  fonoaudiolog: ['8650002'],
  laborator: ['8640'],
  exames: ['8640'],
  veterin: ['7500100'],
  farmac: ['4771'],
  drogaria: ['4771701'],
  otica: ['4774100'],

  // --- Jurídico e serviços profissionais ---
  advog: ['6911701'],
  advocac: ['6911701'],
  juridic: ['6911', '6912'],
  cartorio: ['6912500'],
  contab: ['6920601'],
  auditoria: ['6920602'],
  consultoria: ['7020400'],
  arquitet: ['7111100'],
  engenhar: ['7112000'],
  despachante: ['7490104'],
  traducao: ['7490102'],

  // --- RH / pessoas ---
  'recursos humanos': ['7810800', '7820500'],
  recrutamento: ['7810800'],
  'recrutamento e selecao': ['7810800'],
  'agencia de emprego': ['7810800'],

  // --- Tecnologia ---
  tecnologia: ['62'],
  software: ['6201501', '6202300'],
  sistemas: ['6201501', '6202300'],
  desenvolvimento: ['6201501'],
  aplicativo: ['6201501'],
  'suporte tecnico': ['6209100'],
  hospedagem: ['6311900'],
  datacenter: ['6311900'],
  portais: ['6319400'],
  telecom: ['61'],
  'provedor de internet': ['6110803'],

  // --- Marketing, mídia e comunicação ---
  marketing: ['7311400', '7319002'],
  publicidade: ['7311400'],
  'agencia de publicidade': ['7311400'],
  comunicacao: ['7311400'],
  'assessoria de imprensa': ['7311400'],
  fotografia: ['7420001'],
  audiovisual: ['5911'],
  video: ['5911'],
  produtora: ['5911'],
  grafica: ['1813001', '18'],
  impressao: ['1813001'],

  // --- Educação ---
  educacao: ['85'],
  escola: ['8513', '8520'],
  colegio: ['8513', '8520'],
  creche: ['8511200'],
  faculdade: ['8531700'],
  universidade: ['8531700'],
  'ensino superior': ['8531700'],
  curso: ['8599604', '8599699'],
  profissionalizante: ['8599604'],
  idiomas: ['8593700'],
  autoescola: ['8599601'],

  // --- Imobiliário e construção ---
  imobili: ['6821801', '6821802'],
  'corretor de imoveis': ['6821802'],
  construtora: ['4120400'],
  construcao: ['41', '43'],
  incorpora: ['4110700'],
  reforma: ['4399'],
  'energia solar': ['4321500', '3511500'],

  // --- Alimentação e hospitalidade ---
  restaurante: ['5611201'],
  lanchonete: ['5611203'],
  pizzaria: ['5611201'],
  cafeteria: ['5611204'],
  padaria: ['4721102', '1091102'],
  confeitaria: ['4721102'],
  buffet: ['5620102', '8230001'],
  catering: ['5620102'],
  alimentacao: ['5611', '5612'],
  hotel: ['5510801'],
  pousada: ['5510801'],
  hostel: ['5510801'],

  // --- Comércio / varejo / atacado ---
  varejo: ['47'],
  atacado: ['46'],
  comercio: ['47'],
  ecommerce: ['4791300'],
  'e-commerce': ['4791300'],
  'loja virtual': ['4791300'],
  supermercado: ['4711'],
  mercado: ['4711', '4712'],
  vestuario: ['4781400'],
  roupa: ['4781400'],
  moda: ['4781400'],
  calcado: ['4782201'],
  joalheria: ['4783101'],
  'materiais de construcao': ['4744'],
  autopecas: ['4530'],
  papelaria: ['4761'],
  livraria: ['4761001'],
  floricultura: ['4789002'],
  'pet shop': ['4789004', '9609208'],
  petshop: ['4789004', '9609208'],
  movel: ['4754701', '31'],
  moveis: ['4754701', '31'],

  // --- Beleza e bem-estar ---
  estetica: ['9602502'],
  'salao de beleza': ['9602501'],
  cabeleirei: ['9602501'],
  barbear: ['9602501'],
  manicure: ['9602502'],
  spa: ['9602502'],
  tatuagem: ['9609206'],

  // --- Fitness ---
  academia: ['9313100'],
  fitness: ['9313100'],
  pilates: ['9313100'],
  crossfit: ['9313100'],
  'personal trainer': ['9313100'],

  // --- Automotivo ---
  oficina: ['4520001'],
  mecanica: ['4520001'],
  funilaria: ['4520004'],
  'lava rapido': ['4520005'],
  concessionaria: ['4511'],
  'revenda de veiculos': ['4511'],
  'locadora de veiculos': ['7711000'],

  // --- Logística e transporte ---
  transportadora: ['4930'],
  transporte: ['4930', '4924'],
  logistica: ['5211', '5250'],
  'entrega rapida': ['5320202'],
  motoboy: ['5320202'],
  mudancas: ['4930204'],

  // --- Serviços B2B / facilities ---
  limpeza: ['8121400'],
  conservacao: ['8121400'],
  seguranca: ['8011101', '8020'],
  vigilancia: ['8011101'],
  portaria: ['8011101'],
  coworking: ['8211300', '6822600'],
  telemarketing: ['8220200'],
  'call center': ['8220200'],
  eventos: ['8230001'],

  // --- Turismo ---
  turismo: ['7911200'],
  'agencia de viagens': ['7911200'],

  // --- Financeiro e seguros ---
  seguros: ['6622300'],
  'corretora de seguros': ['6622300'],
  financeira: ['6491', '6619'],
  credito: ['6491'],
  investimentos: ['6612600', '6619'],
  contabilidade: ['6920601'],

  // --- Agro ---
  agro: ['01'],
  agropecuaria: ['01'],
  agronegocio: ['01'],

  // --- Indústria (segmentos comuns) ---
  metalurgica: ['25'],
  metalurgia: ['25'],
  textil: ['13', '14'],
  confeccao: ['14'],
  plastico: ['22'],
  marcenaria: ['3101'],
};

function segmentToCnae(segments: string[] | undefined): string[] {
  if (!segments?.length) return [];
  const out = new Set<string>();
  for (const raw of segments) {
    const key = raw
      .toLowerCase()
      .normalize('NFD')
      .replace(/[̀-ͯ]/g, '')
      .trim();
    for (const [dictKey, codes] of Object.entries(SEGMENT_CNAE)) {
      if (key.includes(dictKey) || dictKey.includes(key)) codes.forEach((c) => out.add(c));
    }
  }
  return [...out];
}

// Porte: o ICP usa siglas (ME/EPP/DEMAIS); a API filtra por id numérico.
const SIZE_ACRONYM_ID: Record<string, string> = { ME: '1', EPP: '3', DEMAIS: '5' };

// A API do CNPJá filtra CNAE por mainActivity.id.in com IGUALDADE EXATA do código
// de subclasse (7 dígitos, como inteiro — sem zero à esquerda nem máscara).
// Prefixos do dicionário (ex.: '86', '6911') não casam em igualdade exata, então
// só enviamos códigos completos; segmentos sem código completo ficam sem filtro de
// CNAE (a busca usa só UF/município) e o scoring por cnaeDesc faz o ranqueamento.
function fullCnaeIds(codes: string[]): string[] {
  return codes
    .map((c) => c.replace(/\D/g, ''))
    .filter((c) => c.length === 7)
    .map((c) => String(parseInt(c, 10)));
}

// Resolve nome de cidade -> código IBGE (7 dígitos) via API pública do IBGE.
// O CNPJá filtra cidade só por address.municipality.in (código IBGE), não por nome.
const ibgeCache = new Map<string, number | null>(); // chave: "UF|cidade normalizada"
const normCity = (s: string) =>
  s.toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '').trim();

async function resolveMunicipality(city: string, uf: string): Promise<number | null> {
  const key = `${uf.toUpperCase()}|${normCity(city)}`;
  if (ibgeCache.has(key)) return ibgeCache.get(key)!;
  try {
    const res = await fetch(
      `https://servicodados.ibge.gov.br/api/v1/localidades/estados/${uf.toUpperCase()}/municipios`
    );
    if (!res.ok) throw new Error(`IBGE ${res.status}`);
    const muns = (await res.json()) as any[];
    const target = normCity(city);
    const match = muns.find((m) => normCity(m?.nome || '') === target);
    const code = match?.id ?? null;
    ibgeCache.set(key, code);
    return code;
  } catch {
    ibgeCache.set(key, null);
    return null;
  }
}

// Monta a URL de busca do CNPJá com os filtros do ICP.
function buildUrl(icp: IcpFilters, municipalityCode: number | null): string {
  const params = new URLSearchParams();
  params.set('limit', String(Math.min(API_MAX, 100)));
  // Apenas ativas (status id 2 = Ativa no CNPJá).
  params.set('status.id.in', '2');
  if (icp.state) params.set('address.state.in', icp.state.toUpperCase());
  if (municipalityCode) params.set('address.municipality.in', String(municipalityCode));
  if (icp.company_size?.length) {
    const ids = icp.company_size
      .map((s) => SIZE_ACRONYM_ID[s.toUpperCase()])
      .filter(Boolean);
    if (ids.length) params.set('company.size.id.in', ids.join(','));
  }
  const cnaes = icp.cnae?.length ? fullCnaeIds(icp.cnae) : fullCnaeIds(segmentToCnae(icp.segment));
  if (cnaes.length) params.set('mainActivity.id.in', cnaes.join(','));
  return `${API_URL}/office?${params.toString()}`;
}

function toDate(s: unknown): Date | null {
  if (typeof s !== 'string' || !s) return null;
  const d = new Date(s);
  return isNaN(d.getTime()) ? null : d;
}

// Mapeia um registro do CNPJá para o nosso formato normalizado (defensivo).
function mapRecord(r: any): NormalizedLead | null {
  const cnpj = r?.taxId || r?.cnpj;
  if (!cnpj) return null;
  const address = r?.address || {};
  const phones: any[] = r?.phones || [];
  const emails: any[] = r?.emails || [];
  const members: any[] = r?.company?.members || r?.members || [];
  const fmtPhone = (p: any) =>
    p ? `(${p.area || ''}) ${p.number || ''}`.trim() : null;
  return {
    cnpj: String(cnpj),
    razaoSocial: r?.company?.name || r?.name || 'SEM RAZÃO SOCIAL',
    nomeFantasia: r?.alias || null,
    cnaeCode: r?.mainActivity?.id ? String(r.mainActivity.id) : null,
    cnaeDesc: r?.mainActivity?.text || null,
    porte: r?.company?.size?.acronym || r?.company?.size?.text || null,
    dataAbertura: toDate(r?.founded),
    situacao: 'ATIVA',
    municipio: address.city || null,
    uf: (address.state || '').toUpperCase() || null,
    bairro: address.district || null,
    logradouro: [address.street, address.number].filter(Boolean).join(', ') || null,
    telefone1: fmtPhone(phones[0]),
    telefone2: fmtPhone(phones[1]),
    emailComercial: (emails[0]?.address || '').toLowerCase() || null,
    capitalSocial: typeof r?.company?.equity === 'number' ? r.company.equity : null,
    socioNome1: members[0]?.person?.name || members[0]?.name || null,
    socioQualificacao1: members[0]?.role?.text || members[0]?.role || null,
  };
}

export async function searchCompanies(icp: IcpFilters): Promise<NormalizedLead[]> {
  if (!API_TOKEN) throw new Error('CNPJ_API_TOKEN não configurado');
  const municipalityCode =
    icp.city && icp.state ? await resolveMunicipality(icp.city, icp.state) : null;
  const url = buildUrl(icp, municipalityCode);
  const res = await fetch(url, { headers: { Authorization: API_TOKEN } });
  if (!res.ok) {
    const body = await res.text().catch(() => '');
    throw new Error(`CNPJ API ${res.status}: ${body.slice(0, 200)}`);
  }
  const json: any = await res.json();
  // CNPJá retorna { records, offices: [...] } (ou um array, em alguns planos).
  const records: any[] = Array.isArray(json) ? json : json?.offices || json?.records || [];
  const leads: NormalizedLead[] = [];
  for (const r of records) {
    const mapped = mapRecord(r);
    if (mapped) leads.push(mapped);
    if (leads.length >= API_MAX) break;
  }
  return leads;
}
