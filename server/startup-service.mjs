import { randomUUID } from "node:crypto";
import { shape,text,event } from "./repository.mjs";
import { insist, DomainError } from "./domain.mjs";
import { validateLegalIdentity } from "./legal-identity.mjs";
import { cleanProfile,preTriage,resolveLookup,applyRegistryFoundation } from "./startup-onboarding.mjs";
import { normalizeSector } from "../shared/sectors.mjs";
import { validateEvidence } from "../shared/triage-evidence.mjs";
import { issuePhaseProtocol } from "./startup-stage-api.mjs";
// formOrigin: conversão do formulário (Sistema Filho). Não aceita CPF; o CNPJ é opcional (db/094).
export async function createStartup(c,actor,body,requestId,{formOrigin=false,childOrigin=null}={}) {

              shape(body, [
                "name",
                "sector",
                "city",
                "documentType",
                "document",
                "profile",
                "lookupToken",
                "evidence",
              ]);
              const semDocumento =
                formOrigin && !String(body.documentType || "").trim() && !String(body.document || "").trim();
              insist(
                !formOrigin || semDocumento || body.documentType === "CNPJ",
                422,
                "FORM_DOCUMENT_CNPJ_ONLY",
                "Empresas do formulário não aceitam CPF. Informe um CNPJ válido ou deixe o documento em branco.",
              );
              const identity = semDocumento
                ? { type: null, document: null }
                : validateLegalIdentity(body.documentType, body.document);
              let profile = cleanProfile(body.profile);
              if (body.profile)
                insist(
                  profile.contactName &&
                    profile.email &&
                    profile.stage &&
                    (profile.summary.length >= 30 || profile.summaryMode === "OMITTED"),
                  422,
                  "PROFILE_INCOMPLETE",
                  "Informe responsável, e-mail e estágio. Descreva o problema ou selecione explicitamente a opção de não informar agora.",
                );
              const registry = resolveLookup(
                body.lookupToken,
                identity,
                actor.id,
              );
              profile = applyRegistryFoundation(profile,registry);
              const onboarding = {
                ...profile,
                registry,
                preTriage: preTriage(identity.type, profile, registry),
                // Diagnóstico de origem (Sistema Filho), montado pelo servidor no encaminhamento.
                ...(formOrigin && childOrigin ? { childOrigin } : {}),
              };
              if (body.evidence !== undefined) {
                insist(Array.isArray(body.evidence) && body.evidence.length <= 10,422,"INVALID_EVIDENCE","Informe até dez referências documentais.");
                try {
                  onboarding.evidence=body.evidence.map(input=>({
                    ...validateEvidence({...input,status:"RECEBIDO"}),
                    id:randomUUID(),createdBy:actor.id,createdAt:new Date().toISOString(),
                  }));
                } catch (error) {
                  throw new DomainError(422,"INVALID_EVIDENCE",error.message);
                }
              }
              const name = text(body.name, "Nome", 80),
                city = text(body.city, "Cidade", 80),
                sector = normalizeSector(body.sector);
              insist(
                sector,
                422,
                "INVALID_SECTOR",
                "Selecione ou informe um setor válido de até 80 caracteres.",
              );
              if (identity.type) await c.query("SELECT pg_advisory_xact_lock(hashtext($1))", [
                "identity:" + identity.type + ":" + identity.document,
              ]);
              insist(
                !identity.type || !(
                  await c.query(
                    "SELECT 1 FROM startup_legal_identity li JOIN startup s ON s.id=li.startup_id WHERE li.document_type=$1 AND li.document_value=$2 AND startup_identity_reserved(s)",
                    [identity.type, identity.document],
                  )
                ).rowCount,
                409,
                "DOCUMENT_ALREADY_REGISTERED",
                "Este documento já possui um cadastro ativo ou arquivado no prazo. Cópias na Lixeira ou no Baú não impedem novos cadastros.",
              );
              const id = randomUUID(),
                aid = randomUUID();
              const payload = {
                initials: name
                  .split(/\s+/)
                  .map((w) => w[0])
                  .join("")
                  .slice(0, 2)
                  .toUpperCase(),
                color: "blue",
                state: "EM_TRIAGEM",
                index: null,
                dimensions: [],
                flags: 0,
                date: new Date().toISOString().slice(0, 10),
              };
              await c.query(
                "INSERT INTO startup(id,name,sector,city,payload) VALUES($1,$2,$3,$4,$5)",
                [id, name, sector, city, payload],
              );
              const criteria=(await c.query(actor.v2 ? "SELECT identity.latest_criteria() version" : "SELECT version FROM criteria_catalog ORDER BY revision DESC LIMIT 1")).rows[0]?.version;
              insist(criteria,503,"CRITERIA_REQUIRED","Configure um catálogo de critérios antes de cadastrar uma empresa.");
              await c.query(
                "INSERT INTO analysis(id,startup_id,assigned_to,criteria_version) VALUES($1,$2,$3,$4)",
                [aid, id, actor.id, criteria],
              );
              await c.query(
                "INSERT INTO startup_legal_identity(startup_id,document_type,document_value,profile) VALUES($1,$2,$3,$4)",
                [id, identity.type, identity.document, onboarding],
              );
              await event(c, actor, "STARTUP_CREATED", id, requestId, null, {
                name,
                sector,
                city,
                analysisId: aid,
                documentType: identity.type,
                formatValidated: Boolean(identity.type),
                ...(onboarding.evidence?.length?{evidenceCount:onboarding.evidence.length}:{}),
              });
              let cadastroProtocol = null;
              if (actor.v2) {
                const resumoCadastro = formOrigin
                  ? "Empresa cadastrada a partir do Diagnóstico Empresarial"
                  : onboarding.intakeOrigin === "Importação em Lote"
                    ? "Empresa cadastrada via importação em lote"
                    : "Empresa cadastrada no sistema interno";
                await c.query("SAVEPOINT cadastro_protocol");
                try {
                  cadastroProtocol = await issuePhaseProtocol(c, {
                    startupId: id,
                    analysisId: aid,
                    phase: "CADASTRO",
                    origin: "AUTOMATIC",
                    summary: resumoCadastro,
                    metadata: {
                      intakeOrigin: onboarding.intakeOrigin || (formOrigin ? "Sistema Filho" : "Sistema interno"),
                      documentType: identity.type || null,
                      sector,
                      city,
                    },
                    actor,
                    requestId,
                  });
                  await c.query("RELEASE SAVEPOINT cadastro_protocol");
                } catch {
                  await c.query("ROLLBACK TO SAVEPOINT cadastro_protocol");
                }
              }
              return { status: 201, data: { id, analysisId: aid, ...(cadastroProtocol ? { protocol: cadastroProtocol.protocol } : {}) } };
}
