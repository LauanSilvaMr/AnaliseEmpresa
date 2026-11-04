import { test } from "node:test";
import assert from "node:assert/strict";
import {
  cleanProfile,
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
    preTriage("CNPJ", p, { status: "BAIXADA" }).status,
    "IMPEDIMENTO_CADASTRAL",
  );
  const triage = preTriage("CNPJ", p, { status: "ATIVA", cnae: "123" });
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
          email: "não importar",
          qsa: [{ nome: "não importar" }],
        }),
    };
  };
  const result = await lookupCompany("11222333000181", "unit-owner", fetcher);
  assert.equal(result.registry.status, "ATIVA");
  assert.equal("qsa" in result.registry, false);
  assert.equal("email" in result.registry, false);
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
