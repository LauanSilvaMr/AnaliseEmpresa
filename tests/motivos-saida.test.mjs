// Item 5.2: saída sem motivo é recusada e o agregado esconde grupos com menos de 5.
import { test } from "node:test";
import assert from "node:assert/strict";
import { agregadoMotivos, MENOS_DE_5, validarMotivoSaida } from "../shared/motivos-saida.mjs";

test("saída sem motivo ou com motivo fora da lista é recusada", () => {
  for (const e of [undefined, {}, { motivo: "" }, { motivo: "OUTRO" }])
    assert.throws(() => validarMotivoSaida(e), (err) => err.code === "EXIT_REASON_REQUIRED");
  assert.throws(() => validarMotivoSaida({ motivo: "DESISTIU", texto: "x".repeat(281) }), (err) => err.code === "EXIT_REASON_TEXT");
  assert.deepEqual(validarMotivoSaida({ motivo: "SEM_RETORNO", texto: "  três contatos sem resposta  " }), { motivo: "SEM_RETORNO", texto: "três contatos sem resposta", versao: 1 });
  assert.deepEqual(validarMotivoSaida({ motivo: "DESISTIU" }), { motivo: "DESISTIU", texto: "", versao: 1 });
});

test("agregado mostra só grupos com 5 ou mais", () => {
  const saidas = [
    ...Array(6).fill({ motivo: "DESISTIU", vertical: "V2" }),
    ...Array(3).fill({ motivo: "DESISTIU", vertical: "V4" }),
    ...Array(4).fill({ motivo: "NAO_ELEGIVEL", vertical: "V1", texto: "não deve aparecer" }),
  ];
  const a = agregadoMotivos(saidas);
  const m = Object.fromEntries(a.porMotivo.map((x) => [x.motivo, x]));
  assert.equal(m.DESISTIU.total, 9);
  assert.equal(m.NAO_ELEGIVEL.total, null);
  assert.equal(m.NAO_ELEGIVEL.rotulo, MENOS_DE_5);
  assert.equal(m.SEM_RETORNO.rotulo, MENOS_DE_5, "zero também é 'menos de 5'");
  const mv = Object.fromEntries(a.porMotivoEVertical.map((x) => [`${x.motivo}|${x.vertical}`, x]));
  assert.equal(mv["DESISTIU|V2"].total, 6);
  assert.equal(mv["DESISTIU|V4"].total, null);
  assert.equal(mv["NAO_ELEGIVEL|V1"].rotulo, MENOS_DE_5);
  assert.equal(JSON.stringify(a).includes("não deve aparecer"), false, "texto livre fora do relatório");
});
