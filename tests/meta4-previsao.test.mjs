// Item 4.3: previsão da Meta 4 pelo ritmo das últimas 8 semanas e mapa de lacunas por vertical.
import { test } from "node:test";
import assert from "node:assert/strict";
import { mapaLacunas, previsaoMeta4, semanasAte } from "../shared/meta4-previsao.mjs";

test("2 admissões/semana e 10 semanas → chegam 20", () => {
  const p = previsaoMeta4({ admissoesPorSemana: [2, 2, 2, 2, 2, 2, 2, 2], admitidas: 5, meta: 30, semanasRestantes: 10 });
  assert.equal(p.ritmo, 2);
  assert.equal(p.chegam, 20);
  assert.equal(p.faltam, 25);
  assert.equal(p.atinge, false);
  assert.match(p.explicacao.join(" "), /Faltam 25 admissão\(ões\).*chegam 20|chegam 20[\s\S]*Faltam 25/);
  const ok = previsaoMeta4({ admissoesPorSemana: [2, 2, 2, 2, 2, 2, 2, 2], admitidas: 12, meta: 30, semanasRestantes: 10 });
  assert.equal(ok.atinge, true);
});

test("usa só as últimas 8 semanas e não arredonda para cima", () => {
  const p = previsaoMeta4({ admissoesPorSemana: [9, 9, 1, 1, 1, 1, 2, 2, 2, 2], semanasRestantes: 3 });
  assert.equal(p.ritmo, 1.5);
  assert.equal(p.chegam, 4, "1,5 × 3 = 4,5 → 4");
  assert.equal(p.faltam, null);
  assert.match(p.explicacao.join(" "), /não configurada/);
  const f = previsaoMeta4({ admissoesPorSemana: [1], semanasRestantes: 1, funil: [{ etapa: "N1", emAndamento: 10, taxaAteAdmissao: 0.25 }] });
  assert.deepEqual(f.funil, [{ etapa: "N1", emAndamento: 10, taxaAteAdmissao: 0.25, esperadas: 2 }]);
});

test("semanas até o prazo", () => {
  assert.equal(semanasAte("2026-12-11T12:00:00Z", "2027-03-31"), 15);
  assert.equal(semanasAte("2027-04-01T12:00:00Z", "2027-03-31"), 0);
});

test("mapa de lacunas por vertical e etapa destaca 0 ou 1 candidata", () => {
  const m = mapaLacunas([
    { vertical: "V2", etapa: "N1", n: 3 }, { vertical: "V2", etapa: "N2", n: 1 },
    { vertical: "V4", etapa: "N1", n: 1 },
  ], { V2: 5, V4: 3 });
  const v = Object.fromEntries(m.map((x) => [x.vertical, x]));
  assert.deepEqual(v.V2, { vertical: "V2", porEtapa: { N1: 3, N2: 1 }, total: 4, meta: 5, falta: 1, destaque: false });
  assert.equal(v.V4.destaque, true);
  assert.equal(v.V1.total, 0);
  assert.equal(v.V1.destaque, true);
  assert.equal(v.V1.meta, null);
  assert.equal(m.length, 6);
});

test("montagem da rota com histórico fixo: 2 publicações por semana em 8 semanas, meta 40", async () => {
  const { montarPrevisaoMeta4 } = await import("../shared/meta4-previsao.mjs");
  const hoje = new Date("2026-12-11T12:00:00Z");
  const dia = 86400000;
  const publicacoes = Array.from({ length: 8 }, (_, s) => [1, 3].map((d) => new Date(hoje.getTime() - (s * 7 + d) * dia).toISOString())).flat();
  const linhas = [{ vertical: "V2", etapa: 2 }, { vertical: "V2", etapa: 4 }, { vertical: "V4", etapa: 8 }, { vertical: "VERIFICAR", etapa: 1 }];
  const r = montarPrevisaoMeta4({ publicacoes, linhas, targets: { global: 40, verticais: { V2: 5 } }, hoje });
  assert.deepEqual(r.admissoesPorSemana, [2, 2, 2, 2, 2, 2, 2, 2]);
  assert.equal(r.previsao.ritmo, 2);
  assert.equal(r.previsao.semanas, 15);
  assert.equal(r.previsao.chegam, 30);
  assert.equal(r.previsao.faltam, 24, "40 − 16 já publicadas");
  assert.equal(r.previsao.atinge, true);
  const v2 = r.quadro.find((q) => q.vertical === "V2");
  assert.deepEqual(v2.porEtapa, { N1: 1, N2: 1, Publicada: 0 });
  assert.equal(v2.meta, 5);
  assert.equal(v2.falta, 3);
  assert.equal(r.semVertical, 1);
  // Sem meta cadastrada: nada inventado.
  const sem = montarPrevisaoMeta4({ publicacoes, linhas, targets: {}, hoje });
  assert.equal(sem.metaDefinida, false);
  assert.equal(sem.previsao.faltam, null);
  assert.ok(sem.quadro.every((q) => q.meta === null));
});
