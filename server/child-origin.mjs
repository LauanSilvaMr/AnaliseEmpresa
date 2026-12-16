// Diagnóstico de origem: cópia congelada, montada pelo servidor a partir do banco no momento do encaminhamento,
// de tudo o que a captação (Sistema Filho) sabia da empresa. Fica no cadastro (startup_legal_identity.profile.childOrigin)
// e aparece no Dash Geral. A elegibilidade é a única parte calculada no painel; ela entra identificada como tal.
import { insist } from "./domain.mjs";

const TEMPO_PARA_ESTAGIO = {
  "Ainda não iniciou": "Ideação",
  "Menos de 1 ano": "Validação",
  "1 a 3 anos": "Operação",
  "3 a 10 anos": "Tração",
  "Mais de 10 anos": "Escala",
};
const TRILHA = { CONVERTER: "Converter", DESENVOLVER: "Desenvolver", CONECTAR: "Conectar", NUTRIR: "Nutrir" };

/** Estágio da empresa a partir do tempo de atuação informado no formulário. */
export const stageFromTempo = (tempo) => TEMPO_PARA_ESTAGIO[String(tempo || "").trim()] || "Ideação";

export const trackLabel = (code) => TRILHA[code] || null;

const str = (v, max = 300) => (typeof v === "string" ? v.trim().slice(0, max) : v == null ? "" : String(v).slice(0, max));
const list = (v, max) => (Array.isArray(v) ? v.slice(0, max) : []);

/** Elegibilidade calculada no painel no momento do encaminhamento (formato do "pacote" exportado). */
export function cleanEligibility(input) {
  if (input == null) return null;
  insist(typeof input === "object" && !Array.isArray(input) && JSON.stringify(input).length <= 8000, 422,
    "INVALID_ELIGIBILITY", "Resumo de elegibilidade inválido.");
  return {
    regrasVersao: str(input.regras_versao, 40),
    situacao: str(input.elegibilidade, 120),
    excecao: input.excecao === true,
    filtros: list(input.filtros, 10).filter((f) => f && typeof f === "object").map((f) => ({
      filtro: str(f.filtro, 10), nome: str(f.nome, 80), situacao: str(f.situacao, 40), justificativa: str(f.justificativa, 400),
    })),
    pendencias: list(input.pendencias, 10).map((p) => str(p, 300)),
  };
}

/** Tempo, em segundos, entre a conclusão de cada etapa e a anterior (a primeira conta a partir do consentimento). */
function stageDurations(etapas, consentimento) {
  const out = [];
  let anterior = Date.parse(consentimento?.em || "");
  for (let s = 1; s <= 5; s++) {
    const t = Date.parse(etapas?.[s]?.concluida_em || "");
    if (!Number.isFinite(t)) continue;
    out.push({ etapa: s, concluidaEm: new Date(t).toISOString(), segundos: Number.isFinite(anterior) ? Math.max(0, Math.round((t - anterior) / 1000)) : null });
    anterior = t;
  }
  return out;
}

/** Respostas com o texto de cada pergunta do catálogo da versão respondida. */
function answers(detail) {
  const respostas = new Map();
  for (const s of [2, 3, 4]) for (const a of list(detail?.etapas?.[s]?.dados, 200)) respostas.set(Number(a?.indice), list(a?.valores, 20).map(String));
  return list(detail?.catalogo, 200).map((q) => ({
    indice: Number(q.indice), etapa: Number(q.etapa), dimensao: str(q.dimensao, 80), pergunta: str(q.texto, 400), tipo: str(q.tipo, 4),
    valores: respostas.get(Number(q.indice)) ?? [],
  }));
}

/** Respostas do bloco DISEC (formulário 2026.12.1): id e códigos das opções. */
function disecAnswers(lista) {
  return list(lista, 40).filter((r) => r && typeof r.id === "string" && /^[A-C][0-9](_[a-z]+)?$/.test(r.id))
    .map((r) => ({ id: r.id, valores: list(r.valores, 10).map((v) => str(v, 40)) }));
}

export function buildChildOrigin({ detail, opportunity, scored, verticals, eligibility, reason, actor, now }) {
  const s1 = { ...(detail?.etapas?.[1]?.dados || {}) };
  delete s1.aceite_termo; delete s1.declaracao_veracidade;
  const vertical = verticals.find((v) => v.code === scored?.suggested_vertical) || null;
  return {
    versao: 1,
    capturadoEm: new Date(now).toISOString(),
    origem: {
      instancia: detail.instancia, pessoa: detail.id, formVersao: detail.form_versao,
      revisaoDiagnostico: detail.versao, atualizadoEm: detail.atualizado_em,
    },
    perfil: Object.fromEntries(Object.entries(s1).map(([k, v]) => [k, str(v, 300)])),
    resultado: detail.resultado ?? null,
    respostas: answers(detail),
    // 2026.12.1: bloco DISEC (perguntas fechadas) da etapa 1, só códigos de opção, sem dado pessoal.
    ...(Array.isArray(detail?.etapas?.[1]?.disec) ? { disec: disecAnswers(detail.etapas[1].disec) } : {}),
    pontuacao: scored ? {
      leadScore: scored.lead_score, fatores: scored.score_breakdown, prioridade: scored.priority,
      trilha: trackLabel(scored.projected_track), trilhaCodigo: scored.projected_track,
      vertical: vertical ? { codigo: vertical.code, nome: vertical.name, nivel: vertical.tier, ...(scored.vertical_rule_version ? { regra: 'vertical-sugerida-captacao', versao: str(scored.vertical_rule_version, 40) } : {}) } : null,
      proximoPasso: str(scored.recommended_next_step, 400),
    } : null,
    elegibilidade: eligibility,
    oportunidade: {
      prioridade: opportunity?.priority ?? null, motivoPrioridade: str(opportunity?.priorityReason, 300),
      interessado: opportunity?.interested ?? null, responsavel: opportunity?.ownerName ?? null,
      historico: list(opportunity?.history, 30).map((h) => ({ em: h.occurredAt, de: h.beforeState ?? null, para: h.afterState, motivo: str(h.reason, 600) })),
    },
    telemetria: {
      etapas: stageDurations(detail?.etapas, detail?.consentimento),
      sessoes: list(detail?.sessoes, 20),
      contatos: list(detail?.contatos, 20),
    },
    consentimento: detail?.consentimento ?? null,
    encaminhamento: { justificativa: str(reason, 1000), excecao: eligibility?.excecao === true, porId: actor?.id ?? null, porNome: actor?.name ?? null },
  };
}
