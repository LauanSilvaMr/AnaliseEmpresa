import { isDeepStrictEqual } from "node:util";
import { insist } from "./domain.mjs";
import { FORM_VERSOES_PONTUADAS } from "../shared/diagnostico-plano.mjs";
import { FORM_VERSAO_DISEC, PERGUNTAS_DISEC, validarRespostasDisec } from "../shared/formulario-2026-12-1.mjs";

export const childUuid = /^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/;
export const childVersion = /^[a-zA-Z0-9][a-zA-Z0-9._-]{0,39}$/;
const uuid = (value) => typeof value === "string" && childUuid.test(value);
const version = (value) => typeof value === "string" && childVersion.test(value);

/** Versões pontuadas aceitas: as 16 perguntas pontuadas são as mesmas; 2026.11.2 acrescenta a 17ª
 * (índice 16, tipo "vt"), a vertical DISEC declarada, que não pontua (integrations/adtis-child/catalogo-*.json). */
export const childScoredFormVersions = FORM_VERSOES_PONTUADAS;
export const childScoredFormVersion = childScoredFormVersions[0];
/** Filtro da analítica que casa qualquer versão pontuada (db/102_child_form_2026_11_2.sql). */
export const childScoredVersionFilter = "scored";
const scoredVersion = (value) => childScoredFormVersions.includes(value);
const verticalQuestion = 16;
const verticalVersion = "2026.11.2";
export const childVerticalOptions = Object.freeze(["V1", "V2", "V3", "V4", "V5", "V6", "ADJ", "OUT"]);
const hasVertical = (id) => id === verticalVersion;
/** 2026.12.1: bloco DISEC de perguntas fechadas, gravado em etapas[1].disec. */
const hasDisec = (id) => id === FORM_VERSAO_DISEC;
const dimensions = [
  "Estratégia e gestão", "Solução e tecnologia", "Processos e operação",
  "Público e relacionamento", "Finanças e captação de recursos",
];
const questionDimensions = [0, 0, 0, 1, 1, 1, 2, 2, 2, 1, 3, 3, 3, 4, 4, 4];
const multiple = new Set([1, 4, 7, 12, 14]);
const levels = [
  [0, "Inicial"], [35, "Em desenvolvimento"], [60, "Estruturada"], [80, "Avançada"],
];
const eventTypes = new Set([
  "visita_anonima", "consentimento", "consentimento_revogado", "entrada", "etapa_vista",
  "etapa_concluida", "voltar", "validacao_falhou", "saida", "retorno", "clique",
]);
const contactActions = new Set(["contato_email", "contato_whatsapp", "copiar_resumo", "pdf", "retomada"]);
const datePattern = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(?:\.\d{1,3})?Z$/;
const days = 30 * 86400_000;
const object = (value) => value !== null && typeof value === "object" && !Array.isArray(value);
const text = (value, limit) => typeof value === "string" && value.trim().length > 0 &&
  value.length <= limit && !/[\x00-\x1f\x7f]/.test(value);
const integer = (value, min, max) => Number.isInteger(value) && value >= min && value <= max;
const requireInput = (condition, message) => insist(condition, 422, "INVALID_CHILD_PAYLOAD", message);

function date(value, now, { recent = true } = {}) {
  requireInput(typeof value === "string" && datePattern.test(value), "Informe uma data UTC válida.");
  const ms = Date.parse(value);
  requireInput(Number.isFinite(ms) && new Date(ms).toISOString().slice(0, 19) === value.slice(0, 19) &&
    ms <= now + 30_000 && (!recent || ms >= now - days), "Data fora da janela aceita.");
  return new Date(ms).toISOString();
}

function consent(value, now) {
  requireInput(object(value) && version(value.versao), "A versão do termo é obrigatória.");
  return { versao: value.versao, em: date(value.em, now, { recent: false }) };
}

const questionStage = (index) => index < 5 ? 2 : index < 11 ? 3 : 4;

