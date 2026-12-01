import assert from 'node:assert/strict';
import { existsSync } from 'node:fs';
import { mkdir, readFile, stat } from 'node:fs/promises';
import { createServer } from 'node:http';
import { extname, join, resolve, sep } from 'node:path';
import { test } from 'node:test';
import { chromium } from 'playwright';

const MIME_TYPES = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.mjs': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.ico': 'image/x-icon',
};

const VISUAL_SESSION = {
  authenticated: true,
  activeContext: { type: 'INTERNAL', role: 'ANALISTA' },
  contexts: [{ type: 'INTERNAL', role: 'ANALISTA' }],
  actor: { id: 'usr-analista-1', name: 'Marina Costa', role: 'ANALISTA' },
  capabilities: [
    'startup.read',
    'startup.profile.write',
    'startup.owner.transfer',
    'role.grant',
    'evaluation.read',
    'ranking.read',
    'workflow.read',
    'workflow.manage',
    'document.read',
    'document.request',
    'document.review',
    'document.manage',
    'reports.read',
  ].map((action) => ({ context: 'INTERNAL', action, scope: { type: 'GLOBAL' } })),
};

const VISUAL_STARTUPS = [
  {
    id: 'st-bio-01',
    name: 'NorteBio Diagnósticos',
    sector: 'Saúde Digital & Diagnóstico',
    city: 'Recife',
    vertical: 'V1',
    verticalCode: 'V1',
    state: 'PE',
    currentAnalysisState: 'PUBLISHED',
    analysisId: 'an-01',
    responsible: 'Marina Costa',
    createdAt: '2026-09-10T12:00:00.000Z',
    campaignOrigin: 'Ciclo 2026',
    activePlans: 1,
    pendingItems: [
      {
        id: 'pend-1',
        title: 'Anexar balancete Q3',
        label: 'Anexar balancete Q3',
        type: 'Documento',
        priority: 'Alta',
        responsible: 'Marina Costa',
        dueAt: '2026-12-15T23:59:59.000Z',
        blocking: true,
      },
    ],
    disecPublished: {
      evaluationId: 'eval-01',
      publishedAt: '2026-10-22T14:00:00.000Z',
      methodVersion: 2,
      result: {
        final: 4.15,
        route: 'Desenvolver',
        notes: { maturity: 4.1, alignment: 4.3, readiness: 4.05 },
        explanation: 'Tração inicial validada em hospitais regionais.',
      },
    },
  },
  {
    id: 'st-agro-02',
    name: 'AgroSense Irrigação',
    sector: 'Agrotech Sustentável',
    city: 'Petrolina',
    vertical: 'V2',
    verticalCode: 'V2',
    state: 'PE',
    currentAnalysisState: 'PUBLISHED',
    analysisId: 'an-02',
    responsible: 'Carlos Nogueira',
    createdAt: '2026-08-05T10:00:00.000Z',
    campaignOrigin: 'Ciclo 2026',
    activePlans: 1,
    pendingItems: [],
    disecPublished: {
      evaluationId: 'eval-02',
      publishedAt: '2026-10-18T11:00:00.000Z',
      methodVersion: 2,
      result: {
        final: 4.62,
        route: 'Converter',
        notes: { maturity: 4.5, alignment: 4.7, readiness: 4.66 },
        explanation: 'Solidez operacional e contratos B2B recorrentes.',
      },
    },
  },
];

async function startDistServer(distDir) {
  const base = resolve(distDir);
  const server = createServer(async (req, res) => {
    try {
      const urlPath = new URL(req.url ?? '/', 'http://127.0.0.1').pathname;
      const requested = decodeURIComponent(urlPath === '/' ? '/index.html' : urlPath);
      const full = resolve(base, `.${requested}`);
      if (full !== base && !full.startsWith(base + sep)) {
        res.writeHead(403);
        res.end('Forbidden');
        return;
      }
      const info = await stat(full);
      if (!info.isFile()) {
        throw new Error('Not a file');
      }
      const content = await readFile(full);
      res.writeHead(200, {
        'Content-Type': MIME_TYPES[extname(full)] ?? 'application/octet-stream',
        'Cache-Control': 'no-cache',
      });
      res.end(content);
    } catch {
      res.writeHead(404, { 'Content-Type': 'text/plain; charset=utf-8' });
      res.end('Not found');
    }
  });
  await new Promise((resolveListen) => server.listen(0, '127.0.0.1', resolveListen));
  const address = server.address();
  return {
    origin: `http://127.0.0.1:${address.port}`,
    close: () => new Promise((resolveClose) => server.close(resolveClose)),
  };
}

