import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { mkdir, mkdtemp, rm } from 'node:fs/promises';
import { resolve } from 'node:path';
import { chromium } from 'playwright';
import { createPrivateStorage } from '../server/private-storage.mjs';
import { revealSecret, revealVerificationCode } from '../server/delivery-secrets.mjs';
import { defaultMethod } from '../shared/disec-method.mjs';
import { permissions, roleActions } from '../shared/permissions.mjs';
import { finishSyntheticMfa } from './mfa-fixtures.mjs';
import { testRuntime } from './v2-test-runtime.mjs';

const containerId = process.argv[2];
if (!containerId) {
  throw new Error('Uso: node tests/v3-portfolio-360-postgres.mjs <postgres-container-id>');
}

const PASSWORD = 'Synthetic-only-journey-password-12345';
const ADMIN_PASSWORD = 'Synthetic-only-password-12345';
const PDF_BYTES = Buffer.from('%PDF-1.4\n1 0 obj\n<< /Type /Catalog >>\nendobj\ntrailer\n<<>>\n%%EOF\n');

await mkdir('.local', { recursive: true });
const storageDir = await mkdtemp(resolve('.local/v3-360-pg-'));
const storage = createPrivateStorage({
  root: storageDir,
  scan: async () => 'CLEAN',
});

let ctx = await testRuntime(containerId, { storage }, { realtime: true });
let browser = null;
let runtimeClosed = false;

const passedJourneys = [];
async function journey(id, fn) {
  await fn();
  passedJourneys.push(id);
  console.log('PASS_' + id);
}

const req = (path, options) => {
  ctx.tick();
  return ctx.request(path, options);
};

async function acceptInvite(root, login, { name } = {}) {
  const secret = (
    await root.query(
      `SELECT t.purpose, t.digest, s.ciphertext, s.verification_ciphertext AS "verificationCiphertext"
         FROM identity.access_token t
         JOIN identity.delivery_secret s ON s.digest = t.digest
        WHERE t.login = $1 AND t.consumed_at IS NULL AND t.revoked_at IS NULL
        ORDER BY t.created_at DESC LIMIT 1`,
      [login],
    )
  ).rows[0];
  assert.ok(secret, `Convite criptografado esperado para ${login}`);
  const token = revealSecret(secret, process.env.ADTIS_DELIVERY_KEY);
  if (secret.verificationCiphertext) {
    const code = revealVerificationCode(secret, process.env.ADTIS_DELIVERY_KEY);
    await req('/identity/verify-email', {
      method: 'POST',
      body: { token, email: login, code },
      expected: 200,
    });
  }
  const accepted = await req('/identity/accept', {
    method: 'POST',
    body: { token, password: PASSWORD, name: name ?? `Usuário ${login.split('@')[0]}` },
    expected: 201,
  });
  const loginRes = await req('/auth/login', {
    method: 'POST',
    body: { username: login, password: PASSWORD },
    expected: 200,
  });
  const cookie = loginRes.response.headers.get('set-cookie').split(';')[0];
  await finishSyntheticMfa(ctx, loginRes, login);
  const initialSession = (await req('/session', { cookie, expected: 200 })).json;
  const preferredCtx =
    initialSession.contexts.find((c) => c.type === 'INTERNAL') || initialSession.contexts[0];
  if (preferredCtx) {
    await req('/identity/context', {
      cookie,
      method: 'POST',
      body: { type: preferredCtx.type, startupId: preferredCtx.startupId || null },
      expected: 200,
    });
  }
  const snapshot = (await req('/session', { cookie, expected: 200 })).json;
  return { id: accepted.json.id, login, cookie, snapshot };
}

async function inviteAccount(issuer, { login, role, actions, startupId = null, parentId, name }) {
  await req('/identity/invitations', {
    cookie: issuer.cookie,
    method: 'POST',
    body: {
      login,
      role,
      actions,
      startupId,
      parentId,
      context: startupId ? 'ENTERPRISE' : 'INTERNAL',
    },
    expected: 202,
  });
  return acceptInvite(ctx.root, login, { name });
}

async function openAuthenticatedContext(origin, cookieValue) {
  const context = await browser.newContext({ viewport: { width: 1440, height: 900 } });
  const eqIndex = cookieValue.indexOf('=');
  const name = cookieValue.slice(0, eqIndex);
  const value = cookieValue.slice(eqIndex + 1);
  await context.addCookies([{ name, value, url: origin }]);
  const page = await context.newPage();
  const consoleErrors = [];
  const pageErrors = [];
  page.on('console', (msg) => {
    if (msg.type() === 'error') consoleErrors.push(msg.text());
  });
  page.on('pageerror', (err) => pageErrors.push(err.message));
  return { context, page, consoleErrors, pageErrors };
}

