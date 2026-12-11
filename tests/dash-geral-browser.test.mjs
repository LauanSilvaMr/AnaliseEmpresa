// Dash Geral de Empresas no navegador. O App real é empacotado e servido localmente; TODAS as APIs são
// fixtures interceptadas (nenhum banco, e-mail ou job real). Não equivale à homologação do backend.
import test from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import { build } from 'esbuild';
import { chromium } from 'playwright';
import { artifactPath } from './artifacts.mjs';
import { evaluateTriage } from '../shared/triage.mjs';

const sessao = (acoes) => ({ actor: { id: 'operador', name: 'Operadora Sintética' }, activeContext: { type: 'INTERNAL' }, capabilities: acoes.map((action) => ({ action, context: 'INTERNAL', scope: { type: 'GLOBAL' } })) });
// Empresas no formato que GET /api/startups devolve de verdade (linha mapeada em server/repository.mjs);
// o perfil completo (onboarding + preTriage) só vem de GET /api/analyses/{id}, como no servidor.
const EMP = (id, name, extra) => ({ id: `00000000-0000-4000-8000-00000000000${id}`, name, sector: 'Tecnologia', city: 'Fortaleza', createdAt: '2026-12-01T12:00:00Z', pendingItems: [], nextAction: 'Sem ação pendente', ...extra });
const resumo = (t) => ({ status: t.status, priority: t.priority, pendingCount: t.pendingCount, completion: t.completion });
const hoje = new Date().toISOString();
const registry = { legalName: 'DELTA INOVACAO LTDA', tradeName: 'Delta', status: 'ATIVA', cnae: '6201501', cnaeDescription: 'Desenvolvimento de software', state: 'CE', foundationDate: '2020-01-03', city: 'FORTALEZA', postalCode: '60000-000', address: 'RUA A 1', queriedAt: hoje };
const perfis = {
  delta: { legalName: 'Delta Inovação Ltda', contactName: 'Dora Delta', email: 'dora@delta.example', phone: '85988887777', stage: 'Operação', state: 'CE', foundationDate: '2020-01-03',
    summary: 'Plataforma de telemonitoramento para hospitais de pequeno porte.', registry,
    evidence: [{ id: 'e1', type: 'CONSTITUICAO', title: 'Contrato social', status: 'VALIDADO' }, { id: 'e2', type: 'VINCULO', title: 'Procuração', status: 'VALIDADO' }] },
  gama: { contactName: 'Gil Respondente', email: 'gil@gama.example', stage: 'Validação', summaryMode: 'OMITTED', intakeOrigin: 'Sistema Filho' },
};
const triagem = { delta: evaluateTriage('CNPJ', perfis.delta, registry), gama: evaluateTriage('CPF', perfis.gama, null) };
const protTri = (n, quando = '2026-12-02T09:00:00Z') => ({ stage: 'TRIAGEM', protocol: `ADTIS-TRI-2026-00000${n}`, reason: 'Cadastro conferido; entra na triagem.', createdAt: quando, createdByName: 'Ana Analista', snapshot: {} });
const aprovada = { evaluationId: 'ev5', result: { complete: true, final: 74.2, notes: { maturity: 66 }, status: 'Converter' }, approvedAt: '2026-12-04T12:00:00Z' };
const contato = (n) => ({ contactName: `Contato ${n}`, contactEmail: `${n.toLowerCase()}@empresa.example`, contactPhone: '+5585988887777' });
const empresas = [
  // Em triagem (protocolo emitido, sem nota) com pendências operacionais.
  EMP(1, 'Alfa Soluções', { analysisId: 'a1', currentAnalysisState: 'EM_AUDITORIA', assignedName: 'Ana Analista', documentType: 'CNPJ', document: '11.222.333/0001-81', intakeOrigin: null, ...contato('Alfa'), stageEntries: [protTri(1)],
    pendingItems: [{ type: 'DOCUMENT', label: '2 solicitação(ões) documental(is) pendente(s)', blocking: true }, { type: 'TASK', label: '1 tarefa(s) em aberto' }], nextAction: '2 solicitação(ões) documental(is) pendente(s)' }),
  // Publicada antes dos protocolos e sem cadastro legal: pendência bloqueante e regularização da triagem.
  EMP(2, 'Beta Saúde', { analysisId: 'a2', currentAnalysisState: 'PUBLICADA', disecPublished: { result: 'Apta' }, disecApproved: aprovada, documentType: null }),
  // Veio do formulário (CPF), chega "zerada".
  EMP(3, 'Gama Agro', { analysisId: '30000000-0000-4000-8000-000000000003', currentAnalysisState: 'EM_TRIAGEM', campaignOrigin: 'Chamada 2026', documentType: 'CPF', document: '***.***.***-09', intakeOrigin: 'Sistema Filho', contactName: 'Gil Respondente', contactEmail: 'gil@gama.example', contactPhone: null, triageSummary: resumo(triagem.gama), nextAction: 'Concluir triagem cadastral' }),
];
const delta = EMP(4, 'Delta Inovação', { createdAt: '2026-12-05T12:00:00Z', registeredAt: '2026-12-05T12:00:00Z', registeredByName: 'Superadmin Sintético', analysisId: '30000000-0000-4000-8000-000000000004', currentAnalysisState: 'EM_TRIAGEM', documentType: 'CNPJ', document: '11.444.777/0001-61', intakeOrigin: null, contactName: 'Dora Delta', contactEmail: 'dora@delta.example', contactPhone: '+5585988887777', triageSummary: resumo(triagem.delta), stageEntries: [] });
// Publicada (avaliada, confirmada e publicada pela DISEC) e com protocolo de triagem: pronta para acompanhamento.
const epsilon = EMP(5, 'Épsilon Energia', { analysisId: 'a5', currentAnalysisState: 'PUBLICADA', currentEvaluationCompletedAt: '2026-12-03T12:00:00Z', currentEvaluationApprovedAt: '2026-12-04T12:00:00Z', currentPublishedAt: '2026-12-05T12:00:00Z', documentType: 'CNPJ', document: '11.222.333/0001-81', intakeOrigin: 'Importação em Lote', ...contato('Epsilon'), stageEntries: [protTri(2)], disecApproved: aprovada });
empresas.push(delta, epsilon);
const onboarding = { [delta.analysisId]: { ...perfis.delta, preTriage: triagem.delta }, [empresas[2].analysisId]: { ...perfis.gama, preTriage: triagem.gama } };
const diagnostico = { etapa: 5, identificacao: { organizacao: 'Gama Agro (formulário)', nome: 'Gil Respondente', email: 'gil@gama.example', telefone: '85977776666' },
  etapas: { 1: { dados: { setor: 'Agro', porte: 'Pequena', tipo: 'Startup' } }, 2: { dados: [{ indice: 0, valores: ['1'] }] } },
  catalogo: [{ indice: 0, tipo: 'sn', texto: 'A organização tem missão escrita?' }], resultado: { nivel: 'Inicial', percentual: 40, pontos_fortes: [], pontos_atencao: [], dimensoes: [] } };
