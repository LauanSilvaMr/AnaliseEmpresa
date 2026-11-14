/**
 * GUIA DE LEITURA — shared/triage.mjs
 * Função: Triagem determinística de completude, documentos, situação cadastral e impedimentos.
 * Efeitos: Produz pendências e prioridades sem aprovar empresas automaticamente.
 * Manutenção: TRIAGE_MAX_AGE_DAYS e critérios de pendência; decisão de encaminhamento continua humana.
 * Mapa completo e limites: docs/GUIA-DO-CODIGO.md.
 */
import { evidenceStats } from "./triage-evidence.mjs";
const knownInactive = ["BAIXADA", "INAPTA", "SUSPENSA", "NULA"];
export const TRIAGE_MAX_AGE_DAYS = 7;
// Confere idade e coerência temporal da consulta cadastral; consulta vencida não é uma validação atual.
export function freshRegistry(registry, now = Date.now()) {
  const time = Date.parse(registry?.queriedAt || "");
  return (
    Number.isFinite(time) &&
    time <= now &&
    now - time <= TRIAGE_MAX_AGE_DAYS * 86400000
  );
}
const fold = (s) =>
  String(s || "")
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9]/g, "");
// Produz resumo de completude, pendências e impedimentos. A saída orienta a análise humana e não aprova
// a empresa.
export function evaluateTriage(
  type,
  profile = {},
  registry = null,
  now = Date.now(),
) {
  const documents = evidenceStats(profile.evidence || [], type, now);
  const fresh = freshRegistry(registry, now),
    checked = (code, label, ok, extra = {}) => ({
      code,
      label,
      ok: !!ok,
      automatic: true,
      ...extra,
    });
  const checks = [
    checked(
      "REGISTRY",
      type === "CPF"
        ? "CPF e vínculo legal exigem comprovação humana"
        : "Consulta cadastral disponível",
      !!registry,
    ),
    checked(
      "FRESHNESS",
      `Consulta dentro do prazo de ${TRIAGE_MAX_AGE_DAYS} dias`,
      fresh,
    ),
    checked(
      "ACTIVE",
      registry
        ? `Situação cadastral: ${registry.status}`
        : "Situação cadastral não verificada",
      fresh && registry?.status === "ATIVA",
      { blocking: fresh && knownInactive.includes(registry?.status) },
    ),
    checked(
      "CONTACT",
      "Responsável e e-mail informados",
      profile.contactName && profile.email,
    ),
    ...(profile.summaryMode === "OMITTED" && !profile.summary ? [] : [checked(
      "DESCRIPTION",
      "Descrição da solução completa",
      (profile.summary || "").length >= 30,
    )]),
    checked("STAGE", "Estágio do negócio informado", profile.stage),
    checked(
      "CNAE",
      "CNAE disponível para revisão",
      /^\d{7}$/.test(String(registry?.cnae || "").replace(/\D/g, "")) &&
        Number(String(registry?.cnae).replace(/\D/g, "")) > 0,
    ),
    checked(
      "LEGAL_NAME",
      "Razão social consistente com a consulta",
      registry &&
        profile.legalName &&
        fold(profile.legalName) === fold(registry.legalName),
    ),
    checked(
      "STATE",
      "UF consistente com a consulta",
      registry && profile.state && profile.state === registry.state,
    ),
    checked(
      "FOUNDATION",
      "Data de abertura consistente com a consulta",
      registry &&
        profile.foundationDate &&
        profile.foundationDate === registry.foundationDate,
    ),
  ];
  checks.push(
    checked(
      "DOCUMENTS",
      type === "CPF"
        ? "Vínculo do responsável conferido"
        : "Referências de constituição e vínculo conferidas",
      documents.missing.length === 0,
      { automatic: false },
    ),
    checked(
      "DOCUMENT_VALIDITY",
      "Referências registradas dentro da validade",
      documents.expired === 0,
    ),
  );
  const blocking = checks.filter((c) => c.blocking),
    pending = checks.filter((c) => !c.ok && !c.blocking),
    passed = checks.filter((c) => c.ok).length;
  const status = blocking.length
    ? "IMPEDIMENTO_CADASTRAL"
    : pending.length
      ? "PENDENCIAS"
      : "PRONTA_PARA_REVISAO";
  const nextActions = [
    ...blocking.map((c) => `Revisar impedimento: ${c.label}`),
    ...pending.map((c) =>
      c.code === "FRESHNESS" || c.code === "REGISTRY"
        ? type === "CPF"
          ? "Conferir comprovante de CPF e vínculo com a startup."
          : "Atualizar a consulta cadastral."
        : `Completar ou conferir: ${c.label}`,
    ),
  ];
  return {
    version: "triage-3",
    status,
    priority: blocking.length ? "ALTA" : pending.length ? "MEDIA" : "BAIXA",
    checks,
    documents,
    passed,
    total: checks.length,
    pendingCount: pending.length + blocking.length,
    completion: Math.round((passed / checks.length) * 100),
    nextActions: [...new Set(nextActions)],
    summary: blocking.length
      ? "Há impedimento cadastral para revisar."
      : pending.length
        ? `${pending.length} conferências pendentes antes da decisão.`
        : "Conferências automáticas concluídas; pronta para decisão humana.",
    approved: false,
    requiresHumanReview: true,
    manualTasks: [
      "Comprovar vínculo do responsável e autenticidade dos documentos.",
      "Confirmar enquadramento e elegibilidade do CNAE/atividade.",
      "Registrar a decisão e justificativa da triagem.",
    ],
    generatedAt: new Date(now).toISOString(),
  };
}
