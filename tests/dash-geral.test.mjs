// Regras puras do Dash Geral de Empresas (web-analytics/src/modules/empresas/jornada.ts).
import test from 'node:test';
import assert from 'node:assert/strict';
import { build } from 'esbuild';

const mod = await (async () => {
  const out = await build({ entryPoints: ['web-analytics/src/modules/empresas/jornada.ts'], bundle: true, write: false, format: 'esm', platform: 'node' });
  return import('data:text/javascript;base64,' + Buffer.from(out.outputFiles[0].text).toString('base64'));
})();

test('a jornada soma cada fonte real e marca como sem acesso (null) a fonte não lida', () => {
  const cadastros = [{ state: 'EMAIL_PENDING' }, { state: 'PENDING_REVIEW' }, { state: 'COMPLEMENT_REQUIRED' }, { state: 'APPROVED' }, { state: 'REJECTED' }];
  const empresas = [{ analysisId: null, currentAnalysisState: null }, { analysisId: 'a', currentAnalysisState: 'EM_TRIAGEM' }, { analysisId: 'b', currentAnalysisState: 'EM_AUDITORIA' }, { analysisId: 'c', currentAnalysisState: 'PUBLICADA' }];
  const j = Object.fromEntries(mod.montarJornada(cadastros, { IDENTIFIED: 2, TRIAGE: 1, ANALYSIS: 1, CONVERTED: 3, DISCARDED: 9 }, empresas).map((e) => [e.id, e.valor]));
  assert.deepEqual(j, { cadastro: 1, liberacao: 2, liberado: 1, captacao: 4, encaminhada: 3, triagem: 2, analise: 1, revisao: 0, aguardando: 0, publicada: 1 });
  const sem = mod.montarJornada(null, null, null);
  assert.ok(sem.every((e) => e.valor === null), 'sem permissão não vira zero');
});

test('etapa da empresa: sem análise aberta e estados desconhecidos preservados', () => {
  assert.equal(mod.etapaEmpresa({ analysisId: null, currentAnalysisState: null }), 'SEM_ANALISE');
  assert.equal(mod.etapaEmpresa({ analysisId: 'x', currentAnalysisState: 'em_revisao' }), 'EM_REVISAO');
  assert.equal(mod.rotuloEtapa('CONCLUIDA'), 'Aguardando publicação');
  assert.equal(mod.rotuloEtapa('NOVO_ESTADO'), 'NOVO_ESTADO');
  // Pendências vêm de pendingItems; o rótulo do servidor começa pela quantidade.
  assert.deepEqual(mod.pendencias({ pendingItems: [{ type: 'DOCUMENT', label: '2 solicitação(ões) documental(is) pendente(s)' }, { type: 'TASK', label: '1 tarefa(s) em aberto' }, { type: 'TRIAGE', label: 'Concluir triagem cadastral' }] }), { docs: 2, revisoes: 0, tarefas: 1, total: 3 });
});

test('o CSV exporta todas as empresas e neutraliza fórmulas', () => {
  const csv = mod.csvEmpresas([{ id: '1', name: '=HYPERLINK("x")', sector: 'Saúde; bem-estar', city: 'Fortaleza', analysisId: 'a', currentAnalysisState: 'EM_TRIAGEM', pendingItems: [{ type: 'DOCUMENT', label: '1 solicitação' }] }]);
  assert.ok(csv.startsWith('﻿Empresa;Setor'));
  const linha = csv.split('\n')[1];
  assert.ok(linha.startsWith(`"'=HYPERLINK(""x"")"`), linha);
  assert.ok(linha.includes('"Saúde; bem-estar"'));
  assert.ok(linha.includes(';Triagem;'));
});

