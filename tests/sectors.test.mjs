/**
 * GUIA DE LEITURA — tests/sectors.test.mjs
 * Função: Verificações de regressão: catálogo amplo, sem duplicação e em ordem alfabética pt-BR.
 * Efeitos: Executa verificações; testes de integração e navegador podem criar bancos e recursos
 *   temporários.
 * Manutenção: Acrescentar cenários de comportamento e falha. Não relaxar expectativas para esconder
 *   regressão; usar ambiente de teste isolado.
 * Mapa completo e limites: docs/GUIA-DO-CODIGO.md.
 */
import { test } from "node:test";
import assert from "node:assert/strict";
import {
  sectorNames,
  sectorCollator,
  searchSectors,
  normalizeSector,
  filterSectorOptions,
} from "../shared/sectors.mjs";
test("catálogo amplo, sem duplicação e em ordem alfabética pt-BR", () => {
  assert.ok(sectorNames.length >= 100);
  assert.equal(new Set(sectorNames).size, sectorNames.length);
  assert.deepEqual(sectorNames, [...sectorNames].sort(sectorCollator.compare));
  for (const legacy of [
    "Saúde digital",
    "Medtech",
    "Biotecnologia",
    "Inteligência artificial",
  ])
    assert.ok(sectorNames.includes(legacy));
});
test("busca ignora acentos e caixa, aceita termos comuns e mantém a ordem", () => {
  assert.ok(searchSectors("SAUDE").includes("Saúde digital"));
  assert.deepEqual(searchSectors("fintech"), ["Finanças e pagamentos"]);
  assert.ok(searchSectors("agro").includes("Agricultura e agronegócio"));
  assert.ok(searchSectors("ia").includes("Inteligência artificial"));
  assert.deepEqual(searchSectors("xyz-inexistente"), []);
  assert.deepEqual(searchSectors(""), sectorNames);
});
test("normaliza setores e inclui setores personalizados nos filtros", () => {
  assert.equal(normalizeSector("saude digital"), "Saúde digital");
  assert.equal(
    normalizeSector(" Tecnologia  para apicultura "),
    "Tecnologia para apicultura",
  );
  for (const invalid of [
    "",
    null,
    "12",
    "<script>",
    "Setor\ninválido",
    "a".repeat(81),
  ])
    assert.equal(normalizeSector(invalid), null);
  const options = filterSectorOptions([
    { sector: "Tecnologia para apicultura" },
    { sector: "Medtech" },
  ]);
  assert.equal(options[0], "Todos os setores");
  assert.ok(options.includes("Tecnologia para apicultura"));
  assert.equal(options.filter((s) => s === "Medtech").length, 1);
});
