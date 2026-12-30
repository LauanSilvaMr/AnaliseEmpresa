/**
 * Catálogo oficial de protocolos por fase da jornada de uma empresa.
 * Função pura compartilhada entre o servidor (emissão automática/manual) e o painel React.
 */

export const PHASE_ORDER = Object.freeze([
  "CADASTRO",
  "TRIAGEM",
  "DADOS",
  "N1",
  "AGENDA",
  "N2",
  "REVISAO",
  "VALIDACAO",
  "CONFIRMACAO",
  "PUBLICACAO",
  "ACOMPANHAMENTO",
]);

export const PHASE_PROTOCOLS = Object.freeze({
  CADASTRO: Object.freeze({ code: "CAD", label: "Cadastro", color: "#5D6F69", manualAllowed: true }),
  TRIAGEM: Object.freeze({ code: "TRI", label: "Triagem", color: "#0B73A8", manualAllowed: false }),
  DADOS: Object.freeze({ code: "DAD", label: "Dados", color: "#475569", manualAllowed: true }),
  N1: Object.freeze({ code: "N1", label: "N1 · Triagem de mesa", color: "#7C3AED", manualAllowed: true }),
  AGENDA: Object.freeze({ code: "AGD", label: "Agenda", color: "#0284C7", manualAllowed: true }),
  N2: Object.freeze({ code: "N2", label: "N2 · DISEC", color: "#C2570C", manualAllowed: true }),
  REVISAO: Object.freeze({ code: "REV", label: "Revisão", color: "#B45309", manualAllowed: true }),
  VALIDACAO: Object.freeze({ code: "VAL", label: "Validação", color: "#0F766E", manualAllowed: true }),
  CONFIRMACAO: Object.freeze({ code: "CNF", label: "Confirmação", color: "#BE185D", manualAllowed: true }),
  PUBLICACAO: Object.freeze({ code: "PUB", label: "Publicação", color: "#14574B", manualAllowed: true }),
  ACOMPANHAMENTO: Object.freeze({ code: "ACO", label: "Acompanhamento", color: "#DB2777", manualAllowed: true }),
});

/** Formata o número oficial do protocolo da fase para o ano e sequência informados. */
export function phaseProtocolNumber(phase, year, sequence) {
  if (!Object.hasOwn(PHASE_PROTOCOLS, phase)) {
    throw new Error(`Fase de protocolo inválida: ${String(phase)}`);
  }
  const y = Number(year);
  const seq = Number(sequence);
  if (!Number.isInteger(y) || y < 2000 || y > 9999) {
    throw new Error(`Ano de protocolo inválido: ${String(year)}`);
  }
  if (!Number.isInteger(seq) || seq < 1) {
    throw new Error(`Sequência de protocolo inválida: ${String(sequence)}`);
  }
  return `ADTIS-${PHASE_PROTOCOLS[phase].code}-${y}-${String(seq).padStart(6, "0")}`;
}

/** Lista ordenada de fases permitidas para geração manual no perfil da empresa. */
export function manualPhaseList() {
  return PHASE_ORDER.filter((phase) => PHASE_PROTOCOLS[phase].manualAllowed);
}

/** Modelos prontos de justificativa/registro (>= 10 caracteres) para emissão manual no perfil. */
export const PHASE_PRESETS = Object.freeze({
  CADASTRO: Object.freeze([
    "Cadastro inicial validado com dados de identificação e contato da empresa.",
    "Identidade legal e documentação preliminar conferidas pela equipe.",
  ]),
  DADOS: Object.freeze([
    "Dados cadastrais, CNPJ e segmento conferidos e prontos para a triagem N1.",
    "Pendência documental ou ajuste de endereço regularizado na etapa de Dados.",
  ]),
  N1: Object.freeze([
    "Triagem de mesa (N1) concluída com fontes públicas e diagnóstico revisados.",
    "Pesquisa N1 documentada com evidências de alinhamento e território.",
  ]),
  AGENDA: Object.freeze([
    "Reunião de avaliação N2 agendada com confirmação dos participantes.",
    "Reagendamento da entrevista N2 registrado conforme disponibilidade da equipe.",
  ]),
  N2: Object.freeze([
    "Entrevista N2 (DISEC) realizada com registro de coleta, notas e parecer.",
    "Aprofundamento complementar N2b concluído e anexado ao processo.",
  ]),
  REVISAO: Object.freeze([
    "Revisão técnica independente dos 7 blocos concluída com parecer favorável.",
    "Solicitação de ajustes ou complementos registrada na revisão.",
  ]),
  VALIDACAO: Object.freeze([
    "Validação cruzada dos 9 blocos por segundo analista concluída sem ressalvas.",
    "Conferência de coerência entre evidências e pontuação finalizada na Validação.",
  ]),
  CONFIRMACAO: Object.freeze([
    "Confirmação administrativa da avaliação DISEC aprovada para publicação.",
    "Retorno à Validação registrado por necessidade de complementação técnica.",
  ]),
  PUBLICACAO: Object.freeze([
    "Resultado oficial DISEC publicado no ranking e vinculado ao perfil da empresa.",
    "Emissão de comprovante de resultado oficial publicado para a empresa.",
  ]),
  ACOMPANHAMENTO: Object.freeze([
    "Plano de acompanhamento e metas pós-publicação iniciado com a empresa.",
    "Registro periódico de evolução e entregas na etapa de Acompanhamento.",
  ]),
});

