/**
 * Cálculos puros da Central de Análises (sem rede e sem DOM).
 * Regras comuns com o servidor ficam em shared/analysis-flow.mjs; a nota oficial vem do método DISEC
 * (shared/disec-method.mjs). Aqui ficam a montagem da fila, da situação de cada etapa e dos números
 * exibidos nas janelas (coleta, critérios DISEC Meta 4, participantes e linha do tempo). Toda nota de
 * pilar, preliminar ou final vem do motor (pillarNotes/calculateAssessment); nada é recalculado aqui.
 */
import {
  COLETA,
  duracaoMin,
  etapaInicial,
  formatarDuracao,
  liberacaoN2,
  mediaParticipantes,
  notaParticipante,
  pontosItemColeta,
  totalColeta,
  totalParticipantes,
} from '../../../../shared/analysis-flow.mjs';
import { classify, pillarNotes, type CriterioDisec, type MetodoDisec, type NotaCriterio, type Pilar } from '../../../../shared/disec-method.mjs';
import { PRAZOS_PADRAO, entradaNaEtapa, ordenarFila, prazosDoFluxo, statusPrazo, type ConfigPrazos, type Prazo } from '../../../../shared/prazos.mjs';
import { prazoN1ComReuniao } from '../../../../shared/fluxo-enxuto.mjs';
import { BLOCOS_REVISAO_NOMES, BLOCOS_VALIDACAO_NOMES, CORTE, ETAPAS, PASSOS_N2, PRAZO_DIAS } from './config';
import type { AcaoLinha, Analista, Empresa, EtapaFluxo, EtapaId, Filtros, LinhaFila, N2Registro, OrigemId, RegistroFluxo } from './types';

export { formatarDuracao as tfmt, duracaoMin as tdur };

export const etapa = (id: EtapaId): EtapaFluxo => ETAPAS[id - 1];
export const pad = (n: number) => String(n).padStart(2, '0');
export const fm1 = (v: number | null | undefined) => (v == null ? '—' : (Math.round(v * 10) / 10).toString().replace('.', ','));
export const iniciais = (nome: string) =>
  nome
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((p) => p[0]?.toUpperCase() ?? '')
    .join('') || '?';
export const pct = (parte: number, total: number) => (total > 0 ? (parte / total) * 100 : 0);
export const fmtPct1 = (n: number) => n.toLocaleString('pt-BR', { minimumFractionDigits: 1, maximumFractionDigits: 1 });
export const corDaNota = (n: number) => (n >= 70 ? '#5cb37c' : n >= 50 ? '#d99a3a' : '#d9726c');
export const formatarNota = (n: number) => String(Math.round(n));
export const COR = { atencao: '#b42318', alerta: '#b7791f', primaria: '#14574b', escura: '#0e3a34', neutra: '#475569', ok: '#15803d' } as const;

/** "dd/mm às hh:mm" de um ISO. */
export function carimbo(iso: string | undefined | null): string {
  const t = iso ? new Date(iso) : null;
  if (!t || Number.isNaN(t.getTime())) return '';
  return `${pad(t.getDate())}/${pad(t.getMonth() + 1)} às ${pad(t.getHours())}:${pad(t.getMinutes())}`;
}
export const horaAgora = () => {
  const x = new Date();
  return `${pad(x.getHours())}:${pad(x.getMinutes())}`;
};
/** "YYYY-MM-DD" local. */
export const isoDia = (t: Date) => `${t.getFullYear()}-${pad(t.getMonth() + 1)}-${pad(t.getDate())}`;
export const diaCurto = (iso: string) => {
  const [y, m, d] = iso.split('-');
  return y && m && d ? `${d}/${m}` : iso;
};
const SEMANA = ['dom', 'seg', 'ter', 'qua', 'qui', 'sex', 'sáb'];
export const diaLongo = (iso: string) => {
  const t = new Date(`${iso}T12:00:00`);
  return Number.isNaN(t.getTime()) ? iso : `${SEMANA[t.getDay()]}, ${diaCurto(iso)}`;
};

