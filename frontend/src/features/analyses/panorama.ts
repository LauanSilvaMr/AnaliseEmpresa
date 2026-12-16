/**
 * Panorama analítico da Central: séries do ritmo e distribuição por setor.
 * Funções puras sobre dados reais. Datas no fuso America/Fortaleza; o que ainda não aconteceu fica null.
 */
import type { Empresa, EmpresaPanorama } from './types';

const FUSO = 'America/Fortaleza';

export interface Partes {
  ano: number;
  /** 0–11. */
  mes: number;
  dia: number;
  hora: number;
}

const formatoPartes = new Intl.DateTimeFormat('en-US', {
  timeZone: FUSO,
  year: 'numeric',
  month: 'numeric',
  day: 'numeric',
  hour: 'numeric',
  hourCycle: 'h23',
});

/** Ano, mês, dia e hora civis em Fortaleza; null para datas inválidas. */
export function partes(valor: string | number | Date | null | undefined): Partes | null {
  if (valor === null || valor === undefined || valor === '') return null;
  const d = new Date(valor);
  if (!Number.isFinite(d.getTime())) return null;
  const p = Object.fromEntries(formatoPartes.formatToParts(d).map((x) => [x.type, x.value]));
  return { ano: Number(p.year), mes: Number(p.month) - 1, dia: Number(p.day), hora: Number(p.hour) % 24 };
}

export const MESES = ['Janeiro', 'Fevereiro', 'Março', 'Abril', 'Maio', 'Junho', 'Julho', 'Agosto', 'Setembro', 'Outubro', 'Novembro', 'Dezembro'];
export const SEMANA_CURTA = ['dom', 'seg', 'ter', 'qua', 'qui', 'sex', 'sáb'];
export const SEMANA_LONGA = ['domingo', 'segunda', 'terça', 'quarta', 'quinta', 'sexta', 'sábado'];

export const diasNoMes = (ano: number, mes: number) => new Date(Date.UTC(ano, mes + 1, 0)).getUTCDate();
export const diaDaSemana = (ano: number, mes: number, dia: number) => new Date(Date.UTC(ano, mes, dia)).getUTCDay();
const indiceMes = (ano: number, mes: number) => ano * 12 + mes;

export interface Serie {
  /** Entradas por posição (dia do mês ou hora); null = ainda não aconteceu. */
  entradas: Array<number | null>;
  publicadas: Array<number | null>;
}

/** Entradas (cadastro) e publicações DISEC por dia do mês. */
export function serieMensal(dados: EmpresaPanorama[], ano: number, mes: number, agora: Date): Serie {
  const n = diasNoMes(ano, mes);
  const hoje = partes(agora) as Partes;
  const mesAtual = indiceMes(ano, mes) === indiceMes(hoje.ano, hoje.mes);
  const futuro = (d: number) => indiceMes(ano, mes) > indiceMes(hoje.ano, hoje.mes) || (mesAtual && d > hoje.dia);
  const entradas: Array<number | null> = Array.from({ length: n }, (_, i) => (futuro(i + 1) ? null : 0));
  const publicadas = [...entradas];
  const somar = (alvo: Array<number | null>, valor: string | null) => {
    const p = partes(valor);
    if (p && p.ano === ano && p.mes === mes && alvo[p.dia - 1] !== null) alvo[p.dia - 1] = (alvo[p.dia - 1] as number) + 1;
  };
  for (const e of dados) {
    somar(entradas, e.criadaEm);
    somar(publicadas, e.publicadaEm);
  }
  return { entradas, publicadas };
}

/** Entradas e publicações por hora de um dia. */
export function serieDiaria(dados: EmpresaPanorama[], ano: number, mes: number, dia: number, agora: Date): Serie {
  const hoje = partes(agora) as Partes;
  const ehHoje = hoje.ano === ano && hoje.mes === mes && hoje.dia === dia;
  const entradas: Array<number | null> = Array.from({ length: 24 }, (_, h) => (ehHoje && h > hoje.hora ? null : 0));
  const publicadas = [...entradas];
  const somar = (alvo: Array<number | null>, valor: string | null) => {
    const p = partes(valor);
    if (p && p.ano === ano && p.mes === mes && p.dia === dia && alvo[p.hora] !== null) alvo[p.hora] = (alvo[p.hora] as number) + 1;
  };
  for (const e of dados) {
    somar(entradas, e.criadaEm);
    somar(publicadas, e.publicadaEm);
  }
  return { entradas, publicadas };
}

export const soma = (a: Array<number | null>) => a.reduce<number>((s, v) => s + (v ?? 0), 0);

/** Variação percentual inteira; null sem base de comparação. */
export function variacao(atual: number, anterior: number): number | null {
  if (!(anterior > 0)) return null;
  return Math.round(((atual - anterior) / anterior) * 100);
}

/** Total do mesmo período do mês anterior (os mesmos primeiros dias já decorridos no mês exibido). */
export function periodoAnterior(dados: EmpresaPanorama[], ano: number, mes: number, diasDecorridos: number, agora: Date): { entradas: number; publicadas: number } {
  const [a, m] = mes ? [ano, mes - 1] : [ano - 1, 11];
  const s = serieMensal(dados, a, m, agora);
  return { entradas: soma(s.entradas.slice(0, diasDecorridos)), publicadas: soma(s.publicadas.slice(0, diasDecorridos)) };
}

/* -------------------------------------------------------------- Setores */

export const CORES_SETOR = ['#0f766e', '#2f6fdd', '#d6407f', '#c9a227', '#8b5cf6', '#64748b'];
export const MAX_SETORES = 5;

export interface Setor {
  nome: string;
  total: number;
  cor: string;
  /** Setores agrupados em "Outros". */
  agrupados?: string[];
}

/** Maiores setores primeiro; a partir do sexto, agrupa em "Outros". */
export function setores(empresas: Pick<Empresa, 's'>[]): { lista: Setor[]; distintos: number } {
  const contagem = new Map<string, number>();
  for (const e of empresas) {
    const nome = e.s?.trim() || 'Setor não informado';
    contagem.set(nome, (contagem.get(nome) ?? 0) + 1);
  }
  const ordenados = [...contagem].sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0], 'pt-BR'));
  const principais = ordenados.slice(0, MAX_SETORES);
  const resto = ordenados.slice(MAX_SETORES);
  const lista: Setor[] = principais.map(([nome, total], i) => ({ nome, total, cor: CORES_SETOR[i] }));
  if (resto.length)
    lista.push({ nome: 'Outros', total: resto.reduce((s, [, n]) => s + n, 0), cor: CORES_SETOR[MAX_SETORES], agrupados: resto.map(([n]) => n) });
  return { lista, distintos: ordenados.length };
}

/**
 * Datas do ritmo na prévia local (sem servidor): o cadastro conta como entrada na data registrada;
 * não há publicações.
 */
export function entradasDaFila(empresas: Empresa[]): EmpresaPanorama[] {
  return empresas.map((e) => ({
    id: String(e.id),
    setor: e.s,
    etapa: 0,
    criadaEm: typeof e.desde === 'string' && e.desde ? e.desde : /^\d{4}-\d{2}-\d{2}$/.test(e.dt || '') ? `${e.dt}T12:00:00-03:00` : null,
    publicadaEm: null,
    nota: null,
  }));
}