function catalog(body, id) {
  requireInput(version(id) && body.form_versao === id && Array.isArray(body.perguntas) &&
    body.perguntas.length > 0 && body.perguntas.length <= 150, "Catálogo ou versão do formulário inválidos.");
  const seen = new Set();
  const perguntas = body.perguntas.map((question) => {
    requireInput(object(question) && integer(question.indice, 0, 149) && !seen.has(question.indice) &&
      integer(question.etapa, 2, 4) && text(question.dimensao, 80) && text(question.texto, 350) &&
      (["sn", "ck"].includes(question.tipo) || (question.tipo === "vt" && hasVertical(id) && question.indice === verticalQuestion)),
    "Pergunta inválida ou repetida.");
    const { indice, etapa, dimensao, texto, tipo } = question;
    seen.add(indice);
    if (tipo !== "vt") return { indice, etapa, dimensao, texto, tipo };
    requireInput(etapa === 4 && question.pontua === false && Array.isArray(question.opcoes) &&
      question.opcoes.length === childVerticalOptions.length &&
      question.opcoes.every((o, i) => Array.isArray(o) && o[0] === childVerticalOptions[i] && text(o[1], 120)),
    "Pergunta de vertical inválida.");
    return { indice, etapa, dimensao, texto, tipo, pontua: false, opcoes: question.opcoes.map(([c, r]) => [c, r]) };
  }).sort((a, b) => a.indice - b.indice);
  if (scoredVersion(id)) {
    const scored = perguntas.filter((q) => q.tipo !== "vt");
    requireInput(scored.length === questionDimensions.length && scored.every((q, i) =>
      q.indice === i && q.etapa === questionStage(i) && q.dimensao === dimensions[questionDimensions[i]] &&
      q.tipo === (multiple.has(i) ? "ck" : "sn")) &&
      (!hasVertical(id) || perguntas.some((q) => q.tipo === "vt")), "Catálogo incompatível com a versão de pontuação.");
  }
  if (hasDisec(id)) {
    // O bloco DISEC do catálogo é o da regra versionada (mesmo id, critério, tipo e opções).
    requireInput(Array.isArray(body.disec) && body.disec.length === PERGUNTAS_DISEC.length && body.disec.every((q, i) =>
      object(q) && q.id === PERGUNTAS_DISEC[i].id && q.criterio === PERGUNTAS_DISEC[i].criterio && q.tipo === PERGUNTAS_DISEC[i].tipo &&
      isDeepStrictEqual(q.opcoes, PERGUNTAS_DISEC[i].opcoes.map((o) => [...o]))), "Bloco DISEC incompatível com a versão 2026.12.1.");
    return { form_versao: id, perguntas, disec: PERGUNTAS_DISEC.map((q) => ({ id: q.id, bloco: q.bloco, criterio: q.criterio, tipo: q.tipo, texto: q.texto, opcoes: q.opcoes.map((o) => [...o]) })) };
  }
  requireInput(body.disec === undefined, "Esta versão do formulário não tem o bloco DISEC.");
  return { form_versao: id, perguntas };
}

/**
 * As perguntas ativas do editor são as pontuadas do catálogo? Compara etapa, dimensão e tipo de cada uma
 * (mesma estrutura nas duas versões pontuadas), em vez de só contar 16.
 */
export function matchesScoredQuestions(questions) {
  return Array.isArray(questions) && questions.length === questionDimensions.length && questions.every((q, i) =>
    q?.stage === questionStage(i) && q?.dimension_index === questionDimensions[i] && q?.kind === (multiple.has(i) ? "ck" : "sn"));
}