/** "2 h 10 min" abaixo de um dia; "3 d 4 h" a partir dele. */
export function duracao(horas: number): string {
  if (horas < 24) {
    const min = Math.floor(horas * 60);
    return `${Math.floor(min / 60)} h ${min % 60} min`;
  }
  const h = Math.floor(horas);
  return `${Math.floor(h / 24)} d ${h % 24} h`;
}

/** Origem do cadastro, a partir do registro do servidor. */
export function origemDe(e: Empresa): OrigemId {
  const o = String(e.intakeOrigin ?? '').toLowerCase();
  if (o.includes('import') || o.includes('lote') || o.includes('planilha')) return 'import';
  if (o.includes('filho') || o.includes('formul') || o.includes('capta') || o.includes('diagn')) return 'form';
  return 'manual';
}

/* -------------------------------------------------------------- Fila */

/** Registro do fluxo de uma empresa; sem registro no servidor, parte do estado oficial da análise. */
export function fluxoDe(e: Empresa, registros: ReadonlyMap<string, RegistroFluxo>, pessoas: readonly Analista[]): RegistroFluxo {
  const id = String(e.analysisId ?? '');
  const r = registros.get(id);
  if (r) return r;
  const publicada = e.publicationStatus === 'PUBLISHED' || e.k === 3;
  const oficial = e.assignedTo && pessoas.some((p) => p.id === e.assignedTo) ? [e.assignedTo] : [];
  return {
    analysisId: id,
    startupId: String(e.realId ?? ''),
    stage: etapaInicial(e.analysisState, publicada),
    analysts: oficial,
    data: {},
    stageLog: {},
    revision: null,
  };
}

/** Horas na etapa atual: desde a conclusão da etapa anterior, ou desde a entrada no estado oficial. */
export function horasNaEtapa(f: RegistroFluxo, e: Empresa, agora: Date): number | null {
  const t = Date.parse(String(f.stageLog[String(f.stage - 1)] ?? e.desde ?? ''));
  if (!Number.isFinite(t)) return null;
  return Math.max(0, (agora.getTime() - t) / 3_600_000);
}

export function linha(e: Empresa, registros: ReadonlyMap<string, RegistroFluxo>, pessoas: readonly Analista[], agora: Date): LinhaFila {
  const fluxo = fluxoDe(e, registros, pessoas);
  const horas = horasNaEtapa(fluxo, e, agora);
  return {
    e,
    id: String(e.analysisId ?? `sem-analise-${e.id}`),
    fluxo,
    etapa: fluxo.stage,
    horas,
    atencao: fluxo.stage < 8 && horas !== null && horas > PRAZO_DIAS * 24,
    semAnalista: fluxo.stage < 8 && fluxo.analysts.length === 0,
  };
}

/** Momento em que a N2 libera (1 h antes da reunião); null sem reunião. */
export const liberaEm = (f: RegistroFluxo) => liberacaoN2(f.data.reuniao);
export const n2Liberada = (f: RegistroFluxo, agora: Date) => {
  const t = liberaEm(f);
  return t != null && agora.getTime() >= t;
};
export function textoLiberacao(f: RegistroFluxo): string {
  const t = liberaEm(f);
  if (t == null) return '';
  const d = new Date(t);
  return `${pad(d.getDate())}/${pad(d.getMonth() + 1)} às ${pad(d.getHours())}:${pad(d.getMinutes())}`;
}

export const passoAtualN2 = (f: RegistroFluxo) => PASSOS_N2[f.data.n2?.passo ?? 0];