const cadastros = [
  { id: '10000000-0000-4000-8000-000000000001', login: 'maria@org.example', full_name: 'Maria Solicitante', source: 'CAPTURE', state: 'PENDING_REVIEW', revision: 2, requested_at: '2026-12-02T10:00:00Z', verified_at: '2026-12-02T10:05:00Z', protocol: 'ADTIS-1000', declaredProfile: { phone: '85999990000', organization: 'Org Maria', purpose: 'Participar da chamada' }, complements: [], canRequestComplement: true },
  { id: '10000000-0000-4000-8000-000000000002', login: 'joao@org.example', full_name: 'João Pendente', source: 'SELF', state: 'EMAIL_PENDING', revision: 1, requested_at: '2026-12-03T10:00:00Z', declaredProfile: { organization: 'Org João' } },
  { id: '10000000-0000-4000-8000-000000000004', login: 'rui@org.example', full_name: 'Rui Complemento', source: 'SELF', state: 'COMPLEMENT_REQUIRED', revision: 4, requested_at: '2026-12-01T10:00:00Z', declaredProfile: { organization: 'Org Rui' }, complements: [{ id: 'c1', message: 'Envie o CNPJ da organização.', requestedAt: '2026-12-02T10:00:00Z' }] },
  { id: '10000000-0000-4000-8000-000000000003', login: 'lia@org.example', full_name: 'Lia Liberada', source: 'SELF', state: 'APPROVED', revision: 3, requested_at: '2026-11-20T10:00:00Z', reviewed_at: '2026-11-21T10:00:00Z' },
];
const convertida = { instancia: 'principal', id: '20000000-0000-4000-8000-000000000001', organizacao: 'Gama Agro (formulário)', setor: 'Agro', etapa: 5, versao: '1.0', nivel: 'Inicial', atualizado_em: '2026-12-04T12:00:00Z' };

