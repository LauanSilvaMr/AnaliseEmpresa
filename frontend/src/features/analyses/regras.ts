/**
 * Regras da fila de análises — funções puras, portadas de panels/analises/scripts/central-analises.js.
 * Na sessão real (live && e._real) as ações abrem a análise oficial do servidor em vez de simular.
 */
import { ETAPAS_FLUXO, PERMISSOES, PRAZO_ETAPA_DIAS } from './config';
import type { Acao, Empresa, Filtros, Matriz, Situacao, Usuario } from './types';

export interface Contexto {
  sessao: Usuario;
  matriz: Matriz;
  live: boolean;
  hoje: Date;
}

export const FILTROS_PADRAO: Filtros = {
  etapa: -1,
  busca: '',
  atencao: false,
  liberacao: false,
  semAnalista: false,
  bloqueadas: false,
  setor: '',
  situacao: '',
  responsavel: '__',
  ordem: 'prio',
  tamanho: 10,
  pagina: 1,
};

export const DIAS_PARADA = 10;

/** Pode o papel usar a funcionalidade, segundo a matriz? */
export function podePapel(papelId: Usuario['papel'], p: string, matriz: Matriz): boolean {
  if (papelId === 'sa') return true;
  const x = PERMISSOES.find((q) => q.id === p);
  return !x?.so && !!matriz[papelId]?.[p];
}

/** Pode a sessão atual? Na sessão real valem só as permissões devolvidas pelo servidor. */
export function pode(ctx: Pick<Contexto, 'sessao' | 'matriz' | 'live'>, p: string): boolean {
  const u = ctx.sessao;
  if (u.permissoes && (ctx.live || u.papel !== 'sa')) return u.permissoes.includes(p);
  return podePapel(u.papel, p, ctx.matriz);
}

/** Meia-noite local de hoje. */
export function inicioDoDia(d: Date): Date {
  const x = new Date(d);
  x.setHours(0, 0, 0, 0);
  return x;
}

export function hojeIso(d: Date): string {
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}

/** Dias desde a última atualização; null quando a data é desconhecida. */
export function dias(e: Empresa, hoje: Date): number | null {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(e.dt || '')) return null;
  const t = new Date(`${e.dt}T00:00:00`).getTime();
  return Number.isFinite(t) ? Math.round((inicioDoDia(hoje).getTime() - t) / 864e5) : null;
}

/** Milissegundos desde a entrada na etapa atual; null sem data de entrada. Conta em tempo real. */
export function tempoNaEtapa(e: Empresa, agora: Date): number | null {
  const t = Date.parse(String(e.desde ?? ''));
  return Number.isFinite(t) ? Math.max(0, agora.getTime() - t) : null;
}

/** Prazo da etapa atual em dias; null na etapa Publicada. */
export function prazoEtapa(e: Empresa): number | null {
  return e.k < 3 ? PRAZO_ETAPA_DIAS[e.k as 0 | 1 | 2] : null;
}

/** Milissegundos além do prazo da etapa (> 0 = atrasada); null sem data de entrada ou sem prazo. */
export function atraso(e: Empresa, agora: Date): number | null {
  const t = tempoNaEtapa(e, agora);
  const p = prazoEtapa(e);
  return t === null || p === null ? null : t - p * 864e5;
}

/** Duração legível: "12 d 4 h", "5 h 12 min", "8 min", "menos de 1 min". */
export function fmtDuracao(ms: number): string {
  const min = Math.floor(ms / 6e4);
  if (min < 1) return 'menos de 1 min';
  const d = Math.floor(min / 1440);
  const h = Math.floor((min % 1440) / 60);
  const m = min % 60;
  if (d) return h ? `${d} d ${h} h` : `${d} d`;
  if (h) return m ? `${h} h ${m} min` : `${h} h`;
  return `${m} min`;
}

/**
 * Empresa que pede atenção. Com a data real de entrada na etapa vale o prazo da etapa; sem ela,
 * a regra antiga do layout (mais de DIAS_PARADA dias sem atualização).
 */
export function parada(e: Empresa, hoje: Date): boolean {
  if (e.k >= 3) return false;
  const a = atraso(e, hoje);
  if (a !== null) return a > 0;
  const d = dias(e, hoje);
  return d !== null && d > DIAS_PARADA;
}

export function dataBr(e: Empresa): string {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(e.dt || '')) return '—';
  const [a, m, d] = e.dt.split('-');
  return `${d}/${m}/${a}`;
}

export function relativo(e: Empresa, hoje: Date): string {
  const d = dias(e, hoje);
  if (d === null) return 'data não informada';
  return d <= 0 ? 'hoje' : `há ${d} dia${d > 1 ? 's' : ''}`;
}

export function situacao(e: Empresa): Situacao {
  const k = e.k;
  if (k === 3) return 'pub';
  if (k === 2 && !e.lib) return 'lock';
  if (!e.o) return 'dir';
  return k === 2 ? (e.f[2] ? 'ok' : 'lib') : e.f[k] ? 'ok' : 'pend';
}