/** Situação da etapa: [rótulo, cor, detalhe]. */
export function situacao(l: LinhaFila, agora: Date): [string, string, string] {
  const f = l.fluxo;
  const hoje = isoDia(agora);
  switch (l.etapa) {
    case 1:
      return ['Dados pendentes', COR.alerta, 'Origem: ' + { form: 'Formulário', manual: 'Cadastro manual', import: 'Importação' }[origemDe(l.e)]];
    case 2:
      return l.e.analysisState === 'REPROVADA_TRIAGEM'
        ? ['Reprovada na N1', COR.atencao, 'Triagem cadastral não aprovada']
        : ['N1 em andamento', '#5b3cc4', 'Triagem inicial em curso'];
    case 3: {
      const r = f.data.reuniao;
      if (!r) return ['Agendar reunião', COR.alerta, 'N1 concluída · defina dia e horário'];
      if (!n2Liberada(f, agora))
        return [r.data === hoje ? `Reunião hoje · ${r.hora}` : `Marcada · ${diaCurto(r.data)} às ${r.hora}`, '#0b7ea8', `N2 libera ${textoLiberacao(f)} (1 h antes)`];
      return ['N2 liberada', COR.ok, `Reunião ${r.data === hoje ? 'hoje' : diaCurto(r.data)} às ${r.hora} · pronta para iniciar`];
    }
    case 4: {
      const passo = f.data.n2?.passo ?? 0;
      return [`Em ${PASSOS_N2[passo].toLowerCase()}`, '#c2650a', `N2 · etapa ${passo + 1} de ${PASSOS_N2.length} · ${PASSOS_N2[passo]}`];
    }
    case 5: {
      const p = f.data.revisao?.passo ?? 0;
      return ['Em revisão', '#a16207', p ? `Bloco ${Math.min(p, 7) + 1} de 8 · ${BLOCOS_REVISAO_NOMES[Math.min(p, 7)]}` : 'Revisão completa · N1 + N2 em 8 blocos'];
    }
    case 6: {
      const p = f.data.validacao?.passo ?? 0;
      return [p ? 'Validação em andamento' : 'Aguardando validação', '#0f766e', p ? `Bloco ${Math.min(p, 9) + 1} de 10 · ${BLOCOS_VALIDACAO_NOMES[Math.min(p, 9)]}` : 'Outro analista · dash analítico total'];
    }
    case 7:
      return ['Aguardando confirmação', '#be185d', 'Somente admin e superadmin decidem a publicação'];
    default:
      return ['Publicada', COR.ok, l.e.nota == null ? 'Resultado publicado' : `Nota DISEC ${fm1(l.e.nota)} · resultado publicado`];
  }
}

/** Ação do botão da linha (a etapa decide; não há "Abrir análise"). */
export function acaoDaLinha(l: LinhaFila, agora: Date): AcaoLinha {
  if (!l.e.analysisId) return { tipo: 'nenhuma' };
  const f = l.fluxo;
  switch (l.etapa) {
    case 1:
      return { tipo: 'dados', rotulo: 'Dados' };
    case 2:
      return { tipo: 'n1', rotulo: 'Triagem de mesa →' };
    case 3: {
      const t = liberaEm(f);
      if (t == null) return { tipo: 'agendar', rotulo: 'Agendar reunião →' };
      if (agora.getTime() < t) return { tipo: 'aguardar', rotulo: `Libera ${textoLiberacao(f)}`, liberaEm: t };
      return { tipo: 'iniciar-n2', rotulo: 'Iniciar N2 →' };
    }
    case 4:
      return { tipo: 'n2', rotulo: 'Concluir N2 →' };
    case 5:
      return { tipo: 'revisao', rotulo: f.data.revisao?.passo ? 'Continuar revisão →' : 'Iniciar revisão →' };
    case 6:
      return { tipo: 'validacao', rotulo: f.data.validacao?.passo ? 'Continuar validação →' : 'Iniciar validação →' };
    case 7:
      return { tipo: 'confirmacao', rotulo: 'Confirmar →' };
    case 8:
      // Resultado publicado: rascunho da devolutiva para revisar, editar e aprovar.
      return { tipo: 'devolutiva', rotulo: 'Devolutiva →' };
    default:
      return { tipo: 'nenhuma' };
  }
}

