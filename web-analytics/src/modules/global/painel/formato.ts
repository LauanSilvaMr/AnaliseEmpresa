/**
 * Formatação e pequenas agregações puras do painel Web Analytics Global (layout V5).
 * Tudo aqui recebe dados reais do snapshot; nada é estimado ou inventado.
 */
import type { SystemId, TimezoneOption } from '../../../../../shared/analyticsTypes';

export const CORES = ['#14574b', '#2f9b83', '#387fbe', '#8170ba', '#d99a3d', '#d35d60', '#69a4a0'];

export const SISTEMAS: Array<[SystemId, string, string]> = [
  ['adtis_principal', 'ADTIS Principal', 'Principal'],
  ['sistema_filho', 'Sistema Filho', 'Filho'],
  ['portal_empresa', 'Portal Empresa', 'Portal'],
  ['adtis_v4_analytics', 'Console V4', 'Console'],
];
export const nomeSistema = (s: SystemId | string) => SISTEMAS.find(([id]) => id === s)?.[1] ?? String(s);
export const curtoSistema = (s: SystemId | string) => SISTEMAS.find(([id]) => id === s)?.[2] ?? String(s);
export const corSistema = (s: SystemId | string) => CORES[Math.max(0, SISTEMAS.findIndex(([id]) => id === s)) % CORES.length];

export const num = (n: number | null | undefined) => (typeof n === 'number' && Number.isFinite(n) ? n.toLocaleString('pt-BR') : '—');
export const dec = (n: number | null | undefined, casas = 1) =>
  typeof n === 'number' && Number.isFinite(n) ? n.toLocaleString('pt-BR', { minimumFractionDigits: casas, maximumFractionDigits: casas }) : '—';
export const pct = (n: number | null | undefined, casas = 0) => (typeof n === 'number' && Number.isFinite(n) ? dec(n, casas) + '%' : '—');
export const parte = (v: number, total: number) => (total > 0 ? (v / total) * 100 : 0);

/** Duração em segundos → "45s", "4min 10s", "1h 05min". */
export function duracao(seg: number | null | undefined): string {
  if (typeof seg !== 'number' || !Number.isFinite(seg)) return '—';
  const s = Math.max(0, Math.round(seg));
  if (s < 60) return `${s}s`;
  const m = Math.floor(s / 60);
  if (m < 60) return s % 60 ? `${m}min ${s % 60}s` : `${m}min`;
  return `${Math.floor(m / 60)}h ${String(m % 60).padStart(2, '0')}min`;
}

export function dataHora(iso: string | null | undefined, tz: TimezoneOption, estilo: 'hora' | 'curta' | 'data' = 'curta'): string {
  const t = Date.parse(String(iso ?? ''));
  if (!Number.isFinite(t)) return '—';
  const op: Intl.DateTimeFormatOptions =
    estilo === 'hora'
      ? { hour: '2-digit', minute: '2-digit', second: '2-digit', hourCycle: 'h23' }
      : estilo === 'data'
        ? { day: '2-digit', month: '2-digit', year: 'numeric' }
        : { day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit', hourCycle: 'h23' };
  return new Intl.DateTimeFormat('pt-BR', { timeZone: tz, ...op }).format(new Date(t));
}

/** Hora do dia (0–23) de um instante no fuso escolhido. */
export function horaNoFuso(iso: string, tz: TimezoneOption): number | null {
  const t = Date.parse(iso);
  if (!Number.isFinite(t)) return null;
  return Number(new Intl.DateTimeFormat('en-GB', { timeZone: tz, hour: '2-digit', hourCycle: 'h23' }).format(new Date(t)));
}

/** Rótulo curto de um bucket da série temporal (hora se for o mesmo dia, senão dia/mês). */
export function rotuloBucket(iso: string, tz: TimezoneOption, multiDia: boolean): string {
  const t = Date.parse(iso);
  if (!Number.isFinite(t)) return iso;
  return new Intl.DateTimeFormat('pt-BR', multiDia ? { timeZone: tz, day: '2-digit', month: '2-digit' } : { timeZone: tz, hour: '2-digit', minute: '2-digit', hourCycle: 'h23' }).format(new Date(t));
}

export const UF_REGIAO: Record<string, string> = {
  AC: 'Norte', AP: 'Norte', AM: 'Norte', PA: 'Norte', RO: 'Norte', RR: 'Norte', TO: 'Norte',
  AL: 'Nordeste', BA: 'Nordeste', CE: 'Nordeste', MA: 'Nordeste', PB: 'Nordeste', PE: 'Nordeste', PI: 'Nordeste', RN: 'Nordeste', SE: 'Nordeste',
  DF: 'Centro-Oeste', GO: 'Centro-Oeste', MT: 'Centro-Oeste', MS: 'Centro-Oeste',
  ES: 'Sudeste', MG: 'Sudeste', RJ: 'Sudeste', SP: 'Sudeste',
  PR: 'Sul', RS: 'Sul', SC: 'Sul',
};
export const REGIOES = ['Nordeste', 'Sudeste', 'Norte', 'Centro-Oeste', 'Sul'];

export const somar = <T,>(xs: T[], f: (x: T) => number) => xs.reduce((s, x) => s + (Number(f(x)) || 0), 0);

/** Agrupa e soma por chave, mantendo a ordem decrescente. */
export function agrupar<T>(xs: T[], chave: (x: T) => string, valor: (x: T) => number): Array<[string, number]> {
  const m = new Map<string, number>();
  for (const x of xs) m.set(chave(x), (m.get(chave(x)) ?? 0) + (Number(valor(x)) || 0));
  return [...m.entries()].sort((a, b) => b[1] - a[1]);
}

/** CSV com BOM e ponto e vírgula (abre direto no Excel em pt-BR). */
export function baixarCsv(nome: string, linhas: string[][]): void {
  const csv = '﻿' + linhas.map((r) => r.map((v) => '"' + String(v ?? '').replaceAll('"', '""') + '"').join(';')).join('\r\n');
  const url = URL.createObjectURL(new Blob([csv], { type: 'text/csv;charset=utf-8' }));
  const a = document.createElement('a');
  a.href = url;
  a.download = nome;
  a.click();
  window.setTimeout(() => URL.revokeObjectURL(url), 1000);
}
