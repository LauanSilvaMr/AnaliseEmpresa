import test from "node:test";
import assert from "node:assert/strict";
import { SETORES_ADTIS, segmentoDe, setorDe, segmentosDoSetor } from "../shared/setores-adtis.mjs";

test("dois setores: Saúde e Desenvolvimento tecnológico e inovação", () => {
  assert.deepEqual(SETORES_ADTIS, ["Saúde", "Desenvolvimento tecnológico e inovação"]);
});
test("segmento é a atividade da empresa, nunca o CNAE", () => {
  assert.equal(segmentoDe("7210000"), "");
  assert.equal(segmentoDe("outro segmento da saude"), "Outro segmento da saúde");
  assert.equal(setorDe("Outro segmento da saúde"), "Saúde");
  assert.equal(setorDe("Software e plataformas digitais"), "Desenvolvimento tecnológico e inovação");
  assert.equal(setorDe("Saúde digital"), "Saúde");
  assert.ok(segmentosDoSetor("Saúde").includes("Telessaúde e telemedicina"));
});
test("Central: setor e segmento só aceitam a lista e o segmento precisa ser do setor", async () => {
  const { campoValido } = await import("../shared/analysis-flow.mjs");
  assert.equal(campoValido("setor", "Tecnologia"), false);
  assert.equal(campoValido("setor", "Saúde"), true);
  assert.equal(campoValido("segmento", "7210000", { setor: "Saúde" }), false);
  assert.equal(campoValido("segmento", "Biotecnologia em saúde", { setor: "Saúde" }), true);
  assert.equal(campoValido("segmento", "Biotecnologia em saúde", { setor: "Desenvolvimento tecnológico e inovação" }), false);
});
