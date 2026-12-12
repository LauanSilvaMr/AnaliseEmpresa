// Reaproveitamento do Diagnóstico Empresarial na N1 (banco descartável, navegador real):
//  - empresa vinda do formulário (childOrigin com respostas e vertical sugerida) abre a N1 com as notas de
//    Maturidade A1 a A5 sugeridas (no máximo 3, "preenchido por: Startup") e a vertical principal preenchida;
//  - o aviso "Notas sugeridas" explica que é autodeclarado e precisa ser conferido.
import assert from 'node:assert/strict';
import { chromium } from 'playwright';
import { testRuntime } from './v2-test-runtime.mjs';
import { ativarMeta4 } from '../scripts/ativar-metodologia-meta4.mjs';
import { ACOES_DIAGNOSTICO } from '../shared/diagnostico-plano.mjs';
import { SITUACOES } from '../shared/analysis-flow.mjs';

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

  const manual = (await ctx.request('/startups', { cookie, method: 'POST', expected: 201, body: {
    name: 'Sintética vinda do formulário', sector: 'Saúde', city: 'Fortaleza', documentType: 'CNPJ', document: '11222333000181',
    profile: { contactName: 'Responsável sintético', email: 'origem@example.invalid', phone: '85988887777', stage: 'Validação', summary: 'Empresa sintética de diagnóstico.' },
  } })).json;
  // Origem no formulário: tudo "Sim" na tecnologia; tudo "Não" no capital; vertical sugerida V2 (diagnóstico).
  const respostas = ACOES_DIAGNOSTICO.map((q, indice) => ({
    indice, etapa: indice < 5 ? 2 : indice < 10 ? 3 : 4, dimensao: '', pergunta: 'Pergunta ' + indice, tipo: q.tipo,
    valores: [13, 14, 15].includes(indice) ? (q.tipo === 'sn' ? ['0'] : []) : q.tipo === 'sn' ? ['1'] : ['0', '1', '2', '3'],
  }));
  await ctx.root.query(
    "UPDATE startup_legal_identity SET profile=profile||jsonb_build_object('childOrigin',$2::jsonb) WHERE startup_id=$1",
    [manual.id, JSON.stringify({ versao: 1, respostas, resultado: { percentual: 81, nivel: 'Avançada' }, pontuacao: { vertical: { codigo: 'V2', nome: 'Reativos de Diagnóstico' } } })],
  );
  const passa = { status: 'pass', reason: '' };
  await ctx.request(`/startups/${manual.id}/stage-entries`, { cookie, method: 'POST', expected: 201,
    body: { stage: 'TRIAGEM', reason: 'Liberação sintética para a triagem de mesa.', filters: { health: passa, cnpj: passa, decisionMaker: passa, integrity: passa } } });
  const aid = manual.analysisId;
  let f = (await ctx.request('/analysis-flow', { cookie, expected: 200 })).json.items.find((i) => i.analysisId === aid);
  const acao = async (body) => { f = (await ctx.request('/analysis-flow/' + aid, { cookie, method: 'POST', body: { revision: f.revision, ...body }, expected: 200 })).json; };
  if (!f.analysts.includes('lsnADMIN')) await acao({ action: 'analistas', analysts: ['lsnADMIN'] });
  await acao({ action: 'dados', recebidos: ['cnpj'], conferidos: ['cnpj'], concluir: true, campos: {
    cnpj: '11.222.333/0001-81', nome: 'Sintética vinda do formulário', responsavel: 'Responsável sintético', data_dados: '01/12/2026',
    razao: 'Sintética Ltda', contato: 'origem@example.invalid', doc: 'Protocolo sintético', data_abertura: '10/03/2020', situacao: SITUACOES[0],
    just: 'Cadastro sintético conferido.', setor: 'Saúde', segmento: 'Diagnóstico laboratorial e kits (IVD)', cep: '60000-000', endereco: 'Rua Sintética, 100',
    porte: 'Microempresa (ME)', natureza: 'Sociedade empresária limitada', municipio: 'Fortaleza', uf: 'CE', lgpd: 'sim' } });
  assert.equal(f.stage, 2);

  browser = await chromium.launch({ headless: true });
  const context = await browser.newContext({ viewport: { width: 1600, height: 1100 } });
  await context.addCookies([{ name: 'adtis_session', value: cookie.split('=')[1], url: ctx.origin }]);
  const page = await context.newPage();
  const errors = [];
  page.on('pageerror', (e) => errors.push(e.message));
  await page.goto(ctx.origin + '/#central-analise?empresa=' + manual.id, { waitUntil: 'domcontentloaded' });
  const central = page.frameLocator('#adtis-analises-frame');
  const n1 = central.getByRole('dialog', { name: /^N1 · / });
  try { await n1.waitFor({ timeout: 15000 }); } catch { await central.getByRole('button', { name: /Triagem de mesa/ }).first().click({ timeout: 30000 }); }
  // F1 (informativo): abre primeiro, sem perguntas; mostra como avaliamos e o mapa dos 8 critérios de mesa.
  const fase = (n) => n1.getByRole('tab', { name: new RegExp(`^F${n}`) });
  await n1.locator('.g1-fases').waitFor({ timeout: 30000 });
  assert.equal(await fase(1).getAttribute('aria-selected'), 'true', 'N1 abre na F1');
  await n1.getByText('Triagem de mesa: feita antes da entrevista').waitFor({ timeout: 15000 });
  assert.equal(await n1.locator('.dsc-perg textarea').count(), 0, 'F1 é só leitura');
  const av = n1.locator('.g1-av');
  assert.deepEqual((await av.locator('.g1-pi strong').allTextContents()).map((t) => t.trim()), ['40% da nota', '40% da nota', '20% da nota']);
  assert.deepEqual((await av.locator('.g1-tr tbody td:first-child').allTextContents()).map((t) => t.trim()), ['Converter', 'Desenvolver', 'Conectar', 'Nutrir']);
  assert.match(await av.locator('.g1-tr tbody tr').first().textContent(), /Alinhamento ≥ 60 e Maturidade ≥ 60/);
  assert.equal(await n1.locator('.g1-mr').count(), 8, 'mapa com os 8 critérios de mesa');
  assert.match(await n1.locator('.g1-mr-h').textContent(), /Critério.*O que é e para que serve.*Onde pesquisar e o que perceber.*Como pontuar/);
  const linhaB3 = n1.locator('.g1-mr').filter({ hasText: 'Impacto no SUS' });
  assert.deepEqual(await linhaB3.locator('[data-r]').evaluateAll((els) => els.map((e) => e.getAttribute('data-r'))), ['O que é', 'Para que serve', 'Onde pesquisar', 'O que perceber', 'Como pontuar']);
  assert.match(await linhaB3.textContent(), /F2 · Perguntas/);
  assert.match(await n1.locator('.g1-mr').filter({ hasText: 'Aderência às verticais' }).textContent(), /F3 · Verticais/);
  if (process.env.ADTIS_SHOT) await page.screenshot({ path: process.env.ADTIS_SHOT.replace(/\.png$/, '-f1.png') }).catch(() => undefined);
  await av.scrollIntoViewIfNeeded();
  if (process.env.ADTIS_SHOT) await page.screenshot({ path: process.env.ADTIS_SHOT.replace(/\.png$/, '-avaliamos.png') }).catch(() => undefined);
  await n1.locator('.g1-mapa').scrollIntoViewIfNeeded();
  if (process.env.ADTIS_SHOT) await page.screenshot({ path: process.env.ADTIS_SHOT.replace(/\.png$/, '-mapa.png') }).catch(() => undefined);

  // F2: Maturidade (A1 a A5) e Alinhamento de mesa (B3 e B5), com a sugestão do formulário.
  await n1.getByRole('button', { name: /Começar a F2/ }).click();
  assert.equal(await fase(2).getAttribute('aria-selected'), 'true');
  await n1.locator('.dsc-perg textarea').first().waitFor({ timeout: 30000 });
  assert.equal(await n1.locator('.dsc-perg textarea').count(), 21, 'F2: 7 critérios × 3 perguntas');
  // Índice dos critérios (B3, B5, A1 a A5), cartão em duas colunas e nota marcada no verde institucional.
  const indice = n1.locator('.g1-idx-c');
  assert.equal(await indice.count(), 7, 'índice com os 7 critérios da F2');
  assert.equal(await n1.locator('.g1-idx-c.pend').count(), 2, 'B3 e B5 pendentes no índice');
  const bordaOn = await n1.locator('.dsc-sg button.on:not(:last-child)').first().evaluate((b) => getComputedStyle(b).borderTopColor);
  assert.equal(bordaOn, 'rgb(14, 58, 52)', 'nota marcada em verde institucional');
  assert.equal(await n1.locator('.dsc-c').first().locator('.dsc-top').evaluate((e) => getComputedStyle(e).display), 'grid');
  await n1.getByText('Notas sugeridas', { exact: true }).waitFor({ timeout: 15000 });
  for (const code of ['A1', 'A2', 'A3', 'A4', 'A5']) {
    const quem = n1.getByRole('group', { name: `Quem preencheu · ${code}` });
    assert.match(await quem.locator('button.on').textContent(), /Startup/i, `${code} marcado como declarado pela startup`);
  }
  const notasOn = (await n1.locator('.dsc-sg button.on b').allTextContents()).filter((n) => /^\d$/.test(n.trim()));
  assert.ok(notasOn.length >= 5 && notasOn.every((n) => Number(n) >= 1 && Number(n) <= 3), 'notas sugeridas entre 1 e 3: ' + notasOn.join(','));
  assert.ok(notasOn.includes('3') && notasOn.includes('1'), 'tecnologia alta (3) e capital baixo (1)');
  assert.match(await fase(2).textContent(), /Falta B3, B5/);
  if (process.env.ADTIS_SHOT) await page.screenshot({ path: process.env.ADTIS_SHOT }).catch(() => undefined);
  assert.ok(await n1.locator('.dsc-guia').count() >= 5, 'descritivo visível nos critérios');
  await indice.filter({ hasText: 'A1' }).click();
  await page.waitForTimeout(700);
  if (process.env.ADTIS_SHOT) await page.screenshot({ path: process.env.ADTIS_SHOT.replace(/\.png$/, '-criterios.png') }).catch(() => undefined);
  pass('N1_SUGERIDA_PELO_FORMULARIO');

  // 2.1: nota sugerida pede confirmação; confirmar passa a Analista e mostra "Sugerida X → confirmada Y".
  assert.equal(await n1.locator('[data-sugestao="pendente"]').count(), 5, 'A1 a A5 aguardam confirmação');
  const cartaoA1 = n1.locator('.dsc-c[data-crit="technology"]');
  const notaA1 = (await cartaoA1.locator('.dsc-sg button.on b').textContent()).trim();
  await cartaoA1.getByRole('button', { name: 'Confirmar', exact: true }).click();
  assert.match(await n1.getByRole('group', { name: 'Quem preencheu · A1' }).locator('button.on').textContent(), /Analista/i);
  assert.match(await cartaoA1.locator('[data-sugestao="confirmada"]').textContent(), new RegExp(`Sugerida ${notaA1} → confirmada ${notaA1}`));
  assert.equal(await n1.locator('[data-sugestao="pendente"]').count(), 4);
  pass('N1_SUGESTAO_CONFIRMADA_NA_TELA');

  // F3: Verticais DISEC — enquadramento (cartões V1 a V6) e o B1.
  await n1.getByRole('button', { name: /Avançar para a F3/ }).click();
  assert.equal(await fase(3).getAttribute('aria-selected'), 'true');
  assert.equal(await n1.getByLabel('Vertical principal').inputValue(), 'V2', 'vertical sugerida pelo formulário');
  const cartoes = n1.locator('.g1-vc');
  assert.equal(await cartoes.count(), 6, 'cartões V1 a V6');
  assert.match(await cartoes.nth(1).textContent(), /Para que serve/);
  assert.match(await cartoes.nth(1).textContent(), /Por que importa no DISEC.*US\$ 2,25 bi/, 'dado do DISEC no cartão');
  assert.match(await n1.locator('.g1-vc.on').textContent(), /V2/, 'cartão da vertical sugerida marcado');
  assert.equal(await n1.locator('.dsc-perg textarea').count(), 3, 'F3: perguntas do B1');
  await cartoes.nth(3).scrollIntoViewIfNeeded();
  if (process.env.ADTIS_SHOT) await page.screenshot({ path: process.env.ADTIS_SHOT.replace(/\.png$/, '-verticais.png') }).catch(() => undefined);
  await cartoes.nth(3).click();
  assert.equal(await n1.getByLabel('Vertical principal').inputValue(), 'V4', 'clicar no cartão escolhe a vertical principal');
  // Resultado no fim: nota e trilha preliminares, notas por critério e o que falta, com atalho para a fase.
  await n1.getByRole('button', { name: /Ver o resultado/ }).click();
  assert.equal(await fase(4).getAttribute('aria-selected'), 'true');
  const r1 = n1.locator('.r1');
  assert.match(await r1.textContent(), /Resultado da triagem de mesa/);
  assert.equal(await r1.locator('.r1-tb tbody tr.r-ali, .r1-tb tbody tr.r-mat').count(), 8, 'notas dos 8 critérios de mesa');
  assert.deepEqual((await r1.locator('.r1-gr').allTextContents()).map((t) => t.trim()), ['Alinhamento ao DISEC', 'Maturidade']);
  const fundoMat = await r1.locator('tr.r-mat td').first().evaluate((td) => getComputedStyle(td.parentElement).backgroundImage);
  assert.equal(fundoMat, 'none', 'linhas de Maturidade sem o fundo escuro de outra regra');
  assert.equal(await r1.locator('.r1-mx-q').count(), 4, 'mapa das 4 trilhas');
  assert.match(await r1.locator('.r1-dl').textContent(), /V4/, 'enquadramento escolhido no resumo');
  assert.match(await r1.locator('.r1-falta').textContent(), /B3[\s\S]*B5/);
  assert.equal(await n1.getByRole('button', { name: 'Concluir N1 → Agenda' }).isDisabled(), true);
  if (process.env.ADTIS_SHOT) await page.screenshot({ path: process.env.ADTIS_SHOT.replace(/\.png$/, '-resultado.png') }).catch(() => undefined);
  await r1.locator('.r1-falta li').filter({ hasText: 'B3' }).getByRole('button').click();
  assert.equal(await fase(2).getAttribute('aria-selected'), 'true', 'atalho leva à F2');
  // Voltar à F2 preserva o que foi marcado.
  await fase(2).click();
  assert.ok((await n1.locator('.dsc-sg button.on b').allTextContents()).filter((n) => /^\d$/.test(n.trim())).length >= 5, 'notas mantidas ao trocar de fase');
  pass('N1_GUIA_VERTICAIS_E_DICAS');
  // Salvar rascunho (como na tela): aprova a triagem e grava a avaliação com as sugestões e a confirmação.
  await n1.getByRole('button', { name: 'Salvar rascunho' }).click();
  assert.deepEqual(errors, []);

  // 2.1 no servidor: concluir com sugestão não confirmada → 422; divergência > 1 ponto sem justificativa → 422.
  let ev;
  for (let i = 0; i < 40 && !ev?.payload?.scores?.some((x) => x.suggested); i++) {
    ev = (await ctx.request('/disec/analyses/' + aid, { cookie, expected: 200 })).json.items[0];
    if (!ev?.payload?.scores?.some((x) => x.suggested)) await new Promise((r) => setTimeout(r, 250));
  }
  assert.ok(ev, 'rascunho gravado pela tela');
  const gravadas = ev.payload.scores.filter((x) => x.suggested);
  assert.equal(gravadas.length, 5, 'rascunho guarda suggested de A1 a A5');
  assert.equal(gravadas.find((x) => x.id === 'technology').filledBy, 'analyst', 'A1 confirmado gravado como analista');
  assert.equal(gravadas.filter((x) => x.filledBy === 'startup').length, 4);
  assert.deepEqual(Object.keys(gravadas[0].suggested).sort(), ['at', 'rule', 'source', 'value', 'version']);
  const sug = { value: 2, rule: 'formulario-diagnostico', version: '2026.12.1', source: 'Formulário do Diagnóstico Empresarial (autodeclarado)', at: new Date().toISOString() };
  const base = { phase: 'desk', priority: '', primaryVertical: 'V2', secondaryVerticals: [], verticalFit: '', verticalReason: '', interviewDate: '', participants: '', strengths: '', limitations: '', evidenceValidations: [] };
  const tentar = async (score, expected) => (await ctx.request('/disec/analyses/' + aid, { cookie, method: 'POST', expected, body: { action: 'complete', id: ev.id, revision: ev.revision, payload: { ...base, scores: [{ id: 'technology', justification: '', evidence: '', ...score }] } } })).json;
  assert.equal((await tentar({ value: 2, filledBy: 'startup', suggested: sug }, 422)).code, 'UNCONFIRMED_SUGGESTION');
  const divergente = await tentar({ value: 4, filledBy: 'analyst', suggested: sug, evidence: 'https://example.invalid/evid' }, 422);
  assert.equal(divergente.code, 'SUGGESTION_DIVERGENCE');
  assert.match(divergente.detail, /A1/);
  // Com justificativa própria a regra da sugestão passa (a avaliação ainda falha por critérios pendentes).
  assert.equal((await tentar({ value: 4, filledBy: 'analyst', suggested: sug, evidence: 'https://example.invalid/evid', justification: 'Entrevista mostrou piloto em operação.' }, 422)).code, 'PENDING_CRITERIA');
  // Sem sugestão (avaliações antigas) nada muda.
  assert.equal((await tentar({ value: 2, filledBy: 'startup' }, 422)).code, 'PENDING_CRITERIA');
  assert.equal((await tentar({ value: 2, filledBy: 'startup', suggested: { ...sug, rule: '' } }, 422)).code, 'INVALID_SUGGESTION');
  pass('N1_SUGESTAO_EXIGE_CONFIRMACAO_NO_SERVIDOR');
  // 3.2: B1 diferente da régua (V2 direto → 5) sem justificativa bloqueia a conclusão.
  const b1 = async (score, expected) => (await ctx.request('/disec/analyses/' + aid, { cookie, method: 'POST', expected, body: { action: 'complete', id: ev.id, revision: ev.revision, payload: { ...base, verticalFit: 'direct', scores: [{ id: 'vertical', justification: '', evidence: 'https://example.invalid/b1', filledBy: 'analyst', ...score }] } } })).json;
  const coe = await b1({ value: 2 }, 422);
  assert.equal(coe.code, 'COHERENCE_BLOCK');
  assert.match(coe.detail, /COH-B1-VERT \(B1\)/);
  assert.equal((await b1({ value: 5 }, 422)).code, 'PENDING_CRITERIA', 'nota da régua passa');
  assert.equal((await b1({ value: 2, justification: 'Encaixe só complementar visto na entrevista.' }, 422)).code, 'PENDING_CRITERIA', 'com justificativa passa');
  pass('COERENCIA_BLOQUEIA_NO_SERVIDOR');
  // 5.3: "Por que este resultado?" com sugestão confirmada (A1), alterada (A2 com justificativa) e pendentes.
  const alterada = gravadas[1];
  const scoresRascunho = ev.payload.scores.map((x) => (x.id === alterada.id
    ? { ...x, value: alterada.suggested.value === 1 ? 2 : alterada.suggested.value - 1, filledBy: 'analyst', justification: 'Revisto no site: produto ainda em validação.' }
    : x));
  await ctx.request('/disec/analyses/' + aid, { cookie, method: 'POST', expected: 200, body: { action: 'save', id: ev.id, revision: ev.revision, payload: { ...ev.payload, scores: scoresRascunho } } });
  const exp = (await ctx.request(`/disec/analyses/${aid}/explicacao`, { cookie, expected: 200 })).json;
  assert.equal(exp.evaluationId, ev.id);
  assert.equal(exp.metodo.versao, ev.method_version, 'versão do método da avaliação');
  const porCodigo = Object.fromEntries(exp.sugestoes.filter((x) => x.tipo === 'NOTA').map((x) => [x.codigo, x]));
  assert.equal(porCodigo.A1.situacao, 'confirmada');
  assert.equal(porCodigo.A1.origem.regra, 'formulario-diagnostico');
  assert.equal(porCodigo.A1.origem.versao, '2026.12.1');
  assert.match(porCodigo.A1.origem.fonte, /Formulário/);
  const a2 = exp.sugestoes.find((x) => x.tipo === 'NOTA' && x.situacao === 'alterada');
  assert.ok(a2 && a2.justificativaPropria && a2.final !== a2.sugerida, 'nota alterada com justificativa');
  assert.equal(exp.sugestoes.filter((x) => x.situacao === 'pendente').length, 3, 'três sugestões ainda sem confirmação');
  const vert = exp.sugestoes.find((x) => x.tipo === 'VERTICAL');
  assert.equal(vert.sugerida, 'V2');
  assert.equal(vert.final, 'V4', 'analista trocou a vertical na tela');
  assert.equal(vert.situacao, 'alterada');
  assert.equal(exp.resumo.alteradas >= 2, true);
  const texto = JSON.stringify(exp);
  for (const proibido of ['origem@example.invalid', 'Responsável sintético', admin.user?.id ?? 'lsnADMIN']) assert.equal(texto.includes(proibido), false, proibido);
  assert.equal((await ctx.request(`/disec/analyses/${aid}/explicacao?evaluation=nao-e-uuid`, { cookie, expected: 422 })).json.code, 'INVALID_EVALUATION');
  pass('EXPLICACAO_DECISOES_AUTOMATICAS');
} finally {
  await browser?.close();
  await ctx.close?.();
}