function attachDiagnostics(page, { allow404Session = false } = {}) {
  const errors = [];
  page.on('pageerror', (err) => errors.push(`pageerror: ${err.message}`));
  page.on('console', (msg) => {
    if (msg.type() !== 'error') return;
    const text = msg.text();
    if (
      text.includes('net::ERR_INTERNET_DISCONNECTED') ||
      (allow404Session && text.includes('status of 404'))
    ) {
      return;
    }
    errors.push(`console.error: ${text}`);
  });
  page.on('requestfailed', (req) => {
    const url = req.url();
    const errorText = req.failure()?.errorText ?? '';
    if (
      url.startsWith('https://fonts.googleapis.com') ||
      url.startsWith('https://fonts.gstatic.com') ||
      errorText === 'net::ERR_ABORTED'
    ) {
      return;
    }
    errors.push(`requestfailed: ${url} (${errorText})`);
  });
  page.on('response', (res) => {
    const url = res.url();
    if (
      url.startsWith('http://127.0.0.1') &&
      res.status() >= 400 &&
      !(allow404Session && url.includes('/api/'))
    ) {
      errors.push(`http ${res.status()}: ${url}`);
    }
  });
  return errors;
}

async function installV3VisualApiMock(page) {
  await page.route('**/api/**', async (route) => {
    const url = new URL(route.request().url());
    const p = url.pathname;
    const json = (body, status = 200) =>
      route.fulfill({
        status,
        contentType: 'application/json; charset=utf-8',
        body: JSON.stringify(body),
      });

    if (p === '/api/session') return json(VISUAL_SESSION);
    if (p === '/api/startups') return json({ items: VISUAL_STARTUPS });
    if (p.endsWith('/profile')) {
      return json({
        startupId: 'st-bio-01',
        revision: 3,
        identity: { type: 'CNPJ', document: '12.345.678/0001-90' },
        data: { name: 'NorteBio Diagnósticos', city: 'Recife', state: 'PE', sector: 'Saúde Digital' },
        fields: {
          name: { read: true, write: true },
          city: { read: true, write: true },
          state: { read: true, write: true },
          sector: { read: true, write: true },
        },
        history: [],
      });
    }
    if (p.endsWith('/people') || p.endsWith('/intelligence-owners')) {
      return json({ items: [{ id: 'usr-analista-1', name: 'Marina Costa', role: 'ANALISTA', active: true }] });
    }
    if (p.endsWith('/plans')) {
      return json({
        items: [
          {
            id: 'plan-1',
            title: 'Plano Estruturado Q4',
            route: 'Desenvolver',
            state: 'ACTIVE',
            revision: 1,
            created_at: '2026-10-01T10:00:00.000Z',
            tasks: [{ id: 't-1', title: 'Validar piloto clínico', state: 'DOING', revision: 1 }],
            goals: [
              {
                id: 'g-1',
                title: 'Contratos ativos',
                indicator: 'Hospitais integrados',
                unit: 'unidades',
                baseline: 1,
                target: 5,
                current_value: 3,
                state: 'ACTIVE',
                revision: 1,
              },
            ],
            meetings: [
              {
                id: 'mtg-1',
                title: 'Mentoria clínica Q4',
                kind: 'MENTORING',
                starts_at: '2026-12-05T14:00:00.000Z',
                ends_at: '2026-12-05T15:00:00.000Z',
                objectives: 'Alinhar piloto hospitalar e indicadores.',
                state: 'SCHEDULED',
                revision: 1,
              },
            ],
            interactions: [
              {
                id: 'intr-1',
                kind: 'INTERNAL_NOTE',
                body: 'Empresa elegível para expansão estadual em 2027.',
                author_name: 'Marina Costa',
                created_at: '2026-11-20T16:00:00.000Z',
              },
            ],
          },
        ],
      });
    }
    if (p.startsWith('/api/disec/analyses/')) {
      return json({
        items: [
          {
            id: 'eval-01',
            state: 'PUBLISHED',
            completed_at: '2026-10-20T10:00:00.000Z',
            published_at: '2026-10-22T14:00:00.000Z',
            method_version: 2,
            result: {
              final: 4.15,
              route: 'Desenvolver',
              notes: { maturity: 4.1, alignment: 4.3, readiness: 4.05 },
              vertical: 'V1',
              explanation: 'Tração inicial validada em hospitais regionais.',
            },
            payload: { scores: [{ criterion: 'C1', value: 4, justification: 'Validado em campo.' }] },
          },
        ],
      });
    }
    if (p === '/api/v2/ranking/history') {
      return json({
        items: [
          {
            evaluationId: 'eval-01',
            position: 4,
            totalCompanies: 18,
            score: 4.15,
            route: 'Desenvolver',
            recordedAt: '2026-10-22T14:00:00.000Z',
          },
        ],
      });
    }
    if (p.endsWith('/timeline')) {
      return json({
        items: [
          {
            id: 'tl-1',
            kind: 'workflow',
            event_type: 'OPPORTUNITY_CREATED',
            title: 'Oportunidade iniciada',
            body: 'Piloto Hospital das Clínicas em negociação.',
            actor_name: 'Marina Costa',
            created_at: '2026-11-15T14:00:00.000Z',
          },
        ],
      });
    }
    if (p.endsWith('/messages')) {
      return json({
        items: [
          {
            id: 'msg-1',
            body: 'Cronograma regulatório atualizado para a próxima semana.',
            author_name: 'Marina Costa',
            created_at: '2026-11-28T10:00:00.000Z',
          },
        ],
      });
    }
    if (p === '/api/notifications') {
      return json({
        items: [
          {
            id: 'ntf-1',
            title: 'Documento pendente de envio',
            body: 'Balancete Q3 vence em 15/12.',
            created_at: '2026-11-29T09:00:00.000Z',
            read_at: null,
          },
        ],
      });
    }
    if (p === '/api/workflow/partners') {
      return json({
        items: [
          {
            id: 'prt-1',
            name: 'Instituto Materno-Infantil',
            category: 'ICT / Laboratório',
            tags: ['Saúde Digital'],
            active: true,
            revision: 1,
          },
        ],
      });
    }
    if (p === '/api/development/mentors') {
      return json({
        items: [
          {
            id: 'mnt-1',
            name: 'Dr. Carlos Mendes',
            specialties: 'Regulatório ANVISA',
            availability: 'Terças 14h-17h',
            active: true,
          },
        ],
      });
    }
    if (p.endsWith('/documents')) {
      return json({
        items: [
          {
            id: 'doc-1',
            title: 'Balancete Q3 2026',
            state: 'REQUESTED',
            revision: 1,
            due_at: '2026-12-15T23:59:59.000Z',
            evidence: [],
          },
        ],
      });
    }
    if (p.endsWith('/intelligence')) {
      return json({
        items: [
          {
            id: 'int-1',
            kind: 'TRL',
            category: 'Maturidade Tecnológica',
            title: 'Aferição TRL 6',
            source: 'Auditoria técnica',
            priority: 'NORMAL',
            state: 'OPEN',
            assessment: 'ANALYZED',
            trl_level: 6,
            method_version: 'DISEC-TRL-v1',
            revision: 1,
          },
        ],
        metrics: { openNeeds: 1, resolvedNeeds: 0, formalizedPartners: 1 },
        trl: { level: 6, source: 'Auditoria técnica', version: 'DISEC-TRL-v1' },
        timeline: [],
      });
    }
    if (p.endsWith('/insights')) {
      return json({
        asOf: '2026-11-30T12:00:00.000Z',
        matchCount: 1,
        matches: [{ name: 'Instituto Materno-Infantil', criteria: ['Saúde Digital'], linked: true }],
        trlHistory: [],
        trlEvents: [],
        recommendations: [{ reason: 'Necessidade aberta de certificação clínica', nextAction: 'Vincular ao ICT' }],
      });
    }
    if (p.endsWith('/opportunities')) {
      return json({
        items: [{ id: 'opp-1', title: 'Piloto Hospital das Clínicas', stage: 'NEGOTIATION', revision: 1 }],
        metrics: { total: 1, identified: 0, contact: 0, negotiation: 1, won: 0, lost: 0 },
      });
    }
    if (p.endsWith('/engagement')) {
      return json({ openTasks: 1, completedTasks: 2, overdueTasks: 0, messages30: 3, interactions30: 2, meetings30: 1, activeOpportunities: 1 });
    }
    return json({ items: [] });
  });
}

