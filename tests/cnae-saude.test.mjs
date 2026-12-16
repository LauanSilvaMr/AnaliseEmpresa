// Item 3.3: CNAEs secundários e município IBGE no cadastro CNPJ, pista de vertical pelo CNAE e B5 sugerido
// pelo município. Tudo com fixture local (tests/fixtures), sem rede.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { lookupCompany } from "../server/startup-onboarding.mjs";
import { CNAE_SAUDE, CNAE_SAUDE_VERSAO, sugestaoB5PorMunicipio, verticaisPorCnae } from "../shared/cnae-saude.mjs";
import { bloqueioSugestoes, sugestaoValida, temJustificativaPropria } from "../shared/disec-suggestion.mjs";
import { alertasCoerencia } from "../shared/disec-coherence.mjs";
import { defaultMethod } from "../shared/disec-method.mjs";

const fixture = readFileSync(new URL("./fixtures/brasilapi-cnpj-saude.json", import.meta.url), "utf8");
const fetcher = async () => ({ ok: true, text: async () => fixture });

test("cadastro guarda CNAEs secundários (código e descrição) e município IBGE, sem QSA nem contatos", async () => {
  const { registry } = await lookupCompany("11222333000181", "unit-cnae", fetcher);
  assert.deepEqual(registry.cnaesSecundarios, [
    { codigo: "3250705", descricao: "Fabricação de materiais para medicina e odontologia" },
    { codigo: "6201501", descricao: "Desenvolvimento de programas de computador sob encomenda" },
  ]);
  for (const c of registry.cnaesSecundarios) assert.deepEqual(Object.keys(c).sort(), ["codigo", "descricao"]);
  assert.equal(registry.municipioIbge, "2304400");
  const texto = JSON.stringify(registry);
  for (const proibido of ["qsa", "socio", "Pessoa fictícia", "email", "nao-importar", "telefone", "8500000000"])
    assert.equal(texto.includes(proibido), false, proibido);
});

test("município IBGE inválido ou ausente fica vazio e CNAEs secundários ausentes viram lista vazia", async () => {
  const sem = JSON.stringify({ ...JSON.parse(fixture), codigo_municipio_ibge: "23044", cnaes_secundarios: undefined });
  const { registry } = await lookupCompany("11222333000181", "unit-cnae-2", async () => ({ ok: true, text: async () => sem }));
  assert.equal(registry.municipioIbge, "");
  assert.deepEqual(registry.cnaesSecundarios, []);
});

test("tabela CNAE → vertical: subclasses de 7 dígitos, verticais V1 a V6, versão registrada", () => {
  assert.match(CNAE_SAUDE_VERSAO, /^\d{4}\.\d{2}\.\d+$/);
  for (const [codigo, verticais] of Object.entries(CNAE_SAUDE)) {
    assert.match(codigo, /^\d{7}$/, codigo);
    assert.ok(verticais.length > 0 && verticais.every((v) => /^V[1-6]$/.test(v)), codigo);
  }
  const r = verticaisPorCnae({ cnae: "8640202", cnaesSecundarios: [{ codigo: "3250705" }, { codigo: "6201501" }, { codigo: "4711302" }] });
  assert.deepEqual(r.candidatas, ["V2", "V3", "V4"]);
  assert.deepEqual(r.origem.map((o) => [o.codigo, o.principal]), [["8640202", true], ["3250705", false], ["6201501", false]]);
  assert.equal(r.versao, CNAE_SAUDE_VERSAO);
  assert.deepEqual(verticaisPorCnae({ cnae: "4711302" }).candidatas, [], "CNAE fora da saúde não dá pista");
  // Software (6201-5) só vira V4 com contexto de saúde.
  assert.deepEqual(verticaisPorCnae({ cnae: "6201501" }).candidatas, [], "software sozinho não é saúde");
  assert.deepEqual(verticaisPorCnae({ cnae: "6201501" }, { setor: "Saúde digital" }).candidatas, ["V4"]);
  assert.deepEqual(verticaisPorCnae({ cnae: "6201501", cnaesSecundarios: [{ codigo: "8640202" }] }).candidatas, ["V2", "V4"]);
  assert.deepEqual(verticaisPorCnae(null).candidatas, []);
});

test("B5 pelo município: Fortaleza 4, Sobral 3, São Paulo sem sugestão", () => {
  const at = "2026-12-11T10:00:00.000Z";
  const fortaleza = sugestaoB5PorMunicipio("2304400", at);
  const sobral = sugestaoB5PorMunicipio("2312908", at);
  assert.equal(fortaleza.value, 4);
  assert.equal(sobral.value, 3);
  assert.equal(sugestaoB5PorMunicipio("3550308", at), null);
  assert.equal(sugestaoB5PorMunicipio("", at), null);
  assert.equal(sugestaoB5PorMunicipio("23044", at), null);
  for (const s of [fortaleza, sobral]) {
    assert.equal(s.suggested.rule, "b5-municipio-ibge");
    assert.equal(s.suggested.version, CNAE_SAUDE_VERSAO);
    assert.match(s.suggested.source, /IBGE/);
    assert.equal(s.suggested.at, at, "data da fonte = data da consulta ao cadastro");
    assert.ok(sugestaoValida(s.suggested, defaultMethod));
  }
});

test("B5 sugerido segue o fluxo de confirmação: texto automático não é justificativa e bloqueia até confirmar", () => {
  const s = sugestaoB5PorMunicipio("2304400", "2026-12-11T10:00:00.000Z");
  const nota = { id: "territory", value: s.value, filledBy: "startup", justification: s.justification, suggested: s.suggested };
  assert.equal(temJustificativaPropria(nota), false);
  assert.equal(bloqueioSugestoes([nota], defaultMethod)?.code, "UNCONFIRMED_SUGGESTION");
  assert.equal(bloqueioSugestoes([{ ...nota, filledBy: "analyst" }], defaultMethod), null, "confirmada");
  // Trocar 4 por 1 sem justificativa própria → divergência; com justificativa → ok.
  assert.equal(bloqueioSugestoes([{ ...nota, filledBy: "analyst", value: 1 }], defaultMethod)?.code, "SUGGESTION_DIVERGENCE");
  assert.equal(bloqueioSugestoes([{ ...nota, filledBy: "analyst", value: 1, justification: "Sede só no papel; opera em Recife." }], defaultMethod), null);
  // O texto automático também não conta como vínculo territorial no alerta de coerência B5 × UF.
  const payload = { scores: [{ ...nota, filledBy: "analyst" }], primaryVertical: "V2" };
  assert.ok(alertasCoerencia(payload, defaultMethod, { uf: "PE" }).some((a) => a.code === "COH-B5-UF"));
});
