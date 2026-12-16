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

test('Empresas carrega 35 vínculos da listagem sem consultar detalhes individuais', { timeout: 90000 }, async (t) => {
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
    else if (path === '/api/filho/analitica') body = { metricas: {}, oportunidades: { IDENTIFIED: 4, TRIAGE: 2, ANALYSIS: 1, CONVERTED: 1, DISCARDED: 1 }, diagnosticos: { items: url.searchParams.get('oportunidade') === 'CONVERTED' ? Array.from({length:35},(_,i)=>({...convertida,id:`probe-${i}`,empresaId:empresas[2].id,empresaNome:`Empresa projetada ${i}`})) : [], nextCursor: null } };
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


  assert.equal(calls.filter(c=>c.path.startsWith('/api/filho/oportunidades/')).length,0,'a abertura não deve consultar detalhes por lead');
  assert.equal(calls.length, 6, 'sessão, quatro leituras e conexão de eventos, independente do número de leads');
  await page.getByRole('tab',{name:/Encaminhadas/}).click();
  await page.getByText('Empresa projetada 34',{exact:true}).waitFor();
  assert.deepEqual(errors,[]);
});