/* ------------------------------------------------------------ Filtros */

export const FILTROS_PADRAO: Filtros = { etapa: 0, busca: '', atalhos: [], setor: '', responsavel: '', ordem: 'atencao', porPagina: 10, pagina: 1 };

const normalizar = (s: string) => s.normalize('NFD').replace(/[̀-ͯ]/g, '').toLocaleLowerCase('pt-BR');

export function entradaFluxo(l: LinhaFila): string | null {
  const log = l.fluxo.stageLog as Record<string, string> | undefined;
  const raw = entradaNaEtapa(l.etapa, log, l.e.desde ?? l.fluxo.updatedAt ?? null);
  return typeof raw === 'string' ? raw : null;
}

export function prazoDaLinha(l: LinhaFila, agora: Date, prazos: ConfigPrazos = PRAZOS_PADRAO): Prazo | null {
  const entrada = entradaFluxo(l);
  // 5.2 · Com a reunião marcada, a N1 vence até 2 dias antes dela.
  // 5.6 · Prazo com que a análise entrou (ou o anterior) e +5 dias úteis na N2 quando há N2b.
  const cfg = prazosDoFluxo(l.fluxo.data.prazos, prazos);
  return entrada ? (prazoN1ComReuniao(statusPrazo({ etapa: l.etapa, entrada, n2b: l.fluxo.data.n2b?.necessaria === true }, agora, cfg), l.fluxo.data.reuniao, agora) as Prazo) : null;
}

export function filtrar(
  todas: LinhaFila[],
  f: Filtros,
  opcoes: { usuarioId?: string; prazos?: ConfigPrazos; hoje?: Date } = {},
): LinhaFila[] {
  const busca = normalizar(f.busca.trim());
  const r = todas.filter(
    (l) =>
      (!f.etapa || l.etapa === f.etapa) &&
      (!busca || normalizar(`${l.e.n} ${l.e.s}`).includes(busca)) &&
      (!f.setor || l.e.s === f.setor) &&
      (!f.responsavel || (f.responsavel === '__sem' ? l.fluxo.analysts.length === 0 : l.fluxo.analysts.includes(f.responsavel))) &&
      (!f.atalhos.includes('atencao') || l.atencao) &&
      (!f.atalhos.includes('semAnalista') || l.semAnalista) &&
      (!f.atalhos.includes('minhaFila') || (!!opcoes.usuarioId && opcoes.usuarioId !== 'pendente' && l.fluxo.analysts.includes(opcoes.usuarioId))),
  );
  if (f.ordem === 'prazo' || f.atalhos.includes('minhaFila')) {
    const porId = new Map(r.map((l) => [l.id, l]));
    const ordenados = ordenarFila(
      r.map((l) => ({
        id: l.id,
        etapa: l.etapa,
        entrada: entradaFluxo(l),
        config: prazosDoFluxo(l.fluxo.data.prazos, opcoes.prazos ?? PRAZOS_PADRAO),
        n2b: l.fluxo.data.n2b?.necessaria === true,
        trilhaProvavel: l.fluxo.data.n2?.rota ?? null,
        prioridade: null,
      })),
      opcoes.hoje ?? new Date(),
      opcoes.prazos ?? PRAZOS_PADRAO,
    );
    return ordenados.map((x) => porId.get(x.id)!).filter(Boolean);
  }
  const pesoVertical = (l: LinhaFila) => { const v = l.fluxo.data.n1?.inputs?.indicios?.primaryVertical; return v === 'V2' || v === 'V6' ? 0 : v ? 1 : 2; };
  const horas = (l: LinhaFila) => l.horas ?? -1;
  const nome = (a: LinhaFila, b: LinhaFila) => a.e.n.localeCompare(b.e.n, 'pt-BR');
  const ordens: Record<Exclude<Filtros['ordem'], 'prazo'>, (a: LinhaFila, b: LinhaFila) => number> = {
    atencao: (a, b) => Number(b.atencao) - Number(a.atencao) || horas(b) - horas(a) || nome(a, b),
    tempo: (a, b) => horas(b) - horas(a) || nome(a, b),
    etapa: (a, b) => a.etapa - b.etapa || nome(a, b),
    nome,
    // Indício de vertical da N1 completa: V2 e V6 primeiro (a fila só se ordena; não entra na nota).
    vertical: (a, b) => pesoVertical(a) - pesoVertical(b) || Number(b.atencao) - Number(a.atencao) || horas(b) - horas(a) || nome(a, b),
  };
  return r.sort(ordens[f.ordem]);
}

