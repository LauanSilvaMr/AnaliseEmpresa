/**
 * Derivações puras da Visão Geral: recebem os dados do contrato e devolvem o que cada seção desenha.
 * Regra da sessão real: valor ausente vira "—"; nada é estimado ou preenchido com amostra.
 */
import type { DadosVisaoGeral, PontoSerie, Periodo } from './types';

const MES = ['Jan', 'Fev', 'Mar', 'Abr', 'Mai', 'Jun', 'Jul', 'Ago', 'Set', 'Out', 'Nov', 'Dez'];
export const mesNome = (s: string | undefined) =>
  MES[parseInt(String(s).slice(5, 7), 10) - 1] ?? String(s ?? '');
export const num = (v: unknown): v is number => typeof v === 'number' && Number.isFinite(v);
/** Dias em português (média real com uma casa decimal): "menos de 1 dia", "1 dia", "2,5 dias". */
export const fmtDias = (d: number): string =>
  d < 1 ? 'menos de 1 dia' : `${d.toLocaleString('pt-BR', { maximumFractionDigits: 1 })} ${d === 1 ? 'dia' : 'dias'}`;
export const fmtPts = (n: number) => `${n > 0 ? '+' : n < 0 ? '−' : ''}${Math.abs(Math.round(n * 10) / 10)} pts`;
export const seta = (n: number) => `${n >= 0 ? '↑ ' : '↓ '}${Math.abs(n)}`;
const r1 = (n: number) => Math.round(n * 10) / 10;

/** Caminho suave (curvas cúbicas horizontais) por uma sequência de pontos. */
export function caminhoSuave(p: Array<[number, number]>): string {
  return p
    .map((q, i) => {
      if (!i) return `M${q[0].toFixed(1)} ${q[1].toFixed(1)}`;
      const a = p[i - 1];
      const d = (q[0] - a[0]) / 2;
      return `C${(a[0] + d).toFixed(1)} ${a[1].toFixed(1)} ${(q[0] - d).toFixed(1)} ${q[1].toFixed(1)} ${q[0].toFixed(1)} ${q[1].toFixed(1)}`;
    })
    .join('');
}

export const mesesDoPeriodo = (p: Periodo) => (p === '3m' ? 3 : p === '12m' ? 12 : 6);

/**
 * Janela de publicações da sessão real: só os últimos `period` meses do calendário (America/Fortaleza),
 * com o "anterior" vindo do mesmo mês na janela precedente.
 */
export function publicationWindow<T extends { mes: string; media: number }>(
  rows: T[],
  period: number,
  today: Date = new Date(),
): Array<T & { anterior: number | null }> {
  const ordinal = (month: string) => Number(month.slice(0, 4)) * 12 + Number(month.slice(5, 7));
  const month = new Intl.DateTimeFormat('sv-SE', {
    year: 'numeric',
    month: '2-digit',
    timeZone: 'America/Fortaleza',
  }).format(today);
  const current = ordinal(month);
  const byMonth = new Map(rows.map((row) => [ordinal(row.mes), row]));
  return rows
    .filter((row) => {
      const index = ordinal(row.mes);
      return index > current - period && index <= current;
    })
    .map((row) => ({ ...row, anterior: byMonth.get(ordinal(row.mes) - period)?.media ?? null }));
}

/* ---------------------------------------------------------------- Evolução */

export interface ModeloEvolucao {
  serie: PontoSerie[];
  nLabel: string;
  meta: number;
  linha: string;
  faixa: string;
  area: string;
  anterior: string;
  temAnterior: boolean;
  grade: Array<{ v: number; top: number }>;
  metaTop: number;
  pontos: Array<{ x: number; y: number; v: number }>;
  rotulos: string[];
  crescimento: string;
  distanciaMeta: string;
  abaixoDaMeta: boolean;
  contraAnterior: string;
  y: (v: number) => number;
}

