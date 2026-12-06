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
// Triagem concluída (nota aprovada) e com protocolo de triagem: pronta para acompanhamento.
const epsilon = EMP(5, 'Épsilon Energia', { analysisId: 'a5', currentAnalysisState: 'CONCLUIDA', documentType: 'CNPJ', document: '11.222.333/0001-81', intakeOrigin: 'Importação em Lote', ...contato('Epsilon'), stageEntries: [protTri(2)], disecApproved: aprovada });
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
  let session = sessao(['startup.read', 'evaluation.read', 'evaluation.triage', 'workflow.manage', 'captacao.read', 'account.read', 'account.review', 'superadmin.manage']);
  let regs = cadastros;
  const calls = [];
  await page.route('**/api/**', async (route) => {
    const req = route.request(), url = new URL(req.url()), path = url.pathname;
    calls.push({ path, query: Object.fromEntries(url.searchParams), method: req.method(), body: req.postDataJSON(), headers: req.headers() });
    let body = { items: [] };
    if (path === '/api/session') body = session;
    else if (path === '/api/startups') body = { items: empresas };
    else if (path.startsWith('/api/analyses/')) { const e = empresas.find((x) => x.analysisId === path.split('/').at(-1)); body = { id: e.analysisId, state: e.currentAnalysisState, legalIdentity: e.documentType ? { registered: true, type: e.documentType, masked: '**.***.***/****-12', formatStatus: 'VALIDADO' } : { registered: false }, onboarding: onboarding[e.analysisId] ?? null }; }
    else if (path.startsWith('/api/disec/analyses/')) body = { childEvidence: [{ instanceId: 'principal', personId: convertida.id, questions: [] }] };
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

  // Empresas em cards (aba inicial): CNPJ primeiro; faixa de origem (só dois meios), N1 no topo, contatos no card.
  const cards = page.locator('.dx-card');
  assert.deepEqual(await cards.locator('h3').allTextContents(), ['Delta Inovação', 'Alfa Soluções', 'Épsilon Energia', 'Gama Agro', 'Beta Saúde']);
  const card = (nome) => cards.filter({ hasText: nome });
  assert.match(await card('Delta Inovação').locator('.dx-origem').textContent(), /^Sistema interno.*Cadastrar startup/);
  assert.match(await card('Épsilon Energia').locator('.dx-origem').textContent(), /^Sistema interno.*lote/);
  assert.match(await card('Gama Agro').locator('.dx-origem').textContent(), /^Sistema formulário.*Diagnóstico/);
  // N1 no topo do card (antes do nome) e a empresa chega "zerada".
  const ordem = await card('Delta Inovação').evaluate((c) => [...c.children].map((x) => x.className));
  assert.deepEqual(ordem.slice(0, 3), ['dx-origem', 'dx-card-top', 'dx-card-head']);
  assert.match(await card('Delta Inovação').locator('.dx-card-top').textContent(), /N1 · triagem não iniciada.*Cadastrada · aguardando decisão/);
  assert.match(await card('Delta Inovação').locator('.dx-card-contato').textContent(), /CNPJ11\.444\.777\/0001-61.*dora@delta\.example.*\(85\) 98888-7777/);
  assert.match(await card('Gama Agro').locator('.dx-card-contato').textContent(), /CPF\*\*\*.*Telefone.*Não informado/);
  // Sem cadastro legal é pendência (antes dizia "Nenhuma").
  assert.match(await card('Beta Saúde').locator('.dx-card-dl').textContent(), /Pendências.*Cadastro legal \(CNPJ ou CPF\) não informado/);
  assert.match(await card('Alfa Soluções').locator('.dx-card-dl').textContent(), /Protocolo.*ADTIS-TRI-2026-000001/);
  // Passagens possíveis em cada etapa.
  assert.equal(await card('Delta Inovação').getByRole('button', { name: /^Ir para a triagem/ }).count(), 1);
  assert.equal(await card('Alfa Soluções').locator('.dx-card-foot .btn-lead').count(), 0, 'em triagem, sem nota: nenhuma passagem');
  assert.equal(await card('Épsilon Energia').getByRole('button', { name: /^Enviar para acompanhamento/ }).count(), 1);
  assert.equal(await card('Épsilon Energia').locator('.dx-n1.done').count(), 1, 'triagem concluída mostra ✓');
  assert.equal(await card('Beta Saúde').getByRole('button', { name: /^Registrar protocolo de triagem/ }).count(), 1);
  // Destaque ao passar o mouse.
  const sombra = async () => card('Delta Inovação').evaluate((c) => getComputedStyle(c).transform);
  const antes = await sombra();
  await card('Delta Inovação').hover();
  await page.waitForTimeout(250);
  assert.notEqual(await sombra(), antes, 'o card sobe no hover');
  await page.screenshot({ path: artifactPath('dash-geral-cards.png'), fullPage: true });
  await page.getByRole('group', { name: 'Filtrar por origem' }).getByRole('button', { name: /Sistema formulário/ }).click();
  assert.deepEqual(await cards.locator('h3').allTextContents(), ['Gama Agro']);
  await page.getByRole('group', { name: 'Filtrar por origem' }).getByRole('button', { name: /^Todas/ }).click();
  await page.getByRole('button', { name: 'Só com CNPJ' }).click();
  assert.deepEqual(await cards.locator('h3').allTextContents(), ['Delta Inovação', 'Alfa Soluções', 'Épsilon Energia']);
  await page.getByRole('button', { name: 'Só com CNPJ' }).click();
  await page.getByLabel('Buscar empresa').fill('11444777');
  assert.deepEqual(await cards.locator('h3').allTextContents(), ['Delta Inovação'], 'busca por CNPJ');
  await page.getByLabel('Buscar empresa').fill('');

  // "Ir para a triagem": justificativa mínima + confirmação → protocolo emitido e comprovante.
  await card('Delta Inovação').getByRole('button', { name: /^Ir para a triagem/ }).click();
  let modal = page.getByRole('dialog', { name: 'Ir para a triagem' });
  await modal.waitFor();
  const gerar = modal.getByRole('button', { name: /Gerar protocolo/ });
  assert.equal(await gerar.isDisabled(), true);
  await modal.getByLabel(/Justificativa/).fill('Curta demais');
  await modal.getByRole('checkbox').check();
  assert.equal(await gerar.isDisabled(), true, 'justificativa com menos de 20 caracteres');
  await modal.getByText('Faltam 8 caracteres').waitFor();
  await modal.getByLabel(/Justificativa/).fill('CNPJ ativo e cadastro conferido pela equipe.');
  await gerar.click();
  modal = page.getByRole('dialog', { name: 'Protocolo emitido' });
  await modal.locator('.dx-comp-num', { hasText: 'ADTIS-TRI-2026-000003' }).waitFor();
  assert.match(await modal.textContent(), /Operadora Sintética.*Origem.*Sistema interno.*CNPJ ativo e cadastro conferido/);
  const post = calls.find((c) => c.path.endsWith('/stage-entries') && c.method === 'POST');
  assert.deepEqual(post.body, { stage: 'TRIAGEM', reason: 'CNPJ ativo e cadastro conferido pela equipe.' });
  assert.match(post.headers['idempotency-key'], /^[0-9a-f-]{36}$/);
  await page.screenshot({ path: artifactPath('dash-geral-protocolo.png') });
  await modal.getByRole('button', { name: 'Concluir' }).click();
  await page.locator('.toast', { hasText: 'Protocolo ADTIS-TRI-2026-000003 registrado' }).waitFor();
  await card('Delta Inovação').locator('.tag', { hasText: 'Em triagem' }).waitFor();

  // "Enviar para acompanhamento" depois da triagem concluída (✓).
  await card('Épsilon Energia').getByRole('button', { name: /^Enviar para acompanhamento/ }).click();
  modal = page.getByRole('dialog', { name: 'Enviar para acompanhamento' });
  assert.match(await modal.textContent(), /Nota 74\.2 · Maturidade 66 · Converter/);
  await modal.getByLabel(/Justificativa/).fill('Trilha Converter aprovada; plano de acompanhamento definido.');
  await modal.getByRole('checkbox').check();
  await modal.getByRole('button', { name: /Gerar protocolo/ }).click();
  await page.getByRole('dialog', { name: 'Protocolo emitido' }).getByRole('button', { name: 'Concluir' }).click();
  await card('Épsilon Energia').locator('.tag', { hasText: 'Em acompanhamento' }).waitFor();

  // Perfil (página inteira) do cadastro interno: origem, documentos, conferência, protocolos e cadastro agrupado.
  await card('Delta Inovação').getByRole('button', { name: 'Ver empresa Delta Inovação' }).click();
  let perfil = page.locator('.dx-pagina');
  await perfil.getByRole('heading', { name: 'Delta Inovação', level: 2 }).waitFor();
  await perfil.getByText('Consulta à Receita (CNPJ)').waitFor();
  const texto = async () => (await perfil.textContent()).replace(/\s+/g, ' ');
  assert.match(await texto(), /Como a empresa chegou.*Meio de entrada.*Cadastro manual \(Cadastrar startup\).*Cadastrada por.*Superadmin Sintético/);
  assert.match(await texto(), /Documentos de origem.*Documento legal.*CNPJ 11\.444\.777\/0001-61.*Ato de constituição.*Contrato social.*Validado/);
  assert.match(await texto(), /Conferência de documentos.*Conferência humana \(analistas\)/);
  assert.match(await texto(), /Protocolos \(1\).*ADTIS-TRI-2026-000003/);
  assert.match(await texto(), /Data de abertura.*03\/01\/2020/, 'datas no formato brasileiro');
  assert.equal(await perfil.locator('.dx-fluxo li.done').count(), 2, 'cadastrada e triagem');
  await page.screenshot({ path: artifactPath('dash-geral-perfil-manual.png'), fullPage: true });
  await perfil.getByRole('button', { name: '← Voltar ao Dash Geral' }).click();

  // Perfil de empresa vinda do formulário: respostas do diagnóstico original e pendência de documento.
  await page.getByRole('button', { name: 'Ver empresa Gama Agro' }).click();
  perfil = page.locator('.dx-pagina');
  await perfil.getByText('Respostas do formulário (Diagnóstico)').waitFor();
  await perfil.locator('.dx-kv', { hasText: 'Porte' }).getByText('Pequena').waitFor();
  assert.match(await texto(), /Sistema formulário.*Encaminhada pelo Diagnóstico Empresarial/);
  assert.match(await texto(), /Respondente.*Gil Respondente/);
  assert.match(await texto(), /Empresa sem CNPJ: confirmar o documento/);
  assert.equal(await perfil.getByRole('button', { name: /^Ir para a triagem/ }).count(), 1);
  await page.screenshot({ path: artifactPath('dash-geral-perfil-formulario.png'), fullPage: true });
  await perfil.getByRole('button', { name: '← Voltar ao Dash Geral' }).click();

  // Jornada (antiga visão geral): KPIs e jornada vêm das três fontes.
  await page.getByRole('tab', { name: 'Jornada' }).click();
  // Visão geral: KPIs e jornada vêm das três fontes.
  const kpi = async (rotulo) => (await page.locator('.ck', { hasText: rotulo }).first().locator('strong').textContent()).trim();
  assert.equal(await kpi('Empresas no sistema'), '5');
  assert.equal(await kpi('Aguardando liberação'), '2');
  assert.equal(await kpi('Encaminhadas'), '1');
  assert.equal(await kpi('Notas publicadas'), '1');
  assert.equal(await kpi('Pendências abertas'), '3');
  const jornada = await page.locator('.dx-jor-row').evaluateAll((rows) => rows.map((r) => [r.querySelector('b').textContent, r.querySelector('.dx-jor-v').textContent]));
  assert.deepEqual(Object.fromEntries(jornada), {
    'Cadastro iniciado': '1', 'Aguardando liberação': '2', 'Cadastro liberado': '1', 'Em captação (Diagnóstico)': '7', 'Encaminhadas ao sistema': '1',
    'Triagem': '2', 'Em análise': '1', 'Em revisão': '0', 'Aguardando publicação': '1', 'Nota publicada': '1',
  });
  await page.screenshot({ path: artifactPath('dash-geral-visao.png'), fullPage: true });

  // Liberações: decisão exige justificativa, senha e confirmação; a senha é reconfirmada antes do envio.
  await page.getByRole('tab', { name: /Liberações/ }).click();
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

  // Fase de cadastro: filtros por fase.
  await page.getByRole('tab', { name: /Fase de cadastro/ }).click();
  await page.getByRole('button', { name: /Aguardando confirmação de e-mail/ }).last().click();
  assert.deepEqual(await page.locator('.dx-reg b').first().textContent(), 'João Pendente');

  // Encaminhadas: o diagnóstico convertido aparece ligado à empresa e à etapa atual.
  await page.getByRole('tab', { name: /Encaminhadas/ }).click();
  const linha = page.locator('tr', { hasText: 'Gama Agro (formulário)' });
  await linha.waitFor();
  assert.match(await linha.textContent(), /Gama Agro.*Triagem/);

  // Link direto (ex.: logo após Cadastrar startup) abre o perfil da empresa.
  await page.goto(origin + '/web-analytics/index.html?module=empresas&empresa=' + delta.id);
  await page.locator('.dx-pagina').getByRole('heading', { name: 'Delta Inovação', level: 2 }).waitFor();
  await page.getByRole('button', { name: '← Voltar ao Dash Geral' }).click();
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
  assert.equal(await kpi('Encaminhadas'), '1');
  await page.getByRole('tab', { name: /Liberações/ }).click();
  await page.getByText('Sua sessão não tem permissão para esta fonte.').waitFor();

  // Sem nenhuma das permissões, o App nega o módulo.
  session = sessao(['reports.read']);
  await page.reload();
  await page.getByRole('alert').filter({ hasText: 'Acesso negado' }).waitFor();
  assert.deepEqual(errors, []);
});
