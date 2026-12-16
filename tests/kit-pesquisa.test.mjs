// 3.3 · Kit de pesquisa da N1: links com CNPJ e nome (só abrir, sem raspar) e fontes consultadas gravadas na nota.
import test from "node:test";
import assert from "node:assert/strict";
import { alternarConsulta, consultasValidas, linksDePesquisa } from "../shared/kit-pesquisa.mjs";
import { forcaDerivada } from "../shared/disec-evidence-strength.mjs";
import { calculatePreliminary, defaultMethod } from "../shared/disec-method.mjs";

test("links abrem a busca preenchida pelo CNPJ e pelo nome", () => {
  const l = Object.fromEntries(linksDePesquisa({ cnpj: "11.222.333/0001-81", nome: "BioSaúde Ltda", cidade: "Fortaleza" }).map((x) => [x.id, x]));
  assert.equal(l.anvisa.url, "https://consultas.anvisa.gov.br/#/saude/q/?cnpj=11222333000181");
  assert.equal(l.pncp.url, "https://pncp.gov.br/app/contratos?q=11222333000181");
  assert.match(l.web.url, /q=%22BioSa%C3%BAde%20Ltda%22%20Fortaleza$/);
  assert.match(l.inpi.dica, /11222333000181/);
  assert.ok(l.perfis.rotulo.includes("só a conclusão"));
  assert.deepEqual(linksDePesquisa({ cnpj: "123", nome: "" }), [], "sem CNPJ válido nem nome, nenhum link");
});

test("fonte consultada fica gravada com a data e, oficial com evidência, vira força fonte oficial", () => {
  const c = alternarConsulta([], "ANVISA", "2026-12-12");
  assert.deepEqual(c, [{ fonte: "ANVISA", em: "2026-12-12" }]);
  assert.deepEqual(alternarConsulta(c, "ANVISA", "2026-12-13"), [], "desmarcar remove");
  const nota = { id: "regulatory", value: 3, filledBy: "analyst", justification: "", evidence: "Protocolo 25351.000000/2026", consultas: c };
  assert.equal(forcaDerivada(nota), "fonte_oficial");
  assert.equal(forcaDerivada({ ...nota, evidence: "" }), null, "sem evidência, marcar a fonte não basta");
  assert.equal(forcaDerivada({ ...nota, consultas: [{ fonte: "Site", em: "2026-12-12" }] }), null);
  const ids = defaultMethod.criteria.map((x) => x.id);
  const payload = (extra) => ({ scores: ids.map((id) => ({ id, value: null, filledBy: null, justification: "", evidence: "", ...(id === "regulatory" ? extra : {}) })), primaryVertical: "", secondaryVerticals: [], verticalReason: "", interviewDate: "", participants: "" });
  assert.doesNotThrow(() => calculatePreliminary(payload({ value: 3, filledBy: "analyst", consultas: c }), defaultMethod));
  assert.ok(consultasValidas(undefined) && consultasValidas(c));
  assert.ok(!consultasValidas([{ fonte: "ANVISA", em: "12/12/2026" }]), "data fora do formato");
  assert.ok(!consultasValidas([{ fonte: "ANVISA", em: "2026-12-12", perfil: "x" }]), "nada além de fonte e data (minimização)");
  assert.ok(!consultasValidas(Array.from({ length: 11 }, () => ({ fonte: "Site", em: "2026-12-12" }))));
});