/** Devolve o motivo se a ação estiver bloqueada; null = liberada. `c` marca bloqueios de permissão/dono. */
export function bloqueio(e: Empresa, a: 'fill' | 'adv' | 'pubf' | 'view', ctx: Contexto): { m: string; c?: 'perm' | 'own' } | null {
  const pm = a === 'fill' ? ['preencher_triagem', 'preencher_auditoria', 'preencher_disec'][e.k] : a === 'adv' ? 'avancar' : a === 'pubf' ? 'publicar' : null;
  if (pm && !pode(ctx, pm)) return { m: `Sem permissão: ${(PERMISSOES.find((x) => x.id === pm)?.n ?? pm).toLowerCase()}`, c: 'perm' };
  if (pm && ctx.sessao.papel === 'analista' && e.o && e.o !== ctx.sessao.id) return { m: 'Empresa direcionada a outro analista', c: 'own' };
  if (a === 'fill' && e.k === 2 && !e.lib) return { m: 'DISEC aguardando liberação' };
  if (a !== 'view' && !e.o) return { m: 'Direcione um analista antes de preencher' };
  if (a === 'adv' && !(e.k < 2 && (e.f as Array<number | boolean>)[e.k])) return { m: 'Conclua o preenchimento da etapa antes de avançar' };
  if (a === 'pubf' && !e.f[2]) return { m: 'Preencha o DISEC antes de publicar' };
  return null;
}

/** Próxima ação da linha (botão principal). */
export function acao(e: Empresa, ctx: Contexto): Acao {
  if (ctx.live && e._real) return { rotulo: 'Abrir análise', tipo: 'view' };
  const c = situacao(e);
  const k = e.k;
  let r: Acao;
  if (c === 'lock' || c === 'dir' || c === 'pub') return { rotulo: 'Ver detalhes', tipo: 'view' };
  if (c === 'pend') r = { rotulo: `Preencher ${ETAPAS_FLUXO[k].n.toLowerCase()}`, tipo: 'fill' };
  else if (c === 'ok' && k < 2) r = { rotulo: 'Próxima etapa', tipo: 'adv' };
  else if (c === 'lib') r = { rotulo: 'Avaliar DISEC', tipo: 'fill' };
  else r = { rotulo: 'Publicar resultado', tipo: 'pubf' };
  const b = bloqueio(e, r.tipo as 'fill' | 'adv' | 'pubf', ctx);
  return b?.c ? { rotulo: b.c === 'own' ? 'De outro analista' : 'Sem permissão', tipo: null, bloqueio: b.m } : r;
}

/** Nota DISEC da prévia: média das 5 dimensões. */
export function notaDisec(d: Record<string, unknown>): number {
  let s = 0;
  for (let i = 1; i <= 5; i++) s += Number(d[`d${i}`]) || 0;
  return Math.round(s / 5);
}

/** Campos obrigatórios não preenchidos. */
export function validar(k: number, d: Record<string, unknown>): string[] {
  return ETAPAS_FLUXO[k].campos.filter((c) => c.req && !d[c.id]).map((c) => `Preencha: ${c.l}`);
}

const normalizar = (v: string) => v.normalize('NFD').replace(/[̀-ͯ]/g, '').toLocaleLowerCase('pt-BR');

/** Lista filtrada e ordenada (sem paginação). */
export function filtrar(empresas: Empresa[], f: Filtros, hoje: Date): Empresa[] {
  const q = normalizar(f.busca.trim());
  const L = empresas.filter((e) => {
    const c = situacao(e);
    return (
      (f.etapa < 0 || e.k === f.etapa) &&
      (!q || normalizar(`${e.n} ${e.s}`).includes(q)) &&
      (!f.atencao || parada(e, hoje)) &&
      (!f.liberacao || c === 'lock') &&
      (!f.semAnalista || c === 'dir') &&
      (!f.bloqueadas || c === 'lock' || c === 'dir') &&
      (!f.setor || e.s === f.setor) &&
      (!f.situacao || c === f.situacao) &&
      (f.responsavel === '__' || e.o === f.responsavel)
    );
  });
  const d = (e: Empresa) => dias(e, hoje) ?? Number.MAX_SAFE_INTEGER;
  // Entre as atrasadas, a mais atrasada primeiro (tempo além do prazo; sem ele, dias sem atualização).
  const peso = (e: Empresa) => atraso(e, hoje) ?? ((dias(e, hoje) ?? 0) - DIAS_PARADA) * 864e5;
  return L.sort((a, b) => {
    if (f.ordem === 'nome') return a.n.localeCompare(b.n, 'pt');
    if (f.ordem === 'mat') return (b.nota ?? -1) - (a.nota ?? -1);
    if (f.ordem === 'rec') return d(a) - d(b);
    const x = parada(a, hoje) ? 1 : 0;
    const y = parada(b, hoje) ? 1 : 0;
    return y - x || (x ? peso(b) - peso(a) : d(a) - d(b));
  });
}

/** Contagens dos cartões e filtros rápidos. */
export function resumo(empresas: Empresa[], hoje: Date) {
  const porEtapa = [0, 0, 0, 0];
  for (const e of empresas) porEtapa[e.k]++;
  const liberacao = empresas.filter((e) => situacao(e) === 'lock').length;
  const semAnalista = empresas.filter((e) => situacao(e) === 'dir').length;
  const notas = empresas.map((e) => e.nota).filter((n): n is number => typeof n === 'number' && Number.isFinite(n));
  return {
    total: empresas.length,
    porEtapa,
    liberacao,
    semAnalista,
    atencao: empresas.filter((e) => parada(e, hoje)).length,
    avaliadas: notas.length,
    media: notas.length ? Math.round(notas.reduce((s, n) => s + n, 0) / notas.length) : null,
  };
}

export const iniciais = (n: string) =>
  n
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((w) => w[0])
    .join('')
    .toUpperCase();