function profile(value) {
  requireInput(object(value) && value.aceite_termo === true && value.declaracao_veracidade === true,
    "O aceite do termo e a declaração de veracidade são obrigatórios.");
  const result = { aceite_termo: true, declaracao_veracidade: true };
  for (const field of ["organizacao", "responsavel", "tipo", "setor"]) {
    requireInput(text(value[field], 180), "Preencha os campos obrigatórios da organização.");
    result[field] = value[field].trim();
  }
  for (const field of ["porte", "tempo", "telefone", "email"]) {
    if (value[field] == null || value[field] === "") continue;
    requireInput(text(value[field], field === "email" ? 254 : 80), "Campo de identificação inválido.");
    result[field] = value[field].trim();
  }
  if (result.email) {
    requireInput(/^[^\s@]+@[^\s@]+\.[^\s@]+$/u.test(result.email), "E-mail inválido.");
    result.email = result.email.toLowerCase();
  }
  if (result.telefone) {
    requireInput(/^[0-9+() .-]+$/.test(result.telefone), "Telefone inválido.");
    result.telefone = result.telefone.replace(/\D/g, "");
    requireInput(result.telefone.length >= 8 && result.telefone.length <= 15, "Telefone inválido.");
  }
  return result;
}

function normalizeAnswers(value, stage, version) {
  requireInput(Array.isArray(value) && value.length <= 6, "Lista de respostas inválida.");
  const answers = new Map();
  let vertical = null;
  for (const answer of value) {
    // 2026.11.2: a vertical declarada (índice 16, etapa 4) é opcional, de escolha única e não pontua.
    if (hasVertical(version) && stage === 4 && object(answer) && answer.indice === verticalQuestion) {
      requireInput(vertical === null && Array.isArray(answer.valores) && answer.valores.length === 1 &&
        childVerticalOptions.includes(answer.valores[0]), "Resposta incompatível com a pergunta.");
      vertical = { indice: verticalQuestion, valores: [answer.valores[0]] };
      continue;
    }
    requireInput(object(answer) && integer(answer.indice, 0, 15) && questionStage(answer.indice) === stage &&
      !answers.has(answer.indice) && Array.isArray(answer.valores), "Pergunta incompatível com a etapa.");
    const checkboxes = multiple.has(answer.indice);
    const choices = checkboxes ? ["0", "1", "2", "3"] : ["0", "1"];
    requireInput(answer.valores.every((choice) => choices.includes(choice)) &&
      new Set(answer.valores).size === answer.valores.length && (checkboxes || answer.valores.length === 1),
    "Resposta incompatível com a pergunta.");
    answers.set(answer.indice, [...answer.valores].sort());
  }
  const result = [];
  for (let i = 0; i < questionDimensions.length; i++) {
    if (questionStage(i) !== stage) continue;
    requireInput(multiple.has(i) || answers.has(i), "Responda a todas as perguntas obrigatórias.");
    result.push({ indice: i, valores: answers.get(i) ?? [] });
  }
  if (vertical) result.push(vertical);
  return result;
}

function score(answers) {
  const points = dimensions.map(() => 0), possible = [...points];
  const practices = [...points], practiceTotals = [...points];
  for (const { indice, valores } of answers) {
    if (indice >= questionDimensions.length) continue; // pergunta declaratória (vertical): não pontua
    const dimension = questionDimensions[indice], checkboxes = multiple.has(indice);
    const completed = checkboxes ? valores.length : Number(valores[0] === "1");
    points[dimension] += checkboxes ? completed : 4 * completed;
    possible[dimension] += 4;
    practices[dimension] += completed;
    practiceTotals[dimension] += checkboxes ? 4 : 1;
  }
  const total = points.reduce((sum, value) => sum + value, 0);
  const raw = total / (4 * questionDimensions.length) * 100;
  const level = levels.findLastIndex(([minimum]) => raw >= minimum);
  const next = levels[level + 1];
  const percentages = points.map((value, i) => value / possible[i] * 100);
  return {
    percentual: Math.round(raw), nivel: levels[level][1], proximo_nivel: next?.[1] ?? null,
    pontos_ate_proximo_nivel: next ? Math.max(1, Math.ceil(next[0] - raw)) : 0,
    dimensoes: dimensions.map((nome, i) => ({
      nome, percentual: Math.round(percentages[i]),
      praticas_implantadas: practices[i], praticas_total: practiceTotals[i],
    })),
    pontos_fortes: dimensions.filter((_, i) => percentages[i] >= 70),
    pontos_atencao: dimensions.filter((_, i) => percentages[i] < 50),
  };
}

