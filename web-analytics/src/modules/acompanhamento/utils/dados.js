/**
 * Regras puras do Acompanhamento de Empresas. Tudo vem das APIs reais, sem inventar valores:
 *  - GET /api/startups: empresa, protocolos de etapa (stageEntries) e resultado DISEC publicado;
 *  - GET /api/workflow/startups/{id}/plans: planos com metas, tarefas, reuniões e interações;
 *  - GET /api/workflow/startups/{id}/documents: solicitações documentais;
 *  - GET /api/workflow/startups/{id}/timeline: transições registradas.
 * Quando a sessão não pode ler uma fonte, o valor fica null ("sem acesso"), nunca zero.
 */

export const TRILHAS = ['Converter', 'Desenvolver', 'Conectar', 'Nutrir'];
export const COR_TRILHA = { Converter: '#2F9B83', Desenvolver: '#0B73A8', Conectar: '#7C3AED', Nutrir: '#D97706' };

export const TAREFA = { OPEN: 'Pendente', DOING: 'Em andamento', WAITING_EVIDENCE: 'Aguardando evidência', REVIEW: 'Em validação', DONE: 'Concluída', CANCELLED: 'Cancelada' };
export const DOCUMENTO = { REQUESTED: 'Solicitado', SENT: 'Recebido', REVIEWING: 'Em análise', APPROVED: 'Validado', REJECTED: 'Recusado', CORRECTION: 'Correção solicitada', UNLINKED: 'Desvinculado' };
export const REUNIAO = { SCHEDULED: 'Agendada', COMPLETED: 'Realizada', CANCELLED: 'Cancelada' };
export const META = { ACTIVE: 'Em andamento', COMPLETED: 'Concluída', CANCELLED: 'Cancelada' };
export const EVENTO = { task: 'Tarefa', plan: 'Plano', document: 'Documento', revision: 'Reavaliação', goal: 'Meta' };

const FECHADA = new Set(['DONE', 'CANCELLED']);
const DOC_PENDENTE = new Set(['REQUESTED', 'SENT', 'REVIEWING', 'CORRECTION']);
const lista = (v) => (Array.isArray(v) ? v : []);
const num = (v) => (v === null || v === undefined || v === '' || !Number.isFinite(Number(v)) ? null : Number(v));

/** Empresa com protocolo de entrada no acompanhamento (emitido no Painel de Empresas). */
export const emAcompanhamento = (e) => lista(e.stageEntries).some((p) => p.stage === 'ACOMPANHAMENTO');
/** Resultado DISEC publicado, mas ainda sem protocolo de acompanhamento. */
export const prontaParaAcompanhar = (e) => !emAcompanhamento(e) && Boolean(e.currentPublishedAt || e.disecPublished?.publishedAt);

/** Nota, trilha e pilares do resultado DISEC publicado (null quando não há publicação). */
export function resultado(e) {
  const r = e.disecPublished?.result;
  if (!r) return null;
  const n = r.notes || {};
  return {
    nota: num(r.final),
    trilha: TRILHAS.includes(r.status) ? r.status : null,
    pilares: { maturidade: num(n.maturity), alinhamento: num(n.alignment), prontidao: num(n.readiness) },
    publicadoEm: e.disecPublished?.publishedAt || e.currentPublishedAt || null,
  };
}

/** Progresso de uma meta entre a linha de base e o alvo, de 0 a 1 (null sem dados suficientes). */
export function progressoMeta(g) {
  if (g.state === 'COMPLETED') return 1;
  const base = num(g.baseline) ?? 0, alvo = num(g.target), atual = num(g.current_value);
  if (alvo === null || atual === null || alvo === base) return null;
  return Math.max(0, Math.min(1, (atual - base) / (alvo - base)));
}

/**
 * Resumo do acompanhamento de uma empresa. `planos` e `documentos` são null quando a sessão não lê a fonte
 * (ou a consulta falhou), e os números derivados ficam null.
 */
export function resumir(planos, documentos, agora = Date.now()) {
  const ps = planos ? lista(planos) : null;
  const ativo = ps ? ps.find((p) => p.state === 'ACTIVE') ?? null : null;
  const tarefas = ps ? ps.flatMap((p) => lista(p.tasks)) : null;
  const metas = ativo ? lista(ativo.goals).filter((g) => g.state !== 'CANCELLED') : [];
  const reunioes = ps ? ps.flatMap((p) => lista(p.meetings)) : null;
  const abertas = tarefas ? tarefas.filter((t) => !FECHADA.has(t.state)) : null;
  const atrasadas = abertas ? abertas.filter((t) => t.overdue === true || (t.due_at && Date.parse(t.due_at) < agora)) : null;
  const progressos = metas.map(progressoMeta).filter((p) => p !== null);
  const proxima = reunioes
    ? reunioes.filter((m) => m.state === 'SCHEDULED' && Date.parse(m.starts_at) >= agora).sort((a, b) => Date.parse(a.starts_at) - Date.parse(b.starts_at))[0] ?? null
    : null;
  return {
    plano: ativo,
    planos: ps,
    metas,
    progresso: progressos.length ? progressos.reduce((s, p) => s + p, 0) / progressos.length : null,
    tarefas,
    abertas: abertas ? abertas.length : null,
    atrasadas: atrasadas ? atrasadas.length : null,
    concluidas: tarefas ? tarefas.filter((t) => t.state === 'DONE').length : null,
    reunioes,
    proximaReuniao: proxima,
    documentos: documentos ? lista(documentos) : null,
    docsPendentes: documentos ? lista(documentos).filter((d) => DOC_PENDENTE.has(d.state)).length : null,
  };
}

