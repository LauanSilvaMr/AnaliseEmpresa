// "A caminho do ranking" mostra as mesmas 8 etapas da fila da Central de Análises.
import test from "node:test";
import assert from "node:assert/strict";
import { ETAPAS_FLUXO, etapaDoFluxo, passosDoCaminho } from "../web-analytics/src/modules/ranking/utils/etapas.js";

test("o card usa as 8 etapas da Central, na mesma ordem", () => {
  assert.deepEqual(ETAPAS_FLUXO.map(([n]) => n), ["Dados", "N1", "Agenda", "N2 · DISEC", "Revisão", "Validação", "Confirmação", "Publicação"]);
});

test("empresa na N1 (etapa 2 do fluxo): Dados concluída, N1 atual, 6 pendentes", () => {
  const d = { situacao: "Sem avaliação", n1Concluida: false, etapa: etapaDoFluxo(2, "Sem avaliação", false) };
  const { passos, falta, etapa } = passosDoCaminho(d);
  assert.equal(etapa, 2);
  assert.equal(passos.length, 8);
  assert.deepEqual(passos.map((p) => (p.feito ? "f" : p.atual ? "c" : "-")).join(""), "fc------");
  assert.match(falta, /Etapa 2 de 8 · falta concluir N1/);
});

test("publicada: todas concluídas; sem registro do fluxo a etapa é estimada pela situação", () => {
  assert.equal(passosDoCaminho({ etapa: 8 }).passos.every((p) => p.feito), true);
  assert.equal(etapaDoFluxo(undefined, "Sem avaliação", false), 1);
  assert.equal(etapaDoFluxo(undefined, "Avaliada", true), 5);
  assert.equal(etapaDoFluxo(undefined, "No ranking", true), 8);
  assert.equal(etapaDoFluxo(4, "Sem avaliação", false), 4, "o registro do fluxo tem precedência");
});