export function modeloEvolucao(
  dados: DadosVisaoGeral,
  periodo: Periodo,
  real: boolean,
  hoje: Date = new Date(),
): ModeloEvolucao {
  const meta = num(dados.meta) ? dados.meta : 70;
  const per = mesesDoPeriodo(periodo);
  const serie: PontoSerie[] = real
    ? publicationWindow(dados.serie ?? [], per, hoje)
    : (dados.serie ?? []).slice(-per);
  const N = serie.length || 1;
  const todos = [meta, ...serie.flatMap((p) => [p.media, p.p25, p.p75, p.anterior])].filter(num);
  const lo = Math.floor((Math.min(...todos) - 4) / 10) * 10;
  const hi = Math.ceil((Math.max(...todos) + 4) / 10) * 10;
  const Yp = (v: number) => (hi - v) / (hi - lo);
  const X = (i: number) => ((i + 0.5) / N) * 1000;
  const P = (f: (p: PontoSerie) => number) =>
    serie.map((p, i) => [X(i), Yp(f(p)) * 300] as [number, number]);

  const temFaixa = serie.length > 0 && serie.every((p) => num(p.p25) && num(p.p75));
  const linha = serie.length ? caminhoSuave(P((p) => p.media)) : '';
  let faixa = '';
  if (temFaixa) {
    const base = P((p) => p.p25 as number).reverse();
    faixa = `${caminhoSuave(P((p) => p.p75 as number))}L${base[0][0].toFixed(1)} ${base[0][1].toFixed(1)}${caminhoSuave(base).replace(/^M[^C]*/, '')}Z`;
  }
  const area = serie.length ? `${linha}L${X(N - 1).toFixed(1)} 300L${X(0).toFixed(1)} 300Z` : '';
  const temAnterior = serie.length > 0 && serie.every((p) => num(p.anterior));
  const grade: Array<{ v: number; top: number }> = [];
  for (let v = lo; v <= hi; v += 10) grade.push({ v, top: Yp(v) * 100 });

  const ultimo = serie.length ? serie[serie.length - 1].media : 0;
  const primeiro = serie.length ? serie[0].media : 0;
  const ultimoAnterior = serie.length ? serie[serie.length - 1].anterior : null;

  return {
    serie,
    nLabel: `${serie.length}${serie.length === 1 ? ' mês' : ' meses'}`,
    meta,
    linha,
    faixa,
    area,
    anterior: temAnterior ? caminhoSuave(P((p) => p.anterior as number)) : '',
    temAnterior,
    grade,
    metaTop: Yp(meta) * 100,
    pontos: serie.map((p, i) => ({ x: ((i + 0.5) / N) * 100, y: Yp(p.media) * 100, v: r1(p.media) })),
    rotulos: serie.map((p) => mesNome(p.mes)),
    crescimento: serie.length > 1 ? fmtPts(ultimo - primeiro) : '—',
    distanciaMeta: serie.length ? fmtPts(ultimo - meta) : '—',
    abaixoDaMeta: ultimo < meta,
    contraAnterior: serie.length && num(ultimoAnterior) ? fmtPts(ultimo - ultimoAnterior) : '—',
    y: Yp,
  };
}

/* ---------------------------------------------------------------- Trilhas */

export function modeloTrilhas(dados: DadosVisaoGeral, periodo: Periodo) {
  const trilhas = dados.trilhas ?? [];
  const pontos = (dados.trilhaSerie ?? []).slice(-mesesDoPeriodo(periodo));
  const total = (p: { valores?: Record<string, number> }) =>
    trilhas.reduce((s, t) => s + ((p.valores ?? {})[t.id] ?? 0), 0);
  const eixo = Math.max(5, Math.ceil(Math.max(1, ...pontos.map(total)) / 5) * 5);
  const colunas = pontos.map((p) => ({
    mes: mesNome(p.mes),
    total: total(p),
    altura: (total(p) / eixo) * 100,
    dica: `${mesNome(p.mes)} · total ${total(p)} · ${trilhas.map((t) => `${t.nome} ${p.valores[t.id] ?? 0}`).join(' · ')}`,
    segmentos: trilhas
      .filter((t) => (p.valores[t.id] ?? 0) > 0)
      .map((t) => ({ id: t.id, n: p.valores[t.id], cor: t.cor })),
  }));
  const ultimo = pontos.length ? pontos[pontos.length - 1] : { valores: {} as Record<string, number> };
  const totalUltimo = total(ultimo);
  const legenda = trilhas.map((t) => {
    const v = ultimo.valores[t.id] ?? 0;
    return { id: t.id, nome: t.nome, cor: t.cor, v, pct: `${totalUltimo ? Math.round((v / totalUltimo) * 100) : 0}%` };
  });
  const ord = [...legenda].sort((a, b) => b.v - a.v);
  return {
    colunas,
    legenda,
    total: totalUltimo,
    maior: ord.length ? `${ord[0].nome} · ${ord[0].v}` : '—',
    menor: ord.length ? `${ord[ord.length - 1].nome} · ${ord[ord.length - 1].v}` : '—',
    novas: pontos.length ? `+${total(pontos[pontos.length - 1]) - total(pontos[0])}` : '—',
    grade: [0, 1, 2, 3, 4].map((i) => ({ v: Math.round(((eixo * i) / 4) * 10) / 10, top: 100 - i * 25 })),
    leitura:
      ord.length && totalUltimo
        ? `${ord[0].nome} lidera com ${ord[0].v} de ${totalUltimo} startups. ${ord[ord.length - 1].nome} é a menor trilha, com ${ord[ord.length - 1].v}.`
        : 'Ainda não há avaliações aprovadas por trilha no período.',
  };
}

