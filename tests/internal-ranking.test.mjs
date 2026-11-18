import test from "node:test";
import assert from "node:assert/strict";
import { buildInternalRanking } from "../server/internal-ranking.mjs";

test("ranking interno inclui preliminares e incompletas sem promover publicação", () => {
  const rows = [
    {
      id: "a",
      name: "A",
      sector: "Medtech",
      city: "Fortaleza",
      state: "EM_AUDITORIA",
      evaluation: {
        id: "ea",
        methodVersion: 2,
        result: { complete: true, final: 85, status: "Converter" },
      },
      flags: 0,
    },
    {
      id: "b",
      name: "B",
      state: "EM_REVISAO",
      evaluation: {
        id: "eb",
        methodVersion: 2,
        result: { complete: true, final: 95, status: "Converter" },
      },
      flags: 1,
    },
    {
      id: "c",
      name: "C",
      state: "EM_TRIAGEM",
      evaluation: {
        id: "ec",
        methodVersion: 2,
        result: { complete: false, final: null },
      },
      flags: 0,
    },
    { id: "d", name: "D", state: "PUBLICADA", legacyIndex: 99, flags: 0 },
  ];
  const ranked = buildInternalRanking(rows);
  assert.equal(ranked.length, 4);
  assert.equal(ranked.find((r) => r.id === "a").status, "PRELIMINAR");
  assert.equal(ranked.find((r) => r.id === "a").position, 2);
  assert.equal(ranked.find((r) => r.id === "b").status, "PENDENCIA");
  assert.equal(ranked.find((r) => r.id === "b").position, 1);
  assert.equal(ranked.find((r) => r.id === "c").score, null);
  assert.equal(ranked.find((r) => r.id === "c").position, null);
  assert.equal(ranked.find((r) => r.id === "d").position, null);
  assert.equal(rows[0].evaluation.result.final, 85);
});
test("aprovação e revisão são distintas; posição não mistura versões nem aceita números inválidos", () => {
  const rows = [
    {
      id: "a",
      name: "A",
      state: "CONCLUIDA",
      evaluation: {
        id: "ea",
        methodVersion: 1,
        approved: true,
        result: { complete: true, final: 0, status: "Nutrir" },
      },
    },
    {
      id: "b",
      name: "B",
      state: "EM_REVISAO",
      evaluation: {
        id: "eb",
        methodVersion: 2,
        result: { complete: true, final: 90, status: "Converter" },
      },
    },
    {
      id: "c",
      name: "C",
      evaluation: {
        id: "ec",
        methodVersion: 2,
        result: { complete: true, final: Infinity },
      },
    },
  ];
  const ranked = buildInternalRanking(rows);
  assert.equal(ranked.find((r) => r.id === "a").status, "PUBLICADO");
  assert.equal(ranked.find((r) => r.id === "a").score, 0);
  assert.equal(ranked.find((r) => r.id === "a").position, 1);
  assert.equal(ranked.find((r) => r.id === "b").status, "EM_REVISAO");
  assert.equal(ranked.find((r) => r.id === "b").position, 1);
  assert.equal(ranked.find((r) => r.id === "c").position, null);
});