test('empresa: duas origens, fluxo por protocolos, pendências e próxima passagem (formato real de /api/startups)', async () => {
  const out = await build({ entryPoints: ['web-analytics/src/modules/empresas/empresa.ts'], bundle: true, write: false, format: 'esm', platform: 'node' });
  const e = await import('data:text/javascript;base64,' + Buffer.from(out.outputFiles[0].text).toString('base64'));
  const base = { id: '1', name: 'X', analysisId: 'a', currentAnalysisState: 'EM_TRIAGEM', documentType: 'CNPJ', document: '11.222.333/0001-81', contactEmail: 'a@b.co', contactPhone: '+5585988887777' };
  const tri = { stage: 'TRIAGEM', protocol: 'ADTIS-TRI-2026-000001', reason: 'Cadastro conferido e CNPJ ativo.', createdAt: '2026-12-06T10:00:00Z' };
  const aco = { ...tri, stage: 'ACOMPANHAMENTO', protocol: 'ADTIS-ACO-2026-000002' };
  const aprovada = { result: { complete: true, final: 71.26, notes: { maturity: 64 }, status: 'Converter' }, approvedAt: '2026-12-06T12:00:00Z' };
  // Só dois meios de entrada: formulário (Sistema Filho) ou sistema interno (todo o resto).
  assert.equal(e.origemEmpresa({ ...base, intakeOrigin: 'Sistema Filho' }), 'FORMULARIO');
  for (const o of [null, 'Importação em Lote', 'Outra']) assert.equal(e.origemEmpresa({ ...base, intakeOrigin: o }), 'INTERNO');
  assert.equal(e.origemEmpresa({ ...base, documentType: null }), 'INTERNO');
  assert.match(e.meioDeEntrada({ ...base, intakeOrigin: 'Importação em Lote' }), /lote/i);
  // Chega "zerada": cadastrada até alguém decidir, com justificativa, enviar para a triagem.
  assert.equal(e.statusEmpresa(base), 'CADASTRADA');
  assert.equal(e.proximaPassagem(base).etapa, 'TRIAGEM');
  assert.equal(e.proximaPassagem(base).rotulo, 'Ir para a triagem');
  assert.equal(e.statusEmpresa({ ...base, stageEntries: [tri] }), 'EM_TRIAGEM');
  // Sem protocolo de triagem: "Aguardando liberação", sem pendências de N1 ou operacionais.
  assert.equal(e.STATUS.CADASTRADA.curto, 'Aguardando liberação');
  assert.match(e.STATUS.CADASTRADA.rotulo, /aguardando liberação/);
  const n1Pendente = { status: 'PENDENTE', pendingCount: 3, checks: [], nextActions: [] };
  const operacional = { ...base, pendingItems: [{ type: 'DOCUMENT', label: '2 documentos' }, { type: 'TASK', label: 'Tarefa' }] };
  assert.deepEqual(e.pendenciasEmpresa(operacional, n1Pendente).map((p) => p.rotulo), [], 'antes da liberação nada da N1/DISEC é pendência');
  assert.deepEqual(e.pendenciasEmpresa({ ...base, documentType: null }, n1Pendente).map((p) => p.rotulo), ['Cadastro legal (CNPJ ou CPF) não informado'], 'o cadastro conta: é requisito da liberação');
  assert.ok(e.pendenciasEmpresa({ ...operacional, stageEntries: [tri] }, n1Pendente).some((p) => /N1 pendente/.test(p.rotulo)), 'liberada, a N1 volta a contar');
  assert.equal(e.proximaPassagem({ ...base, stageEntries: [tri] }), null, 'em triagem, sem nota, não há passagem');
  // Jornada em 7 etapas: triagem concluída → avaliação DISEC → confirmação → publicação → acompanhamento.
  const naDisec = { ...base, currentAnalysisState: 'EM_AUDITORIA', stageEntries: [tri] };
  assert.equal(e.statusEmpresa(naDisec), 'EM_AVALIACAO');
  assert.equal(e.proximaPassagem(naDisec), null, 'em avaliação DISEC não há passagem pelo Dash Geral');
  const avaliada = { ...naDisec, currentEvaluationCompletedAt: '2026-12-06T11:00:00Z' };
  assert.equal(e.statusEmpresa(avaliada), 'AVALIADA');
  const confirmada = { ...avaliada, currentAnalysisState: 'CONCLUIDA', currentEvaluationApprovedAt: '2026-12-06T12:00:00Z', disecApproved: aprovada };
  assert.equal(e.statusEmpresa(confirmada), 'CONFIRMADA');
  assert.equal(e.proximaPassagem(confirmada), null, 'sem publicação não vai para acompanhamento');
  // Publicada: só então "Enviar para acompanhamento".
  const concl = { ...confirmada, currentAnalysisState: 'PUBLICADA', currentPublishedAt: '2026-12-06T13:00:00Z' };
  assert.equal(e.statusEmpresa(concl), 'PUBLICADA');
  assert.equal(e.STATUS[e.statusEmpresa(concl)].passo, 6);
  assert.deepEqual(e.datasEtapas(concl).slice(1), ['2026-12-06T10:00:00Z', null, '2026-12-06T11:00:00Z', '2026-12-06T12:00:00Z', '2026-12-06T13:00:00Z', null]);
  assert.equal(e.datasEtapas({ ...concl, stageHistory: [{ state: 'EM_TRIAGEM', at: '2026-12-06T10:00:00Z' }, { state: 'EM_AUDITORIA', at: '2026-12-06T10:30:00Z' }] })[2], '2026-12-06T10:30:00Z');
  assert.equal(e.diasNaEtapa(concl, 'PUBLICADA', Date.parse('2026-12-09T13:00:00Z')), 3);
  assert.deepEqual(e.resultadoTriagem(concl), { nota: 71.3, maturidade: 64, trilha: 'Converter', aprovadaEm: '2026-12-06T12:00:00Z' });
  assert.equal(e.proximaPassagem(concl).rotulo, 'Enviar para acompanhamento');
  assert.equal(e.proximaPassagem(concl).permissao, 'workflow.manage');
  assert.equal(e.statusEmpresa({ ...concl, stageEntries: [tri, aco] }), 'ACOMPANHAMENTO');
  assert.equal(e.proximaPassagem({ ...concl, stageEntries: [tri, aco] }), null);
  // Avançou na Central antes dos protocolos: regulariza a triagem antes do acompanhamento.
  const antiga = { ...base, currentAnalysisState: 'PUBLICADA', disecApproved: aprovada };
  assert.equal(e.statusEmpresa(antiga), 'PUBLICADA');
  assert.equal(e.proximaPassagem(antiga).etapa, 'TRIAGEM');
  assert.equal(e.proximaPassagem(antiga).rotulo, 'Registrar protocolo de triagem');
  assert.equal(e.statusEmpresa({ ...base, currentAnalysisState: 'REPROVADA_TRIAGEM' }), 'REPROVADA');
  assert.equal(e.proximaPassagem({ ...base, currentAnalysisState: 'REPROVADA_TRIAGEM' }), null);
  // Sem cadastro legal é pendência bloqueante (a N1 diz "sem cadastro legal"; as pendências não podem dizer "Nenhuma").
  const sem = { ...base, documentType: null, document: null, contactEmail: null, contactPhone: null };
  assert.equal(e.n1Empresa(sem).status, 'SEM_DADOS');
  assert.deepEqual(e.pendenciasEmpresa(sem), [{ rotulo: 'Cadastro legal (CNPJ ou CPF) não informado', bloqueia: true }]);
  assert.deepEqual(e.pendenciasEmpresa(sem, undefined, false), [], 'sem acesso ao cadastro não inventa pendência');
  const pend = e.pendenciasEmpresa({ ...base, stageEntries: [tri], documentType: 'CPF', contactPhone: null, triageSummary: { status: 'PENDENCIAS', completion: 60, pendingCount: 3 }, pendingItems: [{ type: 'DOCUMENT', label: '2 solicitação(ões)' }] }).map((p) => p.rotulo);
  assert.deepEqual(pend, ['Empresa sem CNPJ: confirmar o documento', 'Telefone de contato não informado', '3 conferência(s) da N1 pendente(s)', '2 documento(s) pendente(s)']);
  assert.equal(e.n1Empresa({ ...base, currentAnalysisState: 'EM_AUDITORIA' }).status, 'CONCLUIDA');
  assert.equal(e.progressoN1(e.n1Empresa({ ...base, triageSummary: { status: 'PENDENCIAS', completion: 60, pendingCount: 3 } })), '60% · 3 pendência(s)');
  assert.equal(e.dataCivil('2020-01-03'), '03/01/2020');
  assert.equal(e.dataCivil('texto'), 'texto');
  // Prioridade: CNPJ, depois CPF, depois sem documento; em cada grupo, mais recentes primeiro.
  const ord = e.ordenarEmpresas([{ id: 'a', documentType: null, createdAt: '2026-12-05' }, { id: 'b', documentType: 'CPF', createdAt: '2026-12-01' }, { id: 'c', documentType: 'CNPJ', createdAt: '2026-11-01' }, { id: 'd', documentType: 'CNPJ', createdAt: '2026-12-02' }]);
  assert.deepEqual(ord.map((x) => x.id), ['d', 'c', 'b', 'a']);
});

