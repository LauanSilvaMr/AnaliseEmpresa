import { evaluateTriage } from "../shared/triage.mjs";
/**
 * GUIA DE LEITURA — tests/startup-onboarding.test.mjs
 * Função: Verificações de regressão: valida contatos e URLs e distingue impedimentos de pendências.
 * Efeitos: Executa verificações; testes de integração e navegador podem criar bancos e recursos
 *   temporários.
 * Manutenção: Acrescentar cenários de comportamento e falha. Não relaxar expectativas para esconder
 *   regressão; usar ambiente de teste isolado.
 * Mapa completo e limites: docs/GUIA-DO-CODIGO.md.
 */
import { test } from "node:test";
import assert from "node:assert/strict";
import {
  cleanProfile,
  applyRegistryFoundation,
  preTriage,
  lookupCompany,
  resolveLookup,
} from "../server/startup-onboarding.mjs";
const profile = {
  contactName: "Responsável de teste",
  email: "teste@example.com",
  summary: "Solução de saúde demonstrativa para testar o processo.",
  stage: "Validação",
};
test("valida contatos e URLs e distingue impedimentos de pendências", () => {
  const p = cleanProfile(profile);
  assert.throws(() => cleanProfile({ ...profile, email: "inválido" }));
  assert.throws(() => cleanProfile({ website: "javascript:alert(1)" }));
  assert.equal(preTriage("CPF", p).status, "PENDENCIAS");
  assert.equal(
    preTriage("CNPJ", p, {
      status: "BAIXADA",
      queriedAt: new Date().toISOString(),
    }).status,
    "IMPEDIMENTO_CADASTRAL",
  );
  const triage = preTriage(
    "CNPJ",
    {
      ...p,
      evidence: [
        { type: "CONSTITUICAO", status: "VALIDADO" },
        { type: "VINCULO", status: "VALIDADO" },
      ],
      legalName: "Empresa",
      state: "CE",
      foundationDate: "2020-01-01",
    },
    {
      status: "ATIVA",
      cnae: "1234567",
      queriedAt: new Date().toISOString(),
      evidence: [
        { type: "CONSTITUICAO", status: "VALIDADO" },
        { type: "VINCULO", status: "VALIDADO" },
      ],
      legalName: "Empresa",
      state: "CE",
      foundationDate: "2020-01-01",
    },
  );
  assert.equal(triage.status, "PRONTA_PARA_REVISAO");
  assert.equal(triage.approved, false);
});
test("consulta sanitiza resposta, vincula token ao documento e autor e trata indisponibilidade", async () => {
  const fetcher = async (url, options) => {
    assert.match(
      url,
      /^https:\/\/brasilapi.com.br\/api\/cnpj\/v1\/11222333000181$/,
    );
    assert.equal(options.redirect, "error");
    assert.equal(options.headers["User-Agent"], "ADTIS-Maturidade/0.1.0");
    return {
      ok: true,
      text: async () =>
        JSON.stringify({
          cnpj: "11222333000181",
          razao_social: "Empresa fictícia",
          situacao_cadastral: 2,
          cnae_fiscal: 123,
          municipio: "Fortaleza",
          uf: "CE",
          cep: "60000000",
          bairro: "Centro",
          logradouro: "Rua sintética",
          email: "não importar",
          qsa: [{ nome: "não importar" }],
        }),
    };
  };
  const result = await lookupCompany("11222333000181", "unit-owner", fetcher);
  assert.equal(result.registry.status, "ATIVA");
  assert.equal(result.registry.postalCode, "60000-000");
  assert.equal(result.registry.neighborhood, "Centro");
  assert.equal(result.registry.street, "Rua sintética");
  assert.equal("qsa" in result.registry, false);
  assert.equal("email" in result.registry, false);
  // Campos ausentes na fonte chegam vazios, nunca undefined.
  for (const k of ["streetType","streetNumber","complement","companySize","legalNature","statusDate","statusReason"])
    assert.equal(result.registry[k], "", k);
  assert.equal(
    resolveLookup(
      result.lookupToken,
      { type: "CNPJ", document: "11222333000181" },
      "unit-owner",
    ).legalName,
    "Empresa fictícia",
  );
  assert.throws(() =>
    resolveLookup(
      result.lookupToken,
      { type: "CNPJ", document: "11222333000181" },
      "outro",
    ),
  );
  assert.throws(() =>
    resolveLookup(
      result.lookupToken,
      { type: "CPF", document: "52998224725" },
      "unit-owner",
    ),
  );
  await assert.rejects(
    lookupCompany("11222333000181", "unit-error", async () => {
      throw Error("network");
    }),
    (e) => e.code === "REGISTRY_UNAVAILABLE",
  );
  await assert.rejects(
    lookupCompany("11222333000181", "unit-wrong", async () => ({
      ok: true,
      text: async () => JSON.stringify({ cnpj: "outro", razao_social: "x" }),
    })),
    (e) => e.code === "REGISTRY_INVALID",
  );
});