export function paginar<T>(itens: T[], porPagina: number, pagina: number): { itens: T[]; pagina: number; paginas: number; inicio: number } {
  const paginas = Math.max(1, Math.ceil(itens.length / porPagina));
  const p = Math.min(Math.max(1, pagina), paginas);
  const inicio = (p - 1) * porPagina;
  return { itens: itens.slice(inicio, inicio + porPagina), pagina: p, paginas, inicio };
}

/* ------------------------------------------------------- Indicadores */

export interface Resumo {
  total: number;
  porEtapa: Record<EtapaId, number>;
  atencao: LinhaFila[];
  semAnalista: LinhaFila[];
  notas: number[];
  media: number | null;
  faixas: { alta: number; media: number; baixa: number };
}

export function resumir(todas: LinhaFila[]): Resumo {
  const porEtapa = Object.fromEntries(ETAPAS.map((s) => [s.id, 0])) as Record<EtapaId, number>;
  for (const l of todas) porEtapa[l.etapa]++;
  const notas = todas
    .filter((l) => l.etapa === 8)
    .map((l) => l.e.nota)
    .filter((n): n is number => typeof n === 'number' && Number.isFinite(n));
  return {
    total: todas.length,
    porEtapa,
    atencao: todas.filter((l) => l.atencao).sort((a, b) => (b.horas ?? 0) - (a.horas ?? 0)),
    semAnalista: todas.filter((l) => l.semAnalista),
    notas,
    media: notas.length ? notas.reduce((s, n) => s + n, 0) / notas.length : null,
    faixas: { alta: notas.filter((n) => n >= 70).length, media: notas.filter((n) => n >= 50 && n < 70).length, baixa: notas.filter((n) => n < 50).length },
  };
}

/* ---------------------------------------------------------------- N2 */

export function n2Padrao(): N2Registro {
  return { passo: 0, convidados: [], time: 'DISEC', inicio: '', termino: '', coleta: {}, notas: {}, justificativa: '', enquadramento: '' };
}

export const criteriosDe = (m: MetodoDisec, p: Pilar): CriterioDisec[] => m.criteria.filter((c) => c.pillar === p);
const valorDe = (notas: readonly NotaCriterio[], id: string) => notas.find((s) => s.id === id)?.value ?? null;

/** Nota 0–100 do pilar (Meta 4): só os critérios preenchidos entram; null quando nenhum foi preenchido. */
export function notaPilar(m: MetodoDisec, notas: readonly NotaCriterio[], p: Pilar, ids: string[] | null = null): number | null {
  return pillarNotes(notas, m, ids)[p];
}

export const perguntasRespondidas = (m: MetodoDisec, notas: readonly NotaCriterio[], ids?: readonly string[]) =>
  m.criteria.filter((c) => (!ids || ids.includes(c.id)) && valorDe(notas, c.id) != null).length;
/** Resposta válida na Meta 4: nota, quem preencheu e evidência quando a nota passa do limite (3). */
export const respostaCompleta = (m: MetodoDisec, s: NotaCriterio | undefined) =>
  !!s && s.value != null && !!s.filledBy && (s.value <= m.evidenceAboveScore || !!s.evidence.trim());