test('360.11: paridade visual e responsividade entre referência 4173 e ADTIS V3 TSX', async (t) => {
  const distDir = resolve(import.meta.dirname, '../dist');
  assert.ok(
    existsSync(join(distDir, 'pages/acompanhamento-360.html')) &&
      existsSync(join(distDir, 'v3/v3-acompanhamento-360.html')),
    'Execute `npm run build` antes de rodar o teste visual do Acompanhamento 360°.',
  );

  const server = await startDistServer(distDir);
  t.after(() => server.close());

  const browser = await chromium.launch({ headless: true });
  t.after(() => browser.close());

  const screenshotDir = process.env.ADTIS_V3_SCREENSHOT_DIR
    ? resolve(process.env.ADTIS_V3_SCREENSHOT_DIR)
    : null;
  if (screenshotDir) {
    await mkdir(screenshotDir, { recursive: true });
  }

  const viewports = [
    { name: '320x640', width: 320, height: 640 },
    { name: '390x844', width: 390, height: 844 },
    { name: '768x1024', width: 768, height: 1024 },
    { name: '1024x768', width: 1024, height: 768 },
    { name: '1366x768', width: 1366, height: 768 },
    { name: '1440x900', width: 1440, height: 900 },
    { name: '1920x1080', width: 1920, height: 1080 },
    { name: '2560x1440', width: 2560, height: 1440 },
  ];

  for (const vp of viewports) {
    // 1) Legacy Reference (port 4173 equivalent static build)
    const legacyCtx = await browser.newContext({ viewport: { width: vp.width, height: vp.height } });
    const legacyPage = await legacyCtx.newPage();
    const legacyErrors = attachDiagnostics(legacyPage, { allow404Session: true });

    await legacyPage.goto(`${server.origin}/pages/acompanhamento-360.html`, { waitUntil: 'load' });
    await legacyPage.waitForSelector('.hero-banner', { timeout: 10000 });

    const legacyTokens = await legacyPage.evaluate(() => {
      const bodyCs = getComputedStyle(document.body);
      const hero = document.querySelector('.hero-banner');
      const heroCs = hero ? getComputedStyle(hero) : null;
      return {
        fontFamily: bodyCs.fontFamily,
        bodyBg: bodyCs.backgroundColor,
        heroBgImage: heroCs?.backgroundImage ?? '',
        heroBgColor: heroCs?.backgroundColor ?? '',
      };
    });

    if (screenshotDir && (vp.name === '1366x768' || vp.name === '1440x900')) {
      await legacyPage.screenshot({ path: join(screenshotDir, `legacy-360-general-${vp.name}.png`) });
    }
    assert.deepEqual(legacyErrors, [], `Erros na referência legada 360 em ${vp.name}`);
    await legacyCtx.close();

    // 2) ADTIS V3 React + TSX Acompanhamento 360°
    const v3Ctx = await browser.newContext({ viewport: { width: vp.width, height: vp.height } });
    const v3Page = await v3Ctx.newPage();
    const v3Errors = attachDiagnostics(v3Page);
    await installV3VisualApiMock(v3Page);

    await v3Page.goto(`${server.origin}/v3/v3-acompanhamento-360.html`, { waitUntil: 'load' });
    await v3Page.waitForSelector('.hero-banner', { timeout: 10000 });
    await v3Page.waitForSelector('table.data-table tbody tr', { timeout: 10000 });

    const v3Metrics = await v3Page.evaluate(() => {
      const bodyCs = getComputedStyle(document.body);
      const hero = document.querySelector('.hero-banner');
      const heroCs = hero ? getComputedStyle(hero) : null;
      return {
        fontFamily: bodyCs.fontFamily,
        bodyBg: bodyCs.backgroundColor,
        heroBgImage: heroCs?.backgroundImage ?? '',
        heroBgColor: heroCs?.backgroundColor ?? '',
        scrollWidth: document.documentElement.scrollWidth,
        innerWidth: window.innerWidth,
      };
    });

    assert.equal(v3Metrics.bodyBg, legacyTokens.bodyBg, `${vp.name} body background mismatch`);
    assert.ok(
      v3Metrics.fontFamily.toLowerCase().includes('plus jakarta sans'),
      `${vp.name} expected Plus Jakarta Sans, got ${v3Metrics.fontFamily}`,
    );
    assert.equal(v3Metrics.heroBgColor, legacyTokens.heroBgColor, `${vp.name} hero bg color mismatch`);
    assert.equal(v3Metrics.heroBgImage, legacyTokens.heroBgImage, `${vp.name} hero gradient mismatch`);
    assert.ok(
      v3Metrics.scrollWidth <= v3Metrics.innerWidth + 2,
      `${vp.name} overflow na Carteira Geral: scrollWidth=${v3Metrics.scrollWidth} > innerWidth=${v3Metrics.innerWidth}`,
    );

    if (
      screenshotDir &&
      ['320x640', '390x844', '768x1024', '1366x768', '1440x900', '2560x1440'].includes(vp.name)
    ) {
      await v3Page.screenshot({ path: join(screenshotDir, `v3-360-general-${vp.name}.png`) });
    }

    // Navigate into individual 360° view and check visual layout + overflow
    await v3Page.locator('table.data-table tbody tr').first().click();
    await v3Page.waitForSelector('.company-profile.profile-hero', { timeout: 10000 });

    const detailOverflow = await v3Page.evaluate(() => ({
      scrollWidth: document.documentElement.scrollWidth,
      innerWidth: window.innerWidth,
    }));
    assert.ok(
      detailOverflow.scrollWidth <= detailOverflow.innerWidth + 2,
      `${vp.name} overflow na Visão Individual 360°: ${detailOverflow.scrollWidth} > ${detailOverflow.innerWidth}`,
    );

    if (
      screenshotDir &&
      ['320x640', '390x844', '768x1024', '1366x768', '1440x900', '2560x1440'].includes(vp.name)
    ) {
      await v3Page.screenshot({ path: join(screenshotDir, `v3-360-detail-${vp.name}.png`) });
    }

    assert.deepEqual(v3Errors, [], `Erros na versão V3 360 em ${vp.name}`);
    await v3Ctx.close();
  }
});