test('Dash Geral: jornada única, liberação com senha, encaminhadas e todas as empresas', { timeout: 90000 }, async (t) => {
  const bundle = await build({
    stdin: { contents: `import React from 'react'; import {createRoot} from 'react-dom/client'; import App from './web-analytics/src/App'; createRoot(document.getElementById('root')).render(<App/>);`, loader: 'tsx', resolveDir: process.cwd() },
    bundle: true, splitting: true, format: 'esm', platform: 'browser', jsx: 'automatic', outdir: '/tmp/adtis-dash-geral-test', write: false, logLevel: 'silent',
  });
  const files = new Map(bundle.outputFiles.map((f) => [f.path.split('/').at(-1), f.text]));
  const css = [...files.keys()].filter((n) => n.endsWith('.css')).map((n) => `<link rel="stylesheet" href="/${n}">`).join('');
  const server = http.createServer((req, res) => {
    const name = new URL(req.url, 'http://local').pathname.split('/').at(-1);
    if (files.has(name)) { res.setHeader('Content-Type', name.endsWith('.css') ? 'text/css' : 'text/javascript'); res.end(files.get(name)); return; }
    res.setHeader('Content-Type', 'text/html');
    res.end(`<!doctype html><html><head>${css}</head><body><div id="root"></div><script type="module" src="/stdin.js"></script></body></html>`);
  });
  await new Promise((r) => server.listen(0, '127.0.0.1', r));
  t.after(() => { server.closeAllConnections(); return new Promise((r) => server.close(r)); });
  const browser = await chromium.launch({ headless: true });
  t.after(() => browser.close());
  const page = await browser.newPage({ viewport: { width: 1440, height: 1000 } });
  page.setDefaultTimeout(10000);
  const errors = [];
  page.on('pageerror', (e) => errors.push(e.message));
  let session = sessao(['startup.read', 'evaluation.read', 'evaluation.triage', 'evaluation.approve', 'workflow.manage', 'captacao.read', 'account.read', 'account.review', 'superadmin.manage']);
  let regs = cadastros;
  const calls = [];
  await page.route('**/api/**', async (route) => {
    const req = route.request(), url = new URL(req.url()), path = url.pathname;
    calls.push({ path, query: Object.fromEntries(url.searchParams), method: req.method(), body: req.postDataJSON(), headers: req.headers() });
    let body = { items: [] };
    if (path === '/api/session') body = session;
    else if (path === '/api/startups') body = { items: empresas };
    else if (path.startsWith('/api/analyses/')) { const e = empresas.find((x) => x.analysisId === path.split('/').at(-1)); body = { id: e.analysisId, state: e.currentAnalysisState, legalIdentity: e.documentType ? { registered: true, type: e.documentType, masked: '**.***.***/****-12', formatStatus: 'VALIDADO' } : { registered: false }, onboarding: onboarding[e.analysisId] ?? null }; }
    else if (path.startsWith('/api/disec/analyses/')) {
      const e = empresas.find((x) => x.analysisId === path.split('/').at(-1));
      body = { childEvidence: [{ instanceId: 'principal', personId: convertida.id, questions: [] }],
        items: e?.currentEvaluationCompletedAt ? [{ id: `ev-${e.analysisId}`, revision: 3, completed_at: e.currentEvaluationCompletedAt, approved_at: e.currentEvaluationApprovedAt ?? null }] : [] };
    }
    else if (path.endsWith('/approve') && req.method() === 'POST') {
      const e = empresas.find((x) => path.includes(`ev-${x.analysisId}`));
      e.currentEvaluationApprovedAt = '2026-12-06T14:00:00Z';
      body = { ok: true, approved_at: e.currentEvaluationApprovedAt };
    }
    else if (path.startsWith('/api/filho/diagnosticos/')) body = diagnostico;
    else if (path === '/api/identity/registrations') body = { items: regs };
    else if (path === '/api/filho/analitica') body = { metricas: {}, oportunidades: { IDENTIFIED: 4, TRIAGE: 2, ANALYSIS: 1, CONVERTED: 1, DISCARDED: 1 }, diagnosticos: { items: url.searchParams.get('oportunidade') === 'CONVERTED' ? [convertida] : [], nextCursor: null } };
    else if (path.startsWith('/api/filho/oportunidades/')) body = { state: 'CONVERTED', revision: 5, companyId: empresas[2].id, companyName: 'Gama Agro' };
    else if (path === '/api/auth/reauthenticate') body = { ok: true };
    else if (path.endsWith('/stage-entries') && req.method() === 'POST') {
      const alvo = empresas.find((x) => path.includes(x.id)), b = req.postDataJSON();
      const p = { stage: b.stage, protocol: b.stage === 'TRIAGEM' ? 'ADTIS-TRI-2026-000003' : 'ADTIS-ACO-2026-000004', reason: b.reason, createdAt: '2026-12-06T13:00:00Z', createdByName: 'Operadora Sintética', snapshot: b.stage === 'TRIAGEM' ? { n1: { status: 'PRONTA_PARA_REVISAO', pendingCount: 0 } } : { score: 74.2, maturity: 66, route: 'Converter' } };
      alvo.stageEntries = [...(alvo.stageEntries || []), p];
      await route.fulfill({ status: 201, contentType: 'application/json', body: JSON.stringify({ id: 'p1', startupId: alvo.id, ...p }) });
      return;
    }
    else if (path.endsWith('/review')) { regs = regs.map((r) => (r.id === cadastros[0].id ? { ...r, state: 'APPROVED', revision: 3 } : r)); body = { ok: true }; }
    await route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(body) });
  });
  const origin = `http://127.0.0.1:${server.address().port}`;
  await page.goto(origin + '/web-analytics/index.html?module=empresas');
  await page.getByRole('heading', { name: 'Dash Geral de Empresas' }).waitFor();
  await page.getByText('Dados reais ·').waitFor();

  // Empresas (layout V4, aba inicial): cartões em 2 colunas, CNPJ primeiro; faixa de origem (só dois meios).
  const cards = page.locator('.ev4 .co');
  assert.deepEqual(await cards.locator('h3').allTextContents(), ['Delta Inovação', 'Alfa Soluções', 'Épsilon Energia', 'Gama Agro', 'Beta Saúde']);
  const card = (nome) => cards.filter({ hasText: nome });
  assert.match(await card('Delta Inovação').locator('.strip').textContent(), /^SISTEMA INTERNO.*Cadastrar startup/);
  assert.match(await card('Épsilon Energia').locator('.strip').textContent(), /^SISTEMA INTERNO.*lote/);
  assert.match(await card('Gama Agro').locator('.strip').textContent(), /^SISTEMA FORMULÁRIO.*Diagnóstico/);
  // KPIs da aba (dados reais da lista).
  const kpiE = async (rotulo) => (await page.locator('.ev4 .kpi', { hasText: rotulo }).locator('b').textContent()).trim();
  assert.equal(await kpiE('Todas as empresas'), '5');
  assert.equal(await kpiE('Aguardando decisão'), '2');
  assert.equal(await kpiE('Na DISEC'), '1');
  // Ordem interna: nome, etapa (stepper de 7 círculos), protocolo | dados, N1 | DISEC, pendências, resultado, rodapé.
  const ordem = await card('Delta Inovação').locator('.cb').evaluate((c) => [...c.children].map((x) => x.className.split(' ')[0]));
  assert.deepEqual(ordem, ['who', 'stg', 'prot', 'info', 'n1', 'pd', 'mt', 'ft']);
  assert.match(await card('Delta Inovação').locator('.stg').textContent(), /Cadastrada · aguardando liberação.*Etapa 1 de 7/);
  assert.equal(await card('Delta Inovação').locator('.stp li').count(), 7);
  assert.match(await card('Delta Inovação').locator('.n1').textContent(), /N1 · triagem não iniciada/);
  assert.match(await card('Delta Inovação').locator('.prot').textContent(), /Sem protocolo/);
  assert.match(await card('Alfa Soluções').locator('.stg').textContent(), /Triagem concluída · em avaliação DISEC.*Etapa 4 de 7/);
  assert.equal(await card('Alfa Soluções').locator('.stp li.d').count(), 3);
  assert.match(await card('Alfa Soluções').locator('.n1.dis').textContent(), /DISEC em avaliação/);
  assert.match(await card('Épsilon Energia').locator('.stg').textContent(), /Publicada · decidir acompanhamento.*Etapa 7 de 7/);
  assert.match(await card('Épsilon Energia').locator('.mt').textContent(), /NOTA74\.2.*MATURIDADE66.*TRILHAConverter/);
  assert.match(await card('Delta Inovação').locator('.mt').textContent(), /NOTA—.*MATURIDADE—.*TRILHA—/, 'sem dado real: vazio');
  assert.match(await card('Delta Inovação').locator('.info').textContent(), /CNPJ11\.444\.777\/0001-61.*\(85\) 98888-7777.*dora@delta\.example/);
  assert.match(await card('Gama Agro').locator('.info').textContent(), /CPF\*\*\*.*Telefone.*Não informado/);
  assert.match(await card('Beta Saúde').locator('.pd').textContent(), /1 pendência.*Cadastro legal \(CNPJ ou CPF\) não informado/);
  assert.match(await card('Alfa Soluções').locator('.prot').textContent(), /PROTOCOLO · TRIAGEM.*ADTIS-TRI-2026-000001/);
  assert.match(await card('Épsilon Energia').locator('.n1').first().getAttribute('class'), /n1/);
  assert.equal(await card('Épsilon Energia').locator('.ring').first().getAttribute('aria-label'), 'N1 100%');
  // Ação de cada etapa, ao lado direito de "Ver empresa".
  assert.equal(await card('Delta Inovação').getByRole('button', { name: /^Liberar para a triagem/ }).count(), 1);
  assert.equal(await card('Alfa Soluções').getByRole('button', { name: /^Liberar avaliação/ }).count(), 1);
  assert.equal(await card('Épsilon Energia').getByRole('button', { name: /^Enviar para acompanhamento/ }).count(), 1);
  assert.equal(await card('Beta Saúde').getByRole('button', { name: /^Registrar protocolo de triagem/ }).count(), 1);
  const rodape = await card('Delta Inovação').locator('.btns button').allTextContents();
  assert.deepEqual(rodape, ['Ver empresa', 'Liberar para a triagem →']);
  // Filtros de origem e etapa lado a lado.
  const [fo, fe] = await Promise.all(['ORIGEM', 'ETAPA'].map((n) => page.getByRole('group', { name: n }).boundingBox()));
  assert.ok(Math.abs(fo.y - fe.y) < 4 && fe.x > fo.x, 'Etapa ao lado de Origem');
  // Nada cortado à direita dos cartões: 1500px e 2400px (zoom de 80%).
  const cortes = async () => page.locator('.ev4 .co').evaluateAll((cs) => cs.flatMap((c) => {
    const r = c.getBoundingClientRect();
    return [...c.querySelectorAll('*')].filter((x) => { const b = x.getBoundingClientRect(); return b.width && b.right > r.right + 0.5; }).map((x) => `${c.querySelector('h3')?.textContent}: ${x.className || x.tagName}`);
  }));
  for (const largura of [1500, 2400]) {
    await page.setViewportSize({ width: largura, height: 1100 });
    await page.waitForTimeout(150);
    assert.deepEqual(await cortes(), [], `nada cortado a ${largura}px`);
    const colunas = await page.locator('.ev4 .grid').evaluate((g) => getComputedStyle(g).gridTemplateColumns.split(' ').length);
    assert.equal(colunas, 2, `2 colunas a ${largura}px`);
    const alturas = await cards.evaluateAll((cs) => cs.slice(0, 2).map((c) => c.querySelector('.prot').getBoundingClientRect().top - c.getBoundingClientRect().top));
    assert.ok(Math.abs(alturas[0] - alturas[1]) < 1, 'protocolo alinhado entre cartões vizinhos');
    await page.screenshot({ path: artifactPath(`empresas-v4-${largura}.png`), fullPage: true });
  }
  await page.setViewportSize({ width: 1440, height: 1000 });
  await page.getByRole('group', { name: 'ORIGEM' }).getByRole('button', { name: /Sistema formulário/ }).click();
  assert.deepEqual(await cards.locator('h3').allTextContents(), ['Gama Agro']);
  await page.getByRole('group', { name: 'ORIGEM' }).getByRole('button', { name: /^Todas/ }).click();
  await page.getByRole('button', { name: 'Só com CNPJ' }).click();
  assert.deepEqual(await cards.locator('h3').allTextContents(), ['Delta Inovação', 'Alfa Soluções', 'Épsilon Energia']);
  await page.getByRole('button', { name: 'Só com CNPJ' }).click();
  await page.getByLabel('Buscar empresa').fill('11444777');
  assert.deepEqual(await cards.locator('h3').allTextContents(), ['Delta Inovação'], 'busca por CNPJ');
  await page.getByLabel('Buscar empresa').fill('');

  // "Liberar para a triagem": requisitos, justificativa mínima (20, exigida pelo servidor) + confirmação → protocolo real.
  await card('Delta Inovação').getByRole('button', { name: /^Liberar para a triagem/ }).click();
  let modal = page.getByRole('dialog', { name: 'Liberar para a triagem' });
  await modal.waitFor();
  assert.match(await modal.locator('.flow').textContent(), /Cadastrada.*→.*Em triagem/);
  assert.equal(await modal.getByRole('tab', { name: 'Devolver' }).isDisabled(), true, 'devolução pendente de backend');
  const confirmar = modal.getByRole('button', { name: 'Confirmar liberação' });
  assert.equal(await confirmar.isDisabled(), true);
  await modal.getByLabel(/Justificativa/).fill('Curta demais');
  await modal.getByRole('checkbox').check();
  assert.equal(await confirmar.isDisabled(), true, 'justificativa com menos de 20 caracteres');
  await modal.getByText('12 / 20').waitFor();
  await modal.getByLabel(/Justificativa/).fill('CNPJ ativo e cadastro conferido pela equipe.');
  // Filtros de entrada DISEC Meta 4: sem os quatro em "Passa", a liberação fica bloqueada.
  assert.equal(await confirmar.isDisabled(), true, 'filtros de entrada ainda não respondidos');
  for (const nome of ['Saúde', 'CNPJ', 'Decisor', 'Integridade']) await modal.getByRole('radiogroup', { name: 'Filtro ' + nome }).getByRole('radio', { name: 'Passa', exact: true }).click();
  await modal.getByRole('radiogroup', { name: 'Filtro Decisor' }).getByRole('radio', { name: 'Descrição pendente' }).click();
  await modal.getByLabel('Motivo do filtro Decisor').fill('Decisor ainda não identificado');
  await modal.getByText('Filtro de entrada não atendido.').waitFor();
  assert.equal(await confirmar.isDisabled(), true, 'descrição pendente bloqueia');
  await modal.getByRole('radiogroup', { name: 'Filtro Decisor' }).getByRole('radio', { name: 'Passa', exact: true }).click();
  await confirmar.click();
  modal = page.getByRole('dialog', { name: 'Protocolo emitido' });
  await modal.locator('.dx-comp-num', { hasText: 'ADTIS-TRI-2026-000003' }).waitFor();
  assert.match(await modal.textContent(), /Operadora Sintética.*Origem.*Sistema interno.*CNPJ ativo e cadastro conferido/);
  const post = calls.find((c) => c.path.endsWith('/stage-entries') && c.method === 'POST');
  assert.deepEqual(post.body.stage, 'TRIAGEM');
  assert.deepEqual(post.body.reason, 'CNPJ ativo e cadastro conferido pela equipe.');
  assert.deepEqual(Object.values(post.body.filters).map((f) => f.status), ['pass', 'pass', 'pass', 'pass']);
  assert.match(post.headers['idempotency-key'], /^[0-9a-f-]{36}$/);
  await page.screenshot({ path: artifactPath('empresas-v4-protocolo.png') });
  await modal.getByRole('button', { name: 'Concluir' }).click();
  await page.locator('.toast', { hasText: 'protocolo ADTIS-TRI-2026-000003 registrado' }).waitFor();
  await card('Delta Inovação').locator('.stg', { hasText: 'Em triagem' }).waitFor();
  assert.match(await card('Delta Inovação').locator('.prot').textContent(), /ADTIS-TRI-2026-000003/);

  // Em triagem → "Preencher dados": as conferências reais da N1 (servidor), resolvidas na Central.
  await card('Delta Inovação').getByRole('button', { name: /^Preencher dados/ }).click();
  modal = page.getByRole('dialog', { name: 'Preencher dados da triagem' });
  await modal.locator('.rq li').first().waitFor();
  assert.equal(await modal.locator('.rq li').count(), triagem.delta.checks.length);
  assert.match(await modal.textContent(), new RegExp(`${triagem.delta.passed} de ${triagem.delta.checks.length} conferências`));
  assert.equal(await modal.getByRole('link', { name: /Conferir na Central/ }).getAttribute('href'), '/#central-analise?empresa=' + delta.id);
  assert.equal(await modal.getByRole('button', { name: 'Devolver para Cadastrada' }).isDisabled(), true);
  await page.screenshot({ path: artifactPath('empresas-v4-triagem.png') });
  await page.keyboard.press('Escape');
  await modal.waitFor({ state: 'detached' });

  // Avaliação DISEC → "Liberar avaliação": a avaliação é concluída na Central (o modal leva até lá).
  await card('Alfa Soluções').getByRole('button', { name: /^Liberar avaliação/ }).click();
  modal = page.getByRole('dialog', { name: 'Liberar avaliação DISEC' });
  assert.equal(await modal.getByRole('link', { name: /Abrir avaliação na Central/ }).getAttribute('href'), '/#central-analise?empresa=' + empresas[0].id);
  await page.mouse.click(5, 5);
  await modal.waitFor({ state: 'detached' });

  // Avaliação concluída → "Liberar confirmação": aprovação DISEC real com a revisão atual.
  empresas[0].currentEvaluationCompletedAt = '2026-12-05T10:00:00Z';
  await page.getByRole('button', { name: 'Atualizar' }).click();
  await card('Alfa Soluções').getByRole('button', { name: /^Liberar confirmação/ }).click();
  modal = page.getByRole('dialog', { name: 'Liberar confirmação DISEC' });
  await modal.getByLabel(/Justificativa/).fill('Avaliação revisada');
  await modal.getByRole('checkbox').check();
  await modal.getByRole('button', { name: 'Confirmar liberação' }).click();
  await page.locator('.toast', { hasText: 'Alfa Soluções: avaliação DISEC confirmada' }).waitFor();
  const aprov = calls.find((c) => c.path === '/api/disec/evaluations/ev-a1/approve');
  assert.deepEqual(aprov.body, { revision: 3, justification: 'Avaliação revisada' });
  await card('Alfa Soluções').locator('.stg', { hasText: 'DISEC confirmada · aguardando publicação' }).waitFor();
  delete empresas[0].currentEvaluationCompletedAt; delete empresas[0].currentEvaluationApprovedAt;
  await page.getByRole('button', { name: 'Atualizar' }).click();
  await card('Alfa Soluções').locator('.stg', { hasText: 'em avaliação DISEC' }).waitFor();

  // "Enviar para acompanhamento" só depois da publicação.
  await card('Épsilon Energia').getByRole('button', { name: /^Enviar para acompanhamento/ }).click();
  modal = page.getByRole('dialog', { name: 'Enviar para acompanhamento' });
  assert.match(await modal.locator('.flow').textContent(), /Publicada.*→.*Em acompanhamento/);
  await modal.getByLabel(/Justificativa/).fill('Trilha Converter aprovada; plano de acompanhamento definido.');
  await modal.getByRole('checkbox').check();
  await modal.getByRole('button', { name: 'Confirmar liberação' }).click();
  await page.getByRole('dialog', { name: 'Protocolo emitido' }).getByRole('button', { name: 'Concluir' }).click();
  await card('Épsilon Energia').locator('.stg', { hasText: 'Em acompanhamento' }).waitFor();

  // Detalhe do cadastro interno: cabeçalho, stepper grande, KPIs, quadros, checklist e duas colunas.
  await card('Delta Inovação').getByRole('button', { name: 'Ver empresa Delta Inovação' }).click();
  let perfil = page.locator('.ev4.det');
  await perfil.getByRole('heading', { name: 'Delta Inovação', level: 2 }).waitFor();
  await perfil.getByText('Consulta à Receita (CNPJ)').waitFor();
  const texto = async () => (await perfil.textContent()).replace(/\s+/g, ' ');
  assert.match(await texto(), /Origem e documentos.*Meio de entrada.*Cadastro manual \(Cadastrar startup\).*Cadastrada por.*Superadmin Sintético/);
  assert.match(await texto(), /Documento legal.*CNPJ 11\.444\.777\/0001-61.*Ato de constituição.*Contrato social.*Validado/);
  assert.match(await texto(), /Checklist de conferências.*Consulta cadastral.*Cadastro informado.*Referências/);
  assert.match(await texto(), /Resultado e protocolos.*ADTIS-TRI-2026-000003.*Liberada · Cadastrada → Em triagem.*CNPJ ativo e cadastro conferido/);
  assert.match(await texto(), /Fundação.*03\/01\/2020/, 'datas no formato brasileiro');
  assert.equal(await perfil.locator('.kqs .kq').count(), 5);
  assert.equal(await perfil.locator('.gqs .gq').count(), 3);
  assert.equal(await perfil.locator('.stp.big li').count(), 7, 'jornada em 7 etapas');
  assert.equal(await perfil.locator('.stp.big li.d').count(), 1, 'cadastrada');
  assert.match(await perfil.locator('.stp.big li.c').textContent(), /Triagem.*ADTIS-TRI-2026-000003|Triagem.*Em triagem/);
  assert.match(await perfil.locator('.cur').textContent(), /ETAPA ATUAL · 2 DE 7.*Em triagem/);
  assert.match(await perfil.locator('.dh .prot').textContent(), /PROTOCOLO · TRIAGEM.*ADTIS-TRI-2026-000003/);
  assert.equal((await perfil.locator('.rg .ring').boundingBox()).width, 124, 'anel da N1 grande no cabeçalho');
  assert.deepEqual(await perfil.locator('.acts').getByRole('button').allTextContents(), ['Preencher dados →']);
  assert.equal(await perfil.getByRole('link', { name: 'Central de Análise ↗' }).getAttribute('href'), '/#central-analise?empresa=' + delta.id);
  for (const largura of [1500, 2400]) {
    await page.setViewportSize({ width: largura, height: 1100 });
    await page.waitForTimeout(150);
    assert.equal(await page.evaluate(() => document.documentElement.scrollWidth > innerWidth), false, `detalhe sem rolagem lateral a ${largura}px`);
    await page.screenshot({ path: artifactPath(`empresas-v4-detalhe-${largura}.png`), fullPage: true });
  }
  await page.setViewportSize({ width: 1440, height: 1000 });
  // Voltar fica visível (fixo no topo) mesmo depois de rolar a página.
  await page.mouse.wheel(0, 1400);
  await page.waitForTimeout(150);
  const voltar = perfil.getByRole('button', { name: /Voltar para Empresas/ });
  assert.ok((await voltar.boundingBox()).y < 80, 'botão voltar visível após rolar');
  await voltar.click();

  // Detalhe de empresa vinda do formulário: respostas do diagnóstico original e pendência de documento.
  await page.getByRole('button', { name: 'Ver empresa Gama Agro' }).click();
  perfil = page.locator('.ev4.det');
  await perfil.getByText('Respostas do formulário (Diagnóstico)').waitFor();
  await perfil.locator('.kvg > div', { hasText: 'Porte' }).getByText('Pequena').waitFor();
  assert.match(await texto(), /SISTEMA FORMULÁRIO.*Encaminhada pelo Diagnóstico Empresarial/);
  assert.match(await texto(), /Respondente.*Gil Respondente/);
  assert.match(await texto(), /Empresa sem CNPJ: confirmar o documento/);
  assert.equal(await perfil.getByRole('button', { name: /^Liberar para a triagem/ }).count(), 1);
  await page.screenshot({ path: artifactPath('empresas-v4-detalhe-formulario.png'), fullPage: true });
  await perfil.getByRole('button', { name: /Voltar para Empresas/ }).click();

  // Jornada (antiga visão geral): KPIs e jornada vêm das três fontes.
  await page.getByRole('tab', { name: 'Jornada' }).click();
  // Jornada: KPIs das 7 etapas e gráficos de linha no tempo (sem as barras laterais antigas).
  const kpi = async (rotulo) => (await page.locator('.ck', { hasText: rotulo }).first().locator('strong').textContent()).trim();
  assert.equal(await kpi('Empresas no sistema'), '5');
  assert.equal(await kpi('Em triagem'), '1');
  assert.equal(await kpi('Na DISEC'), '1');
  assert.equal(await kpi('Publicadas'), '1');
  assert.equal(await kpi('Em acompanhamento'), '1');
  assert.equal(await kpi('Pendências abertas'), '3');
  assert.equal(await page.locator('.dx-jor-row').count(), 0, 'barras laterais removidas');
  const entradas = page.locator('.card', { hasText: 'Entradas em cada etapa ao longo do tempo' });
  assert.deepEqual(await entradas.locator('.legend .lg').allTextContents(), ['Cadastradas ', 'Entraram na triagem ', 'Triagem concluída ', 'Publicadas ', 'Acompanhamento ']);
  assert.equal(await entradas.locator('svg polyline').count(), 5);
  await entradas.locator('.lc-plot').hover({ position: { x: 300, y: 40 } });
  await entradas.locator('.lc-tip').waitFor();
  const tempo = page.locator('.card', { hasText: 'Quanto tempo leva cada etapa' });
  assert.equal(await tempo.locator('svg polyline').count(), 2);
  assert.deepEqual(await page.locator('.dx-dist li').evaluateAll((li) => li.map((x) => [x.querySelector('b').textContent, x.querySelector('strong').textContent])).then((v) => Object.fromEntries(v)),
    { Cadastrada: '1', 'Em triagem': '1', 'Avaliação DISEC': '1', 'Aguardando confirmação': '0', 'Aguardando publicação': '0', Publicada: '1', Acompanhamento: '1', Reprovada: '0' });
  await page.screenshot({ path: artifactPath('dash-geral-visao.png'), fullPage: true });

  // Liberações: decisão exige justificativa, senha e confirmação; a senha é reconfirmada antes do envio.
  await page.getByRole('tab', { name: /Liberações/ }).click();
  // Liberações: pedidos por dia em colunas.
  const colLib = page.locator('.card', { hasText: 'Pedidos de cadastro por dia' });
  assert.equal(await colLib.locator('.dx-bar').count(), 30);
  await colLib.locator('.dx-bar').last().hover();
  await colLib.locator('.lc-tip', { hasText: 'Pedidos de cadastro' }).waitFor();
  // Com complemento aberto o servidor recusa decisões: o pedido aparece na fila, mas só para consulta.
  await page.locator('.dx-reg', { hasText: 'Rui Complemento' }).getByRole('button', { name: 'Ver pedido' }).click();
  await page.getByRole('dialog', { name: 'Rui Complemento' }).getByText('a decisão fica disponível quando o solicitante responder').waitFor();
  assert.equal(await page.getByRole('dialog').getByRole('button', { name: /Liberar cadastro/ }).count(), 0);
  await page.getByRole('dialog').getByRole('button', { name: 'Voltar' }).click();
  await page.getByRole('button', { name: 'Analisar e liberar' }).click();
  const dialog = page.getByRole('dialog', { name: 'Maria Solicitante' });
  await dialog.waitFor();
  const enviar = dialog.getByRole('button', { name: 'Liberar cadastro →' });
  assert.equal(await enviar.isDisabled(), true);
  await dialog.getByLabel(/Justificativa/).fill('Dados conferidos com a instituição.');
  await dialog.getByLabel('Confirme sua senha').fill('senha-sintetica');
  assert.equal(await enviar.isDisabled(), true, 'sem a confirmação marcada o botão segue bloqueado');
  await dialog.getByRole('checkbox').check();
  await page.screenshot({ path: artifactPath('dash-geral-liberacao.png') });
  await enviar.click();
  await page.locator('.toast', { hasText: 'Cadastro de Maria Solicitante liberado.' }).waitFor();
  const iReauth = calls.findIndex((c) => c.path === '/api/auth/reauthenticate');
  const iReview = calls.findIndex((c) => c.path.endsWith('/review'));
  assert.ok(iReauth >= 0 && iReview > iReauth, 'reautenticação antes da decisão');
  assert.deepEqual(calls[iReview].body, { decision: 'APPROVED', revision: 2, reason: 'Dados conferidos com a instituição.' });
  assert.match(calls[iReview].headers['idempotency-key'], /^[0-9a-f-]{36}$/);
  await page.locator('.dx-reg', { hasText: 'Maria Solicitante' }).waitFor({ state: 'detached' });

  // A aba "Fase de cadastro" foi removida.
  assert.equal(await page.getByRole('tab', { name: /Fase de cadastro/ }).count(), 0);
  assert.deepEqual(await page.getByRole('tab').allTextContents().then((t) => t.map((x) => x.replace(/\d+$/, ''))), ['Empresas', 'Jornada', 'Liberações', 'Encaminhadas']);

  // Encaminhadas: o diagnóstico convertido aparece ligado à empresa e à etapa atual.
  await page.getByRole('tab', { name: /Encaminhadas/ }).click();
  const linha = page.locator('tr', { hasText: 'Gama Agro (formulário)' });
  await linha.waitFor();
  assert.match(await linha.textContent(), /Gama Agro.*Triagem/);
  assert.equal(await page.locator('.card', { hasText: 'Encaminhamentos por dia' }).locator('.dx-bar').count(), 30);
  await page.screenshot({ path: artifactPath('dash-geral-encaminhadas.png'), fullPage: true });

  // Link direto (ex.: logo após Cadastrar startup) abre o perfil da empresa.
  await page.goto(origin + '/web-analytics/index.html?module=empresas&empresa=' + delta.id);
  await page.locator('.ev4.det').getByRole('heading', { name: 'Delta Inovação', level: 2 }).waitFor();
  await page.getByRole('button', { name: /Voltar para Empresas/ }).click();
  assert.deepEqual(errors, []);

  // Sessão só com captação: nenhuma consulta a empresas ou cadastros; os números dessas fontes ficam "—".
  session = sessao(['captacao.read']);
  calls.length = 0;
  await page.reload();
  await page.getByRole('heading', { name: 'Dash Geral de Empresas' }).waitFor();
  await page.getByText('Dados reais ·').waitFor();
  assert.equal(calls.some((c) => c.path === '/api/startups' || c.path === '/api/identity/registrations'), false);
  await page.getByText('Sua sessão não tem permissão para esta fonte.').waitFor();
  await page.getByRole('tab', { name: 'Jornada' }).click();
  assert.equal(await kpi('Empresas no sistema'), '—');
  assert.equal(await kpi('Em triagem'), '—');
  assert.equal((await page.getByRole('tab', { name: /Encaminhadas/ }).textContent()).trim(), 'Encaminhadas1');
  await page.getByRole('tab', { name: /Liberações/ }).click();
  await page.getByText('Sua sessão não tem permissão para esta fonte.').waitFor();

  // Sem nenhuma das permissões, o App nega o módulo.
  session = sessao(['reports.read']);
  await page.reload();
  await page.getByRole('alert').filter({ hasText: 'Acesso negado' }).waitFor();
  assert.deepEqual(errors, []);
});