export interface ComposicaoItem {
  titulo: string;
  sub: string;
  valor: number | null;
  peso: number;
  cor: string;
}
/** Os três pilares DISEC (0–100) com o peso de cada um na nota final. */
export function composicao(m: MetodoDisec | null, notas: readonly NotaCriterio[]): ComposicaoItem[] {
  const n = m ? pillarNotes(notas, m) : { maturity: null, alignment: null, readiness: null };
  const w = m?.weights ?? { maturity: 40, alignment: 40, readiness: 20 };
  return [
    { titulo: 'Maturidade', sub: 'A1 a A5', valor: n.maturity, peso: w.maturity, cor: '#5b3cc4' },
    { titulo: 'Alinhamento', sub: 'B1 a B5', valor: n.alignment, peso: w.alignment, cor: '#0f766e' },
    { titulo: 'Prontidão', sub: 'C1 a C3 · só ordena', valor: n.readiness, peso: w.readiness, cor: '#b7791f' },
  ];
}
/** Nota final = Σ(pilar × peso) / 100, só quando os três pilares têm nota. */
export function notaFinal(itens: readonly ComposicaoItem[]): number | null {
  if (itens.some((i) => i.valor == null)) return null;
  return itens.reduce((s, i) => s + ((i.valor ?? 0) * i.peso) / 100, 0);
}
/** Trilha pelo quadrante (corte em Maturidade e Alinhamento); null sem os dois pilares. */
export function trilhaDe(m: MetodoDisec | null, maturidade: number | null, alinhamento: number | null): string | null {
  if (maturidade == null || alinhamento == null) return null;
  return classify(maturidade, alinhamento, m?.thresholds);
}

export type TipoAlerta = 'ok' | 'bad' | 'warn' | 'info';
/** Pontos de atenção gerados a partir dos registros. */
export function pontosDeAtencao(o: {
  nota: number | null;
  comp: readonly ComposicaoItem[];
  n2: N2Registro | null;
  nomes: (id: string) => string;
  agendada: string | null;
  fracas: number;
  ajustesRevisao?: number;
  revisaoOk?: number;
  camposVazios?: number;
  /** Janela da N2: só margem, maior perda, divergência, não apresentados e atraso. */
  modoN2?: boolean;
}): Array<[TipoAlerta, string]> {
  const ins: Array<[TipoAlerta, string]> = [];
  const mat = o.comp.find((c) => c.titulo === 'Maturidade')?.valor ?? null;
  const ali = o.comp.find((c) => c.titulo === 'Alinhamento')?.valor ?? null;
  if (mat != null && ali != null) {
    const t = classify(mat, ali, { maturity: CORTE, alignment: CORTE });
    ins.push([t === 'Converter' ? 'ok' : t === 'Nutrir' ? 'bad' : 'warn', `Trilha ${t}: Maturidade ${fm1(mat)} e Alinhamento ${fm1(ali)} (corte ${CORTE} em cada).${o.nota != null ? ` Nota final ${fm1(o.nota)}.` : ''}`]);
    if (ali < CORTE) ins.push(['info', `Faltam ${fm1(CORTE - ali)} pontos de Alinhamento para o corte.`]);
    if (mat < CORTE) ins.push(['info', `Faltam ${fm1(CORTE - mat)} pontos de Maturidade para o corte.`]);
  }
  const perdas = o.comp.filter((c) => c.valor != null).map((c) => [c.titulo, ((100 - (c.valor ?? 0)) * c.peso) / 100, c.peso] as const).sort((a, b) => b[1] - a[1]);
  if (perdas.length) ins.push(['info', `Maior perda de pontos: ${perdas[0][0]} (${fm1(perdas[0][1])} de ${perdas[0][2]} pts possíveis).`]);
  if (o.n2) {
    const vals = o.n2.convidados.map((c) => notaParticipante(o.n2, c)).filter((v): v is number => v != null);
    if (vals.length > 1) {
      const am = Math.max(...vals) - Math.min(...vals);
      ins.push(am >= 3 ? ['warn', `Notas dos participantes divergentes (de ${fm1(Math.min(...vals))} a ${fm1(Math.max(...vals))}). Vale alinhar antes de concluir.`] : ['ok', `Notas dos participantes consistentes (amplitude de ${fm1(am)}).`]);
    }
    const nao = COLETA.filter(([k]) => o.n2?.coleta[k]?.st === 'no').map((x) => x[1]);
    const par = COLETA.filter(([k]) => o.n2?.coleta[k]?.st === 'pa').map((x) => x[1]);
    if (nao.length) ins.push([o.modoN2 ? 'warn' : 'bad', `Não apresentado na coleta: ${nao.join(', ')}.`]);
    if (par.length && !o.modoN2) ins.push(['warn', `Apresentado parcialmente: ${par.join(', ')}.`]);
    if (o.fracas && !o.modoN2) ins.push(['warn', `${o.fracas} pergunta${o.fracas === 1 ? '' : 's'} com nota 2 ou menos.`]);
    const atraso = duracaoMin(o.agendada, o.n2.inicio);
    if (atraso != null && atraso > 0) ins.push(['info', `Reunião começou ${atraso} min depois do horário agendado.`]);
  }
  if (o.ajustesRevisao) ins.push(['warn', `${o.ajustesRevisao} bloco${o.ajustesRevisao === 1 ? '' : 's'} da revisão com ajuste. Confira o comentário do revisor em cada bloco.`]);
  else if (o.revisaoOk === 7) ins.push(['ok', 'Revisão concluída: os 7 blocos conferidos, sem ajustes pendentes.']);
  if (o.camposVazios) ins.push(['warn', `Dados com ${o.camposVazios} campo(s) obrigatório(s) vazio(s).`]);
  if (!ins.length) ins.push(['info', 'Preencha as notas e calcule para ver os pontos de atenção.']);
  return ins;
}

