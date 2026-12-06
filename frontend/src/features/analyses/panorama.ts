/**
 * Modelo do Panorama analítico da Central de Análises.
 * Funções puras: recebem a projeção de live.js (EmpresaPanorama[]) e devolvem só números
 * verificáveis. O que o sistema não registra fica null, nunca estimado.
 */
import type { Empresa, EmpresaPanorama, EtapaResumo, Panorama, SemanaResumo, SetorResumo } from './types';

export const ETAPAS: ReadonlyArray<Omit<EtapaResumo, 'total'> & { rotulo: string }> = [
  { id: 'triagem', nome: 'Triagem', rotulo: 'Em triagem', cor: '#5a3cc0' },
  { id: 'auditoria', nome: 'Auditoria', rotulo: 'Em auditoria', cor: '#0a7b9c' },
  { id: 'disec', nome: 'DISEC', rotulo: 'Em DISEC', cor: '#c2680c' },
  { id: 'publicada', nome: 'Publicada', rotulo: 'Publicada', cor: '#0b8a3e' },
];

export const CORES_SETOR = ['#0f766e', '#2f6fd0', '#d6407f', '#c9a227'];
export const COR_OUTROS = '#6b7a90';
export const MAX_SETORES = 4;

const DIA = 86_400_000;

/** Data civil (YYYY-MM-DD) em America/Fortaleza; null para datas inválidas. */
export function dataCivil(valor: string | number | Date | null | undefined): string | null {
  if (valor === null || valor === undefined || valor === '') return null;
  const d = new Date(valor);
  if (!Number.isFinite(d.getTime())) return null;
  return new Intl.DateTimeFormat('sv-SE', {
    timeZone: 'America/Fortaleza',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).format(d);
}

const diaUtc = (s: string) => new Date(`${s}T00:00:00Z`).getTime();
const iso = (n: number) => new Date(n).toISOString().slice(0, 10);

/** 12 semanas (segunda a domingo, America/Fortaleza) terminando na semana corrente. */
export function semanas(empresas: EmpresaPanorama[], agora: Date): SemanaResumo[] {
  const hoje = diaUtc(dataCivil(agora) as string);
  const segunda = hoje - ((new Date(hoje).getUTCDay() + 6) % 7) * DIA;
  const entradas = empresas.map((e) => dataCivil(e.criadaEm)).filter((d): d is string => !!d).map(diaUtc);
  const publicacoes = empresas.map((e) => dataCivil(e.publicadaEm)).filter((d): d is string => !!d).map(diaUtc);
  return Array.from({ length: 12 }, (_, i) => {
    const inicio = segunda - (11 - i) * 7 * DIA;
    const fim = inicio + 7 * DIA;
    const dentro = (d: number) => d >= inicio && d < fim;
    return {
      rotulo: `S${i + 1}`,
      inicio: iso(inicio),
      entradas: entradas.filter(dentro).length,
      publicadas: publicacoes.filter(dentro).length,
    };
  });
}

/** Maiores setores primeiro; a partir do quinto, agrupa em "Outros". */
export function setores(empresas: EmpresaPanorama[]): SetorResumo[] {
  const contagem = new Map<string, number>();
  for (const e of empresas) {
    const nome = e.setor?.trim() || 'Setor não informado';
    contagem.set(nome, (contagem.get(nome) ?? 0) + 1);
  }
  const ordenados = [...contagem].sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0], 'pt-BR'));
  const principais = ordenados.length > MAX_SETORES + 1 ? ordenados.slice(0, MAX_SETORES) : ordenados;
  const resto = ordenados.slice(principais.length).reduce((s, [, n]) => s + n, 0);
  const lista = principais.map(([nome, total], i) => ({ nome, total, cor: CORES_SETOR[i % CORES_SETOR.length] }));
  return resto ? [...lista, { nome: 'Outros', total: resto, cor: COR_OUTROS }] : lista;
}

export function montarPanorama(empresas: EmpresaPanorama[], agora: Date = new Date()): Panorama {
  const lista = Array.isArray(empresas) ? empresas.filter((e) => e && typeof e.id === 'string') : [];
  const notas = lista.map((e) => e.nota).filter((n): n is number => typeof n === 'number' && Number.isFinite(n));
  const publicadas = lista.filter((e) => typeof e.nota === 'number' && Number.isFinite(e.nota)).length;
  return {
    total: lista.length,
    publicadas,
    notaMedia: notas.length ? notas.reduce((s, n) => s + n, 0) / notas.length : null,
    etapas: ETAPAS.map(({ id, nome, cor }, i) => ({ id, nome, cor, total: lista.filter((e) => e.etapa === i).length })),
    setores: setores(lista),
    semanas: semanas(lista, agora),
  };
}

/**
 * Projeção da própria fila para o panorama na prévia local (sem servidor). Só empresas publicadas
 * levam nota; a data de cadastro é a da última atualização registrada, ao meio-dia de Fortaleza.
 */
export function entradasDaFila(empresas: Empresa[]): EmpresaPanorama[] {
  return empresas.map((e) => ({
    id: String(e.id),
    setor: e.s,
    etapa: e.k,
    criadaEm: /^\d{4}-\d{2}-\d{2}$/.test(e.dt || '') ? `${e.dt}T12:00:00-03:00` : null,
    publicadaEm: null,
    nota: e.k === 3 && typeof e.nota === 'number' ? e.nota : null,
  }));
}

/* ---------- Formatação pt-BR ---------- */
export const fmtInt = (n: number) => n.toLocaleString('pt-BR');
export const fmtPct = (n: number) => n.toLocaleString('pt-BR', { minimumFractionDigits: 1, maximumFractionDigits: 1 });
export const pct = (parte: number, total: number) => (total > 0 ? (parte / total) * 100 : 0);

/** Taxa de publicação atual em %, ou null sem startups. */
export const taxaPublicacao = (p: Panorama) => (p.total > 0 ? pct(p.publicadas, p.total) : null);

/** Variação entre a última semana e a anterior, ou null quando a anterior é zero. */
export function variacaoSemanal(atual: number, anterior: number): number | null {
  if (!(anterior > 0)) return null;
  return Math.round(((atual - anterior) / anterior) * 100);
}

/** Passo "redondo" do eixo Y (1, 2, 3, 5 × 10ⁿ) para 4 divisões. */
export function escalaY(maximo: number): { passo: number; topo: number } {
  const alvo = Math.max(1, maximo / 4);
  const base = 10 ** Math.floor(Math.log10(alvo));
  const passo = [1, 2, 3, 5, 10].map((m) => m * base).find((v) => v >= alvo) as number;
  return { passo, topo: passo * 4 };
}