/** Sugere a fase manual mais provável com base no status atual e nas fases já protocoladas. */
export function suggestPhaseForCompany(status, existingPhases = []) {
  const jaTem = new Set(Array.isArray(existingPhases) ? existingPhases : []);
  const primeiraFaltante = (lista, fallback) => lista.find((p) => !jaTem.has(p)) ?? fallback;
  switch (status) {
    case "CADASTRADA":
      return jaTem.has("CADASTRO") ? "DADOS" : "CADASTRO";
    case "EM_TRIAGEM":
      return primeiraFaltante(["DADOS", "N1", "AGENDA"], "N1");
    case "EM_AVALIACAO":
      return primeiraFaltante(["N2", "REVISAO"], "N2");
    case "AVALIADA":
      return primeiraFaltante(["VALIDACAO", "CONFIRMACAO"], "CONFIRMACAO");
    case "CONFIRMADA":
      return "PUBLICACAO";
    case "PUBLICADA":
    case "ACOMPANHAMENTO":
      return "ACOMPANHAMENTO";
    default:
      return "DADOS";
  }
}

const csvSafe = (valor) => {
  const texto = String(valor ?? "").replace(/\r?\n/g, " ");
  const protegido = /^[=+\-@\t\r]/.test(texto) ? "'" + texto : texto;
  return `"${protegido.replace(/"/g, '""')}"`;
};

const ORIGEM_CSV = {
  STAGE_GATE: "Passagem oficial",
  AUTOMATIC: "Automático · Central",
  MANUAL: "Emitido no perfil",
};

/** Monta CSV UTF-8 (com BOM e proteção contra fórmulas) dos protocolos da empresa. */
export function buildProtocolsCsv(companyName, protocols = []) {
  const linhas = [
    ["Empresa", "Protocolo", "Fase", "Origem", "Data e hora", "Responsável", "Referência", "Descrição"].map(csvSafe).join(","),
  ];
  for (const p of protocols) {
    const def = PHASE_PROTOCOLS[p.phase];
    linhas.push([
      companyName || "",
      p.protocol || "",
      def?.label || p.phase || "",
      ORIGEM_CSV[p.origin] || p.origin || "",
      p.createdAt || "",
      p.createdByName || p.createdBy || "",
      p.metadata?.reference || "",
      p.summary || "",
    ].map(csvSafe).join(","));
  }
  return "\uFEFF" + linhas.join("\r\n");
}

/**
 * Formata um resumo textual limpo de um protocolo vinculado à empresa, pronto para copiar e colar
 * em e-mails, mensagens ou documentos oficiais.
 */
export function formatProtocolSummaryText(company, protocol) {
  const def = PHASE_PROTOCOLS[protocol?.phase];
  const doc = company?.documentType && company?.document ? ` (${company.documentType} ${company.document})` : "";
  const data = protocol?.dateLabel || protocol?.createdAt || "—";
  const autor = protocol?.createdByName || protocol?.createdBy || "—";
  const linhas = [
    `Protocolo ADTIS: ${protocol?.protocol || "—"}`,
    `Empresa: ${(company?.name || "—") + doc}`,
    `Fase: ${def?.label || protocol?.phase || "—"}`,
    `Emissão: ${data} · Responsável: ${autor}`,
  ];
  if (protocol?.metadata?.reference) linhas.push(`Referência: ${protocol.metadata.reference}`);
  linhas.push(`Registro: ${protocol?.summary || "—"}`);
  return linhas.join("\n");
}