/** Situação do acompanhamento: o que pede atenção primeiro. */
export function situacao(r) {
  if (!r || r.planos === null) return { chave: 'sem-dados', rotulo: 'Sem acesso ao plano', cor: '#94A3B8' };
  if (!r.plano) return { chave: 'sem-plano', rotulo: 'Sem plano ativo', cor: '#D97706' };
  if (r.atrasadas > 0) return { chave: 'atraso', rotulo: r.atrasadas === 1 ? '1 tarefa atrasada' : `${r.atrasadas} tarefas atrasadas`, cor: '#E5484D' };
  return { chave: 'em-dia', rotulo: 'Em dia', cor: '#2F9B83' };
}

export const FILTROS = [
  { id: 'todas', rotulo: 'Todas' },
  { id: 'atraso', rotulo: 'Com atraso' },
  { id: 'sem-plano', rotulo: 'Sem plano ativo' },
  { id: 'em-dia', rotulo: 'Em dia' },
];

/** Indicadores do topo, só sobre as empresas em acompanhamento cujo plano a sessão pôde ler. */
export function indicadores(linhas, agora = Date.now()) {
  const soma = (f) => linhas.reduce((s, l) => (l.resumo && f(l.resumo) !== null ? s + f(l.resumo) : s), 0);
  // Sem empresas não há o que ler: mostra zero, não "sem acesso".
  const algum = (f) => linhas.length === 0 || linhas.some((l) => l.resumo && f(l.resumo) !== null);
  const em30 = agora + 30 * 86400000;
  const reunioes = linhas.reduce((s, l) => s + lista(l.resumo?.reunioes).filter((m) => m.state === 'SCHEDULED' && Date.parse(m.starts_at) >= agora && Date.parse(m.starts_at) <= em30).length, 0);
  return {
    empresas: linhas.length,
    abertas: algum((r) => r.abertas) ? soma((r) => r.abertas) : null,
    atrasadas: algum((r) => r.atrasadas) ? soma((r) => r.atrasadas) : null,
    docsPendentes: algum((r) => r.docsPendentes) ? soma((r) => r.docsPendentes) : null,
    reunioes: algum((r) => r.reunioes) ? reunioes : null,
  };
}

/** Busca por nome, setor, cidade ou responsável, sem acentos. */
export const semAcento = (s) => String(s || '').normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase();
export function filtrar(linhas, filtro, busca) {
  const q = semAcento(busca).trim();
  return linhas.filter((l) => (filtro === 'todas' || l.situacao.chave === filtro)
    && (!q || [l.e.name, l.e.sector, l.e.city, l.e.responsible, l.e.assignedName].some((v) => semAcento(v).includes(q))));
}

/** Ordem: o que precisa de atenção primeiro (atraso, sem plano), depois maior nota. */
const PESO = { atraso: 0, 'sem-plano': 1, 'em-dia': 2, 'sem-dados': 3 };
export function ordenar(linhas) {
  return [...linhas].sort((a, b) => (PESO[a.situacao.chave] - PESO[b.situacao.chave])
    || ((b.resultado?.nota ?? -1) - (a.resultado?.nota ?? -1))
    || String(a.e.name).localeCompare(String(b.e.name), 'pt-BR'));
}

/** Linha do tempo: transições do servidor + criação de planos, metas, tarefas e reuniões; mais recentes primeiro. */
export function linhaDoTempo(timeline, planos) {
  const ev = lista(timeline).map((t) => ({ id: 't' + t.id, em: t.created_at, titulo: EVENTO[t.kind] || t.kind, detalhe: t.reason || '', estado: TAREFA[t.next_state] || DOCUMENTO[t.next_state] || META[t.next_state] || t.next_state || '' }));
  for (const p of lista(planos)) {
    if (p.created_at) ev.push({ id: 'p' + p.id, em: p.created_at, titulo: 'Plano criado', detalhe: p.title, estado: '' });
    for (const m of lista(p.meetings)) if (m.state === 'COMPLETED') ev.push({ id: 'm' + m.id, em: m.starts_at, titulo: 'Reunião realizada', detalhe: m.title, estado: '' });
  }
  return ev.filter((x) => x.em).sort((a, b) => Date.parse(b.em) - Date.parse(a.em));
}
