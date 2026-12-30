/**
 * "Por que este resultado?" (LGPD, art. 20): explica uma avaliação DISEC a partir do que ela gravou.
 *
 * Lista cada sugestão automática (notas do formulário, B5 do cadastro, B1 pela régua de verticais, vertical
 * sugerida na captação e evidências da captura), com regra, versão e fonte; o que o analista confirmou ou
 * mudou; e a versão do método. Só lê o que já está gravado: nada é recalculado com regra de hoje.
 *
 * Sem dados de usuários: não leva nomes, ids de pessoas nem referências de origem que identifiquem quem
 * respondeu. O mesmo conteúdo acompanha a devolutiva quando a startup pede revisão.
 */
import { b1FromVertical } from "./disec-method.mjs";
import { temJustificativaPropria } from "./disec-suggestion.mjs";

export const EXPLICACAO_VERSAO = "2026.12.1";

const REGRA_B1 = "b1-regua-verticais";
const TIPO_EVIDENCIA = { child: "Formulário do Diagnóstico (captação)", submission: "Questionário", interview: "Entrevista", attachment: "Anexo" };
const ESTADO_EVIDENCIA = { CONFIRMED: "confirmada", CONTESTED: "contestada", COMPLEMENTED: "complementada" };

function situacao(sugerida, final, filledBy) {
  if (filledBy === "startup") return "pendente";
  if (final === null || final === undefined) return "removida";
  return final === sugerida ? "confirmada" : "alterada";
}

/**
 * @param {{ payload: object, method: object, method_version: number, result?: object|null, completed_at?: string|null }} avaliacao
 * @param {{ verticalCaptacao?: { codigo?: string, regra?: string, versao?: string } | null }} [contexto]
 */
export function explicarResultado(avaliacao, { verticalCaptacao = null } = {}) {
  const { payload = {}, method, method_version: versao } = avaliacao;
  const criterio = (id) => method.criteria.find((c) => c.id === id);
  const nome = (id) => ({ codigo: criterio(id)?.code ?? id, nome: criterio(id)?.name ?? id });
  const scores = Array.isArray(payload.scores) ? payload.scores : [];

  const sugestoes = [];
  for (const s of scores) {
    if (!s?.suggested) continue;
    sugestoes.push({
      tipo: s.suggested.rule === "b5-municipio-ibge" ? "B5" : "NOTA",
      ...nome(s.id),
      sugerida: s.suggested.value,
      final: s.value ?? null,
      situacao: situacao(s.suggested.value, s.value, s.filledBy),
      justificativaPropria: temJustificativaPropria(s),
      origem: { regra: s.suggested.rule, versao: s.suggested.version, fonte: s.suggested.source, dataFonte: s.suggested.at },
    });
  }

  // B1 pela régua do método (vertical principal + tipo de encaixe).
  const b1 = scores.find((s) => s?.id === "vertical");
  const regua = b1FromVertical(payload.primaryVertical, payload.verticalFit, method);
  if (regua) {
    sugestoes.push({
      tipo: "B1",
      ...nome("vertical"),
      sugerida: regua.score,
      final: b1?.value ?? null,
      situacao: situacao(regua.score, b1?.value ?? null, b1?.filledBy),
      justificativaPropria: temJustificativaPropria(b1),
      origem: { regra: REGRA_B1, versao: `método v${versao}`, fonte: `Régua de verticais do método (${regua.label})`, dataFonte: null },
    });
  }

  // Vertical sugerida na captação (Sistema Filho), quando a empresa veio de lá.
  const codigo = verticalCaptacao?.codigo;
  if (codigo) {
    const final = payload.primaryVertical || null;
    sugestoes.push({
      tipo: "VERTICAL",
      codigo: "Vertical principal",
      nome: "Vertical principal",
      sugerida: codigo,
      final,
      situacao: final === null ? "removida" : final === codigo ? "confirmada" : "alterada",
      justificativaPropria: typeof payload.verticalReason === "string" && payload.verticalReason.trim().length > 0,
      origem: {
        regra: verticalCaptacao.regra || "vertical-sugerida-captacao",
        versao: verticalCaptacao.versao || "não registrada",
        fonte: "Pontuação do Diagnóstico Empresarial (captação)",
        dataFonte: verticalCaptacao.data || null,
      },
    });
  }

  // Evidências da captura revistas pelo analista (sem referência que identifique pessoas).
  const evidencias = (Array.isArray(payload.evidenceValidations) ? payload.evidenceValidations : []).map((v) => ({
    ...nome(v.criterionId),
    tipo: TIPO_EVIDENCIA[String(v.sourceRef || "").split(":")[0]] ?? "Outra fonte",
    estado: ESTADO_EVIDENCIA[v.state] ?? v.state,
  }));

  const r = avaliacao.result || null;
  return {
    versao: EXPLICACAO_VERSAO,
    metodo: { versao, nome: method.name ?? null },
    concluidaEm: avaliacao.completed_at ?? null,
    resultado: r ? { trilha: r.status ?? null, notas: r.notes ?? null, final: r.final ?? null } : null,
    sugestoes,
    evidencias,
    resumo: {
      sugestoes: sugestoes.length,
      confirmadas: sugestoes.filter((s) => s.situacao === "confirmada").length,
      alteradas: sugestoes.filter((s) => s.situacao === "alterada").length,
      pendentes: sugestoes.filter((s) => s.situacao === "pendente").length,
    },
    nota: avaliacao.completed_at
      ? "Nenhuma regra automática decide sozinha: toda sugestão foi confirmada ou alterada por um analista antes da conclusão."
      : "Avaliação em andamento: sugestões pendentes ainda precisam de confirmação do analista.",
  };
}
