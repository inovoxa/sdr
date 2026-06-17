/**
 * Importador dos Dados Abertos CNPJ da Receita Federal -> LeadsMaster.
 *
 * Fonte oficial (CSVs, separador ';', encoding latin1):
 *   https://arquivos.receitafederal.gov.br/dados/cnpj/dados_abertos_cnpj/
 * Baixe e DESCOMPACTE os arquivos numa pasta (RECEITA_DIR). Necessários:
 *   - Estabelecimentos*.csv   (endereço, CNAE, situação, telefone, e-mail)
 *   - Empresas*.csv           (razão social, porte, capital social)
 *   - Socios*.csv             (quadro societário) [opcional]
 *   - Cnaes.csv               (código -> descrição do CNAE)
 *   - Municipios.csv          (código IBGE -> nome do município)
 *
 * Como a base nacional é enorme, SEMPRE filtre por UF e/ou CNAE:
 *   RECEITA_DIR=/dados/cnpj IMPORT_UF=SP IMPORT_CNAE_PREFIXES=8630,6911 \
 *     MAX_LEADS=50000 npm run import:receita
 *
 * Variáveis:
 *   RECEITA_DIR            (obrigatório) pasta com os CSVs descompactados
 *   IMPORT_UF             filtra por UF (ex: SP). Vazio = todas (cuidado!)
 *   IMPORT_CNAE_PREFIXES  lista de prefixos de CNAE separados por vírgula
 *   IMPORT_SITUACAO       situação cadastral (default 02 = ATIVA)
 *   MAX_LEADS             teto de registros a importar (default 100000)
 *   BATCH                 tamanho do lote de upsert (default 500)
 */
import { prisma } from '../db';
import { createReadStream, existsSync, readdirSync } from 'fs';
import { join } from 'path';
import { createInterface } from 'readline';

const RECEITA_DIR = process.env.RECEITA_DIR || '';
const IMPORT_UF = (process.env.IMPORT_UF || '').toUpperCase().trim();
const CNAE_PREFIXES = (process.env.IMPORT_CNAE_PREFIXES || '')
  .split(',')
  .map((s) => s.replace(/\D/g, '').trim())
  .filter(Boolean);
const SITUACAO = process.env.IMPORT_SITUACAO || '02';
const MAX_LEADS = parseInt(process.env.MAX_LEADS || '100000');
const BATCH = parseInt(process.env.BATCH || '500');

const PORTE_MAP: Record<string, string> = {
  '00': 'NA',
  '01': 'ME',
  '03': 'EPP',
  '05': 'DEMAIS',
};

// Quebra uma linha CSV da Receita (separador ';', campos entre aspas).
function parseCsvLine(line: string): string[] {
  const out: string[] = [];
  let cur = '';
  let inQuotes = false;
  for (let i = 0; i < line.length; i++) {
    const c = line[i];
    if (c === '"') {
      inQuotes = !inQuotes;
    } else if (c === ';' && !inQuotes) {
      out.push(cur);
      cur = '';
    } else {
      cur += c;
    }
  }
  out.push(cur);
  return out.map((v) => v.trim());
}

// Lê um CSV latin1 linha a linha chamando onRow para cada registro.
async function readCsv(file: string, onRow: (cols: string[]) => void): Promise<void> {
  const rl = createInterface({
    input: createReadStream(file, { encoding: 'latin1' }),
    crlfDelay: Infinity,
  });
  for await (const line of rl) {
    if (!line) continue;
    onRow(parseCsvLine(line));
  }
}

// Lista arquivos do diretório cujo nome contém `needle` (case-insensitive).
function filesMatching(needle: string): string[] {
  return readdirSync(RECEITA_DIR)
    .filter((f) => f.toLowerCase().includes(needle.toLowerCase()) && f.toLowerCase().endsWith('.csv'))
    .map((f) => join(RECEITA_DIR, f))
    .sort();
}

function buildCnpj(basico: string, ordem: string, dv: string): string {
  const b = basico.padStart(8, '0');
  const o = ordem.padStart(4, '0');
  const d = dv.padStart(2, '0');
  return `${b.slice(0, 2)}.${b.slice(2, 5)}.${b.slice(5, 8)}/${o}-${d}`;
}