function diagnostic(body, id, now) {
  const stage = body.etapa_concluida;
  const formVersion = body.form_versao;
  requireInput(body.id_pessoa === id && scoredVersion(formVersion) &&
    integer(stage, 1, 5) && integer(body.versao, 1, 2_147_483_647) &&
    object(body.etapas) && Object.keys(body.etapas).length === stage, "Diagnóstico incompleto ou versão inválida.");
  const permission = consent(body.consentimento, now);
  const updated = date(body.atualizado_em, now);
  const stages = {};
  let organization;
  let previous = permission.em;
  for (let n = 1; n <= stage; n++) {
    const entry = body.etapas[n];
    requireInput(object(entry), "Conclua todas as etapas anteriores.");
    const completed = date(entry.concluida_em, now, { recent: false });
    requireInput(completed >= previous && completed <= updated, "Datas das etapas fora de sequência.");
    previous = completed;
    const data = n === 1 ? (organization = profile(entry.dados)) : n < 5 ? normalizeAnswers(entry.dados, n, formVersion) : undefined;
    stages[n] = data === undefined ? { concluida_em: completed } : { concluida_em: completed, dados: data };
    if (n === 1 && hasDisec(formVersion)) {
      const disec = validarRespostasDisec(entry.disec);
      requireInput(disec.ok, disec.erro);
      stages[1].disec = disec.respostas;
    } else if (n === 1) requireInput(entry.disec === undefined, "Esta versão do formulário não tem o bloco DISEC.");
  }
  let verifiedAt = null;
  if (organization.email) {
    verifiedAt = date(body.email_verificado_em, now, { recent: false });
    const updatedProof = body.etapas[1].email_atualizado_em;
    if (updatedProof != null) {
      const proof = date(updatedProof, now, { recent: false });
      requireInput(proof === verifiedAt && proof > stages[1].concluida_em && proof <= updated,
        "Data de alteração do e-mail inválida.");
      stages[1].email_atualizado_em = proof;
    } else {
      requireInput(verifiedAt <= stages[1].concluida_em, "A verificação do e-mail deve preceder o diagnóstico.");
    }
  }
  const identification = {
    nome: organization.responsavel, organizacao: organization.organizacao,
    email: organization.email ?? null, telefone: organization.telefone ?? null,
  };
  const result = stage === 5 ? score([2, 3, 4].flatMap((n) => stages[n].dados)) : null;
  requireInput(body.resultado == null || isDeepStrictEqual(body.resultado, result),
    "O resultado deve corresponder às respostas registradas.");
  requireInput(stage < 5 || body.etapas[5].dados == null || isDeepStrictEqual(body.etapas[5].dados, result),
    "A quinta etapa deve corresponder ao resultado calculado.");
  return {
    id_pessoa: id, identificacao: identification, etapa_concluida: stage, versao: body.versao,
    form_versao: formVersion, consentimento: permission, email_verificado_em: verifiedAt,
    etapas: stages, resultado: result, atualizado_em: updated,
  };
}

function membership(item, now) {
  requireInput(uuid(item.visitante_id) && uuid(item.sessao_id) &&
    (item.pessoa_id == null || uuid(item.pessoa_id)), "Identificadores de telemetria inválidos.");
  return {
    visitante_id: item.visitante_id, sessao_id: item.sessao_id, pessoa_id: item.pessoa_id ?? null,
    consentimento: consent(item.consentimento, now),
  };
}

function times(value, min, max) {
  requireInput(object(value) && Object.keys(value).length <= max - min + 1, "Tempos de sessão inválidos.");
  for (const [key, seconds] of Object.entries(value)) {
    requireInput(String(Number(key)) === key && integer(Number(key), min, max) &&
      integer(seconds, 0, 604_800), "Tempos de sessão inválidos.");
  }
  return value;
}