/** Intervalo legível em português entre dois timestamps ISO (`""` se inválido ou negativo). */
export function elapsedBetweenProtocols(prevIso, currIso) {
  const a = Date.parse(String(prevIso || ""));
  const b = Date.parse(String(currIso || ""));
  if (!Number.isFinite(a) || !Number.isFinite(b) || b < a) return "";
  const mins = Math.round((b - a) / 60000);
  if (mins < 1) return "mesmo momento";
  if (mins < 60) return `+${mins} min`;
  const hrs = Math.round(mins / 60);
  if (hrs < 48) return `+${hrs} h`;
  const dias = Math.round(hrs / 24);
  return `+${dias} ${dias === 1 ? "dia" : "dias"}`;
}

/**
 * Especificações de protocolos emitidos automaticamente quando uma etapa do fluxo
 * da Central de Análises é concluída (ou devolvida na confirmação).
 */
export function protocolSpecsForFlowTransition(action, prevStage, next, body = {}, ctx = {}) {
  if (!next || typeof next !== "object") return [];

  if (action === "dados" && body.concluir === true && prevStage === 1 && next.stage === 2) {
    return [{
      phase: "DADOS",
      summary: "Fase Dados concluída · avançou para N1",
      metadata: {
        fromStage: 1,
        toStage: 2,
        analysts: Array.isArray(next.analysts) ? [...next.analysts] : [],
        cnpj: next.data?.dados?.campos?.cnpj || null,
        setor: next.data?.dados?.campos?.setor || null,
      },
    }];
  }

  if ((action === "n1" || action === "n1q") && body.concluir !== false && prevStage === 2 && next.stage === 3) {
    return [{
      phase: "N1",
      summary: "Fase N1 (Triagem de mesa) concluída · avançou para Agenda",
      metadata: {
        fromStage: 2,
        toStage: 3,
        evaluationId: next.data?.n1?.avaliacao || null,
        route: next.data?.n1?.preliminar?.trilha || null,
        alignment: next.data?.n1?.preliminar?.alinhamento ?? null,
      },
    }];
  }

  if (action === "iniciar-n2" && prevStage === 3 && next.stage === 4) {
    return [{
      phase: "AGENDA",
      summary: "Agenda concluída · reunião liberada para N2 · DISEC",
      metadata: {
        fromStage: 3,
        toStage: 4,
        reuniao: next.data?.reuniao || null,
      },
    }];
  }

  if (action === "n2" && body.concluir === true && prevStage === 4 && next.stage === 5) {
    return [{
      phase: "N2",
      summary: "Fase N2 · DISEC concluída · avançou para Revisão",
      metadata: {
        fromStage: 4,
        toStage: 5,
        evaluationId: next.data?.n2?.avaliacao || null,
        score: next.data?.n2?.nota ?? null,
        route: next.data?.n2?.rota || null,
      },
    }];
  }

  if (action === "revisao" && body.concluir === true && prevStage === 5 && next.stage >= 6) {
    const validationSkipped = next.stage === 7;
    return [{
      phase: "REVISAO",
      summary: validationSkipped
        ? "Fase Revisão concluída · validação seletiva dispensada e avançou para Confirmação"
        : "Fase Revisão concluída · avançou para Validação",
      metadata: {
        fromStage: 5,
        toStage: next.stage,
        reviewers: Array.isArray(next.data?.revisao?.analistas) ? [...next.data.revisao.analistas] : [],
        validationSkipped,
      },
    }];
  }

  if (action === "validacao" && body.concluir === true && prevStage === 6 && next.stage === 7) {
    return [{
      phase: "VALIDACAO",
      summary: "Fase Validação concluída · avançou para Confirmação",
      metadata: {
        fromStage: 6,
        toStage: 7,
        validators: Array.isArray(next.data?.validacao?.analistas) ? [...next.data.validacao.analistas] : [],
      },
    }];
  }

  if (action === "confirmar" && prevStage === 7 && next.stage === 8) {
    const common = {
      fromStage: 7,
      toStage: 8,
      evaluationId: ctx.evaluation?.id || null,
      score: ctx.evaluation?.result?.final ?? null,
      route: ctx.evaluation?.result?.status || null,
    };
    return [
      {
        phase: "CONFIRMACAO",
        summary: "Resultado DISEC confirmado · aprovado para publicação",
        metadata: common,
      },
      {
        phase: "PUBLICACAO",
        summary: "Publicação concluída · resultado oficial vinculado à empresa",
        metadata: common,
      },
    ];
  }

  if (action === "nao-publicar" && prevStage === 7 && next.stage === 6) {
    return [{
      phase: "CONFIRMACAO",
      summary: "Confirmação recusada · retornou para Validação: " + String(body.motivo || "").trim(),
      metadata: {
        fromStage: 7,
        toStage: 6,
        decision: "RETURNED_TO_VALIDATION",
      },
    }];
  }

  return [];
}