function fmtTelefone(ddd: string, num: string): string | null {
  const d = (ddd || '').replace(/\D/g, '');
  const n = (num || '').replace(/\D/g, '');
  if (!n) return null;
  return d ? `(${d}) ${n}` : n;
}

function parseDate(yyyymmdd: string): Date | null {
  if (!yyyymmdd || yyyymmdd.length !== 8 || yyyymmdd === '00000000') return null;
  const y = +yyyymmdd.slice(0, 4);
  const m = +yyyymmdd.slice(4, 6);
  const d = +yyyymmdd.slice(6, 8);
  if (!y || !m || !d) return null;
  return new Date(Date.UTC(y, m - 1, d));
}

interface Estab {
  cnpj: string;
  basico: string;
  nomeFantasia: string | null;
  cnaeCode: string;
  porteRaw?: string;
  dataAbertura: Date | null;
  municipioCode: string;
  uf: string;
  bairro: string | null;
  logradouro: string | null;
  telefone1: string | null;
  telefone2: string | null;
  emailComercial: string | null;
}

async function main() {
  if (!RECEITA_DIR || !existsSync(RECEITA_DIR)) {
    console.error(`RECEITA_DIR inválido ou não definido: "${RECEITA_DIR}"`);
    process.exit(1);
  }
  console.log('Filtros:', { IMPORT_UF, CNAE_PREFIXES, SITUACAO, MAX_LEADS });

  // 1) Tabelas de tradução (CNAE e Município) -> Maps em memória (pequenas).
  const cnaeDesc = new Map<string, string>();
  for (const f of filesMatching('cnae')) {
    await readCsv(f, (c) => cnaeDesc.set(c[0].replace(/\D/g, ''), c[1] || ''));
  }
  const muniName = new Map<string, string>();
  for (const f of filesMatching('munic')) {
    await readCsv(f, (c) => muniName.set(c[0].replace(/\D/g, ''), c[1] || ''));
  }
  console.log(`CNAEs: ${cnaeDesc.size} | Municípios: ${muniName.size}`);

  // 2) Estabelecimentos: filtra por UF + situação + CNAE (reduz o volume).
  const estabs = new Map<string, Estab>(); // chave: CNPJ completo formatado
  const basicos = new Set<string>();
  const estabFiles = filesMatching('estabele');
  if (estabFiles.length === 0) {
    console.error('Nenhum arquivo Estabelecimentos*.csv encontrado em RECEITA_DIR.');
    process.exit(1);
  }
  for (const f of estabFiles) {
    if (estabs.size >= MAX_LEADS) break;
    console.log(`Lendo ${f} ...`);
    await readCsv(f, (c) => {
      if (estabs.size >= MAX_LEADS) return;
      // Layout Estabelecimentos (0-indexed):
      // 0 basico,1 ordem,2 dv,3 matriz/filial,4 nome_fantasia,5 situacao,
      // 6 data_situacao,7 motivo,8 cidade_ext,9 pais,10 data_inicio,
      // 11 cnae_principal,12 cnae_sec,13 tipo_logr,14 logradouro,15 numero,
      // 16 complemento,17 bairro,18 cep,19 uf,20 municipio,21 ddd1,22 tel1,
      // 23 ddd2,24 tel2,25 ddd_fax,26 fax,27 email, ...
      const situacao = c[5];
      const uf = (c[19] || '').toUpperCase();
      const cnae = (c[11] || '').replace(/\D/g, '');
      if (SITUACAO && situacao !== SITUACAO) return;
      if (IMPORT_UF && uf !== IMPORT_UF) return;
      if (CNAE_PREFIXES.length && !CNAE_PREFIXES.some((p) => cnae.startsWith(p))) return;

      const cnpj = buildCnpj(c[0], c[1], c[2]);
      const logr = [c[13], c[14], c[15]].filter(Boolean).join(' ').trim() || null;
      estabs.set(cnpj, {
        cnpj,
        basico: c[0].padStart(8, '0'),
        nomeFantasia: c[4] || null,
        cnaeCode: cnae,
        dataAbertura: parseDate(c[10]),
        municipioCode: (c[20] || '').replace(/\D/g, ''),
        uf,
        bairro: c[17] || null,
        logradouro: logr,
        telefone1: fmtTelefone(c[21], c[22]),
        telefone2: fmtTelefone(c[23], c[24]),
        emailComercial: (c[27] || '').toLowerCase() || null,
      });
      basicos.add(c[0].padStart(8, '0'));
    });
    console.log(`  -> ${estabs.size} estabelecimentos selecionados até agora`);
  }
  if (estabs.size === 0) {
    console.error('Nenhum estabelecimento bateu com os filtros. Ajuste IMPORT_UF/IMPORT_CNAE_PREFIXES.');
    process.exit(1);
  }

  // 3) Empresas: razão social, porte, capital (só dos CNPJ_BASICO selecionados).
  const empresa = new Map<string, { razao: string; porteRaw: string; capital: number | null }>();
  for (const f of filesMatching('empres')) {
    console.log(`Lendo ${f} ...`);
    await readCsv(f, (c) => {
      // 0 basico,1 razao,2 natureza,3 qualif,4 capital,5 porte,6 ente
      const b = (c[0] || '').padStart(8, '0');
      if (!basicos.has(b)) return;
      const cap = parseFloat((c[4] || '').replace(',', '.'));
      empresa.set(b, {
        razao: c[1] || '',
        porteRaw: c[5] || '',
        capital: isNaN(cap) ? null : cap,
      });
    });
  }

  // 4) Sócios: pega o primeiro sócio de cada empresa (opcional).
  const socio = new Map<string, { nome: string; qualif: string }>();
  for (const f of filesMatching('socio')) {
    console.log(`Lendo ${f} ...`);
    await readCsv(f, (c) => {
      // 0 basico,1 ident,2 nome_socio,3 cpf_cnpj,4 qualificacao, ...
      const b = (c[0] || '').padStart(8, '0');
      if (!basicos.has(b) || socio.has(b)) return;
      socio.set(b, { nome: c[2] || '', qualif: c[4] || '' });
    });
  }

  // 5) Combina e grava em lotes.
  console.log(`Gravando ${estabs.size} leads em LeadsMaster...`);
  let written = 0;
  let batch: any[] = [];
  const flush = async () => {
    if (!batch.length) return;
    await Promise.allSettled(
      batch.map((lead) =>
        prisma.leadsMaster.upsert({ where: { cnpj: lead.cnpj }, update: lead, create: lead })
      )
    );
    written += batch.length;
    batch = [];
    process.stdout.write(`\r  gravados: ${written}/${estabs.size}`);
  };

  for (const e of estabs.values()) {
    const emp = empresa.get(e.basico);
    const soc = socio.get(e.basico);
    batch.push({
      cnpj: e.cnpj,
      razaoSocial: emp?.razao || e.nomeFantasia || 'SEM RAZÃO SOCIAL',
      nomeFantasia: e.nomeFantasia,
      cnaeCode: e.cnaeCode,
      cnaeDesc: cnaeDesc.get(e.cnaeCode) || null,
      porte: emp ? PORTE_MAP[emp.porteRaw] || emp.porteRaw : null,
      dataAbertura: e.dataAbertura,
      situacao: 'ATIVA',
      municipio: muniName.get(e.municipioCode) || null,
      uf: e.uf,
      bairro: e.bairro,
      logradouro: e.logradouro,
      telefone1: e.telefone1,
      telefone2: e.telefone2,
      emailComercial: e.emailComercial,
      capitalSocial: emp?.capital ?? null,
      socioNome1: soc?.nome || null,
      socioQualificacao1: soc?.qualif || null,
    });
    if (batch.length >= BATCH) await flush();
  }
  await flush();
  process.stdout.write('\n');
  console.log(`Concluído: ${written} leads importados.`);
  await prisma.$disconnect();
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