/* --------------------------------------------------- Linha do tempo */

const FASE_POR_ETAPA: Record<number, string> = {
  1: 'DADOS',
  2: 'N1',
  3: 'AGENDA',
  4: 'N2',
  5: 'REVISAO',
  6: 'VALIDACAO',
  7: 'CONFIRMACAO',
};

export interface LinhaTempo {
  i: number;
  titulo: string;
  sub: string;
  feito: boolean;
  ativo: boolean;
  quando: string;
  protocolo?: string | null;
}
export function linhaDoTempo(f: RegistroFluxo): LinhaTempo[] {
  const ini = f.data.n2?.inicio;
  const fim = f.data.n2?.termino;
  const rows: Array<[number, string, string]> = [
    [1, 'Dados', 'Cadastro e documentos conferidos'],
    [2, 'N1', 'Triagem de mesa concluída · nota preliminar'],
    [3, 'Agenda', 'Reunião agendada e liberada'],
    [4, 'N2 · DISEC', 'Avaliação DISEC concluída' + (ini ? ` · reunião ${ini}${fim ? ` → ${fim}` : ''}` : '')],
    [5, 'Revisão', 'Revisão completa da N1 e da N2'],
    [6, 'Validação', 'Validação por outro analista'],
    [7, 'Confirmação', 'Decisão do admin ou superadmin'],
  ];
  return rows.map(([i, titulo, sub]) => {
    const em = f.stageLog[String(i)];
    const antes = f.stageLog[String(i - 1)];
    const levou = em && antes ? ` · levou ${formatarDuracao(Math.round((Date.parse(em) - Date.parse(antes)) / 60000))}` : '';
    const pulada = !em && i < (f.data.entradaImportada ?? 1) && i < f.stage;
    const feito = !!em || (f.stage > i && !pulada);
    const ativo = f.stage === i;
    const protocolo = f.protocols?.[FASE_POR_ETAPA[i]]?.protocol ?? null;
    return { i, titulo, sub: pulada ? 'Sem conclusão registrada na importação' : sub + levou, feito, ativo, quando: em ? carimbo(em) : ativo ? 'em andamento' : feito ? 'sem registro' : '—', protocolo };
  });
}

