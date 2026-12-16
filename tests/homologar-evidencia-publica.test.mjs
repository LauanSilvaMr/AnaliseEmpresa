// 1.3 · Script de homologação da coleta pública: argumentos, relatório e flag só no processo. Sem rede, sem banco.
import { test } from "node:test";
import assert from "node:assert/strict";
import { cnpjValido, formatarRelatorio, lerCnpjs, montarRelatorio, MAX_CNPJS } from "../scripts/homologar-evidencia-publica.mjs";

test("lê a lista de CNPJs e recusa vazia, longa ou inválida", () => {
  assert.deepEqual(lerCnpjs(["--cnpjs=11.222.333/0001-81,11222333000181"]), ["11222333000181"]);
  assert.deepEqual(lerCnpjs(["--cnpjs", "11222333000181"]), ["11222333000181"]);
  assert.throws(() => lerCnpjs([]), /Informe os CNPJs/);
  assert.throws(() => lerCnpjs(["--cnpjs=11222333000182"]), /CNPJ inválido/);
  assert.throws(() => lerCnpjs(["--cnpjs=" + Array(MAX_CNPJS + 1).fill(0).map((_, i) => String(10 + i).padStart(14, "2")).join(",")]), /No máximo/);
  assert.equal(cnpjValido("11111111111111"), false);
});

test("relatório conta por fonte e por CNPJ, lista erros e tempo", () => {
  const r = montarRelatorio({
    cnpjs: ["11222333000181", "11444777000161"],
    resultado: {
      sugestoes: [{ cnpj: "11222333000181", fonte: "ANVISA" }, { cnpj: "11222333000181", fonte: "PNCP" }, { cnpj: "11222333000181", fonte: "ANVISA" }],
      falhas: [{ fonte: "PNCP", cnpj: "11444777000161", erro: "HTTP 503" }],
    },
    gravadas: 3,
    ms: 2500,
  });
  assert.deepEqual(r, {
    cnpjs: 2, evidencias: 3, gravadas: 3, porFonte: { ANVISA: 2, PNCP: 1 },
    porCnpj: { "11222333000181": 3, "11444777000161": 0 },
    erros: [{ fonte: "PNCP", cnpj: "11444777000161", erro: "HTTP 503" }], tempoMs: 2500,
  });
  const texto = formatarRelatorio(r);
  assert.match(texto, /Evidências encontradas: 3/);
  assert.match(texto, /ANVISA 2, PNCP 1/);
  assert.match(texto, /PNCP 11444777000161: HTTP 503/);
  assert.match(texto, /Tempo: 2\.5 s/);
});

test("importar o script não liga a flag no ambiente", () => {
  assert.equal(process.env.EVIDENCIA_PUBLICA_ATIVA, undefined);
});
