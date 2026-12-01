import assert from 'node:assert/strict';
import { mkdir, mkdtemp, readdir, readFile, rm } from 'node:fs/promises';
import { resolve } from 'node:path';
import { test } from 'node:test';
import { pathToFileURL } from 'node:url';
import { build } from 'esbuild';

async function compileTsModule(entryRelativePath, outfile) {
  await build({
    entryPoints: [resolve(import.meta.dirname, '..', entryRelativePath)],
    outfile,
    bundle: true,
    format: 'esm',
    platform: 'browser',
    logLevel: 'silent',
  });
  return import(pathToFileURL(outfile).href);
}

test('360.12 unit: portfolioMetrics e CSV escaping', async (t) => {
  const work = resolve(import.meta.dirname, '../work');
  await mkdir(work, { recursive: true });
  const tempDir = await mkdtemp(resolve(work, 'v3-360-unit-'));
  t.after(() => rm(tempDir, { recursive: true, force: true }));

  const metrics = await compileTsModule(
    'frontend/src/features/portfolio/portfolioMetrics.ts',
    resolve(tempDir, 'metrics.mjs'),
  );

  const sampleApi = [
    {
      id: 'emp-1',
      name: '=HYPERLINK("http://evil")',
      sector: 'Soluções Digitais',
      city: 'Recife',
      verticalCode: 'V4',
      state: 'PUBLISHED',
      analysisId: 'an-1',
      responsible: 'Marina Costa',
      createdAt: '2026-10-10T10:00:00.000Z',
      activePlans: 1,
      pendingItems: [
        { id: 'p-1', title: 'Pendência 1', type: 'Doc', severity: 'HIGH', dueAt: null, blocking: true },
      ],
      disecPublished: {
        evaluationId: 'ev-1',
        publishedAt: '2026-10-12T10:00:00.000Z',
        methodVersion: 2,
        result: {
          complete: true,
          final: 4.5,
          status: 'Converter',
          notes: { maturity: 4.5, alignment: 4.5, readiness: 4.5 },
        },
      },
    },
    {
      id: 'emp-2',
      name: 'BioSul Diagnóstico',
      sector: 'Saúde',
      city: 'Olinda',
      verticalCode: 'V2',
      state: 'WAIT',
      analysisId: 'an-2',
      responsible: '',
      createdAt: '2026-11-01T10:00:00.000Z',
      activePlans: 0,
      pendingItems: [],
      disecPublished: null,
    },
  ];

  const rows = metrics.buildPortfolioRows(sampleApi);
  assert.equal(rows.length, 2);

  const summary = metrics.summarizePortfolio(rows);
  assert.equal(summary.total, 2);
  assert.equal(summary.published, 1);
  assert.equal(summary.unpublished, 1);
  assert.equal(summary.withPending, 1);
  assert.equal(summary.criticalPending, 1);
  assert.equal(summary.unassigned, 1);

  const filtered = metrics.filterPortfolioRows(rows, {
    q: 'biosul',
    vertical: 'V2',
    classification: 'all',
    operationalStatus: 'all',
    analyst: 'all',
    attention: 'noeval',
    sort: 'name',
  });
  assert.equal(filtered.length, 1);
  assert.equal(filtered[0].id, 'emp-2');

  // Formula-injection hardening
  assert.equal(metrics.safeCsvCell('=CMD()'), '"\'=CMD()"');
  assert.equal(metrics.safeCsvCell('+1+2'), '"\'+1+2"');
  assert.equal(metrics.safeCsvCell('@SUM(A1)'), '"\'@SUM(A1)"');
  const csv = metrics.buildPortfolioCsv(rows);
  assert.match(csv, /'=HYPERLINK/);
});

test('360.12 unit: portfolioPermissions valida escopo por contexto e empresa', async (t) => {
  const work = resolve(import.meta.dirname, '../work');
  await mkdir(work, { recursive: true });
  const tempDir = await mkdtemp(resolve(work, 'v3-360-perms-'));
  t.after(() => rm(tempDir, { recursive: true, force: true }));

  const perms = await compileTsModule(
    'frontend/src/features/portfolio/portfolioPermissions.ts',
    resolve(tempDir, 'perms.mjs'),
  );

  // Enterprise session must never unlock internal portfolio actions
  const enterpriseSession = {
    authenticated: true,
    activeContext: { type: 'ENTERPRISE', startupId: 'emp-1', role: 'GESTOR_STARTUP' },
    capabilities: [
      { context: 'INTERNAL', action: 'workflow.read', scope: { type: 'GLOBAL' } },
      { context: 'ENTERPRISE', action: 'startup.read', scope: { type: 'STARTUP', id: 'emp-1' } },
    ],
  };
  assert.equal(perms.canCompanyAction(enterpriseSession, 'workflow.read', 'emp-1'), false);

  // Scoped internal analyst must only see scoped company actions
  const scopedInternalSession = {
    authenticated: true,
    activeContext: { type: 'INTERNAL', role: 'ANALISTA' },
    capabilities: [
      { context: 'INTERNAL', action: 'startup.read', scope: { type: 'STARTUP', id: 'emp-1' } },
      { context: 'INTERNAL', action: 'workflow.read', scope: { type: 'STARTUP', id: 'emp-1' } },
      { context: 'INTERNAL', action: 'evaluation.read', scope: { type: 'GLOBAL' } },
    ],
  };

  assert.equal(perms.canCompanyAction(scopedInternalSession, 'workflow.read', 'emp-1'), true);
  assert.equal(perms.canCompanyAction(scopedInternalSession, 'workflow.read', 'emp-2'), false);
  assert.equal(perms.canCompanyAction(scopedInternalSession, 'evaluation.read', 'emp-2'), true);

  const tabsEmp1 = perms.buildCompanyTabs(scopedInternalSession, 'emp-1');
  const tabsEmp2 = perms.buildCompanyTabs(scopedInternalSession, 'emp-2');
  assert.equal(tabsEmp1.find((tab) => tab.id === 'plano')?.enabled, true);
  assert.equal(tabsEmp2.find((tab) => tab.id === 'plano')?.enabled, false);
  assert.equal(tabsEmp2.find((tab) => tab.id === 'avaliacoes')?.enabled, true);
});

test('360.13.1 unit: uploadEvidenceFile envia documentId e rotas usam /pages/portal-empresa.html', async (t) => {
  const work = resolve(import.meta.dirname, '../work');
  await mkdir(work, { recursive: true });
  const tempDir = await mkdtemp(resolve(work, 'v3-360-service-'));
  t.after(() => rm(tempDir, { recursive: true, force: true }));

  const service = await compileTsModule(
    'frontend/src/features/portfolio/portfolioService.ts',
    resolve(tempDir, 'service.mjs'),
  );

  // Guard against broken routes / legacy payload key regressions across all portfolio TS/TSX files
  const portfolioDir = resolve(import.meta.dirname, '../frontend/src/features/portfolio');
  const queue = [portfolioDir];
  while (queue.length > 0) {
    const current = queue.pop();
    const entries = await readdir(current, { withFileTypes: true });
    for (const entry of entries) {
      const full = resolve(current, entry.name);
      if (entry.isDirectory()) {
        queue.push(full);
      } else if (/\.(ts|tsx)$/.test(entry.name)) {
        const src = await readFile(full, 'utf8');
        assert.equal(src.includes('/pages/empresa.html'), false, `Destino inexistente em ${entry.name}`);
        assert.equal(src.includes('documentRequestId'), false, `Campo inválido documentRequestId em ${entry.name}`);
      }
    }
  }

  const capturedBodies = [];
  const origFetch = globalThis.fetch;
  globalThis.fetch = async (_url, init) => {
    capturedBodies.push(JSON.parse(String(init?.body ?? '{}')));
    return new Response(JSON.stringify({ id: 'file-1', name: 'prova.pdf', size: 4, mime: 'application/pdf' }), {
      status: 201,
      headers: { 'Content-Type': 'application/json' },
    });
  };
  t.after(() => {
    globalThis.fetch = origFetch;
  });

  const pdfFile = new File([new Uint8Array([37, 80, 68, 70])], 'comprovante.pdf', {
    type: 'application/pdf',
  });

  await assert.rejects(() => service.uploadEvidenceFile(pdfFile, {}), /destino válido/);
  await assert.rejects(
    () => service.uploadEvidenceFile(pdfFile, { taskId: 't-1', documentId: 'd-1' }),
    /destino válido/,
  );

  await service.uploadEvidenceFile(pdfFile, { documentId: 'doc-uuid-1' });
  await service.uploadEvidenceFile(pdfFile, { taskId: 'task-uuid-1' });

  assert.equal(capturedBodies.length, 2);
  assert.equal(capturedBodies[0].documentId, 'doc-uuid-1');
  assert.equal('documentRequestId' in capturedBodies[0], false);
  assert.equal(capturedBodies[1].taskId, 'task-uuid-1');
});