/* ---------------------------------------------------------------- Dimensões (radar) */

export function modeloDimensoes(dados: DadosVisaoGeral) {
  const meta = num(dados.meta) ? dados.meta : 70;
  const dims = dados.dimensoes ?? [];
  const Nd = Math.max(dims.length, 1);
  const ang = (i: number) => ((-90 + (360 / Nd) * i) * Math.PI) / 180;
  const cx = 200;
  const cy = 150;
  const R0 = 100;
  const pp = (i: number, v: number): [number, number] => [
    cx + ((R0 * v) / 100) * Math.cos(ang(i)),
    cy + ((R0 * v) / 100) * Math.sin(ang(i)),
  ];
  const poly = (vals: number[]) => vals.map((v, i) => pp(i, v).map((n) => n.toFixed(1)).join(',')).join(' ');
  const anel = (nivel: number) => poly(dims.map(() => nivel));
  const porValor = [...dims].sort((a, b) => b.valor - a.valor);
  const temAnterior = dims.some((d) => num(d.anterior));
  return {
    meta,
    vazio: dims.length < 3,
    aneis: [25, 50, 75, 100].map(anel),
    eixos: dims
      .map((_, i) => {
        const q = pp(i, 100);
        return `M${cx} ${cy}L${q[0].toFixed(1)} ${q[1].toFixed(1)}`;
      })
      .join(''),
    atual: poly(dims.map((d) => d.valor)),
    anterior: poly(dims.map((d) => (num(d.anterior) ? d.anterior : d.valor))),
    temAnterior,
    metaPoligono: poly(dims.map(() => meta)),
    forte: porValor.length ? `${porValor[0].nome} · ${r1(porValor[0].valor)}` : '—',
    fraca: porValor.length ? `${porValor[porValor.length - 1].nome} · ${r1(porValor[porValor.length - 1].valor)}` : '—',
    abaixo: `${dims.filter((d) => d.valor < meta).length} de ${dims.length}`,
    media: dims.length ? Math.round(dims.reduce((s, d) => s + d.valor, 0) / dims.length) : '—',
    aria: `Radar de maturidade: ${dims.map((d) => `${d.nome} ${r1(d.valor)}`).join(', ')}; meta ${meta}`,
    pontos: dims.map((d, i) => {
      const q = pp(i, d.valor);
      return { id: d.id, x: q[0] / 4, y: q[1] / 3, ok: d.valor >= meta };
    }),
    rotulos: dims.map((d, i) => {
      const c = Math.cos(ang(i));
      const s = Math.sin(ang(i));
      return {
        id: d.id,
        x: (cx + (R0 + 14) * c) / 4,
        y: (cy + (R0 + 14) * s) / 3,
        tx: c > 0.3 ? '0%' : c < -0.3 ? '-100%' : '-50%',
        ty: s > 0.3 ? '0%' : s < -0.3 ? '-100%' : '-50%',
        nome: d.nome,
        v: r1(d.valor),
        ok: d.valor >= meta,
      };
    }),
    linhas: dims.map((d) => {
      const g = d.valor - meta;
      return {
        id: d.id,
        nome: d.nome,
        v: r1(d.valor),
        ok: g >= 0,
        chip: g === 0 ? '= meta' : fmtPts(g),
        variacao: num(d.anterior)
          ? `${d.valor - d.anterior >= 0 ? '↑ ' : '↓ '}${r1(Math.abs(d.valor - d.anterior))} pts contra o período anterior`
          : '',
      };
    }),
  };
}

