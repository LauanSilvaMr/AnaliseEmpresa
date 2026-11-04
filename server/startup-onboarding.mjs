import { randomUUID } from "node:crypto";
import { insist, DomainError } from "./domain.mjs";
import { validateLegalIdentity } from "./legal-identity.mjs";
const lookups = new Map();
const attempts = new Map();
const fields = {
  legalName: 160,
  contactName: 100,
  email: 160,
  phone: 30,
  website: 250,
  summary: 2000,
  stage: 40,
  state: 2,
  foundationDate: 10,
};
export function cleanProfile(input = {}) {
  insist(
    input &&
      typeof input === "object" &&
      !Array.isArray(input) &&
      Object.keys(input).every((k) => k in fields),
    422,
    "INVALID_PROFILE",
    "Campos do cadastro inválidos.",
  );
  const p = {};
  for (const [k, max] of Object.entries(fields)) {
    const v = input[k] ?? "";
    insist(
      typeof v === "string" && v.trim().length <= max,
      422,
      "INVALID_PROFILE",
      `Revise o campo ${k}.`,
    );
    p[k] = v.trim();
  }
  insist(
    !p.email || /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(p.email),
    422,
    "INVALID_EMAIL",
    "Informe um e-mail válido.",
  );
  if (p.website) {
    let u;
    try {
      u = new URL(p.website);
    } catch {}
    insist(
      u &&
        ["https:", "http:"].includes(u.protocol) &&
        !u.username &&
        !u.password,
      422,
      "INVALID_WEBSITE",
      "Informe um site HTTP ou HTTPS válido.",
    );
  }
  insist(
    !p.stage ||
      ["Ideação", "Validação", "Operação", "Tração", "Escala"].includes(
        p.stage,
      ),
    422,
    "INVALID_STAGE",
    "Selecione um estágio válido.",
  );
  insist(
    !p.state ||
      [
        "AC",
        "AL",
        "AP",
        "AM",
        "BA",
        "CE",
        "DF",
        "ES",
        "GO",
        "MA",
        "MT",
        "MS",
        "MG",
        "PA",
        "PB",
        "PR",
        "PE",
        "PI",
        "RJ",
        "RN",
        "RS",
        "RO",
        "RR",
        "SC",
        "SP",
        "SE",
        "TO",
      ].includes(p.state),
    422,
    "INVALID_STATE",
    "Informe a UF em duas letras maiúsculas.",
  );
  insist(
    !p.foundationDate ||
      (/^\d{4}-\d{2}-\d{2}$/.test(p.foundationDate) &&
        !Number.isNaN(Date.parse(p.foundationDate)) &&
        p.foundationDate <= new Date().toISOString().slice(0, 10)),
    422,
    "INVALID_DATE",
    "Data de abertura inválida ou futura.",
  );
  return p;
}
export function preTriage(type, profile, registry = null) {
  const checks = [
    {
      code: "REGISTRY",
      ok: !!registry,
      label: registry
        ? "Consulta cadastral registrada"
        : type === "CPF"
          ? "CPF e vínculo legal exigem verificação manual"
          : "Consulta cadastral pendente",
    },
    {
      code: "ACTIVE",
      ok: registry?.status === "ATIVA",
      blocking: !!registry && registry.status !== "ATIVA",
      label: registry
        ? `Situação cadastral: ${registry.status}`
        : "Situação cadastral não verificada",
    },
    {
      code: "CONTACT",
      ok: !!(profile.contactName && profile.email),
      label: "Responsável e e-mail de contato",
    },
    {
      code: "DESCRIPTION",
      ok: profile.summary.length >= 30,
      label: "Descrição da solução com ao menos 30 caracteres",
    },
    {
      code: "STAGE",
      ok: !!profile.stage,
      label: "Estágio do negócio informado",
    },
    {
      code: "CNAE",
      ok: !!registry?.cnae,
      label: "CNAE disponível para avaliar enquadramento",
    },
  ];
  return {
    version: "triage-1",
    status: checks.some((c) => c.blocking)
      ? "IMPEDIMENTO_CADASTRAL"
      : checks.every((c) => c.ok)
        ? "PRONTA_PARA_REVISAO"
        : "PENDENCIAS",
    checks,
    approved: false,
    requiresHumanReview: true,
    generatedAt: new Date().toISOString(),
  };
}
export async function lookupCompany(document, actorId, fetcher = fetch) {
  const { document: cnpj } = validateLegalIdentity("CNPJ", document);
  const minute = Math.floor(Date.now() / 60000);
  if (attempts.size > 2000) attempts.clear();
  const prior = attempts.get(actorId);
  const count = prior?.minute === minute ? prior.count + 1 : 1;
  attempts.set(actorId, { minute, count });
  insist(
    count <= 10,
    429,
    "REGISTRY_RATE_LIMIT",
    "Limite de dez consultas por minuto. Aguarde e tente novamente.",
  );
  insist(
    /^\d{14}$/.test(cnpj),
    422,
    "PROVIDER_UNSUPPORTED",
    "O provedor atual consulta apenas CNPJ numérico. O cadastro alfanumérico pode seguir para verificação manual.",
  );
  let response;
  try {
    response = await fetcher("https://brasilapi.com.br/api/cnpj/v1/" + cnpj, {
      signal: AbortSignal.timeout(6000),
      redirect: "error",
      headers: { Accept: "application/json" },
    });
  } catch {
    throw new DomainError(
      503,
      "REGISTRY_UNAVAILABLE",
      "Consulta cadastral indisponível. Você pode preencher manualmente e tentar novamente.",
    );
  }
  insist(
    response.ok,
    response.status === 404 ? 404 : 503,
    "REGISTRY_UNAVAILABLE",
    response.status === 404
      ? "CNPJ não localizado na fonte cadastral."
      : "Fonte cadastral indisponível. Tente mais tarde.",
  );
  let data;
  try {
    const raw = await response.text();
    if (raw.length > 256000) throw Error();
    data = JSON.parse(raw);
  } catch {
    throw new DomainError(
      503,
      "REGISTRY_INVALID",
      "Resposta cadastral inválida.",
    );
  }
  insist(
    String(data.cnpj).replace(/\D/g, "") === cnpj &&
      typeof data.razao_social === "string",
    503,
    "REGISTRY_INVALID",
    "A fonte retornou dados inconsistentes.",
  );
  const short = (v, n = 160) => String(v ?? "").slice(0, n);
  const registry = {
    source: "BrasilAPI · dados cadastrais CNPJ",
    queriedAt: new Date().toISOString(),
    legalName: short(data.razao_social),
    tradeName: short(data.nome_fantasia, 80),
    status:
      Number(data.situacao_cadastral) === 2
        ? "ATIVA"
        : short(
            data.descricao_situacao_cadastral || "NAO_IDENTIFICADA",
            60,
          ).toUpperCase(),
    cnae: short(data.cnae_fiscal, 20),
    cnaeDescription: short(data.cnae_fiscal_descricao, 250),
    city: short(data.municipio, 70),
    state: short(data.uf, 2),
    foundationDate: short(data.data_inicio_atividade, 10),
    address: short(
      [
        data.descricao_tipo_de_logradouro,
        data.logradouro,
        data.numero,
        data.bairro,
        data.cep,
      ]
        .filter(Boolean)
        .join(" "),
      300,
    ),
  };
  for (const [k, v] of lookups) if (v.expires < Date.now()) lookups.delete(k);
  if (lookups.size >= 1000) lookups.delete(lookups.keys().next().value);
  const token = randomUUID();
  lookups.set(token, {
    actorId,
    cnpj,
    registry,
    expires: Date.now() + 20 * 60 * 1000,
  });
  return { registry, lookupToken: token };
}
export function resolveLookup(token, identity, actorId) {
  if (!token) return null;
  const record = lookups.get(token);
  insist(
    record &&
      record.expires > Date.now() &&
      record.actorId === actorId &&
      identity.type === "CNPJ" &&
      record.cnpj === identity.document,
    422,
    "LOOKUP_EXPIRED",
    "Consulta expirada ou documento alterado. Consulte novamente.",
  );
  return record.registry;
}
