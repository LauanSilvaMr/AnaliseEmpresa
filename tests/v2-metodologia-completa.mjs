// Metodologia completa (2026.12.4) ponta a ponta, em PostgreSQL descartável e só com dados sintéticos:
// ativação pela rota oficial, N1 só de Maturidade (com bloqueios), termos de fase em toda passagem de etapa,
// reabertura com motivo, catálogos, aceite da data e as regras de evidência da N2 única.
import assert from 'node:assert/strict';
import { testRuntime } from './v2-test-runtime.mjs';
import { ativarMeta4 } from '../scripts/ativar-metodologia-meta4.mjs';
import { ativarMetodoCompleto } from '../scripts/ativar-metodo-completo.mjs';
import { BLOCOS_REVISAO, COLETA, SITUACOES } from '../shared/analysis-flow.mjs';

const pass = (m) => console.log('PASS', m);
const ctx = await testRuntime(process.argv[2], {}, { realtime: true });
try {
  const { cookie } = await ctx.session('lsnADMIN');
  await ctx.request('/auth/reauthenticate', { cookie, method: 'POST', body: { password: 'Synthetic-only-password-12345' }, expected: 200 });
  const req = async (path, body, expected = 200) => (await ctx.request(path, { cookie, ...(body !== undefined ? { method: 'POST', body } : {}), expected })).json;
  const api = async (path, body) => { const r = await ctx.request(path, { cookie, ...(body !== undefined ? { method: 'POST', body } : {}) }); return { status: r.response.status, json: r.json }; };

  // 1. Ativação pela rota oficial (a Meta 4 e depois a versão completa).
  await ativarMeta4(api);
  const ativ = await ativarMetodoCompleto(api);
  assert.equal(ativ.ativada, true);
  assert.equal((await ativarMetodoCompleto(api)).ativada, false, 'idempotente');
  const metodo = (await req('/disec/methods')).items.find((m) => m.version === ativ.versao).config;
  assert.equal(metodo.workflowPolicy.version, '2026.12.4');
  assert.deepEqual(metodo.phases.desk, ['technology', 'traction', 'team', 'regulatory', 'capital']);
  assert.deepEqual(metodo.weights, { maturity: 40, alignment: 40, readiness: 20 });
  assert.deepEqual(metodo.criteria.map((c) => c.weight), [25, 25, 17.5, 20, 12.5, 30, 25, 20, 12.5, 12.5, 50, 25, 25]);
  pass('METODO_COMPLETO_ATIVADO_PELA_ROTA_OFICIAL');

  // 2. Empresa sintética, triagem e Dados (com o termo da etapa 1).
  const empresa = await req('/startups', { name: 'Sintética Metodologia Completa', sector: 'Saúde', city: 'Fortaleza', documentType: 'CNPJ', document: '11222333000181',
    profile: { contactName: 'Responsável sintético', email: 'completa@example.invalid', phone: '85988887777', stage: 'Validação', summary: 'Kits sintéticos de diagnóstico para a atenção primária.' } }, 201);
  const ok = { status: 'pass', reason: '' };
  await req(`/startups/${empresa.id}/stage-entries`, { stage: 'TRIAGEM', reason: 'Liberação sintética para a triagem.', filters: { health: ok, cnpj: ok, decisionMaker: ok, integrity: ok } }, 201);
  const aid = empresa.analysisId;
  let f = (await req('/analysis-flow')).items.find((i) => i.analysisId === aid);
  assert.equal(f.data.workflow, '2026.12.4', 'o fluxo grava a versão na entrada');
  const acao = async (corpo, expected = 200) => { const j = await req('/analysis-flow/' + aid, { revision: f.revision, ...corpo }, expected); if (expected === 200) f = j; return j; };
  const termo = async (stage) => req(`/analysis-flow/${aid}/terms`, { stage, revision: f.revision, snapshotHash: (await req(`/analysis-flow/${aid}/terms`)).preview.snapshotHash, acknowledged: true }, 201);
  if (!f.analysts.includes('lsnADMIN')) await acao({ action: 'analistas', analysts: ['lsnADMIN'] });
  const campos = { cnpj: '11.222.333/0001-81', nome: 'Sintética Metodologia Completa', responsavel: 'Responsável sintético', data_dados: '01/12/2026', razao: 'Sintética Completa Ltda',
    contato: 'completa@example.invalid', doc: 'Protocolo sintético', data_abertura: '10/03/2020', situacao: SITUACOES[0], just: 'Dados conferidos na Receita.', setor: 'Saúde',
    segmento: 'Diagnóstico laboratorial e kits (IVD)', cep: '60000-000', endereco: 'Rua Sintética, 100', porte: 'Microempresa (ME)', natureza: 'Sociedade empresária limitada', municipio: 'Fortaleza', uf: 'CE', lgpd: 'sim' };
  await acao({ action: 'dados', campos, recebidos: ['cnpj'], conferidos: ['cnpj'], concluir: false });
  const semTermo = await acao({ action: 'dados', campos, recebidos: ['cnpj'], conferidos: ['cnpj'], concluir: true }, 409);
  assert.equal(semTermo.code, 'PHASE_TERM_REQUIRED', 'sem termo assinado não passa de etapa');
  await termo(1);
  await acao({ action: 'dados', campos, recebidos: ['cnpj'], conferidos: ['cnpj'], concluir: true });
  assert.equal(f.stage, 2);
  pass('TERMO_EXIGIDO_NA_PASSAGEM_DE_ETAPA');

  // 3. N1: só Maturidade. Notas com fonte, link e data; declaração não sustenta nota acima de 3.
  const analise = await req(`/analyses/${aid}`);
  await req(`/analyses/${aid}/transition`, { revision: analise.revision, state: 'EM_AUDITORIA', justification: 'Dados conferidos (teste sintético).', triage: { companyStatus: 'ATIVA', legalName: campos.razao, cnae: campos.segmento } });
  let h = await req(`/disec/analyses/${aid}`, { action: 'create', methodVersion: ativ.versao });
  let av = h.items[0];
  const consulta = (fonte) => [{ fonte, url: 'https://exemplo.invalid/' + encodeURIComponent(fonte), em: '2026-12-12' }];
  const nota = (id, value, extra = {}) => ({ id, value, filledBy: value == null ? null : 'analyst', justification: '', evidence: '', ...extra });
  const forte = (id, value) => nota(id, value, { forca: 'fonte_oficial', evidence: 'Consulta pública conferida em fonte oficial.', consultas: consulta('Fonte oficial'), justification: 'Conferido.' });
  const fraca = (id, value) => nota(id, value, { forca: 'declarada', consultas: consulta('Formulário'), justification: 'Declarado.' });
  const n1scores = () => metodo.criteria.map((c) => ({ technology: forte('technology', 4), traction: fraca('traction', 3), team: fraca('team', 3), regulatory: forte('regulatory', 4), capital: fraca('capital', 2) })[c.id] ?? nota(c.id, null));
  const indicios = (v) => ({ scores: ['vertical', 'anchor', 'sus', 'territory'].map((id) => fraca(id, v)), primaryVertical: 'V2', verticalFit: 'direct', verticalReason: 'Diagnóstico in vitro.' });
  const baseN1 = (extra = {}) => ({ scores: n1scores(), phase: 'desk', primaryVertical: '', secondaryVerticals: [], verticalReason: '', interviewDate: '', participants: '', strengths: '', limitations: '',
    pesquisa: { indicios: indicios(1), riscos: [{ code: 'cadastro', status: 'clear', detail: 'Ativa', source: 'Receita', url: 'https://exemplo.invalid/receita', at: '2026-12-12' }] }, ...extra });
  const salvar = async (payload, expected = 200) => { const j = await req(`/disec/analyses/${aid}`, { action: 'save', id: av.id, revision: av.revision, payload }, expected); if (expected === 200) av = j.items.find((x) => x.id === av.id); return j; };
  // Declaração sustentando nota 4 é recusada; Alinhamento oficial na N1 também.
  const declaradaAlta = baseN1(); declaradaAlta.scores[0] = nota('technology', 4, { forca: 'declarada', evidence: 'Informado no formulário.', consultas: consulta('Formulário') });
  assert.match((await salvar(declaradaAlta, 422)).detail ?? '', /declaração|acima de 3|documento/i);
  const alinhamentoOficial = baseN1(); alinhamentoOficial.scores[5] = forte('vertical', 4);
  assert.equal((await salvar(alinhamentoOficial, 422)).code, 'N1_SCOPE');
  const futura=baseN1();
  futura.pesquisa.indicios.scores[0].consultas[0].em='2099-01-01';
  assert.equal((await salvar(futura,422)).code,'FUTURE_EVIDENCE');
  const bloqueada=baseN1();
  bloqueada.pesquisa.riscos.push({code:'sancoes',status:'blocked',detail:'Ocorrência sintética'});
  const versaoInicial = av.revision;
  await salvar(bloqueada);
  const salvarDesatualizada = (revision,flowRevision) => req('/disec/analyses/'+aid,
    {action:'save',id:av.id,revision,flowRevision,payload:baseN1()},409);
  assert.equal((await salvarDesatualizada(versaoInicial,f.revision)).code,'STALE_REVISION');
  assert.equal((await salvarDesatualizada(av.revision,f.revision+1)).code,'STALE_REVISION');
  const preservada = (await req('/disec/analyses/'+aid)).items.find(item=>item.id===av.id);
  assert.deepEqual(preservada.payload,av.payload);
  assert.equal(preservada.revision,av.revision);
  pass('N1_PRESERVA_DADOS_EM_CONFLITO_DE_REVISAO');
  assert.equal((await acao({action:'n1',concluir:true},422)).code,'RESEARCH_RISK_BLOCK');
  await acao({action:'revisar-sancao',riscos:bloqueada.pesquisa.riscos,motivo:'Decisão administrativa sintética justificada.'});
  assert.equal(f.data.revisaoSancao.review.reviewerId,'lsnADMIN');
  assert.equal((await acao({action:'n1',concluir:true},409)).code,'PHASE_TERM_REQUIRED');
  const anterior=(await req(`/analysis-flow/${aid}/terms`)).preview;
  await salvar(baseN1());
  assert.equal((await req(`/analysis-flow/${aid}/terms`,{stage:2,revision:f.revision,snapshotHash:anterior.snapshotHash,acknowledged:true},409)).code,'STALE_SNAPSHOT');
  const antesTermo = await acao({ action: 'n1', concluir: true }, 409);
  assert.equal(antesTermo.code, 'PHASE_TERM_REQUIRED');
  const assinado = await termo(2);
  // Depois de assinado, alterar o retrato exige reabertura com motivo.
  const alterado = baseN1(); alterado.scores[1] = fraca('traction', 2);
  assert.equal((await salvar(alterado, 409)).code, 'PHASE_SIGNED');
  await req(`/analysis-flow/${aid}/terms/reopen`, { stage: 2, termId: assinado.id, reason: 'Corrigir a nota de tração antes de concluir a N1 (teste).' }, 201);
  await salvar(alterado);
  f = (await req('/analysis-flow')).items.find((i) => i.analysisId === aid);
  await termo(2);
  await acao({ action: 'n1', concluir: true });
  assert.equal(f.stage, 3);
  assert.equal(f.data.n1.pesquisa.confidence.level, 'media', '2 de 5 critérios com fonte oficial: peso 45% = média');
  // Trilha prevista = Maturidade da pesquisa + Alinhamento PRELIMINAR (indícios, rótulo "preliminar"); nunca vira a nota final.
  assert.equal(Math.round(f.data.n1.preliminar.maturidade * 10) / 10, 51.9, 'Maturidade ponderada pelos pesos do documento');
  assert.equal(f.data.n1.preliminar.alinhamento, 0, 'indícios todos em 1 = Alinhamento preliminar 0');
  assert.equal(f.data.n1.preliminar.trilha, 'Nutrir');
  assert.ok(f.data.n1.pontos.some((p) => p.tipo === 'declarada'));
  pass('N1_SO_MATURIDADE_COM_BLOQUEIOS_TERMO_E_REABERTURA');

  // 4. Agenda e N2 única. Catálogos reais (vazios por padrão), aceite da data e regras de evidência.
  const dia = new Date(); do dia.setUTCDate(dia.getUTCDate() + 1); while ([0, 6].includes(dia.getUTCDay()));
  await acao({ action: 'agenda', data: dia.toISOString().slice(0, 10), hora: '10:00' });
  await ctx.root.query("UPDATE adtis.analysis_flow SET data=jsonb_set(data,'{reuniao}','{\"data\":\"2026-01-05\",\"hora\":\"10:00\"}') WHERE analysis_id=$1", [aid]);
  f = (await req('/analysis-flow')).items.find((i) => i.analysisId === aid);
  // Provas de alinhamento pedidas na Agenda (até três; link só HTTP/HTTPS).
  const prova = { tipo: 'estudo_de_impacto', descricao: 'Estudo de impacto sintético para o teste.', url: 'https://exemplo.invalid/estudo' };
  assert.equal((await acao({ action: 'provas', itens: [prova, prova, prova, prova] }, 422)).code, 'INVALID_PROOFS');
  await acao({ action: 'provas', itens: [prova] });
  assert.equal(f.data.provas.length, 1);
  await termo(3);
  await acao({ action: 'iniciar-n2' });
  assert.equal(f.stage, 4);
  const ancora = await req('/disec/catalogs', { kind: 'anchor', name: 'Demanda sintética de diagnóstico', area: 'Laboratório de referência', description: 'Demanda sintética apenas para o teste.', active: true }, 201);
  const persona = await req('/disec/catalogs', { kind: 'persona', name: 'Persona sintética: gestor de laboratório', area: 'Atenção especializada', description: 'Persona sintética apenas para o teste.', active: true }, 201);
  const prazo = (inicio, n) => { const d = new Date(inicio + 'T12:00:00Z'); let c = 0; while (c < n) { d.setUTCDate(d.getUTCDate() + 1); if (![0, 6].includes(d.getUTCDay())) c++; } return d.toISOString().slice(0, 10); };
  const agora = new Date().toISOString();
  const hojeISO = agora.slice(0, 10);
  const n2scores = () => metodo.criteria.map((c) => {
    const n1 = av.payload.scores.find((s) => s.id === c.id);
    if (c.pillar === 'maturity') return n1;
    return { vertical: forte('vertical', 4), anchor: forte('anchor', 4), sus: fraca('sus', 3), persona: forte('persona', 4), territory: forte('territory', 4),
      intention: forte('intention', 4), availability: fraca('availability', 3), decision: fraca('decision', 3) }[c.id];
  });
  const reuniao = (extra = {}) => ({ catalogRefs: { anchor: ancora.id, persona: persona.id }, intention: { request: 'Piloto no laboratório de referência', deadline: '2027-03-01', owner: 'Coordenação técnica' },
    schedule: { date: hojeISO, acceptanceId: '' }, decisionMaker: { present: true, name: 'Diretoria executiva' }, alignmentReason: 'Alinhamento oficial acima do preliminar: a conversa confirmou o encaixe.',
    minutes: 'Ata sintética da única reunião, com os pontos a confirmar tratados.', endedAt: agora, pendingDocuments: [], ...extra });
  const n2payload = (r = {}, scores = n2scores()) => ({ scores, phase: 'interview', primaryVertical: 'V2', verticalFit: 'direct', secondaryVerticals: [], verticalReason: 'Diagnóstico in vitro para a atenção primária.',
    interviewDate: hojeISO, participants: 'Superadmin sintético', strengths: '', limitations: '', pesquisa: {}, reuniao: reuniao(r) });
  const completa = async (payload, expected) => req(`/disec/analyses/${aid}`, { action: 'complete', id: av.id, revision: av.revision, payload }, expected);
  const bloqueia = async (r, padrao, scores) => { const e = await completa(n2payload(r, scores), 422); assert.match(e.detail ?? '', padrao); };
  await salvar(n2payload({}), 200);
  // Maturidade só muda pelos pontos a confirmar da N1, com justificativa.
  const adulterada = n2scores(); adulterada[0] = { ...adulterada[0], value: 5, forca: 'fonte_oficial', evidence: 'x'.repeat(12), consultas: consulta('Outra') };
  await bloqueia({}, /Maturidade só pode mudar|justifique/i, adulterada);
  // Catálogos: B2 e B4 altos exigem referência ativa.
  await bloqueia({ catalogRefs: {} }, /catálogo/i);
  // C1=5 pede pedido, prazo e responsável; C2>3 pede aceite autenticado; C3>3 pede decisor presente.
  const c1 = n2scores(); c1[10] = forte('intention', 5);
  await bloqueia({ intention: {} }, /C1: nota 5 exige/i, c1);
  const c2 = n2scores(); c2[11] = forte('availability', 4);
  await bloqueia({}, /C2: nota acima de 3 exige/i, c2);
  const c3 = n2scores(); c3[12] = forte('decision', 4);
  await bloqueia({ decisionMaker: { present: false } }, /C3: nota acima de 3 exige/i, c3);
  // Ata, 24 horas, diferença de Alinhamento e pendência documental em 5 dias úteis.
  await bloqueia({ minutes: '' }, /ata/i);
  await bloqueia({ endedAt: new Date(Date.now() - 3 * 86400000).toISOString() }, /24 horas/i);
  await bloqueia({ alignmentReason: '' }, /acima de 20 pontos/i);
  await bloqueia({ pendingDocuments: [{ criterionId: 'technology', description: 'Relatório de teste', dueDate: '2030-01-01', status: 'pending' }] }, /5 dias úteis|pendência/i);
  pass('N2_BLOQUEIA_NOTA_ALTA_SEM_PROVA');

  // Conta empresarial independente. O aceite percorre as mesmas rotas do portal.
  const parent=(await ctx.root.query("SELECT id FROM identity.assignment WHERE user_id='lsnADMIN' AND parent_id IS NULL")).rows[0].id;
  await ctx.root.query("INSERT INTO adtis.app_user(id,name,role,active) VALUES('gestor-data','Gestor sintético','USUARIO',true)");
  await ctx.root.query("INSERT INTO identity.membership(user_id,startup_id,reference) VALUES('gestor-data',$1,$1)",[empresa.id]);
  await ctx.root.query("INSERT INTO identity.assignment(user_id,role,actions,context,scope_type,startup_id,scope_reference,parent_id,issued_by) VALUES('gestor-data','GESTOR_STARTUP',ARRAY['enterprise.workflow.read','enterprise.workflow.write'],'ENTERPRISE','STARTUP',$1,$1,$2,'lsnADMIN')",[empresa.id,parent]);
  const gestor=await ctx.session('gestor-data','ENTERPRISE',empresa.id);
  const endpoint=`/startups/${empresa.id}/disec-schedule-acceptances`;
  assert.equal((await ctx.request(endpoint,{cookie:gestor.cookie,expected:200})).json.analysisId,aid);
  const aceite=(await ctx.request(endpoint,{cookie:gestor.cookie,method:'POST',body:{analysisId:aid,date:hojeISO},expected:201})).json.id;
  assert.ok((await req(endpoint)).items.some(item=>item.id===aceite && item.acceptedBy==='gestor-data'));
  const c2ok = n2scores(); c2ok[11] = forte('availability', 4);
  const fim = n2payload({ schedule: { date: hojeISO, acceptanceId: aceite }, pendingDocuments: [{ criterionId: 'technology', description: 'Relatório de teste', dueDate: prazo(hojeISO, 5), status: 'received' }] }, c2ok);
  await salvar(fim);
  f = (await req('/analysis-flow')).items.find((i) => i.analysisId === aid);
  const coleta = Object.fromEntries(COLETA.map(([k]) => [k, { st: 'ok', tags: [], obs: '' }]));
  const pontos = Object.fromEntries(f.data.n1.pontos.map((p) => [p.id, 'confirmado']));
  const n2 = { passo: 3, convidados: ['lsnADMIN'], time: 'Time sintético', inicio: '09:00', termino: '10:00', coleta, notas: { lsnADMIN: 8 }, justificativa: 'Justificativa final sintética da única reunião.', enquadramento: 'V2', vertical: '', pontos };
  await acao({ action: 'n2', n2, concluir: false });
  assert.equal((await completa(fim,409)).code,'PHASE_TERM_REQUIRED');
  await termo(4);
  await req('/disec/catalogs', {kind:'persona',name:'Outra referência',area:'Pesquisa',description:'Não participa da avaliação assinada.',active:true},201);
  await completa(fim, 200);
  av = (await req(`/disec/analyses/${aid}`)).items[0];
  assert.ok(av.completed_at, 'avaliação concluída com todas as provas');
  assert.ok(typeof av.result.final === 'number');
  assert.ok(['Converter', 'Desenvolver', 'Conectar', 'Nutrir'].includes(av.result.status));
  assert.equal((await req(`/disec/evaluations/${av.id}/publish`,{},409)).code,'FLOW_CONFIRMATION_REQUIRED');
  pass('N2_UNICA_CONCLUI_COM_EVIDENCIA_CATALOGO_ACEITE_E_ATA');
  console.log('NOTA', av.result.final, av.result.status);

  // 5. Conclui a N2 (termo da etapa 4), faz a Revisão (termo da etapa 5) e confere os quatro olhos:
  // na versão completa a validação por outra pessoa é sempre obrigatória (nunca dispensada).

  await acao({ action: 'n2', n2, concluir: true });
  assert.equal(f.stage, 5);
  assert.equal(f.data.n2.notaGeral, undefined, 'nota final única 40/40/20: não há média N1 e N2');
  const blocos = Object.fromEntries(Array.from({ length: BLOCOS_REVISAO }, (_, i) => [i, { st: 'ok', obs: '' }]));
  const revisao = { action: 'revisao', passo: BLOCOS_REVISAO, blocos, parecer: '', concluir: true };
  await acao({ ...revisao, concluir: false });
  await termo(5);
  await acao(revisao);
  assert.equal(f.stage, 6, 'quatro olhos: a validação por outra pessoa não é dispensada');
  assert.equal(f.data.revisao.segundoOlhar.obrigatorio, true);
  assert.equal(f.data.validacao, undefined);
  pass('N2_CONCLUI_E_QUATRO_OLHOS_NA_REVISAO');

  // Números de acompanhamento e opinião da startup (não alteram o conteúdo assinado).
  assert.ok(f.data.n2.pilares && typeof f.data.n2.pilares.alinhamento === 'number', 'pilares oficiais guardados para os indicadores');
  assert.equal((await acao({ action: 'opiniao', claro: 'sim', mostrou: 'talvez', comentario: '' }, 422)).code, 'INVALID_OPINION');
  await acao({ action: 'opiniao', claro: 'sim', mostrou: 'em parte', comentario: 'Sintético.' });
  assert.equal(f.data.opiniao.mostrou, 'em parte');
  assert.equal(f.stage, 6);
  const saude = await req('/analytics/flow-health');
  assert.ok(saude.completa, 'Saúde do fluxo traz os indicadores da versão completa');
  pass('PROVAS_OPINIAO_E_INDICADORES_DA_VERSAO_COMPLETA');

  // Validação por outra pessoa, recusa e nova assinatura via API.
  await ctx.root.query("INSERT INTO adtis.app_user(id,name,role,active) VALUES('admin-final','Administrador sintético','ADMIN',true)");
  await ctx.root.query("INSERT INTO identity.assignment(user_id,role,actions,context,scope_type,parent_id,issued_by) VALUES('admin-final','ADMIN_DELEGADO',ARRAY['startup.read','evaluation.read','evaluation.approve','evaluation.publish','evaluation.review'],'INTERNAL','GLOBAL',$1,'lsnADMIN')",[parent]);
  const admin=await ctx.session('admin-final');
  const validar = async () => {
    await acao({action:'analistas', analysts:['admin-final']});
    const dados = { action:'validacao', passo:9, blocos:Object.fromEntries(Array.from({length:9},(_,i)=>[i,{st:'ok',obs:''}])), parecer:'Validação independente da metodologia.', ciente:true };
    const enviarValidacao = async concluir => (await ctx.request('/analysis-flow/'+aid,{cookie:admin.cookie,method:'POST',body:{...dados,revision:f.revision,concluir},expected:200})).json;
    f = await enviarValidacao(false);
    const path = '/analysis-flow/'+aid+'/terms';
    const {preview} = (await ctx.request(path,{cookie:admin.cookie,expected:200})).json;
    await ctx.request(path,{cookie:admin.cookie,method:'POST',body:{stage:6,revision:f.revision,snapshotHash:preview.snapshotHash,acknowledged:true},expected:201});
    f = await enviarValidacao(true);
    assert.equal(f.stage,7);
    await acao({action:'analistas', analysts:['admin-final']});
  };
  await validar();
  await termo(7);
  await acao({action:'nao-publicar',motivo:'Conferir novamente o parecer da equipe.'});
  const terms = (await req('/analysis-flow/'+aid+'/terms')).items.filter(t=>[6,7].includes(t.stage));
  assert.equal(terms.length,2);
  assert.ok(terms.every(t=>t.revoked_at && t.revoke_reason.includes('Conferir novamente')));
  await validar();
  const resumo = (await req('/analysis-flow?view=summary')).items.find(item=>item.analysisId===aid);
  assert.equal(resumo.summary,true);
  assert.equal(resumo.data.validacao.parecer,undefined);
  assert.equal((await req('/analysis-flow/'+aid)).data.validacao.parecer, f.data.validacao.parecer);
  pass('VALIDACAO_RECUSA_REABERTURA_E_RESUMO');
  const confirmar=async expected=>(await ctx.request('/analysis-flow/'+aid,{cookie:admin.cookie,method:'POST',body:{revision:f.revision,action:'confirmar',ciente:true},expected})).json;
  const liberacoes=async()=>(await ctx.root.query('SELECT count(*)::int AS n FROM workflow.result_release WHERE evaluation_id=$1',[av.id])).rows[0].n;
  assert.equal((await confirmar(409)).code,'PHASE_TERM_REQUIRED');
  assert.equal(await liberacoes(),0);
  assert.equal((await ctx.root.query('SELECT count(*)::int AS n FROM adtis.disec_approval WHERE evaluation_id=$1',[av.id])).rows[0].n,0);
  await termo(7);
  assert.equal((await confirmar(200)).stage,8);
  assert.equal(await liberacoes(),1);
  const follow='/startups/'+empresa.id+'/disec-followup';
  const result=(await req(follow)).result;
  assert.equal(result.id,av.id);
  assert.ok(result.published_at);
  const appeal={evaluationId:av.id,kind:'appeal',summary:'Solicitação sintética de revisão da avaliação publicada.',evidence:'https://exemplo.invalid/fonte'};
  const enviar=async(body,expected)=>ctx.request(follow,{cookie:gestor.cookie,method:'POST',body,expected});
  await enviar({...appeal,evaluationId:aid},409);
  await enviar(appeal,201);
  assert.equal((await req(follow)).items[0].evaluation_id,av.id);
  pass('PUBLICACAO_ATOMICA_E_ACOMPANHAMENTO');

} finally {
  await ctx.close?.();
}