test("recusa do provedor é identificada sem repetir consulta ou aceitar o corpo como cadastro", async () => {
  let calls = 0;
  await assert.rejects(
    lookupCompany("11222333000181", "unit-forbidden", async () => {
      calls++;
      return {
        ok: false,
        status: 403,
        text: async () => {
          throw Error("Corpo de bloqueio não deve ser lido");
        },
      };
    }),
    (error) =>
      error.code === "REGISTRY_FORBIDDEN" &&
      error.status === 503 &&
      /HTTP 403/.test(error.message),
  );
  assert.equal(calls, 1);
});

test("situação numérica e CNAE com zero inicial são interpretados sem inventar regularidade", async () => {
  for (const [code, status] of [
    [1, "NULA"],
    [2, "ATIVA"],
    [3, "SUSPENSA"],
    [4, "INAPTA"],
    [8, "BAIXADA"],
    [99, "NAO_IDENTIFICADA"],
  ]) {
    const r = await lookupCompany(
      "11222333000181",
      "status-" + code,
      async () => ({
        ok: true,
        text: async () =>
          JSON.stringify({
            cnpj: "11222333000181",
            razao_social: "Teste",
            situacao_cadastral: code,
            cnae_fiscal: 111301,
          }),
      }),
    );
    assert.equal(r.registry.status, status);
    assert.equal(r.registry.cnae, "0111301");
  }
  assert.throws(() => cleanProfile({ foundationDate: "2024-02-30" }));
  assert.equal(
    cleanProfile({ foundationDate: "2024-02-29" }).foundationDate,
    "2024-02-29",
  );
});

// The opt-out must be explicit; legal documentary checks stay independent.
test("descrição omitida exige opção explícita e anexos opcionais não criam pendências",()=>{const base={contactName:"Responsável",email:"pessoa@example.invalid",stage:"Validação"};const omitted=cleanProfile({...base,summaryOmitted:true});assert.equal(omitted.summaryMode,"OMITTED");const without=evaluateTriage("CPF",base);const skipped=evaluateTriage("CPF",omitted);assert.equal(without.checks.some(c=>c.code==="DESCRIPTION"&&!c.ok),true);assert.equal(skipped.checks.some(c=>c.code==="DESCRIPTION"),false);assert.equal(evaluateTriage("CPF",{...omitted,supportingFiles:[]}).pendingCount,skipped.pendingCount);assert.throws(()=>cleanProfile({...base,summaryOmitted:"true"}));});

test('address and CEP survive onboarding with validation',()=>{const p=cleanProfile({...profile,postalCode:'60000-000',state:'CE',address:'Endereço de teste'});assert.equal(p.postalCode,'60000-000');assert.equal(p.address,'Endereço de teste');assert.throws(()=>cleanProfile({...profile,postalCode:'123'}));});