test('protocolo de etapa: número, regras de passagem e contrato de autorização (servidor)', async () => {
  const { protocolNumber, stageDecision } = await import('../server/startup-stage-api.mjs');
  const { routeContract } = await import('../server/authorization.mjs');
  assert.equal(protocolNumber('TRIAGEM', 2026, 7), 'ADTIS-TRI-2026-000007');
  assert.equal(protocolNumber('ACOMPANHAMENTO', 2026, 123456), 'ADTIS-ACO-2026-123456');
  const code = (fn) => { try { fn(); return 'OK'; } catch (err) { return err.code; } };
  const zerada = { analysisState: 'EM_TRIAGEM', documentType: null, profile: {}, entries: [] };
  assert.equal(code(() => stageDecision('OUTRA', zerada)), 'INVALID_STAGE');
  // CNPJ é o primeiro requisito da triagem: sem documento ou com CPF, não passa.
  assert.equal(code(() => stageDecision('TRIAGEM', zerada)), 'CNPJ_REQUIRED');
  assert.equal(code(() => stageDecision('TRIAGEM', { ...zerada, documentType: 'CPF' })), 'CNPJ_REQUIRED');
  // Filtros de entrada DISEC Meta 4: os quatro precisam passar; não passa / descrição pendente bloqueiam com motivo.
  const passa = { health: { status: 'pass', reason: '' }, cnpj: { status: 'pass', reason: '' }, decisionMaker: { status: 'pass', reason: '' }, integrity: { status: 'pass', reason: '' } };
  const cnpjOk = { ...zerada, documentType: 'CNPJ' };
  assert.equal(code(() => stageDecision('TRIAGEM', cnpjOk)), 'INVALID_TRIAGE_FILTERS');
  assert.equal(code(() => stageDecision('TRIAGEM', cnpjOk, { ...passa, integrity: { status: 'fail', reason: '' } })), 'INVALID_TRIAGE_FILTERS', 'motivo obrigatório');
  assert.equal(code(() => stageDecision('TRIAGEM', cnpjOk, { ...passa, decisionMaker: { status: 'pending', reason: 'Decisor ainda não identificado' } })), 'TRIAGE_FILTERS_FAILED');
  assert.equal(code(() => stageDecision('TRIAGEM', cnpjOk, { ...passa, health: { status: 'fail', reason: 'Fora da saúde (agro)' } })), 'TRIAGE_FILTERS_FAILED');
  const comCnpj = stageDecision('TRIAGEM', cnpjOk, passa);
  assert.equal(comCnpj.filters.health.status, 'pass');
  assert.equal(comCnpj.documentType, 'CNPJ');
  assert.ok(comCnpj.n1 && comCnpj.n1.status !== 'SEM_CADASTRO_LEGAL');
  assert.equal(code(() => stageDecision('TRIAGEM', { ...zerada, analysisState: null })), 'STAGE_NOT_AVAILABLE');
  assert.equal(code(() => stageDecision('TRIAGEM', { ...zerada, entries: [{ stage: 'TRIAGEM' }] })), 'STAGE_ALREADY_ENTERED');
  assert.equal(code(() => stageDecision('ACOMPANHAMENTO', zerada)), 'TRIAGE_REQUIRED');
  const triada = { ...zerada, analysisState: 'PUBLICADA', entries: [{ stage: 'TRIAGEM' }] };
  assert.equal(code(() => stageDecision('ACOMPANHAMENTO', triada)), 'PUBLICATION_REQUIRED');
  const confirmada = { ...triada, approvedEvaluationId: 'ev', approvedAt: 't', approvedResult: { complete: true, final: 70.5, notes: { maturity: 60 }, status: 'Nutrir' } };
  assert.equal(code(() => stageDecision('ACOMPANHAMENTO', confirmada)), 'PUBLICATION_REQUIRED', 'confirmada, mas não publicada');
  const snap = stageDecision('ACOMPANHAMENTO', { ...confirmada, publishedAt: 'p' });
  assert.deepEqual(snap, { analysisState: 'PUBLICADA', evaluationId: 'ev', score: 70.5, maturity: 60, route: 'Nutrir', approvedAt: 't', publishedAt: 'p' });
  const id = '00000000-0000-4000-8000-000000000001';
  assert.deepEqual(routeContract(`GET /api/startups/${id}/stage-entries`), { action: 'startup.read', startupId: id });
  assert.deepEqual(routeContract(`POST /api/startups/${id}/stage-entries`, { stage: 'TRIAGEM' }), { action: 'evaluation.triage', startupId: id });
  assert.deepEqual(routeContract(`POST /api/startups/${id}/stage-entries`, { stage: 'ACOMPANHAMENTO' }), { action: 'workflow.manage', startupId: id });
});
