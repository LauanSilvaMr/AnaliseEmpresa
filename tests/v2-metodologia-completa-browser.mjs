// Metodologia completa (2026.12.4) na tela, em navegador real e PostgreSQL descartável (dados sintéticos):
// a Central abre a N1 de pesquisa (e não o questionário), a analista preenche A1 a A5 com fonte, link e data,
// os indícios do Alinhamento e os riscos; salva, assina o termo da etapa e conclui. Depois abre a N2 única.
import {perguntas} from '../shared/triagem-catalogo.mjs';
import {config} from '../shared/triagem-config.mjs';
import assert from 'node:assert/strict';
import { chromium } from 'playwright';
import { artifactPath } from './artifacts.mjs';
import { testRuntime } from './v2-test-runtime.mjs';
import { ativarMeta4 } from '../scripts/ativar-metodologia-meta4.mjs';
import { ativarMetodoCompleto } from '../scripts/ativar-metodo-completo.mjs';
import { COLETA, SITUACOES } from '../shared/analysis-flow.mjs';

const pass = (m) => console.log('PASS', m);
const proposta = {nome:'Proposta sintética',solucao:'Apoio a equipes de saúde',fase:3};
process.env.ADTIS_PRE_CADASTROS = JSON.stringify([proposta]);
const ctx = await testRuntime(process.argv[2], {}, { realtime: true });
let browser;
try {
  const { cookie } = await ctx.session('lsnADMIN');
  await ctx.request('/auth/reauthenticate', { cookie, method: 'POST', body: { password: 'Synthetic-only-password-12345' }, expected: 200 });
  const req = async (path, body, expected = 200) => (await ctx.request(path, { cookie, ...(body !== undefined ? { method: 'POST', body } : {}), expected })).json;
  const api = async (path, body) => { const r = await ctx.request(path, { cookie, ...(body !== undefined ? { method: 'POST', body } : {}) }); return { status: r.response.status, json: r.json }; };
  await ativarMeta4(api);
  await ativarMetodoCompleto(api);

  const empresa = await req('/startups', { name: 'Sintética Pesquisa Completa', sector: 'Saúde', city: 'Fortaleza', documentType: 'CNPJ', document: '11222333000181',
    profile: { contactName: 'Responsável sintético', email: 'pesquisa@example.invalid', phone: '85988887777', stage: 'Validação', summary: 'Kits sintéticos de diagnóstico para a atenção primária.' } }, 201);
  const ok = { status: 'pass', reason: '' };
  await req(`/startups/${empresa.id}/stage-entries`, { stage: 'TRIAGEM', reason: 'Liberação sintética.', filters: { health: ok, cnpj: ok, decisionMaker: ok, integrity: ok } }, 201);
  const aid = empresa.analysisId;
  let f = (await req('/analysis-flow')).items.find((i) => i.analysisId === aid);
  const acao = async (corpo) => { f = await req('/analysis-flow/' + aid, { revision: f.revision, ...corpo }); };
  if (!f.analysts.includes('lsnADMIN')) await acao({ action: 'analistas', analysts: ['lsnADMIN'] });
  const campos = { cnpj: '11.222.333/0001-81', nome: 'Sintética Pesquisa Completa', responsavel: 'Responsável sintético', data_dados: '01/12/2026', razao: 'Sintética Pesquisa Ltda', contato: 'pesquisa@example.invalid',
    doc: 'Protocolo sintético', data_abertura: '10/03/2020', situacao: SITUACOES[0], just: 'Dados conferidos na Receita.', setor: 'Saúde', segmento: 'Diagnóstico laboratorial e kits (IVD)', cep: '60000-000',
    endereco: 'Rua Sintética, 100', porte: 'Microempresa (ME)', natureza: 'Sociedade empresária limitada', municipio: 'Fortaleza', uf: 'CE', lgpd: 'sim' };
  await acao({ action: 'dados', campos, recebidos: ['cnpj'], conferidos: ['cnpj'], concluir: false });
  await req(`/analysis-flow/${aid}/terms`, { stage: 1, revision: f.revision, snapshotHash: (await req(`/analysis-flow/${aid}/terms`)).preview.snapshotHash, acknowledged: true }, 201);
  await acao({ action: 'dados', campos, recebidos: ['cnpj'], conferidos: ['cnpj'], concluir: true });
  assert.equal(f.stage, 2);

  browser = await chromium.launch({ headless: true });
  const context = await browser.newContext({ viewport: { width: 1600, height: 1100 } });
  await context.addCookies([{ name: 'adtis_session', value: cookie.split('=')[1], url: ctx.origin }]);
  const page = await context.newPage();
  const errors = [];
  page.on('pageerror', (e) => errors.push(e.message));
  await page.goto(ctx.origin + '/#central-analise', { waitUntil: 'domcontentloaded' });
  const entrada = page.frameLocator('#adtis-analises-frame');
  await entrada.locator('.pre-lista button').filter({hasText:proposta.nome}).click({timeout:20000});
  await page.locator('#adtis-add-dialog[open]').waitFor({timeout:8000});
  assert.equal(await page.locator('#adtis-new-nome').inputValue(),proposta.nome);
  assert.equal(await page.locator('#adtis-new-faz').inputValue(),proposta.solucao);
  await page.locator('#adtis-add-close').click();
  pass('PRE_CADASTRO_ABRE_FORMULARIO_MANUAL');
  await page.goto('about:blank');
  await page.goto(ctx.origin + '/#central-analise?empresa=' + empresa.id, { waitUntil: 'domcontentloaded' });
  const central = page.frameLocator('#adtis-analises-frame');
  const n1 = central.getByRole('dialog', { name: /^N1 · / });
  try { await n1.waitFor({ timeout: 15000 }); } catch { await central.getByRole('button', { name: /Triagem de mesa|N1/ }).first().click({ timeout: 30000 }); }
  assert.equal(await n1.locator("article[id^=pergunta-]").count(),32);
  await n1.getByRole("button",{name:"Resultado",exact:true}).click();
  await n1.getByText(/O resultado aparece quando a N1/).waitFor();
  await n1.getByRole("button",{name:"Pesquisa",exact:true}).click();
  await n1.locator('article').first().getByRole('button',{name:'Justificativa',exact:true}).click();
  await n1.locator("#pergunta-A1\\.1 textarea").first().fill("Consulta pública em andamento");
  await n1.getByRole('button',{name:'Tela cheia',exact:true}).click();
  await n1.getByRole('button',{name:'Restaurar',exact:true}).click();
  assert.equal(await n1.locator('article').first().locator('textarea').first().inputValue(),'Consulta pública em andamento');
  assert.ok(await n1.getByRole('button',{name:'Sair',exact:true}).isVisible());
  await n1.getByRole("button",{name:"Salvar rascunho"}).click();
  await n1.getByText("Rascunho salvo",{exact:true}).waitFor();
  const obs=n1.getByLabel('Observações A1.1',{exact:true});
  await obs.fill('Rever fonte institucional');
  await n1.getByText('Rascunho salvo',{exact:true}).waitFor({timeout:15000});
  assert.equal(await obs.inputValue(),'Rever fonte institucional');
  pass('N1_RASCUNHO_AUTOMATICO');
  const ans=Object.fromEntries(perguntas.map(q=>[q.id,{st:'nao_encontrado'}]));
  page.once('dialog',d=>d.accept());
  await n1.locator('input[type=file]').setInputFiles({name:'teste.json',mimeType:'application/json',buffer:Buffer.from(JSON.stringify({empresa:campos.nome,analysisId:aid,ficha:{versao:config.versao,ans,evs:[]}}))});
  await n1.getByRole('button',{name:'Concluir N1',exact:true}).click({timeout:10000});
  await n1.getByText(/Resultado preliminar/).waitFor({timeout:10000});
  pass('TRIAGEM_N1_32_PERGUNTAS_RESULTADO_PRELIMINAR');
  await n1.getByRole("button",{name:"Validação DISEC e termo"}).click();
  try { await n1.locator('[data-indice-n1]').waitFor({ timeout: 30000 }); } catch (e) {
    await page.screenshot({ path: artifactPath('completa-n1-falha.png') });
    console.log('DIALOGO', (await n1.textContent().catch(() => 'sem dialogo'))?.slice(0, 600), 'ERROS', JSON.stringify(errors));
    throw e;
  }

  // A pesquisa da versão completa: 5 critérios de Maturidade, 4 indícios, 5 riscos; nada de DISEC oficial.
  assert.equal(await n1.locator('[data-crit]').count(), 5, 'só A1 a A5 na N1');
  assert.equal(await n1.locator('[data-indicio]').count(), 4);
  assert.equal(await n1.locator('[data-risco]').count(), 5);
  assert.equal(await n1.locator('[data-pergunta-n1]').count(), 0, 'não abre o questionário antigo');
  assert.match(await n1.locator('[data-bloco="indicios"]').textContent(), /preliminar/i);
  assert.equal(await page.locator('aside').first().getAttribute('aria-disabled'), 'true', 'barra lateral indisponível na N1');
  pass('N1_COMPLETA_ABRE_SO_MATURIDADE_COM_INDICIOS_E_RISCOS');

  const marcar = async (art, nota, forca) => {
    await art.getByRole('button', { name: new RegExp(`^${nota} ·`) }).click();
    await art.getByRole('button', { name: /^\+ Fonte consultada/ }).click();
    const codigo = (await art.locator('[role="radiogroup"]').first().getAttribute('aria-label')).replace(/^Nota /, '');
    await art.getByLabel(new RegExp(`^Fonte ${codigo} 1$`)).fill('Fonte pública');
    await art.getByLabel(new RegExp(`^Link ${codigo} 1$`)).fill('https://exemplo.invalid/fonte');
    await art.getByLabel(new RegExp(`^Data da consulta ${codigo} 1$`)).fill('2026-12-12');
    await art.getByLabel(new RegExp(`^Força ${codigo}$`)).selectOption(forca);
    if (forca !== 'declarada') await art.getByLabel(new RegExp(`^Evidência ${codigo}$`)).fill('Registro conferido em fonte oficial.');
  };
  const crit = (id) => n1.locator(`[data-crit="${id}"]`);
  await marcar(crit('technology'), 4, 'fonte_oficial');
  await marcar(crit('traction'), 3, 'declarada');
  await marcar(crit('team'), 3, 'declarada');
  await marcar(crit('regulatory'), 4, 'fonte_oficial');
  await marcar(crit('capital'), 2, 'declarada');
  for (const id of ['vertical', 'anchor', 'sus', 'territory']) {
    const ind = n1.locator(`[data-indicio="${id}"]`);
    await ind.getByRole('button', { name: 'Sinais parciais' }).click();
    await ind.getByRole('button', { name: /^\+ Fonte consultada/ }).click();
    await ind.getByLabel(new RegExp(`^Fonte ${id} 1$`)).fill('Fonte pública');
    await ind.getByLabel(new RegExp(`^Link ${id} 1$`)).fill('https://exemplo.invalid/indicio');
    await ind.getByLabel(new RegExp(`^Data da consulta ${id} 1$`)).fill('2026-12-12');
    await ind.getByLabel(new RegExp(`^Força ${id}$`)).selectOption('declarada');
  }
  await n1.locator('[data-risco="cadastro"]').getByRole('button', { name: 'Nada encontrado' }).click();
  await n1.getByLabel('Vertical provável', { exact: true }).selectOption('V2');
  await page.waitForTimeout(500);
  assert.match(await n1.locator('[data-confianca]').textContent(), /Média/, '2 de 5 critérios com fonte oficial (45% do peso)');
  assert.match(await n1.locator('[data-trilha-prevista]').textContent(), /Nutrir|Desenvolver|Conectar|Converter/);
  await page.screenshot({ path: artifactPath('completa-n1-preenchida.png') });
  assert.equal(await n1.getByRole('button', { name: 'Concluir N1 → Agenda' }).isEnabled(), false, 'só conclui depois de salvar o rascunho');

  const fundamento = n1.getByLabel('Fundamento da vertical provável');
  await fundamento.fill('Pesquisa pendente de gravação.');
  assert.ok(await n1.locator('[data-termos-etapa] input[type="checkbox"]').isDisabled());
  const dialogo = page.waitForEvent('dialog');
  const escape = fundamento.press('Escape');
  await (await dialogo).dismiss();
  await escape;
  assert.equal(await fundamento.inputValue(),'Pesquisa pendente de gravação.');
  pass('N1_ESC_PRESERVA_PESQUISA_NAO_SALVA');
  // Salva, assina o termo da etapa 2 e conclui.
  await n1.getByRole('button', { name: 'Salvar rascunho' }).click();
  await central.locator('#toast').waitFor({ timeout: 15000 }).catch(() => {});
  await page.waitForTimeout(2500);
  await page.waitForTimeout(1500);
  await n1.getByText(/Assinar termo da etapa/).waitFor({ timeout: 20000 });
  await page.waitForTimeout(1500);
  await n1.locator('[data-termos-etapa] input[type="checkbox"]').check();
  await n1.getByRole('button', { name: 'Assinar termo da etapa' }).click();
  await page.screenshot({ path: artifactPath('completa-n1-termo.png') });
  assert.equal(await n1.getByRole('button', { name: 'Concluir N1 → Agenda' }).isEnabled(), true, 'pesquisa salva e assinada');
  await n1.getByRole('button', { name: 'Concluir N1 → Agenda' }).click();
  for (let i = 0; i < 40 && f.stage !== 3; i += 1) {
    await page.waitForTimeout(500);
    f = (await req('/analysis-flow')).items.find((x) => x.analysisId === aid);
  }
  assert.equal(f.stage, 3, 'N1 concluída leva à Agenda');
  assert.ok(f.data.n1.pesquisa.confidence, 'retrato da pesquisa congelado com a confiança');
  pass('N1_COMPLETA_PELA_TELA_COM_TERMO_ASSINADO');

  // Agenda: provas de alinhamento e ficha da reunião (1 página) gerada da N1.
  await page.goto(ctx.origin + '/#central-analise?empresa=' + empresa.id, { waitUntil: 'domcontentloaded' });
  await page.reload({ waitUntil: 'domcontentloaded' });
  const agenda = central.getByRole('dialog', { name: /Agend/ });
  try { await agenda.waitFor({ timeout: 8000 }); } catch { await central.getByRole('button', { name: /Agendar reunião/ }).first().click({ timeout: 30000 }); }
  await agenda.locator('[data-ficha-reuniao]').waitFor({ timeout: 20000 });
  assert.match(await agenda.locator('[data-ficha-reuniao]').textContent(), /vertical provável V2/, 'a ficha traz a vertical provável da N1');
  await agenda.getByRole('button', { name: /\+ Prova de alinhamento/ }).click();
  await agenda.getByLabel('Descrição da prova 1').fill('Estudo de impacto sintético para o teste.');
  await agenda.getByRole('button', { name: 'Salvar provas' }).click();
  for (let i = 0; i < 40; i += 1) { await page.waitForTimeout(500); f = (await req('/analysis-flow')).items.find((x) => x.analysisId === aid); if (f.data.provas?.length) break; }
  assert.equal(f.data.provas?.length, 1, 'prova registrada pela tela');
  await page.screenshot({ path: artifactPath('completa-agenda-ficha.png') });
  pass('AGENDA_FICHA_DA_REUNIAO_E_PROVAS_DE_ALINHAMENTO');

  // Fila: ordenação por indício de vertical (V2 e V6 primeiro).
  await central.getByRole('button', { name: /Fechar|Cancelar/ }).first().click().catch(() => {});
  assert.ok(await central.getByLabel('Ordenação').locator('option[value="vertical"]').count(), 'a fila oferece ordenar por indício de vertical');
  pass('FILA_ORDENA_POR_INDICIO_DE_VERTICAL');
  // N2 de reunião única: cabe a ReuniaoCompleta; sem decisor no início nem N2b.
  await page.keyboard.press('Escape');
  f = (await req('/analysis-flow')).items.find((x) => x.analysisId === aid);
  const dia = new Date(); do dia.setUTCDate(dia.getUTCDate() + 1); while ([0, 6].includes(dia.getUTCDay()));
  f = await req('/analysis-flow/' + aid, { revision: f.revision, action: 'agenda', data: dia.toISOString().slice(0, 10), hora: '10:00' });
  await ctx.root.query("UPDATE adtis.analysis_flow SET data=jsonb_set(data,'{reuniao}','{\"data\":\"2026-01-05\",\"hora\":\"10:00\"}') WHERE analysis_id=$1", [aid]);
  f = (await req('/analysis-flow')).items.find((x) => x.analysisId === aid);
  await req(`/analysis-flow/${aid}/terms`, { stage: 3, revision: f.revision, snapshotHash: (await req(`/analysis-flow/${aid}/terms`)).preview.snapshotHash, acknowledged: true }, 201);
  f = await req('/analysis-flow/' + aid, { revision: f.revision, action: 'iniciar-n2' });
  assert.equal(f.stage, 4);
  // Retoma uma entrevista no passo Perguntas com notas sintéticas, sem respostas do roteiro legado.
  const coleta=Object.fromEntries(COLETA.map(([k])=>[k,{st:'ok',tags:[],obs:''}]));
  const pontos=Object.fromEntries(f.data.n1.pontos.map(p=>[p.id,'confirmado']));
  await acao({action:'n2',concluir:false,n2:{passo:2,convidados:['lsnADMIN'],time:'DISEC',inicio:'09:00',termino:'10:00',coleta,pontos,notas:{lsnADMIN:8},justificativa:'Reunião sintética para teste de continuidade.',enquadramento:'V2',vertical:''}});
  const av=(await req('/disec/analyses/'+aid)).items[0];
  const scores=av.payload.scores.map(s=>av.method.phases.desk.includes(s.id)?s:{id:s.id,value:3,filledBy:'analyst',justification:'Declarado em reunião.',evidence:'',forca:'declarada'});
  const payload={scores,phase:'interview',primaryVertical:'V2',secondaryVerticals:[],verticalFit:'direct',verticalReason:'Diagnóstico in vitro para a atenção primária.',participants:'Time sintético',interviewDate:'2026-01-05',strengths:'',limitations:'',reuniao:{minutes:'Ata sintética da reunião única.',endedAt:new Date().toISOString(),alignmentReason:'Alinhamento confirmado em reunião.'}};
  await req('/disec/analyses/'+aid,{action:'save',id:av.id,revision:av.revision,payload});
  await page.goto(ctx.origin + '/#central-analise?empresa=' + empresa.id, { waitUntil: 'domcontentloaded' });
  await page.reload({ waitUntil: 'domcontentloaded' });
  const n2 = central.getByRole('dialog', { name: /^N2 · / });
  try { await n2.waitFor({ timeout: 8000 }); } catch { await central.getByRole('button', { name: /N2/ }).first().click({ timeout: 30000 }); }
  await n2.waitFor({ timeout: 20000 });
  const roteiro=n2.locator('.triagem');
  await roteiro.getByRole('button',{name:/Confirmar a N1/}).click();
  assert.equal(await roteiro.locator('article').count(),32);
  await roteiro.getByRole('button',{name:/Abertura e LGPD/}).click();
  for(const el of await roteiro.locator('input[type=checkbox]').all())await el.check();
  await roteiro.getByLabel('A empresa concordou').selectOption('sim');
  for(const modulo of [/B2 · Âncora/,/B4 · Persona/,/Prontidão/]){
   await roteiro.getByRole('button',{name:modulo}).click();
   for(const el of await roteiro.getByRole('radio',{name:/Nível 3/}).all())await el.check();
  }
  await roteiro.getByRole('button',{name:/Fechamento/}).click();
  await roteiro.getByLabel('Encaminhamento final').selectOption({index:1});
  await roteiro.getByRole('button',{name:'Concluir N2',exact:true}).click({timeout:10000});
  await roteiro.getByText(/Resultado final · 21 de 100/).waitFor({timeout:10000});
  pass('TRIAGEM_N2_ACEITE_E_CINCO_ESCALAS');
  await roteiro.getByRole('button',{name:'Validação DISEC e termo'}).click();
  await n2.locator('[data-pontos-confirmar]').waitFor({timeout:20000});
  assert.equal(await n2.locator('[data-aprofundamento]').count(),0);
  await n2.locator('[data-forca="traction"]').waitFor();
  await n2.getByRole('button',{name:'Continuar →'}).click({timeout:10000});
  await n2.locator('[data-reuniao-completa]').waitFor();
  assert.match(await n2.locator('[data-reuniao-completa]').innerText(),/Confiança/);
  assert.equal(await n2.locator('[data-decisor]').count(), 0, 'sem pergunta de decisor no início (vai na ata)');
  assert.equal(await n2.getByText(/N2b/).count(), 0, 'sem N2b na versão completa');
  await n2.locator('[data-reuniao-completa]').scrollIntoViewIfNeeded().catch(() => {});
  await page.screenshot({ path: artifactPath('completa-n2.png') });
  const ini = await n2.locator('[data-reuniao-completa]').count();
  if (!ini) console.log('N2_TELA', (await n2.innerText()).slice(0, 500));
  assert.ok(ini || (await n2.getByText(/Convidados|Início/).count()), 'a N2 abre');
  pass('N2_COMPLETA_SEM_DECISOR_NO_INICIO_E_SEM_N2B');
  await n2.locator('[data-termos-etapa] input[type="checkbox"]').check();
  await n2.getByRole('button',{name:'Assinar termo da etapa'}).click();
  await n2.getByText(/Assinado por/).waitFor({timeout:15000});
  await n2.getByRole('button',{name:/Concluir N2/}).click();
  const confirmacao=central.getByRole('dialog',{name:'Concluir a N2'});
  await confirmacao.getByRole('checkbox').check();
  await confirmacao.getByRole('button',{name:'Confirmar e enviar para Revisão'}).click();
  for(let i=0;i<25 && f.stage!==5;i++){
    await page.waitForTimeout(400);
    f=(await req('/analysis-flow')).items.find(x=>x.analysisId===aid);
  }
  assert.equal(f.stage,5,'entrevista assinada chega à Revisão pela interface');
  pass('N2_PERGUNTAS_ATE_REVISAO');
  assert.deepEqual(errors, []);
} finally {
  await browser?.close();
  await ctx.close?.();
}