/* ---------------------------------------------------------------- KPIs, herói, ranking */

export function modeloIndicadores(dados: DadosVisaoGeral, resolvidas: string[]) {
  const ind = dados.indicadores ?? {};
  const st = ind.startups ?? { valor: null, variacao: null };
  const im = ind.indiceMedio ?? { valor: null, variacao: null };
  const emAnalise = num(ind.emAnalise) ? ind.emAnalise : null;
  const publicadas = num(ind.publicadas) ? ind.publicadas : null;
  return {
    startups: num(st.valor) ? st.valor : '—',
    startupsPill: num(st.variacao) ? seta(st.variacao) : '—',
    emAnalise: emAnalise ?? '—',
    analisePill: emAnalise === null ? '—' : `${emAnalise} na fila`,
    indice: num(im.valor) ? r1(im.valor) : '—',
    indicePill: num(im.variacao) ? `${seta(im.variacao)} pts` : '—',
    pendentes: (dados.avaliacoesPendentes ?? []).filter((a) => !resolvidas.includes(a.id)).length,
    heroi: {
      titulo:
        emAnalise === null || emAnalise === 0
          ? 'Nenhuma startup aguarda sua revisão'
          : emAnalise === 1
            ? '1 startup aguarda sua revisão'
            : `${emAnalise} startups aguardam sua revisão`,
      publicadas: publicadas ?? '—',
      total: num(st.valor) ? st.valor : '—',
      pct: publicadas !== null && num(st.valor) && st.valor > 0 ? Math.min(100, Math.round((publicadas / st.valor) * 100)) : 0,
      meta: num(ind.metaPublicadas) ? ind.metaPublicadas : null,
    },
  };
}

export function modeloRanking(dados: DadosVisaoGeral, real: boolean) {
  const trilhas = new Map((dados.trilhas ?? []).map((t) => [t.id, t]));
  return (dados.ranking ?? []).slice(0, 5).map((r, i) => {
    const t = (r.trilhaId && trilhas.get(r.trilhaId)) || { nome: r.trilhaId ?? '—', cor: '#14574b' };
    return {
      chave: r.startupId ?? `${i}-${r.nome}`,
      pos: real ? (r.position ?? '—') : i + 1,
      nome: r.nome,
      indice: r1(r.indice),
      variacao: num(r.variacao6m) ? seta(r.variacao6m) : '—',
      positiva: !num(r.variacao6m) || r.variacao6m >= 0,
      trilha: t.nome,
      trilhaCor: t.cor,
    };
  });
}

/* ---------------------------------------------------------------- Funil (conversão e tempo por etapa) */