try {
  const rootSession = await ctx.session('lsnADMIN');
  const rootGrant = (
    await ctx.root.query(
      "SELECT id FROM identity.assignment WHERE user_id='lsnADMIN' AND parent_id IS NULL",
    )
  ).rows[0].id;

  const delegableInternal = Object.values(permissions)
    .filter((p) => p.context === 'INTERNAL' && p.delegable)
    .map((p) => p.action);

  const admin = await inviteAccount(rootSession, {
    login: `delegado.${randomUUID().replaceAll('-', '').slice(0, 16)}@adtis.org.br`,
    role: 'ADMIN_DELEGADO',
    actions: delegableInternal,
    parentId: rootGrant,
    name: 'Gestor Delegado PG',
  });
  const adminGrant = admin.snapshot.assignments.find((a) => a.role === 'ADMIN_DELEGADO').id;

  const analistaA = await inviteAccount(admin, {
    login: `analista.a.${randomUUID().replaceAll('-', '').slice(0, 16)}@adtis.org.br`,
    role: 'ANALISTA',
    actions: roleActions.ANALISTA,
    parentId: adminGrant,
    name: 'Analista Carteira A',
  });

  const analistaB = await inviteAccount(admin, {
    login: `analista.b.${randomUUID().replaceAll('-', '').slice(0, 16)}@adtis.org.br`,
    role: 'ANALISTA',
    actions: roleActions.ANALISTA,
    parentId: adminGrant,
    name: 'Analista Carteira B',
  });

  // Seed Startup A and Startup B via real POST /api/startups
  const startupA = (
    await req('/startups', {
      cookie: rootSession.cookie,
      method: 'POST',
      body: {
        name: 'TecnoVerde Bioinsumos PG',
        sector: 'Saúde digital',
        city: 'Fortaleza',
        documentType: 'CPF',
        document: '11144477735',
        lookupToken: null,
        profile: {
          legalName: 'TecnoVerde Bioinsumos LTDA',
          contactName: 'Marina Silva',
          email: 'contato@tecnoverde.pg.test',
          stage: 'Operação',
          summary:
            'Plataforma biotecnológica integrada para diagnósticos laboratoriais na rede pública.',
          summaryMode: 'DESCRIBED',
        },
      },
      expected: 201,
    })
  ).json;

  const startupB = (
    await req('/startups', {
      cookie: rootSession.cookie,
      method: 'POST',
      body: {
        name: 'AgroNorte Isolada PG',
        sector: 'Agronegócio',
        city: 'Sobral',
        documentType: 'CPF',
        document: '52998224725',
        lookupToken: null,
        profile: {
          legalName: 'AgroNorte Soluções Agrícolas LTDA',
          contactName: 'Pedro Souza',
          email: 'contato@agronorte.pg.test',
          stage: 'Tração',
          summary:
            'Solução de monitoramento hídrico para pequenos produtores rurais no semiárido.',
          summaryMode: 'DESCRIBED',
        },
      },
      expected: 201,
    })
  ).json;

  // Assign owners strictly isolating Startup A -> analistaA and Startup B -> analistaB
  await req(`/identity/startups/${startupA.id}/portfolio`, {
    cookie: admin.cookie,
    method: 'POST',
    body: {
      userId: analistaA.id,
      reason: 'Distribuição inicial da carteira A para homologação PostgreSQL 18',
    },
    expected: 200,
  });
  await req(`/identity/startups/${startupB.id}/portfolio`, {
    cookie: admin.cookie,
    method: 'POST',
    body: {
      userId: analistaB.id,
      reason: 'Distribuição inicial da carteira B para homologação de isolamento',
    },
    expected: 200,
  });

  // Invite enterprise manager for Startup A (ENTERPRISE context)
  const gestorA = await inviteAccount(rootSession, {
    login: `gestor.a.${randomUUID().replaceAll('-', '').slice(0, 16)}@adtis.org.br`,
    role: 'GESTOR_STARTUP',
    actions: roleActions.GESTOR_STARTUP,
    startupId: startupA.id,
    parentId: rootGrant,
    name: 'Gestor TecnoVerde PG',
  });
  await req('/identity/context', {
    cookie: gestorA.cookie,
    method: 'POST',
    body: { type: 'ENTERPRISE', startupId: startupA.id },
    expected: 200,
  });

  // Assign Startup A analysis to analistaA, complete, approve, and publish DISEC evaluation
  await req(`/identity/analyses/${startupA.analysisId}/assign`, {
    cookie: rootSession.cookie,
    method: 'POST',
    body: {
      userId: analistaA.id,
      reason: 'Atribuição da análise DISEC ao analista titular da carteira A',
    },
    expected: 200,
  });
  const analysisA = (
    await req(`/analyses/${startupA.analysisId}`, { cookie: analistaA.cookie, expected: 200 })
  ).json;
  await req(`/analyses/${startupA.analysisId}/transition`, {
    cookie: analistaA.cookie,
    method: 'POST',
    body: {
      revision: analysisA.revision,
      state: 'EM_AUDITORIA',
      justification: 'Triagem jurídica e fiscal conferida para etapa DISEC',
      triage: {
        companyStatus: 'ATIVA',
        legalName: 'TecnoVerde Bioinsumos LTDA',
        cnae: 'Desenvolvimento de software',
      },
    },
    expected: 200,
  });
  let method = (await req('/disec/methods', { cookie: analistaA.cookie, expected: 200 })).json.items?.[0];
  if (!method) {
    method = (
      await req('/disec/methods', {
        cookie: rootSession.cookie,
        method: 'POST',
        body: {
          config: defaultMethod,
          baseVersion: 0,
          reason: 'Ativação institucional da metodologia DISEC para homologação PostgreSQL 18',
        },
        expected: 201,
      })
    ).json;
  }
  let evaluation = (
    await req(`/disec/analyses/${startupA.analysisId}`, {
      cookie: analistaA.cookie,
      method: 'POST',
      body: { action: 'create', methodVersion: method?.version ?? 1 },
      expected: 200,
    })
  ).json.items[0];
  const disecPayload = {
    ...evaluation.payload,
    scores: evaluation.payload.scores.map((s) => ({
      ...s,
      value: 3,
      justification: 'Critério técnico comprovado na entrevista de diagnóstico.',
      evidence: 'Evidências operacionais anexadas na avaliação inicial.',
    })),
    primaryVertical: 'V4',
    secondaryVerticals: ['V1'],
    verticalReason: 'Solução aplicada à atenção básica e triagem clínica.',
    interviewDate: '2026-11-18',
    participants: 'Analista Carteira A e Marina Silva',
  };
  evaluation = (
    await req(`/disec/analyses/${startupA.analysisId}`, {
      cookie: analistaA.cookie,
      method: 'POST',
      body: {
        action: 'complete',
        id: evaluation.id,
        revision: evaluation.revision,
        payload: disecPayload,
      },
      expected: 200,
    })
  ).json.items[0];
  await req(`/disec/evaluations/${evaluation.id}/approve`, {
    cookie: rootSession.cookie,
    method: 'POST',
    body: {
      revision: evaluation.revision,
      justification: 'Avaliação DISEC homologada pela administração central',
    },
    expected: 201,
  });
  await req(`/disec/evaluations/${evaluation.id}/publish`, {
    cookie: rootSession.cookie,
    method: 'POST',
    body: {},
    expected: 201,
  });

  // Seed mentor for meetings journey
  const mentor = (
    await req('/development/mentors', {
      cookie: admin.cookie,
      method: 'POST',
      body: {
        name: 'Dra. Helena Albuquerque PG',
        specialties: 'Regulatório ANVISA e escalonamento hospitalar',
        availability: 'Terças e quintas, 14h-17h',
      },
      expected: 201,
    })
  ).json;

  browser = await chromium.launch({ headless: true });

  // J01-J03: Carteira Geral real, busca/ordenacao, Tabela<->Cartoes, CSV, e isolamento analistaB
  const adminUi = await openAuthenticatedContext(ctx.origin, admin.cookie);
  const analistaAUi = await openAuthenticatedContext(ctx.origin, analistaA.cookie);

  let strategicRecordId = null;
  let partnerId = null;
  let opportunityId = null;
  let planId = null;
  let goalId = null;
  let taskId = null;
  let taskFileId = null;
  let documentId = null;
  let documentFileId = null;
  let meetingId = null;

  await journey('J01_CARTEIRA_GERAL_E_FILTROS_REAIS', async () => {
    const p = analistaAUi.page;
    await p.goto(`${ctx.origin}/v3/v3-acompanhamento-360.html`);
    await p.waitForSelector('table.data-table tbody tr', { timeout: 15000 });
    const rowCount = await p.locator('table.data-table tbody tr').count();
    assert.equal(rowCount, 1, 'Analista A deve enxergar apenas Startup A na carteira geral');
    await p.locator('table.data-table tbody tr').getByText('TecnoVerde Bioinsumos PG').first().waitFor();
    assert.equal(await p.locator('table.data-table tbody tr').getByText('AgroNorte Isolada PG').count(), 0);

    await p.getByRole('button', { name: 'Cartões' }).click();
    await p.locator('.company-card').first().waitFor();
    await p.getByRole('button', { name: 'Tabela' }).click();
    await p.locator('table.data-table tbody tr').first().waitFor();
  });

  await journey('J02_EXPORTACAO_CSV_CARTEIRA', async () => {
    const p = analistaAUi.page;
    const downloadPromise = p.waitForEvent('download');
    await p.getByRole('button', { name: 'Exportar CSV' }).click();
    const download = await downloadPromise;
    assert.match(download.suggestedFilename(), /\.csv$/i);
  });

  await journey('J03_ISOLAMENTO_EMPRESARIAL_ANALISTA_B', async () => {
    const startupsB = (await req('/startups', { cookie: analistaB.cookie, expected: 200 })).json.items;
    assert.ok(startupsB.some((s) => s.id === startupB.id));
    assert.ok(!startupsB.some((s) => s.id === startupA.id), 'Startup A não deve vazar para Analista B');
    for (const isolatedPath of [
      `/enterprise/startups/${startupA.id}/profile`,
      `/workflow/startups/${startupA.id}/plans`,
      `/workflow/startups/${startupA.id}/intelligence`,
      `/workflow/startups/${startupA.id}/documents`,
      `/workflow/startups/${startupA.id}/messages`,
    ]) {
      const res = await req(isolatedPath, { cookie: analistaB.cookie });
      assert.ok([403, 404].includes(res.response.status), `Esperado 403/404 em ${isolatedPath}, obteve ${res.response.status}`);
    }
  });

  await journey('J04_ABERTURA_CONTEXTO_360_REAL', async () => {
    const p = adminUi.page;
    await p.goto(`${ctx.origin}/v3/v3-acompanhamento-360.html`);
    await p.waitForSelector('table.data-table tbody tr', { timeout: 15000 });
    await p.locator('table.data-table tbody tr', { hasText: 'TecnoVerde Bioinsumos PG' }).first().click();
    await p.locator('#detailView .company-profile.profile-hero').waitFor();
    await p.locator('#detailView .company-profile.profile-hero').getByText('TecnoVerde Bioinsumos PG').first().waitFor();
    assert.equal(await p.getByRole('link', { name: 'Central de Análises' }).getAttribute('href'), '/#central-analise');
    assert.equal(await p.getByRole('link', { name: 'Ranking DISEC' }).getAttribute('href'), '/#ranking-geral');
    assert.equal(await p.getByRole('link', { name: 'Portal Empresa' }).count(), 0);
  });

  await journey('J05_EDICAO_CADASTRO_E_CONFLITO_409_PERFIL', async () => {
    // rootSession edits profile via UI, and tests stale revision 409 via real API
    const rootUi = await openAuthenticatedContext(ctx.origin, rootSession.cookie);
    try {
      const p = rootUi.page;
      await p.goto(`${ctx.origin}/v3/v3-acompanhamento-360.html#empresa/${startupA.id}`);
      await p.locator('#detailView .company-profile.profile-hero').waitFor({ timeout: 15000 });
      await p.getByRole('button', { name: 'Editar cadastro' }).click();
      await p.locator('#p360-prof-city').fill('Campina Grande');
      await p.getByRole('button', { name: 'Salvar alterações' }).click();
      await p.getByRole('dialog', { name: 'Editar cadastro empresarial' }).waitFor({ state: 'hidden' });
      const updatedProfile = (
        await req(`/enterprise/startups/${startupA.id}/profile`, {
          cookie: rootSession.cookie,
          expected: 200,
        })
      ).json;
      assert.equal(updatedProfile.data.city, 'Campina Grande');
      // Stale revision check (409)
      await req(`/enterprise/startups/${startupA.id}/profile`, {
        cookie: rootSession.cookie,
        method: 'POST',
        body: { revision: Math.max(1, updatedProfile.revision - 1), patch: { city: 'Conflito' } },
        expected: 409,
      });
    } finally {
      await rootUi.context.close();
    }
  });

  await journey('J06_TRANSFERENCIA_RESPONSAVEL_COM_REAUTENTICACAO', async () => {
    const p = adminUi.page;
    await p.reload();
    await p.locator('#detailView .company-profile.profile-hero').waitFor({ timeout: 15000 });
    await p.getByRole('button', { name: 'Transferir responsável' }).click();
    await p.locator('#p360-transfer-user').selectOption(analistaA.id);
    await p.locator('#p360-transfer-reason').fill('Confirmação de titularidade analítica em PostgreSQL 18');
    await p.locator('#p360-transfer-password').fill(PASSWORD);
    await p.getByRole('button', { name: 'Confirmar transferência' }).click();
    await p.getByRole('dialog').waitFor({ state: 'hidden' });
    const checkList = (await req('/startups', { cookie: analistaA.cookie, expected: 200 })).json.items;
    assert.ok(checkList.some((s) => s.id === startupA.id));
  });

  await journey('J07_DISEC_AVALIACOES_E_COMPARATIVO', async () => {
    const p = adminUi.page;
    await p.locator('.adtis-group-nav button', { hasText: 'Diagnóstico' }).click();
    await p.locator('.adtis-secondary-nav button', { hasText: 'Avaliações DISEC' }).click();
    await p.locator('#detailView').getByText('Converter').locator('visible=true').first().waitFor({ timeout: 10000 });
    await p.locator('.adtis-secondary-nav button', { hasText: 'Comparativo DISEC' }).click();
    await p.locator('#detailView').getByText('DISEC').locator('visible=true').first().waitFor({ timeout: 10000 });
  });

  await journey('J08_HISTORICO_POSICOES_RANKING', async () => {
    const hist = (
      await req(`/v2/ranking/history?startupId=${encodeURIComponent(startupA.id)}`, {
        cookie: analistaA.cookie,
        expected: 200,
      })
    ).json;
    assert.ok(Array.isArray(hist.items) && hist.items.length >= 1, 'Histórico real de ranking deve existir');
  });

  await journey('J09_NECESSIDADE_ESTRATEGICA_E_TRL', async () => {
    const p = adminUi.page;
    await p.locator('.adtis-group-nav button', { hasText: 'Visão 360°' }).click();
    await p.locator('.adtis-secondary-nav button', { hasText: 'Inteligência & TRL' }).click();
    await p.getByRole('button', { name: '+ Nova necessidade' }).click();
    await p.locator('.modal input[minlength="3"][maxlength="180"]').fill('Certificação ANVISA Classe II');
    await p.locator('.modal input[maxlength="2000"]').fill('Entrevista técnica de diagnóstico DISEC');
    await p.getByRole('button', { name: 'Registrar', exact: true }).click();
    await p.getByRole('dialog').waitFor({ state: 'hidden' });
    await p.locator('#detailView').getByText('Certificação ANVISA Classe II').first().waitFor();

    const intel = (
      await req(`/workflow/startups/${startupA.id}/intelligence`, {
        cookie: admin.cookie,
        expected: 200,
      })
    ).json;
    const rec = intel.items.find((i) => i.title === 'Certificação ANVISA Classe II');
    assert.ok(rec, 'Registro estratégico deve estar persistido no PostgreSQL');
    strategicRecordId = rec.id;
  });

  await journey('J10_ATUALIZACAO_NECESSIDADE_ESTRATEGICA_E_TRL', async () => {
    const intel = (
      await req(`/workflow/startups/${startupA.id}/intelligence`, {
        cookie: admin.cookie,
        expected: 200,
      })
    ).json;
    const rec = intel.items.find((i) => i.id === strategicRecordId);
    assert.ok(rec);
    await req(`/workflow/startups/${startupA.id}/intelligence/${strategicRecordId}`, {
      cookie: admin.cookie,
      method: 'POST',
      body: {
        kind: rec.kind,
        category: rec.category,
        title: rec.title,
        description: 'Priorizada para dossiê técnico no trimestre atual.',
        source: rec.source,
        priority: 'HIGH',
        state: 'RESOLVED',
        assessment: rec.assessment,
        result: 'Protocolo regulatório priorizado com escopo técnico concluído.',
        revision: rec.revision,
        reason: 'Atualização real de prioridade e conclusão da necessidade',
      },
      expected: 200,
    });
  });

  await journey('J11_POTENCIALIDADE_E_INSIGHTS', async () => {
    await req(`/workflow/startups/${startupA.id}/intelligence`, {
      cookie: admin.cookie,
      method: 'POST',
      body: {
        kind: 'POTENTIAL',
        category: 'Expansão SUS',
        title: 'Integração laboratorial estadual',
        description: 'Capacidade de processamento distribuído em 12 municípios.',
        source: 'Comitê técnico ADTIS',
        priority: 'HIGH',
        state: 'OPEN',
        assessment: 'ANALYZED',
      },
      expected: 201,
    });
    await req(`/workflow/startups/${startupA.id}/intelligence`, {
      cookie: admin.cookie,
      method: 'POST',
      body: {
        kind: 'TRL',
        category: 'Maturidade Tecnológica',
        title: 'Aferição TRL 6 validada',
        source: 'Entrevista DISEC',
        priority: 'NORMAL',
        state: 'OPEN',
        assessment: 'ANALYZED',
        trlLevel: 6,
        methodVersion: 'DISEC-TRL-v1',
      },
      expected: 201,
    });
    const insights = (
      await req(`/workflow/startups/${startupA.id}/insights`, {
        cookie: analistaA.cookie,
        expected: 200,
      })
    ).json;
    assert.ok(insights && typeof insights === 'object');
  });

  await journey('J12_DIRETORIO_PARCEIROS_E_VINCULO', async () => {
    const partner = (
      await req('/workflow/partners', {
        cookie: admin.cookie,
        method: 'POST',
        body: {
          name: 'Instituto BioSaúde Ceará',
          category: 'ICT / Laboratório',
          tags: ['Regulatório', 'Diagnóstico'],
          privateContact: 'parcerias@biosaude.ce.test',
        },
        expected: 201,
      })
    ).json;
    partnerId = partner.id;
    const partnerRec = (
      await req(`/workflow/startups/${startupA.id}/intelligence`, {
        cookie: admin.cookie,
        method: 'POST',
        body: {
          kind: 'PARTNER',
          category: 'ICT / Laboratório',
          title: 'Parceria ensaio clínico Instituto BioSaúde',
          description: 'Cooperação técnica para ensaio de bancada.',
          source: 'Comitê técnico ADTIS',
          priority: 'HIGH',
          state: 'CONTACT',
          assessment: 'ANALYZED',
        },
        expected: 201,
      })
    ).json;
    await req(`/workflow/startups/${startupA.id}/intelligence/${partnerRec.id}/partner`, {
      cookie: admin.cookie,
      method: 'POST',
      body: {
        partnerId,
        revision: partnerRec.revision ?? 1,
        reason: 'Vínculo institucional de parceiro laboratorista',
      },
      expected: 200,
    });
  });

  let opportunityRev = 1;
  await journey('J13_CRIACAO_OPORTUNIDADE_ESTRATEGICA', async () => {
    const opp = (
      await req(`/workflow/startups/${startupA.id}/opportunities`, {
        cookie: admin.cookie,
        method: 'POST',
        body: {
          title: 'Convênio Piloto Rede Hospitalar',
          partner: 'Instituto BioSaúde Ceará',
          description: 'Validação multicêntrica de kits diagnósticos.',
          category: 'PILOT',
          priority: 'HIGH',
          ownerId: analistaA.id,
          objective: 'Executar 200 testes validados em unidade referência.',
          nextAction: 'Assinar termo de cooperação técnica.',
        },
        expected: 201,
      })
    ).json;
    opportunityId = opp.id;
    const savedOpp = (
      await req(`/workflow/startups/${startupA.id}/opportunities`, {
        cookie: admin.cookie,
        expected: 200,
      })
    ).json.items.find((o) => o.id === opportunityId);
    opportunityRev = savedOpp?.revision ?? opp.revision ?? 1;
  });

  await journey('J14_DETALHAMENTO_E_ESTAGIO_OPORTUNIDADE', async () => {
    await req(`/workflow/startups/${startupA.id}/opportunities/${opportunityId}/details`, {
      cookie: admin.cookie,
      method: 'POST',
      body: {
        title: 'Convênio Piloto Rede Hospitalar',
        partner: 'Instituto BioSaúde Ceará',
        description: 'Escopo revisado para 250 amostras.',
        category: 'PILOT',
        priority: 'HIGH',
        ownerId: analistaA.id,
        objective: 'Executar 250 testes validados em unidade referência.',
        nextAction: 'Enviar minuta jurídica.',
        result: 'Em preparação de minuta.',
        revision: opportunityRev,
        reason: 'Detalhamento inicial de escopo e metas da oportunidade',
      },
      expected: 200,
    });

    const p = adminUi.page;
    await p.goto(`${ctx.origin}/v3/v3-acompanhamento-360.html#empresa/${startupA.id}?tab=projetos`);
    await p.reload();
    await p.locator('#detailView').getByText('Convênio Piloto Rede Hospitalar').locator('visible=true').first().waitFor({ timeout: 10000 });
    await p.getByRole('button', { name: 'Alterar estágio' }).first().click();
    await p.locator('.modal select').selectOption('NEGOTIATION');
    await p.locator('.modal textarea').fill('Reunião de alinhamento realizada com diretoria clínica');
    await p.getByRole('button', { name: 'Confirmar mudança' }).click();
    await p.getByRole('dialog').waitFor({ state: 'hidden' });

    const oppsAfterStage = (
      await req(`/workflow/startups/${startupA.id}/opportunities`, {
        cookie: admin.cookie,
        expected: 200,
      })
    ).json.items;
    const updatedOpp = oppsAfterStage.find((o) => o.id === opportunityId);
    assert.equal(updatedOpp.stage, 'NEGOTIATION');
    opportunityRev = updatedOpp.revision;
  });

  await journey('J15_VINCULO_REFERENCIA_OPORTUNIDADE', async () => {
    await req(`/workflow/startups/${startupA.id}/opportunities/${opportunityId}/references`, {
      cookie: admin.cookie,
      method: 'POST',
      body: {
        kind: 'INSTITUTION',
        referenceId: partnerId,
        action: 'LINK',
        revision: opportunityRev,
        reason: 'Associar instituição parceira à oportunidade piloto',
      },
      expected: 200,
    });
  });

  await journey('J16_PLANO_INDIVIDUAL_DESENVOLVIMENTO', async () => {
    const plan = (
      await req(`/workflow/startups/${startupA.id}/plans`, {
        cookie: admin.cookie,
        method: 'POST',
        body: {
          title: 'Plano Executivo Q4 TecnoVerde',
          route: 'Converter',
          reason: 'Abertura formal do ciclo de acompanhamento trimestral',
        },
        expected: 201,
      })
    ).json;
    planId = plan.id;

    const savedPlan = (
      await req(`/workflow/startups/${startupA.id}/plans`, { cookie: admin.cookie, expected: 200 })
    ).json.items.find((x) => x.id === planId);

    await req(`/development/plans/${planId}/details`, {
      cookie: admin.cookie,
      method: 'POST',
      body: {
        revision: savedPlan?.revision ?? 1,
        objectives: 'Concluir dossiê regulatório e iniciar piloto hospitalar.',
        risks: 'Prazo de emissão documental em órgão sanitário.',
        nextEvaluationAt: '2026-12-20T14:00:00Z',
      },
      expected: 200,
    });
  });

  await journey('J17_CRIACAO_E_ATUALIZACAO_DE_META', async () => {
    const p = adminUi.page;
    await p.goto(`${ctx.origin}/v3/v3-acompanhamento-360.html#empresa/${startupA.id}?tab=plano`);
    await p.reload();
    await p.locator('#detailView').getByText('Plano Executivo Q4 TecnoVerde').locator('visible=true').first().waitFor({ timeout: 10000 });
    await p.getByRole('button', { name: '+ Nova meta' }).click();
    await p.locator('.modal input').first().fill('Lotes clínicos homologados');
    await p.locator('.modal input').nth(1).fill('Lotes validados');
    await p.getByRole('button', { name: 'Criar meta' }).click();
    await p.getByRole('dialog').waitFor({ state: 'hidden' });

    const plansNow = (
      await req(`/workflow/startups/${startupA.id}/plans`, { cookie: admin.cookie, expected: 200 })
    ).json.items;
    const planNow = plansNow.find((x) => x.id === planId);
    assert.ok(planNow.goals.length >= 1);
    goalId = planNow.goals[0].id;

    await req(`/development/goals/${goalId}/update`, {
      cookie: admin.cookie,
      method: 'POST',
      body: {
        value: 2,
        state: 'ACTIVE',
        revision: planNow.goals[0].revision ?? 1,
        reason: 'Dois lotes iniciais validados em bancada',
      },
      expected: 200,
    });
  });

  await journey('J18_TAREFA_EVIDENCIA_PDF_E_CONCLUSAO', async () => {
    const createdTask = (
      await req(`/workflow/plans/${planId}/tasks`, {
        cookie: admin.cookie,
        method: 'POST',
        body: {
          title: 'Submeter protocolo clínico assinado',
          description: 'Documento assinado pelo responsável técnico.',
          assignedTo: gestorA.id,
          dueAt: '2026-12-28T18:00:00Z',
          visibility: 'ENTERPRISE',
          requiresEvidence: true,
        },
        expected: 201,
      })
    ).json;
    taskId = createdTask.id;

    await req(`/workflow/tasks/${taskId}/transition`, {
      cookie: admin.cookie,
      method: 'POST',
      body: {
        state: 'DOING',
        revision: createdTask.revision ?? 1,
        reason: 'Iniciando coleta da evidência pela empresa',
      },
      expected: 200,
    });

    const uploadedTaskFile = (
      await req('/files', {
        cookie: gestorA.cookie,
        method: 'POST',
        body: {
          taskId,
          name: 'protocolo-clinico.pdf',
          mime: 'application/pdf',
          data: PDF_BYTES.toString('base64'),
        },
        expected: 201,
      })
    ).json;
    taskFileId = uploadedTaskFile.id;
    assert.ok(taskFileId);

    const dl = await fetch(`${ctx.origin}/api/files/${taskFileId}`, {
      headers: { cookie: admin.cookie },
    });
    assert.equal(dl.status, 200);
    const bytes = Buffer.from(await dl.arrayBuffer());
    assert.ok(bytes.subarray(0, 8).toString('utf8').startsWith('%PDF-1.4'));

    const taskAfterUpload = (
      await req(`/workflow/startups/${startupA.id}/plans`, { cookie: admin.cookie, expected: 200 })
    ).json.items
      .find((x) => x.id === planId)
      ?.tasks?.find((t) => t.id === taskId);

    await req(`/workflow/tasks/${taskId}/transition`, {
      cookie: admin.cookie,
      method: 'POST',
      body: {
        state: 'DONE',
        revision: taskAfterUpload?.revision ?? (createdTask.revision ?? 1) + 1,
        reason: 'Evidência em PDF recebida e conferida pela equipe',
      },
      expected: 200,
    });
  });

  await journey('J19_SOLICITAR_DOCUMENTO_E_BLOQUEAR_UPLOAD_INTERNO', async () => {
    const doc = (
      await req(`/workflow/startups/${startupA.id}/documents`, {
        cookie: analistaA.cookie,
        method: 'POST',
        body: {
          title: 'Certidão Negativa de Débitos PG',
          reason: 'Obrigatória para formalização do termo piloto',
          dueAt: '2026-12-25T23:59:59Z',
        },
        expected: 201,
      })
    ).json;
    documentId = doc.id;

    const internalUploadAttempt = await req('/files', {
      cookie: analistaA.cookie,
      method: 'POST',
      body: {
        documentId,
        name: 'tentativa-interna.pdf',
        mime: 'application/pdf',
        data: PDF_BYTES.toString('base64'),
      },
    });
    assert.ok(
      [403, 404].includes(internalUploadAttempt.response.status),
      `Esperado bloqueio 403/404 para upload documental interno, obteve ${internalUploadAttempt.response.status}`,
    );
  });

  await journey('J20_UPLOAD_PDF_DOCUMENTID_PORTAL_EMPRESA_E_DOWNLOAD', async () => {
    // Verify Portal Empresa route loads cleanly for gestorA and real upload uses { documentId }
    const gestorUi = await openAuthenticatedContext(ctx.origin, gestorA.cookie);
    try {
      const gp = gestorUi.page;
      await gp.goto(`${ctx.origin}/pages/portal-empresa.html`);
      await gp.getByText('TecnoVerde Bioinsumos PG').first().waitFor({ timeout: 15000 });
    } finally {
      await gestorUi.context.close();
    }

    const uploadedDocFile = (
      await req('/files', {
        cookie: gestorA.cookie,
        method: 'POST',
        body: {
          documentId,
          name: 'cnd-tecnoverde.pdf',
          mime: 'application/pdf',
          data: PDF_BYTES.toString('base64'),
        },
        expected: 201,
      })
    ).json;
    documentFileId = uploadedDocFile.id;
    assert.ok(documentFileId);

    const dl = await fetch(`${ctx.origin}/api/files/${documentFileId}`, {
      headers: { cookie: admin.cookie },
    });
    assert.equal(dl.status, 200);
    const bytes = Buffer.from(await dl.arrayBuffer());
    assert.ok(bytes.subarray(0, 8).toString('utf8').startsWith('%PDF-1.4'));
  });

  await journey('J21_REVISAO_APROVACAO_CONFLITO_409_E_RENOVACAO_DOC', async () => {
    const docsAfterUpload = (
      await req(`/workflow/startups/${startupA.id}/documents`, {
        cookie: admin.cookie,
        expected: 200,
      })
    ).json.items;
    let currentDoc = docsAfterUpload.find((d) => d.id === documentId);
    assert.ok(currentDoc.evidence && currentDoc.evidence.length >= 1, 'PDF anexado ao documento deve existir');

    // Enterprise sender submits document with attached PDF: REQUESTED -> SENT
    if (currentDoc.state === 'REQUESTED') {
      await req(`/workflow/documents/${documentId}/transition`, {
        cookie: gestorA.cookie,
        method: 'POST',
        body: {
          state: 'SENT',
          revision: currentDoc.revision,
          reason: 'Certidão anexada pela empresa para conferência',
        },
        expected: 200,
      });
      currentDoc = (
        await req(`/workflow/startups/${startupA.id}/documents`, { cookie: admin.cookie, expected: 200 })
      ).json.items.find((d) => d.id === documentId);
    }

    // Internal reviewer moves SENT -> REVIEWING
    if (currentDoc.state === 'SENT') {
      await req(`/workflow/documents/${documentId}/transition`, {
        cookie: admin.cookie,
        method: 'POST',
        body: {
          state: 'REVIEWING',
          revision: currentDoc.revision,
          reason: 'Documento recebido em conferência técnica e fiscal',
        },
        expected: 200,
      });
      currentDoc = (
        await req(`/workflow/startups/${startupA.id}/documents`, { cookie: admin.cookie, expected: 200 })
      ).json.items.find((d) => d.id === documentId);
    }

    await req(`/workflow/documents/${documentId}/transition`, {
      cookie: admin.cookie,
      method: 'POST',
      body: {
        state: 'APPROVED',
        revision: currentDoc.revision + 5,
        reason: 'Teste de revisão obsoleta',
      },
      expected: 409,
    });

    const p = adminUi.page;
    await p.goto(`${ctx.origin}/v3/v3-acompanhamento-360.html#empresa/${startupA.id}?tab=documentos`);
    await p.reload();
    await p.locator('#detailView').getByText('Certidão Negativa de Débitos PG').locator('visible=true').first().waitFor({ timeout: 10000 });
    await p.locator('#detailView').getByText('cnd-tecnoverde.pdf').locator('visible=true').first().waitFor({ timeout: 10000 });
    await p.getByRole('button', { name: 'Analisar / transicionar' }).first().click();
    await p.locator('.modal select').selectOption('APPROVED');
    await p.locator('.modal textarea').fill('Certidão validada e autenticada em base fiscal.');
    await p.getByRole('button', { name: 'Confirmar decisão' }).click();
    await p.getByRole('dialog').waitFor({ state: 'hidden' });

    const approvedDoc = (
      await req(`/workflow/startups/${startupA.id}/documents`, { cookie: admin.cookie, expected: 200 })
    ).json.items.find((d) => d.id === documentId);
    assert.equal(approvedDoc.state, 'APPROVED');

    await req(`/workflow/documents/${documentId}/renew`, {
      cookie: admin.cookie,
      method: 'POST',
      body: {
        revision: approvedDoc.revision,
        reason: 'Renovação programada para próximo exercício fiscal',
        dueAt: '2027-06-30T23:59:59Z',
      },
      expected: 201,
    });
  });

  await journey('J22_AGENDAR_REUNIAO_E_REGISTRAR_ATA', async () => {
    const createdMeeting = (
      await req(`/development/plans/${planId}/meetings`, {
        cookie: admin.cookie,
        method: 'POST',
        body: {
          mentorId: mentor.id,
          title: 'Mentoria Regulatória Inicial PG',
          startsAt: '2027-01-12T14:00:00-03:00',
          endsAt: '2027-01-12T15:00:00-03:00',
          objectives: 'Revisar requisitos da certificação sanitária com mentor especialista.',
          participants: 'Marina Silva, Analista Carteira A e Dra. Helena Albuquerque',
        },
        expected: 201,
      })
    ).json;
    meetingId = createdMeeting.id;

    await req(`/development/meetings/${meetingId}/update`, {
      cookie: admin.cookie,
      method: 'POST',
      body: {
        state: 'COMPLETED',
        revision: createdMeeting.revision ?? 1,
        minutes: 'Definido cronograma de testes laboratoriais para janeiro.',
        recommendations: 'Priorizar ensaio de estabilidade antes da submissão.',
        deliverables: 'Checklist regulatório v1 entregue.',
      },
      expected: 200,
    });
  });

  await journey('J23_ENVIO_E_PERSISTENCIA_DE_MENSAGEM_EMPRESA', async () => {
    const p = adminUi.page;
    await p.locator('.adtis-group-nav button', { hasText: 'Relacionamento' }).click();
    await p.locator('.adtis-secondary-nav button', { hasText: 'Mensagens' }).click();
    await p.locator('textarea').fill('Olá equipe TecnoVerde, recebemos a certidão com sucesso.');
    await p.getByRole('button', { name: 'Enviar mensagem à empresa' }).click();
    await p.locator('#detailView').getByText('Olá equipe TecnoVerde, recebemos a certidão com sucesso.').first().waitFor({ timeout: 10000 });
  });

  await journey('J24_ANOTACAO_INTERNA_CONFIDENCIAL_NO_PLANO', async () => {
    const p = adminUi.page;
    await p.locator('.adtis-secondary-nav button', { hasText: 'Anotações internas' }).click();
    await p.locator('textarea').fill('Anotação confidencial interna: empresa pronta para piloto.');
    await p.getByRole('button', { name: 'Salvar anotação interna' }).click();
    await p.locator('#detailView').getByText('Anotação confidencial interna: empresa pronta para piloto.').first().waitFor({ timeout: 10000 });
  });

  await journey('J25_LINHA_DO_TEMPO_ENGAJAMENTO_E_NOTIFICACOES', async () => {
    const p = adminUi.page;
    await p.locator('.adtis-secondary-nav button', { hasText: 'Engajamento' }).click();
    await p.locator('#detailView').waitFor();
    await p.locator('.adtis-group-nav button', { hasText: 'Governança' }).click();
    await p.locator('.adtis-secondary-nav button', { hasText: 'Linha do tempo' }).click();
    await p.locator('#detailView').waitFor();

    const timeline = (
      await req(`/workflow/startups/${startupA.id}/timeline`, {
        cookie: analistaA.cookie,
        expected: 200,
      })
    ).json;
    assert.ok(Array.isArray(timeline.items) && timeline.items.length >= 3);

    const eng = (
      await req(`/workflow/startups/${startupA.id}/engagement`, {
        cookie: analistaA.cookie,
        expected: 200,
      })
    ).json;
    assert.ok(eng && typeof eng === 'object');

    const notifs = (
      await req('/notifications', { cookie: analistaA.cookie, expected: 200 })
    ).json;
    if (notifs.items.length > 0) {
      await req(`/notifications/${notifs.items[0].id}/read`, {
        cookie: analistaA.cookie,
        method: 'POST',
        body: {},
        expected: 200,
      });
    }
  });

  // J26: Real Backend Restart Persistence (close server -> restart server against SAME PostgreSQL 18 + storage)
  await journey('J26_PERSISTENCIA_APOS_REINICIO_DO_BACKEND', async () => {
    await adminUi.context.close();
    await analistaAUi.context.close();
    await ctx.close();
    ctx = await testRuntime(containerId, { storage }, { realtime: true });

    const freshUi = await openAuthenticatedContext(ctx.origin, admin.cookie);
    try {
      const p = freshUi.page;
      await p.goto(`${ctx.origin}/v3/v3-acompanhamento-360.html#empresa/${startupA.id}?tab=mensagens`);
      await p.locator('#detailView .company-profile.profile-hero').waitFor({ timeout: 15000 });
      await p.locator('#detailView').getByText('Campina Grande').first().waitFor();
      await p.locator('#detailView').getByText('Olá equipe TecnoVerde, recebemos a certidão com sucesso.').first().waitFor();

      await p.locator('.adtis-group-nav button', { hasText: 'Execução' }).click();
      await p.locator('.adtis-secondary-nav button', { hasText: 'Documentos' }).click();
      await p.locator('#detailView').getByText('Certidão Negativa de Débitos PG').first().waitFor();
      await p.locator('#detailView').getByText('cnd-tecnoverde.pdf').first().waitFor();

      const dlAfterRestart = await fetch(`${ctx.origin}/api/files/${documentFileId}`, {
        headers: { cookie: admin.cookie },
      });
      assert.equal(dlAfterRestart.status, 200);
      assert.ok(
        Buffer.from(await dlAfterRestart.arrayBuffer())
          .subarray(0, 8)
          .toString('utf8')
          .startsWith('%PDF-1.4'),
      );
      const taskDlAfterRestart = await fetch(`${ctx.origin}/api/files/${taskFileId}`, {
        headers: { cookie: admin.cookie },
      });
      assert.equal(taskDlAfterRestart.status, 200);
      assert.ok(
        Buffer.from(await taskDlAfterRestart.arrayBuffer())
          .subarray(0, 8)
          .toString('utf8')
          .startsWith('%PDF-1.4'),
      );
      assert.equal(freshUi.consoleErrors.length, 0, `Erros no console: ${freshUi.consoleErrors.join('; ')}`);
      assert.equal(freshUi.pageErrors.length, 0, `Erros de página: ${freshUi.pageErrors.join('; ')}`);
    } finally {
      await freshUi.context.close();
    }
  });

  // J27: Official Shell Integration (?v3_portfolio=1) + PostgreSQL Session Revocation -> 401
  await journey('J27_SHELL_OFICIAL_V3_E_REVOGACAO_DE_SESSAO_POSTGRES', async () => {
    const revUi = await openAuthenticatedContext(ctx.origin, analistaA.cookie);
    try {
      const p = revUi.page;
      await p.goto(`${ctx.origin}/?v3_portfolio=1#acompanhamento-empresarial`);
      await p.waitForSelector('#adtis-acompanhamento-frame', { timeout: 15000 });
      const frameSrc = await p.locator('#adtis-acompanhamento-frame').getAttribute('src');
      assert.equal(frameSrc, '/v3/v3-acompanhamento-360.html');
      const frame = p.frameLocator('#adtis-acompanhamento-frame');
      await frame.locator('table.data-table tbody tr').getByText('TecnoVerde Bioinsumos PG').first().waitFor({ timeout: 15000 });

      // Revoke Analista A sessions in real PostgreSQL
      await req(`/identity/accounts/${analistaA.id}/sessions`, {
        cookie: admin.cookie,
        method: 'POST',
        body: {},
        expected: 200,
      });

      // Verify backend rejects revoked cookie with 401 and UI clears sensitive data on reload
      await req('/startups', { cookie: analistaA.cookie, expected: 401 });
      await p.goto(`${ctx.origin}/v3/v3-acompanhamento-360.html`);
      await p.getByText(/Sessão não autenticada|acesso|autenticação/i).first().waitFor({ timeout: 10000 });
      assert.equal(await p.getByText('TecnoVerde Bioinsumos PG').count(), 0);
    } finally {
      await revUi.context.close();
    }
  });

  assert.equal(passedJourneys.length, 27, `Esperadas 27 jornadas reais, executadas ${passedJourneys.length}`);
  console.log(`ALL_27_POSTGRES_18_JOURNEYS_PASSED=${passedJourneys.length}`);
} finally {
  if (browser) await browser.close().catch(() => {});
  if (!runtimeClosed) {
    runtimeClosed = true;
    await ctx.close().catch(() => {});
  }
  await rm(storageDir, { recursive: true, force: true }).catch(() => {});
}
