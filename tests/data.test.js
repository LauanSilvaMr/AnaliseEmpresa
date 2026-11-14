/**
 * GUIA DE LEITURA — tests/data.test.js
 * Função: Verificações de regressão: ranking inclui apenas publicadas, em ordem, e exclui reprovadas.
 * Efeitos: Executa verificações; testes de integração e navegador podem criar bancos e recursos
 *   temporários.
 * Manutenção: Acrescentar cenários de comportamento e falha. Não relaxar expectativas para esconder
 *   regressão; usar ambiente de teste isolado.
 * Mapa completo e limites: docs/GUIA-DO-CODIGO.md.
 */
import { csvCell } from "../src/csv.js";
import test from "node:test";
import assert from "node:assert/strict";
import {
  initialStartups,
  published,
  filterStartups,
  criteria,
  dateBR,
} from "../src/data.js";
const approvedFixtures = initialStartups.map((s) =>
  s.state === "PUBLICADA"
    ? {
        ...s,
        disecApproved: {
          evaluationId: s.id + "-synthetic",
          publishedAt: "2026-11-13T12:00:00Z",
          result: {
            complete: true,
            final: s.index,
            notes: { readiness: s.index },
          },
        },
      }
    : s,
);
test("ranking inclui apenas publicadas, em ordem, e exclui reprovadas", () => {
  const rows = published([
    ...approvedFixtures,
    { id: "invalid", state: "REPROVADA_TRIAGEM", index: 100 },
  ]);
  assert.deepEqual(
    rows.map((s) => s.index),
    [86, 78, 67, 46, 32],
  );
});
test("filtros combinam busca, setor e faixa sem incluir não publicadas", () => {
  assert.deepEqual(
    filterStartups(
      published(approvedFixtures),
      "bio",
      "Biotecnologia",
      "Estruturada",
    ).map((s) => s.name),
    ["BioLink"],
  );
  assert.equal(filterStartups(initialStartups, "inexistente").length, 0);
  assert.equal(
    filterStartups(initialStartups, "FORTALEZA")[0].name,
    "Nexo Medical",
  );
});
test("faixas são recebidas como fixtures sem cálculo pelo frontend", () => {
  assert.deepEqual(
    published(approvedFixtures).map((s) => s.maturity),
    ["Madura", "Estruturada", "Estruturada", "Em desenvolvimento", "Inicial"],
  );
});
test("catálogo ilustrativo apresenta 33 critérios em quatro dimensões", () => {
  assert.deepEqual(
    criteria.map((g) => g.length - 1),
    [8, 8, 9, 8],
  );
});

test("CSV escapa aspas e impede fórmulas de planilha em campos não confiáveis", () => {
  assert.equal(csvCell('Empresa "A"'), '"Empresa ""A"""');
  for (const value of ["=1+1", "+1", "-1", "@SUM(A1)", "  =1+1", "\tformula"])
    assert.ok(csvCell(value).startsWith("\"'"));
  assert.equal(csvCell(86), '"86"');
});

test("resultado sem aprovação nunca se torna oficial pela fixture legada", () => {
  assert.equal(published(initialStartups).length, 0);
  assert.equal(
    published([{ ...approvedFixtures[0], disecApproved: null }]).length,
    0,
  );
});

test("aprovação sem publicação não entra na classificação pública",()=>{const s=structuredClone(approvedFixtures[0]);delete s.disecApproved.publishedAt;assert.equal(published([s]).length,0);s.disecApproved.publishedAt="2026-11-13T12:00:00Z";assert.equal(published([s]).length,1);});
test("datas de relatórios aceitam dia, timestamp e Date; inválidas mostram ausência",()=>{for(const x of ["2026-11-13","2026-11-13T12:00:00Z",new Date("2026-11-13T12:00:00Z")])assert.equal(dateBR(x),"13/11/2026");for(const x of [null,undefined,"infinity","2026-02-31","inexistente"])assert.equal(dateBR(x),"—");});

test("nova aprovação não publicada preserva a referência publicada anterior",()=>{const old=approvedFixtures[0].disecApproved;const latest={...old,evaluationId:"new-unpublished",publishedAt:null};const record={...approvedFixtures[0],disecApproved:latest,disecPublished:old};assert.equal(published([record]).length,1);assert.equal(record.disecPublished.evaluationId,old.evaluationId);});