export function modeloFunil(dados: DadosVisaoGeral) {
  const etapas = (dados.etapas ?? []).filter((e) => num(e.entraram) && num(e.avancaram));
  const cores = ['#14574b', '#2f9b83', '#8fdcc6', '#bfe6da'];
  if (!etapas.length || !((etapas[0].entraram as number) > 0)) return null;
  const dias = etapas.map((e) => e.diasMedios).filter(num);
  const maxDias = dias.length ? Math.max(...dias) : null;
  const mediaOutras = (d: number) => {
    const outras = dias.filter((x) => x !== d);
    return outras.length ? outras.reduce((s, x) => s + x, 0) / outras.length : 0;
  };
  const linhas = etapas.map((e, i) => {
    const entraram = e.entraram as number;
    const avancaram = e.avancaram as number;
    const pct = entraram > 0 ? Math.round((avancaram / entraram) * 100) : 0;
    const gargalo = num(e.diasMedios) && e.diasMedios === maxDias && dias.length > 1 && e.diasMedios > 2 * mediaOutras(e.diasMedios);
    return {
      id: e.id,
      nome: e.nome,
      pct,
      entraram,
      avancaram,
      cor: cores[i % cores.length],
      dias: num(e.diasMedios) ? `${fmtDias(e.diasMedios)}${gargalo ? ' · gargalo' : ''}` : 'tempo indisponível',
      gargalo,
    };
  });
  const inicio = linhas[0].entraram;
  const fim = linhas[linhas.length - 1].avancaram;
  const pcts = linhas.map((l) => l.pct);
  const gargalo = linhas.find((l) => l.gargalo);
  const faixaPct = Math.min(...pcts) === Math.max(...pcts) ? `${pcts[0]}%` : `${Math.min(...pcts)}–${Math.max(...pcts)}%`;
  // Barra segmentada: quem chegou ao fim + quem parou em cada etapa (da última para a primeira).
  const segmentos = [
    { n: fim, cor: cores[0] },
    ...linhas.map((l, i) => ({ n: l.entraram - l.avancaram, cor: cores[(i + 1) % cores.length] })),
  ].filter((s) => s.n > 0);
  return {
    conversao: inicio > 0 ? Math.round((fim / inicio) * 100) : 0,
    inicio,
    fim,
    linhas,
    segmentos,
    leitura: gargalo
      ? `a conversão por etapa fica em ${faixaPct}; o ganho está em reduzir ${gargalo.dias.replace(' · gargalo', '')} de ${gargalo.nome}.`
      : `a conversão por etapa fica em ${faixaPct}${dias.length ? '' : '; o tempo por etapa ainda não é registrado'}.`,
  };
}

/* ---------------------------------------------------------------- Mapa trilha × faixa de índice */

export const FAIXAS_INDICE = ['0–25', '26–50', '51–75', '76–100'] as const;

export function modeloMapaFaixas(dados: DadosVisaoGeral) {
  const linhas = (dados.faixas ?? []).map((f) => {
    const valores = [0, 1, 2, 3].map((i) => (num(f.valores[i]) ? f.valores[i] : 0));
    return { id: f.id, nome: f.nome, valores, total: valores.reduce((s, v) => s + v, 0) };
  });
  const colunas = [0, 1, 2, 3].map((i) => linhas.reduce((s, l) => s + l.valores[i], 0));
  const total = colunas.reduce((s, v) => s + v, 0);
  const max = Math.max(1, ...linhas.flatMap((l) => l.valores));
  const cor = (v: number) => {
    if (!v) return { bg: '#f1f5f3', fg: '#4a625d', forte: false };
    const k = v / max;
    if (k > 0.75) return { bg: '#1f7a67', fg: '#fff', forte: true };
    if (k > 0.5) return { bg: '#5cb89f', fg: '#0d2925', forte: true };
    if (k > 0.25) return { bg: '#a9d6c8', fg: '#0d2925', forte: true };
    return { bg: '#d7ebe4', fg: '#0d2925', forte: true };
  };
  let leitura = 'Ainda não há startups publicadas para distribuir por faixa.';
  if (total) {
    const iCol = colunas.indexOf(Math.max(...colunas));
    const lider = [...linhas].sort((a, b) => b.valores[iCol] - a.valores[iCol])[0];
    const onde = `na faixa ${FAIXAS_INDICE[iCol]}${lider && lider.valores[iCol] ? `, concentrada em ${lider.nome}` : ''}`;
    leitura =
      colunas[iCol] * 2 === total
        ? `metade das startups (${colunas[iCol]}) está ${onde}.`
        : `${colunas[iCol]} de ${total} startups ${colunas[iCol] === 1 ? 'está' : 'estão'} ${onde}.`;
  }
  return {
    linhas: linhas.map((l) => ({ ...l, celulas: l.valores.map((v) => ({ v, ...cor(v) })) })),
    colunas,
    total,
    leitura,
  };
}

/* ---------------------------------------------------------------- Atividade */

export function modeloAtividades(dados: DadosVisaoGeral) {
  return (dados.atividades ?? []).slice(0, 5).map((a, i) => ({
    chave: `${i}-${a.titulo}`,
    titulo: a.titulo,
    detalhe: a.detalhe,
    quando: a.quando,
    alerta: a.tipo === 'alerta',
  }));
}