/** Minutos gastos em cada etapa concluída (1–5). */
export function tempoPorEtapa(f: RegistroFluxo): Array<number | null> {
  return [1, 2, 3, 4, 5].map((i) => {
    const a = f.stageLog[String(i - 1)];
    const b = f.stageLog[String(i)];
    return a && b ? Math.max(1, Math.round((Date.parse(b) - Date.parse(a)) / 60000)) : null;
  });
}
export function tempoTotal(f: RegistroFluxo): string {
  const v = Object.values(f.stageLog).map((x) => Date.parse(String(x))).filter(Number.isFinite);
  return v.length > 1 ? 'total ' + formatarDuracao(Math.round((Math.max(...v) - Math.min(...v)) / 60000)) : '—';
}

export { mediaParticipantes, notaParticipante, totalParticipantes, pontosItemColeta, totalColeta };

/* ------------------------------------------------------------ Agenda */

const feriadosCache = new Map<number, Record<string, string>>();
/** Feriados nacionais, do Ceará e de Fortaleza (Páscoa pelo algoritmo de Meeus). */
export function feriados(y: number): Record<string, string> {
  const c = feriadosCache.get(y);
  if (c) return c;
  const a = y % 19, b = Math.floor(y / 100), cc = y % 100, d = Math.floor(b / 4), e = b % 4, f = Math.floor((b + 8) / 25), g = Math.floor((b - f + 1) / 3);
  const h = (19 * a + b - d - g + 15) % 30, i = Math.floor(cc / 4), k = cc % 4, l = (32 + 2 * e + 2 * i - h - k) % 7, mm = Math.floor((a + 11 * h + 22 * l) / 451);
  const mo = Math.floor((h + l - 7 * mm + 114) / 31), da = ((h + l - 7 * mm + 114) % 31) + 1, P = new Date(y, mo - 1, da);
  const mv = (n: number, t: string): [number, number, string] => {
    const x = new Date(P);
    x.setDate(x.getDate() + n);
    return [x.getMonth() + 1, x.getDate(), t];
  };
  const L: Array<[number, number, string]> = [
    [1, 1, 'Ano Novo'], mv(-48, 'Carnaval'), mv(-47, 'Carnaval'), [3, 19, 'São José'], [3, 25, 'Data Magna'], mv(-2, 'Sexta Santa'),
    [4, 21, 'Tiradentes'], [5, 1, 'Trabalho'], mv(60, 'Corpus Chr.'), [9, 7, 'Independ.'], [10, 12, 'Aparecida'], [11, 2, 'Finados'],
    [11, 15, 'Proclamação'], [11, 20, 'Consc. Negra'], [12, 25, 'Natal'],
  ];
  const o: Record<string, string> = {};
  for (const [m, dd, t] of L) o[`${m}-${dd}`] = t;
  feriadosCache.set(y, o);
  return o;
}
export const feriado = (t: Date) => feriados(t.getFullYear())[`${t.getMonth() + 1}-${t.getDate()}`] || '';
export const plural = (n: number) => (n === 0 ? 'livre' : n === 1 ? '1 reunião' : `${n} reuniões`);
export const nomeAnalista = (pessoas: readonly Analista[], id: string) => pessoas.find((p) => p.id === id)?.nome ?? id;
export const ehAdmin = (pessoas: readonly Analista[], id: string) => pessoas.find((p) => p.id === id)?.papel === 'ADMIN';
export const papelRotulo = (p: Analista) => (p.papel === 'ADMIN' ? 'Superadmin' : 'Analista');
export { CORTE };
