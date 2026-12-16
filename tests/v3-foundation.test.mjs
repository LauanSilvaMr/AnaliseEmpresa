import assert from 'node:assert/strict';
import { mkdir, mkdtemp, rm } from 'node:fs/promises';
import { resolve } from 'node:path';
import { test } from 'node:test';
import { pathToFileURL } from 'node:url';
import { build } from 'esbuild';
import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';

async function compileTsModule(entryRelativePath, outfile) {
  await build({
    entryPoints: [resolve(import.meta.dirname, '..', entryRelativePath)],
    outfile,
    bundle: true,
    format: 'esm',
    platform: 'browser',
    jsx: 'automatic',
    external: ['react', 'react-dom', 'react/jsx-runtime'],
    logLevel: 'silent',
  });
  return import(pathToFileURL(outfile).href);
}

test('OverviewKpiGrid preserva estrutura, cores e sparklines da demonstração', async (t) => {
  const work = resolve(import.meta.dirname, '../work');
  await mkdir(work, { recursive: true });
  const tempDir = await mkdtemp(resolve(work, 'v3-unit-'));
  t.after(() => rm(tempDir, { recursive: true, force: true }));

  const [{ OverviewKpiGrid }, { buildOverviewKpiCards, DEMO_OVERVIEW_INDICATORS, DEMO_PENDING_APPROVALS_COUNT }] =
    await Promise.all([
      compileTsModule(
        'frontend/src/components/data-display/OverviewKpiCard.tsx',
        resolve(tempDir, 'kpi-card.mjs'),
      ),
      compileTsModule(
        'frontend/src/features/overview/overviewKpiPresets.ts',
        resolve(tempDir, 'kpi-presets.mjs'),
      ),
    ]);

  const demoCards = buildOverviewKpiCards(
    DEMO_OVERVIEW_INDICATORS,
    DEMO_PENDING_APPROVALS_COUNT,
    'demo',
  );
  const demoHtml = renderToStaticMarkup(React.createElement(OverviewKpiGrid, { cards: demoCards }));

  assert.match(demoHtml, /<section aria-label="Indicadores"/);
  assert.equal((demoHtml.match(/<article class="card"/g) ?? []).length, 4);
  assert.equal((demoHtml.match(/<svg aria-hidden="true" viewBox="0 0 120 32"/g) ?? []).length, 4);
  assert.doesNotMatch(demoHtml, /adtis-kpi-spark-empty/);
  assert.match(demoHtml, /Startups no ecossistema/);
  assert.match(demoHtml, /Análises em andamento/);
  assert.match(demoHtml, /Índice médio de maturidade/);
  assert.match(demoHtml, /Aguardando aprovação/);
  assert.match(demoHtml, /68 <span[^>]*>\/ 100<\/span>/);
  assert.match(demoHtml, /background:#dff1ea;color:#0f4a3f/);
  assert.match(demoHtml, /background:#eef3f1;color:#3d5853/);
  assert.match(demoHtml, /background:#fbead5;color:#7a4a0c/);

  const realCards = buildOverviewKpiCards(
    {
      startups: { valor: null, variacao: null },
      emAnalise: null,
      publicadas: 0,
      metaPublicadas: null,
      indiceMedio: { valor: null, variacao: null },
    },
    0,
    'real',
  );
  const realHtml = renderToStaticMarkup(React.createElement(OverviewKpiGrid, { cards: realCards }));

  assert.equal((realHtml.match(/<svg/g) ?? []).length, 0);
  assert.equal((realHtml.match(/class="adtis-kpi-spark-empty" role="note"/g) ?? []).length, 4);
  assert.equal((realHtml.match(/Histórico ainda indisponível/g) ?? []).length, 4);
  assert.equal(realCards[0].value, '—');
  assert.equal(realCards[0].badgeText, '—');
  assert.equal(realCards[2].value, '—');
  assert.equal(realCards[2].badgeText, '—');
});

test('sessionService aplica regras de apresentação sem elevar permissões nem aceitar contexto externo', async (t) => {
  const work = resolve(import.meta.dirname, '../work');
  await mkdir(work, { recursive: true });
  const tempDir = await mkdtemp(resolve(work, 'v3-session-'));
  t.after(() => rm(tempDir, { recursive: true, force: true }));

  const {
    canOpenInternalPage,
    getActiveRoleLabels,
    hasInternalCapability,
  } = await compileTsModule(
    'frontend/src/services/sessionService.ts',
    resolve(tempDir, 'session-service.mjs'),
  );

  assert.equal(canOpenInternalPage(null, 'overview'), false);

  const enterpriseSession = {
    actor: { id: 'usr-1', name: 'Gestor', role: 'ADMIN' },
    activeContext: { type: 'ENTERPRISE', startupId: 'st-1' },
    assignments: [
      { id: 'a1', role: 'GESTOR_STARTUP', context: 'ENTERPRISE', startupId: 'st-1' },
      { id: 'a2', role: 'ANALISTA', context: 'INTERNAL', revokedAt: null },
    ],
    capabilities: [{ context: 'INTERNAL', action: 'reports.read', scope: { type: 'GLOBAL' } }],
  };
  assert.equal(canOpenInternalPage(enterpriseSession, 'overview'), false);
  assert.equal(getActiveRoleLabels(enterpriseSession), 'Gestor empresarial');

  const internalSession = {
    actor: { id: 'usr-2', name: 'Analista', role: 'ANALISTA' },
    activeContext: { type: 'INTERNAL' },
    assignments: [
      { id: 'a1', role: 'ANALISTA', context: 'INTERNAL', revokedAt: null },
      { id: 'a2', role: 'SUPERADMIN', context: 'INTERNAL', revokedAt: '2026-11-01T00:00:00Z' },
    ],
    capabilities: [
      { context: 'INTERNAL', action: 'reports.read', scope: { type: 'GLOBAL' } },
      { context: 'INTERNAL', action: 'evaluation.read', scope: { type: 'STARTUP', id: 'st-1' } },
    ],
  };

  assert.equal(canOpenInternalPage(internalSession, 'overview'), true);
  assert.equal(canOpenInternalPage(internalSession, 'analyses'), true);
  assert.equal(canOpenInternalPage(internalSession, 'people'), false);
  assert.equal(hasInternalCapability(internalSession, 'evaluation.read', true), false);
  assert.equal(hasInternalCapability(internalSession, 'reports.read', true), true);
  assert.equal(getActiveRoleLabels(internalSession), 'Analista');
});
