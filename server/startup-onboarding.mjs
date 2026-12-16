/**
 * GUIA DE LEITURA — server/startup-onboarding.mjs
 * Função: Normalização do cadastro, consulta BrasilAPI e vínculo temporário do resultado ao usuário.
 * Efeitos: Sanitiza dados externos, limita consultas e resolve tokens para uso no cadastro.
 * Manutenção: Campos aceitos, prazos e mapeamento do provedor. Indisponibilidade externa não deve ser
 *   tratada como cadastro validado.
 * Mapa completo e limites: docs/GUIA-DO-CODIGO.md.
 */
import { normalizePhone } from "../shared/input-masks.mjs";
import { validateFileMetadata } from "../shared/file-preflight.mjs";
import { evaluateTriage } from "../shared/triage.mjs";
import { randomUUID } from "node:crypto";
import { insist, DomainError } from "./domain.mjs";
import { validateLegalIdentity } from "./legal-identity.mjs";
const lookups = new Map();
const attempts = new Map();
let registryMinute=-1,registryCount=0,registryInflight=0;
async function boundedRegistryBody(response){
 const limit=256000;
 if(!response.body?.getReader){const raw=await response.text();if(Buffer.byteLength(raw)>limit)throw Error('REGISTRY_RESPONSE_LIMIT');return raw;}
 const reader=response.body.getReader(),chunks=[];let size=0;
 try{for(;;){const {done,value}=await reader.read();if(done)break;size+=value.byteLength;if(size>limit){await reader.cancel();throw Error('REGISTRY_RESPONSE_LIMIT');}chunks.push(Buffer.from(value));}return Buffer.concat(chunks).toString('utf8');}finally{reader.releaseLock();}
}
const fields = {
  legalName: 160,
  contactName: 100,
  email: 160,
  phone: 30,
  website: 250,
  summary: 2000,
  stage: 40,
  state: 2,
  postalCode: 9,
  address: 300,
  foundationDate: 10,
};
// Optional declaration fields: omit absent keys to preserve older clients and partial edits.
// Operational intake fields are not added to the enterprise delegation catalog.
const optionalIntakeFields = Object.freeze({"foundationYear":4,"technology":4000,"verticals":2000,"secondaryContact":300,"businessModel":4000,"market":4000,"problemStatement":350,"contactRole":100,"preferredChannel":80,"contactDecisionAuthority":80,"contactWindow":80,"pilotStatus":80,"followupTiming":80,"primaryNeed":100,"intakePriority":40,"intakeOrigin":80,"intakeGoal":80,"intakeNotes":800});
export function validFoundationDate(value) {
  return typeof value === "string" && /^\d{4}-\d{2}-\d{2}$/.test(value) &&
    Number.isFinite(Date.parse(value)) && new Date(value).toISOString().slice(0,10) === value &&
    value <= new Date().toISOString().slice(0,10);
}
export function applyRegistryFoundation(profile, registry) {
  return !profile.foundationDate && validFoundationDate(registry?.foundationDate)
    ? {...profile, foundationDate:registry.foundationDate}
    : profile;
}
// Aceita apenas campos de perfil conhecidos e normaliza contato, estágio, descrição e metadados; rejeita
// conteúdo fora dos limites.
export function cleanProfile(input = {}) {
  insist(
    input &&
      typeof input === "object" &&
      !Array.isArray(input) &&
      Object.keys(input).every(
        (k) => Object.hasOwn(fields, k) || Object.hasOwn(optionalIntakeFields,k) || ["supportingFiles", "summaryOmitted", "summaryMode"].includes(k),
      ),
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
  for (const [k,max] of Object.entries(optionalIntakeFields)) {
    if (!Object.hasOwn(input,k)) continue;
    const value=input[k];
    insist(typeof value==="string" && value.trim().length<=max,422,"INVALID_PROFILE",`Revise o campo ${k}.`);
    p[k]=value.trim();
  }
  insist(!p.foundationYear || (/^\d{4}$/.test(p.foundationYear) && Number(p.foundationYear)>=1900 && Number(p.foundationYear)<=new Date().getFullYear()),422,"INVALID_YEAR","Informe um ano de início válido, sem data futura.");
  if (input.summaryOmitted !== undefined) insist(typeof input.summaryOmitted === "boolean",422,"INVALID_PROFILE","Opção de descrição inválida.");
  if (input.summaryMode !== undefined) insist(["DESCRIBED","OMITTED"].includes(input.summaryMode),422,"INVALID_PROFILE","Opção de descrição inválida.");
  if (input.summaryOmitted === true || input.summaryMode === "OMITTED") {
    insist(!p.summary,422,"INVALID_PROFILE","Remova a descrição ao optar por não informá-la.");
    p.summaryMode="OMITTED";
  } else if(input.summaryMode === "DESCRIBED") p.summaryMode="DESCRIBED";
  if (input.supportingFiles !== undefined) {
    try {
      p.supportingFiles = validateFileMetadata(input.supportingFiles);
    } catch (e) {
      throw new DomainError(422, "INVALID_FILES", e.message);
    }
  }
  if (p.phone) {
    const normalized = normalizePhone(p.phone);
    insist(
      normalized,
      422,
      "INVALID_PHONE",
      "Informe telefone brasileiro com DDD e oito ou nove dígitos.",
    );
    p.phone = normalized;
  }
  insist(
    !p.email || /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(p.email),
    422,
    "INVALID_EMAIL",
    "Informe um e-mail válido.",
  );
  insist(!p.postalCode || /^\d{5}-?\d{3}$/.test(p.postalCode),422,'INVALID_CEP','Informe um CEP de oito dígitos.');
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
    !p.foundationDate || validFoundationDate(p.foundationDate),
    422,
    "INVALID_DATE",
    "Data de abertura inválida ou futura.",
  );
  return p;
}
export const preTriage = evaluateTriage;
// Consulta somente CNPJ numérico suportado pelo provedor; sanitiza a resposta e cria vínculo temporário
// com documento e usuário.
export async function lookupCompany(document, actorId, fetcher = fetch) {
  const { document: cnpj } = validateLegalIdentity("CNPJ", document);
  const minute = Math.floor(Date.now() / 60000);
  for(const [id,v] of attempts)if(v.minute!==minute)attempts.delete(id);
  insist(attempts.has(actorId)||attempts.size<2000,429,'REGISTRY_RATE_LIMIT','Limite de consultas atingido.');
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
  if(registryMinute!==minute){registryMinute=minute;registryCount=0;}
  insist(registryCount<60&&registryInflight<6,429,'REGISTRY_RATE_LIMIT','Fonte cadastral temporariamente ocupada.');
  registryCount++;registryInflight++;
  let response;
  try {
    try {
    response = await fetcher("https://brasilapi.com.br/api/cnpj/v1/" + cnpj, {
      signal: AbortSignal.timeout(6000),
      redirect: "error",
      headers: {
        Accept: "application/json",
        "User-Agent": "ADTIS-Maturidade/0.1.0",
      },
    });
  } catch {
    throw new DomainError(
      503,
      "REGISTRY_UNAVAILABLE",
      "Consulta cadastral indisponível. Você pode preencher manualmente e tentar novamente.",
    );
  }
  insist(
    response.status !== 403,
    503,
    "REGISTRY_FORBIDDEN",
    "A fonte cadastral recusou o acesso do sistema (HTTP 403). Contate o responsável pelo sistema ou preencha manualmente.",
  );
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
    const raw = await boundedRegistryBody(response);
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
      { 1: "NULA", 2: "ATIVA", 3: "SUSPENSA", 4: "INAPTA", 8: "BAIXADA" }[
        Number(data.situacao_cadastral)
      ] || "NAO_IDENTIFICADA",
    cnae:
      /^\d{1,7}$/.test(String(data.cnae_fiscal)) && Number(data.cnae_fiscal) > 0
        ? String(data.cnae_fiscal).padStart(7, "0")
        : "",
    cnaeDescription: short(data.cnae_fiscal_descricao, 250),
    // Só código e descrição de cada CNAE secundário (sem QSA, contatos ou dados de pessoas).
    cnaesSecundarios: (Array.isArray(data.cnaes_secundarios) ? data.cnaes_secundarios : [])
      .filter((c) => /^\d{1,7}$/.test(String(c?.codigo ?? "")) && Number(c.codigo) > 0)
      .slice(0, 50)
      .map((c) => ({ codigo: String(c.codigo).padStart(7, "0"), descricao: short(c.descricao, 250) })),
    // Código IBGE do município (7 dígitos), base da sugestão de B5.
    municipioIbge: /^\d{7}$/.test(String(data.codigo_municipio_ibge ?? "")) ? String(data.codigo_municipio_ibge) : "",
    city: short(data.municipio, 70),
    state: short(data.uf, 2),
    foundationDate: validFoundationDate(data.data_inicio_atividade) ? data.data_inicio_atividade : "",
    postalCode: /^\d{8}$/.test(String(data.cep ?? "").replace(/\D/g, ""))
      ? String(data.cep).replace(/\D/g, "").replace(/^(\d{5})(\d{3})$/, "$1-$2")
      : "",
    neighborhood: short(data.bairro, 100),
    street: short(data.logradouro, 160),
    // Campos públicos da empresa exibidos no cadastro (somente leitura). Contatos e sócios continuam fora.
    streetType: short(data.descricao_tipo_de_logradouro, 40),
    streetNumber: short(data.numero, 20),
    complement: short(data.complemento, 120),
    companySize: short(data.porte, 60),
    legalNature: short(data.natureza_juridica, 120),
    statusDate: /^\d{4}-\d{2}-\d{2}$/.test(String(data.data_situacao_cadastral ?? "")) ? String(data.data_situacao_cadastral) : "",
    statusReason: short(data.descricao_motivo_situacao_cadastral, 120),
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
  }finally{registryInflight--;}
}
// Valida token, prazo, usuário e documento antes de incorporar uma consulta externa ao cadastro.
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
