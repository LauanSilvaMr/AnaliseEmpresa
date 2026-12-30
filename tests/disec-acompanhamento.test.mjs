// 2.7 · Cruzamento trilha × marcos em 6 e 12 meses e supressão de grupos com menos de 5 (só contagens).
import test from "node:test";
import assert from "node:assert/strict";
import { cruzarTrilhaMarcos, painelEquidade, validarMarco } from "../shared/disec-acompanhamento.mjs";

const AGORA = Date.parse("2026-12-12T12:00:00Z");

test("cruzamento: por trilha, empresas com janela completa e com marco em 6 e 12 meses", () => {
  // 6 empresas Converter publicadas em jan/2025 (janelas de 6 e 12 meses completas) e 2 publicadas em out/2026.
  const publicadas = [
    ...Array.from({ length: 6 }, (_, i) => ({ startupId: `c${i}`, trilha: "Converter", publicadaEm: "2025-01-10T00:00:00Z" })),
    { startupId: "c6", trilha: "Converter", publicadaEm: "2026-10-01T00:00:00Z" },
    { startupId: "c7", trilha: "Converter", publicadaEm: "2026-10-01T00:00:00Z" },
    ...Array.from({ length: 3 }, (_, i) => ({ startupId: `n${i}`, trilha: "Nutrir", publicadaEm: "2025-01-10T00:00:00Z" })),
  ];
  const marcos = [
    ...["c0", "c1", "c2", "c3", "c4"].map((id) => ({ startupId: id, tipo: "PILOTO", data: "2025-05-01" })), // dentro de 6 meses
    { startupId: "c5", tipo: "CONTRATO", data: "2025-11-01" }, // entre 6 e 12 meses
    { startupId: "c6", tipo: "REGISTRO", data: "2026-11-01" }, // janela ainda aberta
    { startupId: "c0", tipo: "ADMISSAO", data: "2024-12-01" }, // antes da publicação: não conta
    { startupId: "n0", tipo: "PILOTO", data: "2025-03-01" },
    { startupId: "c1", tipo: "INVALIDO", data: "2025-03-01" },
  ];
  const r = Object.fromEntries(cruzarTrilhaMarcos({ publicadas, marcos, agora: AGORA }).map((x) => [x.trilha, x]));
  assert.deepEqual(r.Converter.empresas, { total: 8, rotulo: "8" });
  assert.deepEqual(r.Converter.meses6, { elegiveis: { total: 6, rotulo: "6" }, comMarco: { total: 5, rotulo: "5" } });
  assert.deepEqual(r.Converter.meses12, { elegiveis: { total: 6, rotulo: "6" }, comMarco: { total: 6, rotulo: "6" } });
  assert.deepEqual(r.Nutrir.empresas, { total: null, rotulo: "menos de 5" }, "grupo pequeno suprimido");
  assert.deepEqual(r.Nutrir.meses6.comMarco, { total: null, rotulo: "menos de 5" });
  assert.equal(r.Desenvolver.empresas.total, null);
});

test("painel de equidade: distribuição por vertical, município e porte com grupos < 5 suprimidos", () => {
  const linhas = [
    ...Array.from({ length: 5 }, (_, i) => ({ vertical: "V2", municipio: "Fortaleza", porte: "Microempresa (ME)", nota: 60 + i * 5, trilha: i < 3 ? "Converter" : "Nutrir" })),
    { vertical: "V4", municipio: "Sobral", porte: "", nota: 50, trilha: "Nutrir" },
    { vertical: "V4", municipio: "Fortaleza", porte: "MEI", nota: 70, trilha: "Converter" },
  ];
  const p = painelEquidade(linhas);
  const v2 = p.vertical.find((g) => g.grupo === "V2");
  assert.deepEqual(v2, { grupo: "V2", total: 5, rotulo: "5", notaMedia: 70, porTrilha: { Converter: 3, Desenvolver: 0, Conectar: 0, Nutrir: 2 } });
  assert.deepEqual(p.vertical.find((g) => g.grupo === "V4"), { grupo: "V4", total: null, rotulo: "menos de 5", notaMedia: null, porTrilha: null });
  assert.equal(p.municipio.find((g) => g.grupo === "Fortaleza").total, 6);
  assert.equal(p.municipio.find((g) => g.grupo === "Sobral").total, null);
  assert.ok(p.porte.some((g) => g.grupo === "Não informado" && g.total === null), "porte em branco vira 'Não informado'");
  assert.equal(JSON.stringify(p).includes("50"), false, "nota individual de grupo pequeno não vaza");
});

test("marco lançado pela equipe: tipo, data não futura e fonte obrigatória", () => {
  assert.deepEqual(validarMarco({ kind: "PILOTO", occurredOn: "2026-11-30", source: " https://exemplo.test/piloto " }, AGORA), { kind: "PILOTO", occurredOn: "2026-11-30", source: "https://exemplo.test/piloto" });
  for (const ruim of [{ kind: "X", occurredOn: "2026-11-30", source: "doc" }, { kind: "PILOTO", occurredOn: "2027-01-01", source: "doc" }, { kind: "PILOTO", occurredOn: "2026-02-30", source: "doc" }, { kind: "PILOTO", occurredOn: "2026-11-30", source: "" }])
    assert.throws(() => validarMarco(ruim, AGORA), (e) => e.code === "INVALID_MILESTONE");
});
