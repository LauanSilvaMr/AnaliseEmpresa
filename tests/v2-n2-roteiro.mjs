// 3.4 e 3.5/5.3 · N2 no navegador real (banco descartável), com o método 2026.12.2 ativado pela rota oficial:
//  - a N1 concluída gera a lista "Confirmar na reunião" (fixa no fluxo);
//  - a N2 abre com a lista no topo; o decisor presente é marcado no início;
//  - o roteiro segue as quatro partes do 5.3 com o tempo sugerido; o analista marca cada ponto e as
//    perguntas-chave fechadas e conclui a N2 (sem a marcação, o servidor recusa).
import assert from 'node:assert/strict';
import { chromium } from 'playwright';
import { artifactPath } from './artifacts.mjs';
import { testRuntime } from './v2-test-runtime.mjs';
import { ativarMeta4 } from '../scripts/ativar-metodologia-meta4.mjs';
import { ativarAncorasCompletas } from '../scripts/ativar-ancoras-completas.mjs';
import { ativarMetodo2026122 } from '../scripts/ativar-metodo-2026-12-2.mjs';
import { COLETA, SITUACOES } from '../shared/analysis-flow.mjs';
import { perguntasAprofundamento } from '../shared/disec-aprofundamento.mjs';

const pass = (m) => console.log('PASS', m);
const ctx = await testRuntime(process.argv[2], {}, { realtime: true });
let browser;
try {
  const admin = await ctx.session('lsnADMIN');
  const cookie = admin.cookie;
  await ctx.request('/auth/reauthenticate', { cookie, method: 'POST', body: { password: 'Synthetic-only-password-12345' }, expected: 200 });
  const api = async (path, body) => {
    const r = await ctx.request(path, body === undefined ? { cookie } : { cookie, method: 'POST', body });
    return { status: r.response.status, json: r.json };
  };
  await ativarMeta4(api);
  await ativarAncorasCompletas(api);
  const { versao } = await ativarMetodo2026122(api);
  const metodo = (await api('/disec/methods')).json.items.find((m) => m.version === versao).config;
  assert.equal(metodo.release, '2026.12.2');
  assert.equal(metodo.meetingScript.length, 4);
  pass(`METODO_2026_12_2_COM_ROTEIRO v${versao}`);

  // Empresa sintética até a N1 (pela API: a tela da N1 tem teste próprio).
  const manual = (await ctx.request('/startups', { cookie, method: 'POST', expected: 201, body: {
    name: 'Sintética Roteiro N2', sector: 'Saúde', city: 'Fortaleza', documentType: 'CNPJ', document: '11222333000181',
    profile: { contactName: 'Responsável sintético', email: 'roteiro@example.invalid', phone: '85988887777', stage: 'Validação', summary: 'Kits sintéticos de diagnóstico.' },
  } })).json;
  const passa = { status: 'pass', reason: '' };
  await ctx.request(`/startups/${manual.id}/stage-entries`, { cookie, method: 'POST', expected: 201,
    body: { stage: 'TRIAGEM', reason: 'Liberação sintética para o roteiro da N2.', filters: { health: passa, cnpj: passa, decisionMaker: passa, integrity: passa } } });
  const aid = manual.analysisId;
  let f = (await ctx.request('/analysis-flow', { cookie, expected: 200 })).json.items.find((i) => i.analysisId === aid);
  const acao = async (body, expected = 200) => {
    const j = (await ctx.request('/analysis-flow/' + aid, { cookie, method: 'POST', body: { revision: f.revision, ...body }, expected })).json;
    if (expected === 200) f = j;
    return j;
  };
  if (!f.analysts.includes('lsnADMIN')) await acao({ action: 'analistas', analysts: ['lsnADMIN'] });
  const campos = { cnpj: '11.222.333/0001-81', nome: 'Sintética Roteiro N2', responsavel: 'Responsável sintético', data_dados: '01/12/2026',
    razao: 'Sintética Roteiro Ltda', contato: 'roteiro@example.invalid', doc: 'Protocolo sintético', data_abertura: '10/03/2020', situacao: SITUACOES[0],
    just: 'Cadastro sintético conferido.', setor: 'Saúde', segmento: 'Diagnóstico laboratorial e kits (IVD)', cep: '60000-000', endereco: 'Rua Sintética, 100',
    porte: 'Microempresa (ME)', natureza: 'Sociedade empresária limitada', municipio: 'Fortaleza', uf: 'CE', lgpd: 'sim' };
  await acao({ action: 'dados', campos, recebidos: ['cnpj'], conferidos: ['cnpj'], concluir: true });
  const analise = (await ctx.request(`/analyses/${aid}`, { cookie, expected: 200 })).json;
  await ctx.request(`/analyses/${aid}/transition`, { cookie, method: 'POST', expected: 200, body: {
    revision: analise.revision, state: 'EM_AUDITORIA', justification: 'Dados conferidos na Central de Análises (sintético).',
    triage: { companyStatus: 'ATIVA', legalName: campos.razao, cnae: campos.segmento } } });
  // 6.7 · N1 da versão 2026.12.2: pergunta-chave no topo do critério, apoio logo abaixo e fonte consultada ao lado.
  browser = await chromium.launch({ headless: true });
  {
    const ctxN1 = await browser.newContext({ viewport: { width: 1600, height: 1100 } });
    await ctxN1.addCookies([{ name: 'adtis_session', value: cookie.split('=')[1], url: ctx.origin }]);
    const pN1 = await ctxN1.newPage();
    await pN1.goto(ctx.origin + '/#central-analise?empresa=' + manual.id, { waitUntil: 'domcontentloaded' });
    const cN1 = pN1.frameLocator('#adtis-analises-frame');
    const dN1 = cN1.getByRole('dialog', { name: /^N1 · / });
    try { await dN1.waitFor({ timeout: 15000 }); } catch { await cN1.getByRole('button', { name: /Triagem de mesa/ }).first().click({ timeout: 30000 }); }
    await dN1.getByRole('tab', { name: /^F2/ }).click();
    const mesa = dN1.locator('[data-mesa="regulatory"]');
    await mesa.waitFor({ timeout: 20000 });
    const ordem = await mesa.evaluate((el) => [...el.querySelectorAll('[data-chave], .dsc-perg-topo, [data-consulta]')].map((x) => x.matches('[data-chave]') ? 'chave' : x.matches('.dsc-perg-topo') ? 'apoio' : 'fonte'));
    assert.deepEqual([...new Set(ordem)], ['chave', 'apoio', 'fonte'], 'chave no topo, apoio abaixo, fonte ao lado');
    const [colunaChave, colunaFonte] = await mesa.evaluate((el) => [...el.children].map((x) => x.getBoundingClientRect().left));
    assert.ok(colunaFonte > colunaChave, 'fonte consultada ao lado');
    await pN1.screenshot({ path: artifactPath('v2-n1-paineis.png') });
    await dN1.locator('[data-crit="regulatory"]').screenshot({ path: artifactPath('v2-n1-chave-no-topo.png') });
    await ctxN1.close();
    pass('N1_CHAVE_NO_TOPO_APOIO_E_FONTE_AO_LADO');
  }
  const disec = `/disec/analyses/${aid}`;
  let h = (await api(disec, { action: 'create', methodVersion: versao })).json;
  let av = h.items[0];
  const v = { vertical: 5, sus: 4, territory: 3, technology: 4, traction: 3, team: 3, regulatory: 3, capital: 3 };
  const ev = { vertical: 'Site e catálogo do produto', sus: 'https://exemplo.invalid/sus', technology: 'A startup informou no formulário que a demonstração funciona.' };
  const payload = {
    scores: metodo.criteria.map((c) => ({ id: c.id, value: v[c.id] ?? null, filledBy: v[c.id] ? 'analyst' : null, justification: '', evidence: ev[c.id] ?? '',
      ...(c.id === 'technology' ? { forca: 'declarada' } : {}) })),
    primaryVertical: 'V2', secondaryVerticals: [], verticalFit: 'direct', verticalReason: 'Kits de diagnóstico in vitro para a atenção primária.',
    interviewDate: '', participants: '', strengths: '', limitations: '', phase: 'desk',
  };
  h = (await api(disec, { action: 'save', id: av.id, revision: av.revision, payload })).json;
  assert.ok(h.items, JSON.stringify(h));
  // Respostas obrigatórias do roteiro (regra do fluxo): conclusão sintética com fonte ou limitação.
  const roteiroRespostas = (fase) => Object.fromEntries(metodo.criteria.flatMap((c) => {
    const q = perguntasAprofundamento(c.id, fase);
    return q.length ? [[c.id, q.map(() => 'Conclusão sintética com fonte ou limitação.')]] : [];
  }));
  await acao({ action: 'n1', perguntas: roteiroRespostas('desk') });
  assert.equal(f.stage, 3);
  const pontos = f.data.n1.pontos;
  assert.ok(pontos.some((p) => p.id === 'declarada:A1'), JSON.stringify(pontos));
  pass(`N1_GERA_PONTOS ${pontos.length}`);

  const t = new Date();
  do t.setUTCDate(t.getUTCDate() + 1); while ([0, 6].includes(t.getUTCDay()));
  await acao({ action: 'agenda', data: t.toISOString().slice(0, 10), hora: '10:00' });
  await ctx.root.query("UPDATE adtis.analysis_flow SET data=jsonb_set(data,'{reuniao}','{\"data\":\"2026-01-05\",\"hora\":\"10:00\"}') WHERE analysis_id=$1", [aid]);
  f = (await ctx.request('/analysis-flow', { cookie, expected: 200 })).json.items.find((i) => i.analysisId === aid);
  await acao({ action: 'iniciar-n2' });
  const coleta = Object.fromEntries(COLETA.map(([k]) => [k, { st: 'ok', tags: [], obs: '' }]));
  const n2 = { passo: 3, convidados: ['lsnADMIN'], time: 'Time sintético', inicio: '09:00', termino: '', coleta, notas: {}, justificativa: '', enquadramento: '', vertical: '', perguntas: roteiroRespostas('interview') };
  await acao({ action: 'n2', n2, concluir: false });
  // Sem marcar os pontos e o decisor, o servidor não conclui a N2.
  const recusa = await acao({ action: 'n2', n2: { ...n2, termino: '10:00', notas: { lsnADMIN: 8 }, justificativa: 'Justificativa sintética com mais de vinte caracteres.' }, concluir: true }, 422);
  assert.equal(recusa.code, 'N2_INCOMPLETE');
  f = (await ctx.request('/analysis-flow', { cookie, expected: 200 })).json.items.find((i) => i.analysisId === aid);

  const context = await browser.newContext({ viewport: { width: 1600, height: 1100 } });
  await context.addCookies([{ name: 'adtis_session', value: cookie.split('=')[1], url: ctx.origin }]);
  const page = await context.newPage();
  const errors = [];
  page.on('pageerror', (e) => errors.push(e.message));
  await page.goto(ctx.origin + '/#central-analise?empresa=' + manual.id, { waitUntil: 'domcontentloaded' });
  const central = page.frameLocator('#adtis-analises-frame');
  const d = central.getByRole('dialog', { name: /^N2 · / });
  try { await d.waitFor({ timeout: 15000 }); } catch { await central.getByRole('button', { name: /N2/ }).first().click({ timeout: 30000 }); }
  await d.waitFor({ timeout: 30000 });
  const passos = d.locator('.n2st');
  await passos.getByRole('button', { name: /Inicialização/ }).click();
  // A N2 abre com a lista no topo.
  const lista = d.locator('[data-pontos-confirmar]').first();
  await lista.waitFor({ timeout: 20000 });
  assert.equal(await lista.locator('[data-ponto]').count(), pontos.length);
  await d.locator('[data-decisor="true"]').check();
  pass('N2_LISTA_NO_TOPO_E_DECISOR');

  await passos.getByRole('button', { name: /Coleta/ }).click();
  await passos.getByRole('button', { name: /Perguntas/ }).click();
  const partes = d.locator('[data-parte]');
  await partes.first().waitFor({ timeout: 20000 });
  const titulos = await partes.allTextContents();
  assert.deepEqual(titulos.map((x) => x.match(/^(Pontos a confirmar|Por dentro da empresa|Contribuição ao DISEC|Fechamento)/)?.[1]),
    ['Pontos a confirmar', 'Por dentro da empresa', 'Contribuição ao DISEC', 'Fechamento']);
  assert.match(titulos[0], /10 min/);
  assert.match(titulos[2], /25 min/);
  // Parte 1: marcar cada ponto.
  for (const [i, p] of pontos.entries()) await d.locator(`[data-ponto="${p.id}"] input[value="${i ? 'confirmado' : 'ajustado'}"]`).check();
  // Parte 2: A1 a A5 vêm da N1; a pergunta de confirmação aparece só para o que está na lista.
  await d.locator('[data-parte="interna"]').click();
  await d.locator('[data-confirmar-reuniao]').waitFor({ timeout: 10000 });
  assert.match(await d.locator('[data-confirmar-reuniao]').textContent(), /A1 · Pode mostrar a solução funcionando\?/);
  // Partes 3 e 4: perguntas-chave fechadas (o analista marca depois de ouvir).
  const marcarChave = async (id, nota) => d.locator(`[data-chave="${id}"] input[type="radio"]`).nth(nota - 1).check();
  await d.locator('[data-parte="disec"]').click();
  for (const id of ['anchor', 'persona', 'intention', 'availability']) await marcarChave(id, 3);
  await d.locator('[data-parte="fechamento"]').click();
  await marcarChave('decision', 3);
  await page.screenshot({ path: artifactPath('v2-n2-roteiro-fechamento.png') });
  // 6.7 · Modo reunião: letras maiores, cronômetro discreto por parte e a lista de pontos fixa no topo.
  assert.equal(await d.locator('[data-modo-reuniao="on"]').count(), 1);
  assert.match(await d.locator('[data-pontos-fixos]').textContent(), /Pontos a confirmar: \d+ de \d+ marcados/);
  assert.match(await d.locator('[data-cronometro]').textContent(), /^Fechamento: \d{2}:\d{2} de 5 min$/);
  pass('MODO_REUNIAO');
  pass('ROTEIRO_PERCORRIDO_E_CHAVES_MARCADAS');

  await d.getByRole('button', { name: 'Continuar →' }).click();
  await d.getByLabel(/^Nota de /).first().fill('8');
  await d.getByLabel('Término').fill('10:00');
  await d.locator('textarea[placeholder^="ex.: A startup apresentou"]').fill('Justificativa sintética da N2 com o roteiro completo.');
  await d.getByRole('button', { name: 'Concluir N2 → Revisão' }).click();
  const cfm = central.getByRole('dialog').filter({ hasText: 'Confirmar e enviar para Revisão' });
  await cfm.locator('input[type="checkbox"]').check();
  await cfm.getByRole('button', { name: 'Confirmar e enviar para Revisão' }).click();
  // 5.4 · Ao fim da N2a o servidor calcula os gatilhos. Com gatilho, a N2b é marcada (a N2 não conclui);
  // o analista registra a N2b realizada e conclui de novo. Sem gatilho, segue direto para a Revisão.
  const painelN2b = d.locator('[data-n2b]');
  let estado = '';
  for (let i = 0; i < 40 && !['marcada', 'nao-necessaria'].includes(estado); i += 1) {
    await page.waitForTimeout(500);
    const atual = (await ctx.request('/analysis-flow', { cookie, expected: 200 })).json.items.find((x) => x.analysisId === aid);
    if (atual.stage === 5) { estado = 'nao-necessaria'; break; }
    estado = atual.data.n2b ? (atual.data.n2b.necessaria ? 'marcada' : 'nao-necessaria') : '';
  }
  if (estado === 'marcada') {
    await painelN2b.locator('[data-motivo]').first().waitFor({ timeout: 15000 });
    console.log('N2b marcada:', await painelN2b.locator('[data-motivo]').allTextContents());
    await painelN2b.getByLabel('Resumo da N2b realizada').fill('Segunda conversa sintética: pontos dos motivos revistos com evidência.');
    await painelN2b.getByRole('button', { name: 'Registrar N2b realizada' }).click();
    await d.locator('[data-n2b="realizada"]').waitFor({ timeout: 15000 });
    pass('N2B_MARCADA_E_REGISTRADA');
    await d.getByRole('button', { name: 'Concluir N2 → Revisão' }).click();
    await cfm.locator('input[type="checkbox"]').check();
    await cfm.getByRole('button', { name: 'Confirmar e enviar para Revisão' }).click();
  }
  let final;
  for (let i = 0; i < 40 && final?.stage !== 5; i += 1) {
    await page.waitForTimeout(500);
    final = (await ctx.request('/analysis-flow', { cookie, expected: 200 })).json.items.find((x) => x.analysisId === aid);
  }
  assert.equal(final.stage, 5, 'N2 concluída segue para a Revisão');
  assert.equal(final.data.n2.decisor, true);
  assert.deepEqual(Object.keys(final.data.n2.pontos).sort(), pontos.map((p) => p.id).sort());
  const gravada = (await ctx.root.query('SELECT payload FROM adtis.disec_evaluation WHERE id=$1', [final.data.n2.avaliacao])).rows[0];
  assert.equal(gravada.payload.scores.find((s) => s.id === 'decision').value, 3);
  assert.deepEqual(errors, []);
  pass('N2_CONCLUIDA_COM_ROTEIRO');
} finally {
  await browser?.close();
  await ctx.close?.();
}