test('CNPJ oversized response is cancelled before parsing and sanitized',async()=>{const huge=new Response('x'.repeat(300000),{status:200});await assert.rejects(lookupCompany('11222333000181','oversized-test',async()=>huge),{code:'REGISTRY_INVALID'});});

test('preserva declarações do cadastro sem converter ano em data e sem apagar campos omitidos',()=>{
 const fields={"foundationYear":"2022","businessModel":"B2B — vende para empresas","market":"Hospitais e serviços de saúde","problemStatement":"Demora na triagem","contactRole":"Diretora","preferredChannel":"E-mail","contactDecisionAuthority":"Decisão compartilhada","contactWindow":"Manhã","pilotStatus":"Sim, em andamento","followupTiming":"Em até 30 dias","primaryNeed":"Validação tecnológica","intakePriority":"Alta","intakeOrigin":"Indicação","intakeGoal":"Avaliação DISEC","intakeNotes":"Contexto sintético de triagem"};
 const p=cleanProfile({...profile,...fields});for(const [key,value] of Object.entries(fields))assert.equal(p[key],value);
 assert.equal(p.foundationDate,'');assert.equal(Object.hasOwn(cleanProfile(profile),'intakeNotes'),false);
 for(const year of ['1899','20','9999','2e03',2022])assert.throws(()=>cleanProfile({foundationYear:year}));
 assert.throws(()=>cleanProfile({intakeNotes:'x'.repeat(801)}));assert.throws(()=>cleanProfile({unknownField:'x'}));
 const matched=applyRegistryFoundation(p,{foundationDate:'2021-03-15'});assert.equal(matched.foundationDate,'2021-03-15');assert.equal(matched.foundationYear,'2022');assert.equal(applyRegistryFoundation(p,null).foundationDate,'');assert.equal(applyRegistryFoundation(p,{foundationDate:'2024-02-30'}).foundationDate,'');assert.equal(applyRegistryFoundation({...p,foundationDate:'2020-02-29'},{foundationDate:'2021-03-15'}).foundationDate,'2020-02-29');
 assert.equal(preTriage('CNPJ',matched,{foundationDate:'2021-03-15'}).checks.find(c=>c.code==='FOUNDATION').ok,true);
});

test('consulta CNPJ inclui porte, natureza, data e motivo da situação, número e complemento',async()=>{
 const r=await lookupCompany('11222333000181','registry-extra',async()=>({ok:true,text:async()=>JSON.stringify({cnpj:'11222333000181',razao_social:'Teste',situacao_cadastral:3,data_situacao_cadastral:'2024-09-02',descricao_motivo_situacao_cadastral:'OMISSÃO DE DECLARAÇÕES',porte:'EMPRESA DE PEQUENO PORTE',natureza_juridica:'Sociedade Empresária Limitada',descricao_tipo_de_logradouro:'AVENIDA',logradouro:'DOM LUIS',numero:'807',complemento:'SALA 1204',email:'fora@example.invalid',ddd_telefone_1:'8530000000'})}));
 assert.equal(r.registry.status,'SUSPENSA');
 assert.equal(r.registry.statusDate,'2024-09-02');
 assert.equal(r.registry.statusReason,'OMISSÃO DE DECLARAÇÕES');
 assert.equal(r.registry.companySize,'EMPRESA DE PEQUENO PORTE');
 assert.equal(r.registry.legalNature,'Sociedade Empresária Limitada');
 assert.equal(r.registry.streetType,'AVENIDA');
 assert.equal(r.registry.streetNumber,'807');
 assert.equal(r.registry.complement,'SALA 1204');
 assert.equal('email' in r.registry,false);
 assert.equal('ddd_telefone_1' in r.registry,false);
 const bad=await lookupCompany('11222333000181','registry-extra-2',async()=>({ok:true,text:async()=>JSON.stringify({cnpj:'11222333000181',razao_social:'Teste',data_situacao_cadastral:'02/09/2024'})}));
 assert.equal(bad.registry.statusDate,'');
});