test('360.13.3: cobertura visual completa das 17 abas e modais em desktop (1440px) e mobile (320px)', async (t) => {
  const distDir = resolve(import.meta.dirname, '../dist');
  const server = await startDistServer(distDir);
  t.after(() => server.close());

  const browser = await chromium.launch({ headless: true });
  t.after(() => browser.close());

  const tabMatrix = [
    ['Visão 360°', 'Resumo 360°'],
    ['Visão 360°', 'Inteligência & TRL'],
    ['Diagnóstico', 'Avaliações DISEC'],
    ['Diagnóstico', 'Comparativo DISEC'],
    ['Execução', 'Plano individual'],
    ['Execução', 'Atividades & Metas'],
    ['Execução', 'Oportunidades & Parcerias'],
    ['Execução', 'Documentos'],
    ['Execução', 'Evidências'],
    ['Relacionamento', 'Mensagens'],
    ['Relacionamento', 'Reuniões & Mentorias'],
    ['Relacionamento', 'Engajamento'],
    ['Relacionamento', 'Anotações internas'],
    ['Governança', 'Contexto & Responsável'],
    ['Governança', 'Pendências & Alertas'],
    ['Governança', 'Linha do tempo'],
    ['Governança', 'Relatórios'],
  ];

  for (const vp of [
    { name: '1440x900', width: 1440, height: 900 },
    { name: '320x640', width: 320, height: 640 },
  ]) {
    const ctx = await browser.newContext({ viewport: { width: vp.width, height: vp.height } });
    const page = await ctx.newPage();
    const errors = attachDiagnostics(page);
    await installV3VisualApiMock(page);

    await page.goto(`${server.origin}/v3/v3-acompanhamento-360.html`, { waitUntil: 'load' });
    await page.waitForSelector('table.data-table tbody tr', { timeout: 10000 });

    // Carteira Geral: Cartões vs Tabela
    await page.getByRole('button', { name: 'Cartões' }).click();
    await page.locator('.company-card').first().waitFor({ timeout: 5000 });
    const cardsOv = await page.evaluate(() => ({
      scrollWidth: document.documentElement.scrollWidth,
      innerWidth: window.innerWidth,
    }));
    assert.ok(
      cardsOv.scrollWidth <= cardsOv.innerWidth + 2,
      `${vp.name} overflow em Cartões: ${cardsOv.scrollWidth} > ${cardsOv.innerWidth}`,
    );

    await page.getByRole('button', { name: 'Tabela' }).click();
    await page.locator('table.data-table tbody tr').first().click();
    await page.waitForSelector('.company-profile.profile-hero', { timeout: 10000 });

    for (const [group, tab] of tabMatrix) {
      await page.locator('.adtis-group-nav button', { hasText: group }).click();
      await page.locator('.adtis-secondary-nav button', { hasText: tab }).click();
      await page.locator('#detailView').waitFor();
      const ov = await page.evaluate(() => ({
        scrollWidth: document.documentElement.scrollWidth,
        innerWidth: window.innerWidth,
      }));
      assert.ok(
        ov.scrollWidth <= ov.innerWidth + 2,
        `${vp.name} overflow na aba [${group} > ${tab}]: ${ov.scrollWidth} > ${ov.innerWidth}`,
      );
    }

    // Key modals on both 1440x900 and 320x640
    const modalFlows = [
      async () => {
        await page.locator('.adtis-group-nav button', { hasText: 'Visão 360°' }).click();
        await page.locator('.adtis-secondary-nav button', { hasText: 'Resumo 360°' }).click();
        await page.getByRole('button', { name: 'Editar cadastro' }).click();
        await page.getByRole('dialog').waitFor();
      },
      async () => {
        await page.getByRole('button', { name: 'Transferir responsável' }).click();
        await page.getByRole('dialog').waitFor();
      },
      async () => {
        await page.locator('.adtis-group-nav button', { hasText: 'Visão 360°' }).click();
        await page.locator('.adtis-secondary-nav button', { hasText: 'Inteligência & TRL' }).click();
        await page.getByRole('button', { name: '+ Nova necessidade' }).click();
        await page.getByRole('dialog').waitFor();
      },
      async () => {
        await page.locator('.adtis-group-nav button', { hasText: 'Execução' }).click();
        await page.locator('.adtis-secondary-nav button', { hasText: 'Oportunidades & Parcerias' }).click();
        await page.getByRole('button', { name: '+ Nova oportunidade' }).click();
        await page.getByRole('dialog').waitFor();
      },
      async () => {
        await page.locator('.adtis-group-nav button', { hasText: 'Execução' }).click();
        await page.locator('.adtis-secondary-nav button', { hasText: 'Documentos' }).click();
        await page.getByRole('button', { name: '+ Solicitar documento' }).click();
        await page.getByRole('dialog').waitFor();
      },
    ];

    for (const openModal of modalFlows) {
      await openModal();
      const modalOv = await page.evaluate(() => ({
        scrollWidth: document.documentElement.scrollWidth,
        innerWidth: window.innerWidth,
      }));
      assert.ok(
        modalOv.scrollWidth <= modalOv.innerWidth + 2,
        `${vp.name} overflow ao abrir modal: ${modalOv.scrollWidth} > ${modalOv.innerWidth}`,
      );
      await page.getByRole('button', { name: 'Cancelar' }).click();
      await page.getByRole('dialog').waitFor({ state: 'hidden' });
    }

    assert.deepEqual(errors, [], `Erros visuais nas 17 abas/modais em ${vp.name}`);
    await ctx.close();
  }
});