function session(item, now) {
  const identity = membership(item, now);
  const start = date(item.inicio, now, { recent: false });
  const last = date(item.ultimo_sinal, now);
  const stage = item.etapa_atual;
  requireInput(start <= last && identity.consentimento.em <= start &&
    integer(item.ativo_seg, 0, 604_800) && integer(item.revisao, 1, 2_147_483_647) &&
    (stage == null || integer(stage, 1, 5)), "Resumo de sessão inválido.");
  return {
    ...identity, inicio: start, ultimo_sinal: last, etapa_atual: stage ?? null,
    revisao: item.revisao, ativo_seg: item.ativo_seg, tempos_etapa: times(item.tempos_etapa, 1, 5),
    tempos_pergunta: times(item.tempos_pergunta, 0, 15),
  };
}

function signal(item, now, kind) {
  requireInput(uuid(item.item_id) && Number.isFinite(item.ts) && integer(item.etapa, 1, 5) &&
    item.ts * 1000 >= now - days && item.ts * 1000 <= now + 30_000, "Sinal de telemetria inválido.");
  const reportedAt = new Date(item.ts * 1000).toISOString();
  const base = { item_id: item.item_id, em: reportedAt, etapa: item.etapa };
  if (kind === "eventos" && item.tipo === "visita_anonima") {
    requireInput(item.sessao_id == null && item.visitante_id == null && item.pessoa_id == null &&
      item.consentimento == null, "Visitas anônimas devem chegar sem identificadores.");
    return { ...base, tipo: item.tipo };
  }
  const identity = membership(item, now);
  requireInput(identity.consentimento.em <= reportedAt, "Sinal anterior ao consentimento informado.");
  if (kind === "presenca") {
    requireInput(item.ativo === 0 || item.ativo === 1, "Estado de presença inválido.");
    return { ...base, ...identity, ativo: item.ativo };
  }
  requireInput(eventTypes.has(item.tipo), "Tipo de evento inválido.");
  const event = { ...base, ...identity, tipo: item.tipo };
  if (item.tipo === "clique" && contactActions.has(item.valor)) event.valor = item.valor;
  if (item.tipo === "entrada") {
    const metadata = item.valor;
    if (object(metadata) && ["computador", "celular"].includes(metadata.dispositivo)) {
      event.dispositivo = metadata.dispositivo;
    }
    for (const field of ["origem", "campanha"]) {
      if (object(metadata) && typeof metadata[field] === "string" && /^[a-zA-Z0-9_.-]{1,60}$/.test(metadata[field]))
        event[field] = metadata[field];
    }
  }
  return event;
}

export function childPayload(kind, id, body, now) {
  requireInput(object(body), "Envie um objeto JSON.");
  if (kind === "exportacao") {
    requireInput(uuid(body.id_pessoa) && Array.isArray(body.visitantes) && body.visitantes.length <= 200 &&
      body.visitantes.every(uuid) && new Set(body.visitantes).size === body.visitantes.length &&
      typeof body.depois === "string" && body.depois.length <= 100 && /^[a-zA-Z0-9:._-]*$/.test(body.depois),
      "Identificação de exportação inválida.");
    return { id_pessoa: body.id_pessoa, visitantes: body.visitantes, depois: body.depois };
  }
  if (kind === "formulario") return catalog(body, id);
  if (kind === "diagnostico") return diagnostic(body, id, now);
  if (kind === "exclusao") {
    requireInput(body.id_pessoa === id, "Identificador incompatível com a rota.");
    const visitors = body.visitantes ?? [];
    requireInput(Array.isArray(visitors) && visitors.length <= 200 &&
      visitors.every(uuid) && new Set(visitors).size === visitors.length, "Visitantes de exclusão inválidos.");
    return { id_pessoa: id, em: date(body.em, now, { recent: false }), visitantes: visitors };
  }
  requireInput(body.origem === "filho" && Array.isArray(body.itens) &&
    body.itens.length > 0 && body.itens.length <= 500, "Lote de telemetria inválido.");
  return { itens: body.itens.map((item) => {
    requireInput(object(item), "Item de telemetria inválido.");
    return kind === "sessoes" ? session(item, now) : signal(item, now, kind);
  }) };
}
