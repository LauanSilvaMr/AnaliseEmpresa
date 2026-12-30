import { URL } from 'node:url';
import process from 'node:process';
import { listarPreCadastros } from "./startup-intake.mjs";
import { registrarTriagem } from "./triagem.mjs";
/**
 * Fluxo da Central de Análises em 8 etapas (db/095_analysis_flow.sql).
 *
 *  GET  /api/analysis-flow                  registros do fluxo visíveis + pessoas que podem ser analistas;
 *  POST /api/analysis-flow/{analysisId}     { action, revision, ... } — uma ação por etapa.
 *
 * Só empresas liberadas para a triagem no Dash Empresas (protocolo TRIAGEM) entram aqui.
 * Este registro acompanha o fluxo; ele não substitui as regras oficiais. A triagem (N1), a avaliação
 * DISEC (perguntas e nota oficial), as transições da análise, a aprovação e a publicação continuam nas
 * rotas existentes. Cada passagem de etapa aqui confere que a operação oficial correspondente já
 * aconteceu: N1 exige a triagem aprovada; concluir a N2 e validar exigem a avaliação DISEC concluída;
 * confirmar exige a avaliação aprovada (por outra pessoa) e publicada. Os estados EM_REVISAO/CONCLUIDA
 * da análise pertencem à nota por critérios legada e não são usados por este fluxo.
 */
import { transaction, mutation, shape, text, event } from "./repository.mjs";
import { recordApproval } from "./disec.mjs";
import { insist } from "./domain.mjs";
import {
  CHAVES_CAMPOS,
  COLETA,
  COLETA_ESTADOS,
  COLETA_MARCAS,
  BLOCOS_REVISAO,
  BLOCOS_VALIDACAO,
  blocosCompletos,
  coletaCompleta,
  liberacaoN2,
  minutosDoDia,
  participantesCompletos,
  progressoDados,
  etapaInicial,
  FLOW_ACTIONS,
  VERTICAIS,
} from "../shared/analysis-flow.mjs";
import { calculateAssessment, calculatePreliminary, isMeta4 } from "../shared/disec-method.mjs";
import { decidirN2b, dispensarGatilho, gatilhosN2b, n2bResolvida, pedirN2b } from "../shared/n2b-gatilhos.mjs";
import { segundoOlharObrigatorio } from "../shared/fluxo-enxuto.mjs";
import { WORKFLOW_VERSION, calcularPesquisa, isMetodoCompleto } from "../shared/disec-completo.mjs";
import { canonicalJSON, stageSnapshot } from "../shared/disec-governance.mjs";
import { assertSignedStage, assertStageEditable } from "./disec-governance-api.mjs";
import { N1_VERSAO, calcularN1, notaGeral, pendentesN1, pontosDaN1, validarRespostasN1 } from "../shared/n1-questionario.mjs";
import { bloqueioSugestoes } from "../shared/disec-suggestion.mjs";
import { alertasCoerencia, mensagemBloqueio } from "../shared/disec-coherence.mjs";
import { marcasValidas, pontosAConfirmar, pontosPendentes } from "../shared/n2-roteiro.mjs";
import { progressoAprofundamento, respostasAprofundamentoValidas } from "../shared/disec-aprofundamento.mjs";
import { protocolSpecsForFlowTransition } from "../shared/phase-protocols.mjs";
import { issuePhaseProtocol } from "./startup-stage-api.mjs";

const LIST = "/api/analysis-flow";
const ITEM = /^\/api\/analysis-flow\/([a-f0-9-]{36})$/;


const HORA = /^([01]\d|2[0-3]):[0-5]\d$/;
const DIA = /^\d{4}-\d{2}-\d{2}$/;
const str = (v, max) => typeof v === "string" && v.length <= max;

function hojeFortaleza(agora = Date.now()) {
  return new Date(agora - 3 * 3600_000).toISOString().slice(0, 10);
}

/** Converte a linha do banco no formato da API. */
export function flowItem(row) {
  return {
    analysisId: row.analysis_id,
    startupId: row.startup_id,
    stage: row.stage,
    analysts: row.analysts,
    data: row.data,
    stageLog: row.stage_log,
    revision: Number(row.revision),
    updatedAt: row.updated_at,
  };
}

// ---------- validação dos blocos de dados enviados pela tela ----------

function lerCampos(campos) {
  insist(campos && typeof campos === "object" && !Array.isArray(campos), 422, "INVALID_FIELDS", "Campos de dados inválidos.");
  const out = {};
  for (const [k, v] of Object.entries(campos)) {
    insist(CHAVES_CAMPOS.includes(k) && str(v, 2000), 422, "INVALID_FIELDS", "Campo de dados desconhecido ou longo demais.");
    out[k] = v.trim();
  }
  return out;
}
function lerChaves(lista, nome) {
  insist(Array.isArray(lista) && lista.length <= CHAVES_CAMPOS.length && lista.every((k) => CHAVES_CAMPOS.includes(k)), 422, "INVALID_FIELDS", `${nome} inválidos.`);
  return [...new Set(lista)];
}
function lerColeta(coleta) {
  insist(coleta && typeof coleta === "object" && !Array.isArray(coleta), 422, "INVALID_N2", "Coleta inválida.");
  const out = {};
  for (const [k, item] of Object.entries(coleta)) {
    insist(COLETA.some(([c]) => c === k), 422, "INVALID_N2", "Item de coleta desconhecido.");
    shape(item, ["st", "tags", "obs"]);
    insist(item.st === undefined || COLETA_ESTADOS.includes(item.st), 422, "INVALID_N2", "Estado da coleta inválido.");
    insist(item.tags === undefined || (Array.isArray(item.tags) && item.tags.every((t) => COLETA_MARCAS.some(([m]) => m === t))), 422, "INVALID_N2", "Marcação de coleta inválida.");
    insist(item.obs === undefined || str(item.obs, 1000), 422, "INVALID_N2", "Observação da coleta longa demais.");
    out[k] = { ...(item.st ? { st: item.st } : {}), tags: [...new Set(item.tags || [])], obs: item.obs || "" };
  }
  return out;
}
function lerN2(n2, pessoas, pontos = []) {
  shape(n2, ["passo", "convidados", "time", "inicio", "termino", "coleta", "notas", "justificativa", "enquadramento", "vertical", "pontos", "decisor", "perguntas"]);
  insist(respostasAprofundamentoValidas(n2.perguntas, 'interview'), 422, 'INVALID_QUESTIONS', 'Respostas da N2 inválidas: use os critérios do roteiro e até 1.000 caracteres por resposta.');
  // 3.4 · Marcas dos pontos a confirmar (confirmado ou ajustado) e 5.3 · decisor presente, marcado no início.
  insist(marcasValidas(n2.pontos, pontos), 422, "INVALID_N2", "Marque cada ponto a confirmar como confirmado ou ajustado.");
  insist(n2.decisor === undefined || n2.decisor === null || typeof n2.decisor === "boolean", 422, "INVALID_N2", "Informe se o decisor está presente.");
  insist(n2.vertical === undefined || n2.vertical === "" || VERTICAIS.includes(n2.vertical), 422, "INVALID_N2", "Vertical inválida.");
  insist(Number.isInteger(n2.passo) && n2.passo >= 0 && n2.passo <= 3, 422, "INVALID_N2", "Passo da N2 inválido.");
  insist(Array.isArray(n2.convidados) && n2.convidados.length <= 20 && n2.convidados.every((id) => pessoas.has(id)), 422, "INVALID_N2", "Convidado desconhecido.");
  insist(str(n2.time, 80) && str(n2.justificativa, 4000) && str(n2.enquadramento, 2000), 422, "INVALID_N2", "Texto da N2 inválido.");
  for (const h of [n2.inicio, n2.termino]) insist(h === "" || HORA.test(h), 422, "INVALID_N2", "Horário inválido (use hh:mm).");
  insist(n2.notas && typeof n2.notas === "object" && !Array.isArray(n2.notas), 422, "INVALID_N2", "Notas dos participantes inválidas.");
  const notas = {};
  for (const [id, v] of Object.entries(n2.notas)) {
    insist(n2.convidados.includes(id) && typeof v === "number" && v >= 0 && v <= 10, 422, "INVALID_N2", "Nota de participante deve ficar entre 0 e 10.");
    notas[id] = Math.round(v * 10) / 10;
  }
  return {
    passo: n2.passo,
    convidados: [...new Set(n2.convidados)],
    time: n2.time.trim(),
    inicio: n2.inicio,
    termino: n2.termino,
    coleta: lerColeta(n2.coleta),
    notas,
    justificativa: n2.justificativa,
    enquadramento: n2.enquadramento,
    vertical: n2.vertical || "",
    ...(n2.pontos !== undefined ? { pontos: { ...n2.pontos } } : {}),
    ...(typeof n2.decisor === "boolean" ? { decisor: n2.decisor } : {}),
    ...(n2.perguntas !== undefined ? { perguntas: globalThis.structuredClone(n2.perguntas) } : {}),
  };
}
function lerBlocos(blocos, n) {
  insist(blocos && typeof blocos === "object" && !Array.isArray(blocos), 422, "INVALID_BLOCKS", "Blocos inválidos.");
  const out = {};
  for (const [k, b] of Object.entries(blocos)) {
    const i = Number(k);
    insist(Number.isInteger(i) && i >= 0 && i < n, 422, "INVALID_BLOCKS", "Bloco desconhecido.");
    shape(b, ["st", "obs"]);
    insist((b.st === undefined || ["ok", "aj"].includes(b.st)) && (b.obs === undefined || str(b.obs, 1000)), 422, "INVALID_BLOCKS", "Marcação de bloco inválida.");
    out[i] = { ...(b.st ? { st: b.st } : {}), obs: b.obs || "" };
  }
  return out;
}

// ---------- leitura ----------

async function analysts(c) {
  return (await c.query("SELECT id,name,role FROM adtis.analysis_flow_analysts()")).rows;
}

async function loadState(c, analysisId) {
  const a = (
    await c.query(
      `SELECT a.id,a.startup_id,a.state,a.assigned_to,a.revision,s.archived_at,
        EXISTS(SELECT 1 FROM workflow.result_release r JOIN adtis.disec_evaluation e ON e.id=r.evaluation_id WHERE e.analysis_id=a.id) AS published
        ,EXISTS(SELECT 1 FROM adtis.startup_stage_entry t WHERE t.startup_id=a.startup_id AND t.stage='TRIAGEM') AS in_triage
       FROM adtis.analysis a JOIN adtis.startup s ON s.id=a.startup_id WHERE a.id=$1`,
      [analysisId],
    )
  ).rows[0];
  insist(a, 404, "NOT_FOUND", "Análise não encontrada.");
  insist(!a.archived_at, 409, "STARTUP_ARCHIVED", "Esta startup foi arquivada.");
  // A empresa só entra na Central depois de liberada para a triagem no Dash Empresas.
  insist(a.in_triage, 409, "TRIAGE_NOT_RELEASED", "Libere a empresa para a triagem no Dash Empresas antes de trabalhar na Central.");
  await c.query("SELECT pg_advisory_xact_lock(hashtext($1))", ["analysis-flow:" + analysisId]);
  const row = (await c.query("SELECT * FROM adtis.analysis_flow WHERE analysis_id=$1", [analysisId])).rows[0];
  return { a, row };
}

/**
 * O responsável oficial da análise (analysis.assigned_to) é quem pode criar e editar a avaliação DISEC (N1/N2).
 * Ao escolher os analistas, o primeiro Analista da lista (ou, sem Analista, o primeiro escolhido) passa a ser o
 * responsável, pela função oficial identity.assign_evaluator. Depois que a avaliação DISEC existe, o
 * responsável não muda (regra do banco) e a lista do fluxo continua valendo para as demais etapas.
 */
async function syncEvaluator(c, a, analysts, people, requestId) {
  const papel = new Map(people.map((p) => [p.id, p.role]));
  const principal = analysts.find((id) => papel.get(id) === "ANALISTA") ?? analysts[0];
  if (!principal || principal === a.assigned_to || !["EM_TRIAGEM", "EM_AUDITORIA"].includes(a.state)) return;
  await c.query("SAVEPOINT sync_evaluator");
  try {
    await c.query("SELECT identity.assign_evaluator($1,$2,$3,$4,$5)", [
      a.id, principal, "Responsável definido na escolha de analistas da Central de Análises.", requestId, Number(a.revision),
    ]);
    await c.query("RELEASE SAVEPOINT sync_evaluator");
  } catch {
    // Avaliação DISEC já iniciada ou conta sem permissão de avaliador: mantém o responsável atual.
    await c.query("ROLLBACK TO SAVEPOINT sync_evaluator");
  }
}

async function latestEvaluation(c, analysisId) {
  return (
    await c.query(
      `SELECT e.id,e.evaluator,e.result,e.payload,e.completed_at,e.method_version,ap.approved_at,
        (SELECT m.config FROM adtis.disec_method m WHERE m.version=e.method_version) AS method,
        EXISTS(SELECT 1 FROM workflow.result_release r WHERE r.evaluation_id=e.id) AS published
       FROM adtis.disec_evaluation e LEFT JOIN adtis.disec_approval ap ON ap.evaluation_id=e.id
       WHERE e.analysis_id=$1 ORDER BY e.created_at DESC,e.id DESC LIMIT 1`,
      [analysisId],
    )
  ).rows[0];
}

/**
 * 4.3 · Contexto dos alertas formulário × N1: respostas do bloco DISEC (formulário 2026.12.1), CNAE principal
 * e se a ANVISA tem registro para o CNPJ (true: há evidência pública da ANVISA; false: o analista marcou a
 * ANVISA como consultada no A4 e não há evidência; sem consulta, indefinido). Leituras opcionais: se o perfil ou
 * as evidências não estiverem acessíveis, os alertas do formulário simplesmente não aparecem.
 */
async function contextoFormulario(c, a, evaluation) {
  try {
    await c.query("SAVEPOINT contexto_formulario");
    const row = (await c.query(
      `SELECT li.profile->'childOrigin'->'disec' AS disec, li.profile->'registry'->>'cnae' AS cnae,
              EXISTS(SELECT 1 FROM adtis.public_evidence pe WHERE pe.startup_id=$1 AND pe.source='ANVISA' AND pe.state<>'DESCARTADA') AS anvisa
         FROM adtis.startup s LEFT JOIN adtis.startup_legal_identity li ON li.startup_id=s.id WHERE s.id=$1`,
      [a.startup_id],
    )).rows[0];
    await c.query("RELEASE SAVEPOINT contexto_formulario");
    const consultou = (evaluation?.payload?.scores || []).find((x) => x?.id === "regulatory")?.consultas?.some((x) => /^ANVISA/i.test(String(x?.fonte ?? "")));
    return {
      formulario: Array.isArray(row?.disec) ? row.disec : [],
      cnae: row?.cnae || "",
      anvisaRegistro: row?.anvisa ? true : consultou ? false : undefined,
    };
  } catch {
    await c.query("ROLLBACK TO SAVEPOINT contexto_formulario");
    return undefined;
  }
}

// ---------- regras de cada ação ----------

/**
 * Aplica uma ação ao estado do fluxo. Função pura sobre (estado atual, análise, corpo, contexto);
 * devolve o novo estado. Lança DomainError (insist) quando a regra não é atendida.
 */
export function applyFlowAction(current, ctx, body) {
  const f = {
    stage: current.stage,
    analysts: [...current.analysts],
    data: JSON.parse(JSON.stringify(current.data || {})),
    stageLog: { ...(current.stageLog || {}) },
  };
  const agora = new Date(ctx.now ?? Date.now());
  const pessoas = new Map(ctx.people.map((p) => [p.id, p]));
  const exigeEtapa = (...s) => insist(s.includes(f.stage), 409, "INVALID_STAGE", "A startup não está nesta etapa do fluxo.");
  const exigeAnalista = () => insist(f.analysts.length > 0, 422, "ANALYST_REQUIRED", "Atribua ao menos um analista para avançar de fase.");
  const avancar = (para) => {
    if(f.stage===2&&f.data.triagem?.n1)insist(f.data.triagem.n1.concluida,422,"SCREENING_REQUIRED","Conclua a pesquisa de mesa.");
    if(f.stage===4&&f.data.triagem?.n1)insist(f.data.triagem.n2?.concluida,422,"INTERVIEW_REQUIRED","Conclua a entrevista.");
    f.stageLog[f.stage] = agora.toISOString();
    f.stage = para;
  };
  const revisores = f.data.revisao?.analistas || [];
  const ehAdmin = (id) => pessoas.get(id)?.role === "ADMIN";

  switch (body.action) {
    case "analistas": {
      shape(body, ["action", "revision", "analysts"]);
      insist(f.stage < 8, 409, "INVALID_STAGE", "A publicação é final: não há analistas a definir.");
      insist(Array.isArray(body.analysts) && body.analysts.length <= 20 && body.analysts.every((id) => pessoas.has(id)), 422, "INVALID_ANALYSTS", "Selecione analistas da lista.");
      const lista = [...new Set(body.analysts)];
      if (f.stage === 6) insist(!lista.some((id) => revisores.includes(id)), 422, "REVIEWER_CANNOT_VALIDATE", "Quem fez a revisão não pode validar.");
      if (f.stage === 7) insist(lista.every(ehAdmin), 422, "ADMIN_REQUIRED", "A confirmação é feita somente por admin ou superadmin.");
      f.analysts = lista;
      break;
    }
    case "dados": {
      shape(body, ["action", "revision", "campos", "recebidos", "conferidos", "concluir"]);
      exigeEtapa(1);
      const campos = lerCampos(body.campos);
      const recebidos = lerChaves(body.recebidos, "Campos recebidos");
      const conferidos = lerChaves(body.conferidos, "Campos conferidos");
      f.data.dados = { campos, recebidos, conferidos };
      if (body.concluir === true) {
        exigeAnalista();
        insist(progressoDados(campos, recebidos, conferidos, agora).concluivel, 422, "DATA_INCOMPLETE", "Confira os campos recebidos e corrija os inválidos antes de concluir.");
        avancar(2);
      }
      break;
    }
    case "revisar-sancao": {
      exigeEtapa(2);
      shape(body, ["action","revision","motivo","riscos"]);
      const ev = ctx.evaluation;
      insist(isMetodoCompleto(ev?.method) && !ev.completed_at,409,"N1_REQUIRED","Salve a pesquisa antes da revisão.");
      const riscos = ev.payload.pesquisa?.riscos;
      insist(Array.isArray(riscos) && canonicalJSON(riscos) === canonicalJSON(body.riscos),409,"STALE_RESEARCH","Confira os riscos salvos antes da revisão.");
      insist(calcularPesquisa(ev.payload,ev.method).riscos.adminReviewRequired,422,"NO_SANCTION","Sem sanção pendente.");
      const reason = text(body.motivo,"Motivo da revisão",2000,20).trim();
      insist(reason.length>=20,422,"INVALID_REASON","Informe o motivo em pelo menos 20 caracteres.");
      f.data.revisaoSancao = { riscos, review: { role:"admin", reviewerId:ctx.actorId, at:agora.toISOString(), reason } };
      break;
    }
    case "vincular-pesquisa": {
      shape(body, ["action","revision","ficha","concluir"]);
      exigeEtapa(4);
      exigeAnalista();
      insist(!f.data.triagem && body.concluir===true,409,"SCREENING_CONFLICT","Só é possível vincular uma pesquisa concluída em uma entrevista sem ficha.");
      registrarTriagem(f.data,body,ctx.actorId,agora);
      f.data.triagem.n1.importada=true;
      break;
    }
    case "pesquisa":
    case "entrevista": {
      shape(body, ["action", "revision", "concluir", "ficha"]);
      exigeEtapa(body.action === "pesquisa" ? 2 : 4);
      exigeAnalista();
      registrarTriagem(f.data,body,ctx.actorId,agora);
      break;
    }
    case "n1": {
      shape(body, ["action", "revision", "concluir", "perguntas"]);
      exigeEtapa(2);
      if (isMetodoCompleto(ctx.evaluation?.method)) {
        // Metodologia completa (2026.12.4): a N1 mede só a Maturidade (A1 a A5) por pesquisa, sem contato, e leva
        // os indícios do Alinhamento, os riscos, a confiança e os pontos a confirmar. As notas e fontes ficam
        // congeladas no registro da N1; a N2 só as altera pelos pontos a confirmar, com justificativa.
        insist(body.concluir === undefined || typeof body.concluir === "boolean", 422, "INVALID_BODY", "Informe se a N1 deve ser concluída.");
        if (body.concluir === false) break;
        exigeAnalista();
        insist(!["EM_TRIAGEM", "REPROVADA_TRIAGEM"].includes(ctx.analysis.state), 409, "TRIAGE_REQUIRED", "Aprove a triagem antes de concluir a N1.");
        const evc = ctx.evaluation;
        insist(evc && !evc.completed_at, 409, "DESK_TRIAGE_REQUIRED", "Registre a pesquisa da N1 antes de concluí-la.");
        const inputs = globalThis.structuredClone(evc.payload.pesquisa ?? {});
        delete inputs.adminReview;
        const revisao = f.data.revisaoSancao;
        if (revisao && canonicalJSON(revisao.riscos) === canonicalJSON(inputs.riscos)) inputs.adminReview = revisao.review;
        const pesquisa = calcularPesquisa({...evc.payload, pesquisa:inputs}, evc.method);
        insist(!pesquisa.riscos.blocked, 422, "RESEARCH_RISK_BLOCK", "Risco cadastral ou de sanção bloqueia a N1 até revisão do administrador.");
        insist(pesquisa.complete, 422, "N1_INCOMPLETE", `Pesquisa incompleta: ${pesquisa.pending.join(" ")}`);
        f.data.n1 = {
          avaliacao: evc.id,
          pesquisa,
          inputs,
          preliminar: { maturidade: pesquisa.preliminar.maturidade, alinhamento: pesquisa.preliminar.alinhamento, trilha: pesquisa.preliminar.trilha },
          pontos: pesquisa.pontos.map((x) => ({ id: x.id, tipo: x.tipo, criterio: x.criterio, texto: x.texto })),
          em: agora.toISOString(),
        };
        // Fluxo que entrou antes da ativação da versão completa passa a segui-la (termos nas próximas etapas).
        f.data.workflow = WORKFLOW_VERSION;
        avancar(3);
        break;
      }
      insist(body.concluir === undefined || typeof body.concluir === 'boolean', 422, 'INVALID_BODY', 'Informe se a N1 deve ser concluída.');
      insist(respostasAprofundamentoValidas(body.perguntas, 'desk'), 422, 'INVALID_QUESTIONS', 'Respostas da N1 inválidas: use os critérios do roteiro e até 1.000 caracteres por resposta.');
      if (body.perguntas !== undefined) f.data.perguntasN1 = globalThis.structuredClone(body.perguntas);
      if (body.concluir === false) break;
      exigeAnalista();
      insist(!["EM_TRIAGEM", "REPROVADA_TRIAGEM"].includes(ctx.analysis.state), 409, "TRIAGE_REQUIRED", "Aprove a triagem (N1) antes de seguir para a Agenda.");
      // N1 = triagem de mesa da metodologia Meta 4: exige B1, B3 e B5 e o enquadramento na vertical.
      const ev = ctx.evaluation;
      insist(ev && !ev.completed_at && isMeta4(ev.method), 409, "DESK_TRIAGE_REQUIRED", "Faça a triagem de mesa (N1) na avaliação DISEC Meta 4 antes de seguir para a Agenda.");
      let pre;
      try { pre = calculatePreliminary(ev.payload, ev.method); } catch (e) { insist(false, 422, "DESK_TRIAGE_INCOMPLETE", e.message); }
      const sugestaoPendente = bloqueioSugestoes(ev.payload?.scores, ev.method);
      insist(!sugestaoPendente, 422, sugestaoPendente?.code, sugestaoPendente?.message);
      // Alertas de coerência (shared/disec-coherence.mjs): avisos não impedem; bloqueios sim.
      const alertas = alertasCoerencia(ev.payload, ev.method, { uf: f.data.dados?.campos?.uf, concluindoN1: true, ...(ctx.formulario || {}) });
      const bloqueio = mensagemBloqueio(alertas);
      insist(!bloqueio, 422, "COHERENCE_BLOCK", bloqueio);
      insist(pre.complete, 422, "DESK_TRIAGE_INCOMPLETE", `Triagem de mesa incompleta: ${[...pre.pending.map((id) => ev.method.criteria.find((c) => c.id === id)?.code ?? id), ...pre.missingContext].join(", ")}.`);
      // Roteiro de pesquisa é orientativo: dados não públicos são encaminhados para a N2.
      f.data.n1 = {
        avaliacao: ev.id,
        preliminar: { maturidade: pre.notes.maturity, alinhamento: pre.notes.alignment, trilha: pre.route },
        // 3.4 · Lista "Confirmar na reunião", fixada na conclusão da N1.
        pontos: pontosAConfirmar({ payload: ev.payload, method: ev.method, alertas, notas: pre.notes }),
        em: agora.toISOString(),
      };
      avancar(3);
      // 5.2 · A reunião marcada na abertura da N1 continua valendo na Agenda.
      break;
    }
    case "n1q": {
      // N1 · questionário de pesquisa de mesa (sem reunião). Rascunho a cada salvamento; concluir calcula a nota
      // da N1 (0 a 100) e leva à Agenda. O DISEC inteiro fica para a N2.
      shape(body, ["action", "revision", "respostas", "concluir"]);
      exigeEtapa(2);
      const lidas = validarRespostasN1(body.respostas);
      insist(lidas.ok, 422, "INVALID_N1", lidas.erro);
      f.data.n1q = { respostas: lidas.respostas, versao: N1_VERSAO, atualizadoEm: agora.toISOString() };
      if (body.concluir === true) {
        exigeAnalista();
        insist(!["EM_TRIAGEM", "REPROVADA_TRIAGEM"].includes(ctx.analysis.state), 409, "TRIAGE_REQUIRED", "Aprove a triagem antes de concluir a N1.");
        const faltam = pendentesN1(lidas.respostas);
        insist(!faltam.length, 422, "N1_INCOMPLETE", `Responda todas as perguntas da N1 (faltam ${faltam.map((p) => p.id).join(", ")}).`);
        const r = calcularN1(lidas.respostas);
        f.data.n1 = {
          questionario: true,
          versao: N1_VERSAO,
          nota: r.nota,
          pilares: r.pilares,
          trl: r.trl,
          // Compatível com as telas que mostram a prévia da N1.
          preliminar: { maturidade: r.pilares.maturidade, alinhamento: r.pilares.alinhamento, trilha: null },
          pontos: pontosDaN1(lidas.respostas),
          em: agora.toISOString(),
        };
        avancar(3);
      }
      break;
    }
    case "agenda": {
      shape(body, ["action", "revision", "data", "hora"]);
      // 5.2 · A data da N2 é marcada já na abertura da N1 (etapa 2) e pode ser ajustada na Agenda (etapa 3).
      exigeEtapa(2, 3);
      exigeAnalista();
      insist(DIA.test(body.data) && HORA.test(body.hora), 422, "INVALID_SCHEDULE", "Informe dia e horário válidos.");
      const dia = new Date(body.data + "T12:00:00Z");
      insist(!Number.isNaN(dia.getTime()) && dia.toISOString().slice(0, 10) === body.data, 422, "INVALID_SCHEDULE", "Dia inválido.");
      insist(![0, 6].includes(dia.getUTCDay()), 422, "INVALID_SCHEDULE", "Não há reuniões no fim de semana.");
      insist(body.data >= hojeFortaleza(agora.getTime()), 422, "INVALID_SCHEDULE", "Escolha um dia a partir de hoje.");
      insist(new Date(`${body.data}T${body.hora}:00-03:00`).getTime() > agora.getTime(), 422, "INVALID_SCHEDULE", "Esse horário já passou.");
      f.data.reuniao = { data: body.data, hora: body.hora };
      break;
    }
    case "provas": {
      shape(body, ["action", "revision", "itens"]);
      exigeEtapa(2, 3);
      exigeAnalista();
      insist(f.data.workflow === WORKFLOW_VERSION, 409, "METHOD_NOT_COMPLETE", "As provas de alinhamento existem só na metodologia completa.");
      insist(Array.isArray(body.itens) && body.itens.length <= 3, 422, "INVALID_PROOFS", "Registre até três provas de alinhamento.");
      const TIPOS = ["piloto_ou_contrato_sus", "contato_fiocruz_ou_sesa", "estudo_de_impacto"];
      f.data.provas = body.itens.map((x) => {
        shape(x, ["tipo", "descricao", "url"]);
        insist(TIPOS.includes(x.tipo), 422, "INVALID_PROOFS", "Tipo de prova inválido.");
        insist(typeof x.descricao === "string" && x.descricao.trim().length >= 10 && x.descricao.length <= 500, 422, "INVALID_PROOFS", "Descreva a prova em 10 a 500 caracteres, sem dados pessoais.");
        let url = "";
        if (x.url) {
          try { const u = new URL(x.url); insist(["https:", "http:"].includes(u.protocol), 422, "INVALID_PROOFS", "O link deve ser HTTP(S)."); url = u.toString(); } catch { insist(false, 422, "INVALID_PROOFS", "Link da prova inválido."); }
        }
        return { tipo: x.tipo, descricao: x.descricao.trim(), url };
      });
      break;
    }
    case "opiniao": {
      shape(body, ["action", "revision", "claro", "mostrou", "comentario"]);
      exigeEtapa(5, 6, 7, 8);
      insist(f.data.workflow === WORKFLOW_VERSION, 409, "METHOD_NOT_COMPLETE", "A opinião sobre a reunião existe só na metodologia completa.");
      const NIVEIS = ["sim", "em parte", "nao"];
      insist(NIVEIS.includes(body.claro) && NIVEIS.includes(body.mostrou), 422, "INVALID_OPINION", "Responda as duas perguntas: sim, em parte ou não.");
      const comentario = typeof body.comentario === "string" ? body.comentario.trim() : "";
      insist(comentario.length <= 500, 422, "INVALID_OPINION", "O comentário aceita até 500 caracteres, sem dados pessoais.");
      f.data.opiniao = { claro: body.claro, mostrou: body.mostrou, comentario, em: agora.toISOString() };
      break;
    }
    case "iniciar-n2": {
      shape(body, ["action", "revision"]);
      exigeEtapa(3);
      exigeAnalista();
      const lib = liberacaoN2(f.data.reuniao);
      insist(lib != null, 409, "SCHEDULE_REQUIRED", "Agende a reunião antes de iniciar a N2.");
      insist(agora.getTime() >= lib, 409, "N2_LOCKED", "A N2 (DISEC) só é liberada 1 hora antes da reunião.");
      avancar(4);
      break;
    }
    case "n2": {
      shape(body, ["action", "revision", "n2", "concluir"]);
      exigeEtapa(4);
      const n2 = lerN2(body.n2, pessoas, f.data.n1?.pontos || []);
      f.data.n2 = { ...(f.data.n2 || {}), ...n2 };
      // Convidados da reunião entram como analistas da startup.
      for (const id of n2.convidados) if (!f.analysts.includes(id)) f.analysts.push(id);
      if (body.concluir === true) {
        exigeAnalista();
        insist(n2.convidados.length > 0 && minutosDoDia(n2.inicio) != null && n2.time.length >= 2, 422, "N2_INCOMPLETE", "Selecione os convidados, informe o time e registre o início da reunião.");
        insist(coletaCompleta(n2.coleta), 422, "N2_INCOMPLETE", "Marque todos os itens da coleta.");
        insist(participantesCompletos(n2), 422, "N2_INCOMPLETE", "Falta a nota de algum participante.");
        insist(n2.justificativa.trim().length >= 20, 422, "N2_INCOMPLETE", "A justificativa final precisa de pelo menos 20 caracteres.");
        insist(minutosDoDia(n2.termino) != null, 422, "N2_INCOMPLETE", "Registre o término da reunião.");
        // N1 concluída com a lista de pontos (3.4): todos marcados e o decisor informado (5.3).
        if (Array.isArray(f.data.n1?.pontos)) {
          const faltam = pontosPendentes(f.data.n1.pontos, f.data.n2.pontos);
          insist(!faltam.length, 422, "N2_INCOMPLETE", `Marque os pontos a confirmar da N1 (${faltam.length} sem marca).`);
          // Na versão completa o decisor é registrado na ata (C3), validado pela API da avaliação.
          if (!isMetodoCompleto(ctx.evaluation?.method))
            insist(typeof f.data.n2.decisor === "boolean", 422, "N2_INCOMPLETE", "Informe no início se o decisor está presente.");
        }
        // 5.4 · Fluxos da versão nova: a N2b precisa estar decidida (e, se necessária, realizada).
        if (Array.isArray(f.data.n1?.pontos) && !isMetodoCompleto(ctx.evaluation?.method))
          insist(n2bResolvida(f.data.n2b), 409, "N2B_PENDING", f.data.n2b?.necessaria
            ? "Registre a N2b (ou dispense os gatilhos com justificativa) antes de concluir a N2."
            : "Calcule os gatilhos da N2b ao fim da N2a antes de concluir a N2.");
        insist(ctx.evaluation?.completed_at, 409, "DISEC_REQUIRED", "Conclua a avaliação DISEC antes de concluir a N2.");
        const perguntas = isMetodoCompleto(ctx.evaluation.method) ? { completo: true, pendentes: [] } : progressoAprofundamento(f.data.n2.perguntas, 'interview', ctx.evaluation.method?.criteria.map(c => c.id));
        insist(perguntas.completo, 422, 'N2_QUESTIONS_INCOMPLETE', `Responda as perguntas obrigatórias da N2 (${perguntas.pendentes.length} pendentes). Registre a resposta ou a limitação identificada na reunião.`);
        f.data.n2.nota = ctx.evaluation.result?.final ?? null;
        // Maturidade geral: N1 (questionário) 40% + N2 (DISEC) 60%.
        if (f.data.n1?.questionario) f.data.n2.notaGeral = notaGeral(f.data.n1.nota, f.data.n2.nota);
        f.data.n2.rota = ctx.evaluation.result?.status ?? null;
        f.data.n2.avaliacao = ctx.evaluation.id;
        if (isMetodoCompleto(ctx.evaluation.method)) {
          // Números de acompanhamento da metodologia completa (indicadores): pilares oficiais e prova de Prontidão 4 e 5.
          const nt = ctx.evaluation.result?.notes ?? {};
          f.data.n2.pilares = { maturidade: nt.maturity ?? null, alinhamento: nt.alignment ?? null, prontidao: nt.readiness ?? null };
          const pl = ctx.evaluation.payload ?? {};
          const nota = (code) => pl.scores?.find((x) => x.id === ctx.evaluation.method.criteria.find((c) => c.code === code)?.id)?.value;
          const altas = [["C2", Boolean(pl.reuniao?.schedule?.acceptanceId)], ["C3", pl.reuniao?.decisionMaker?.present === true]].filter(([code]) => typeof nota(code) === "number" && nota(code) > 3);
          f.data.n2.prontidaoAlta = { total: altas.length, comRegistro: altas.filter(([, ok]) => ok).length };
        }
        avancar(5);
      }
      break;
    }
    case "n2a": {
      // 5.4 · Fim da N2a: calcula os gatilhos da N2b sobre a avaliação DISEC (rascunho ou concluída).
      shape(body, ["action", "revision"]);
      exigeEtapa(4);
      exigeAnalista();
      const ev = ctx.evaluation;
      insist(ev && isMeta4(ev.method), 409, "DISEC_REQUIRED", "Abra a avaliação DISEC da N2 antes de calcular a N2b.");
      let resultado;
      try { resultado = calculateAssessment(ev.payload, ev.method); } catch (e) { insist(false, 422, "N2_INCOMPLETE", e.message); }
      const alertas = alertasCoerencia(ev.payload, ev.method, { uf: f.data.dados?.campos?.uf, ...(ctx.formulario || {}) });
      const gatilhos = gatilhosN2b({ resultado, method: ev.method, alertas, decisor: f.data.n2?.decisor });
      f.data.n2b = decidirN2b(gatilhos, { ...(f.data.n2b || {}), n2a: { final: resultado.final ?? null, status: resultado.complete ? resultado.status : null } }, { method: ev.method, agora: agora.toISOString() });
      break;
    }
    case "n2b": {
      shape(body, ["action", "revision", "dispensar", "pedir", "realizada"]);
      exigeEtapa(4);
      exigeAnalista();
      const atual = f.data.n2b;
      const erro = (fn) => { try { return fn(); } catch (e) { insist(false, 422, "INVALID_N2B", e.message); } };
      let n2b = atual || { gatilhos: [], dispensas: [] };
      if (body.dispensar !== undefined) {
        insist(atual, 409, "N2B_NOT_CALCULATED", "Calcule os gatilhos da N2b antes de dispensar.");
        insist(body.dispensar && typeof body.dispensar === "object", 422, "INVALID_N2B", "Informe o gatilho e a justificativa.");
        n2b = erro(() => dispensarGatilho(n2b, body.dispensar.code, body.dispensar.justificativa, ctx.actorId, agora.toISOString()));
      }
      if (body.pedir !== undefined) n2b = erro(() => pedirN2b(n2b, body.pedir, ctx.actorId, agora.toISOString()));
      n2b = decidirN2b(n2b.gatilhos || [], n2b, { method: ctx.evaluation?.method, agora: agora.toISOString() });
      if (body.realizada !== undefined) {
        insist(n2b.necessaria, 409, "N2B_NOT_NEEDED", "Não há N2b marcada para registrar.");
        insist(body.realizada && typeof body.realizada.resumo === "string" && body.realizada.resumo.trim().length >= 20 && body.realizada.resumo.length <= 4000,
          422, "INVALID_N2B", "Resuma a N2b em pelo menos 20 caracteres.");
        n2b.realizada = { resumo: body.realizada.resumo.trim(), por: ctx.actorId, em: agora.toISOString() };
      }
      f.data.n2b = n2b;
      break;
    }
    case "revisao": {
      shape(body, ["action", "revision", "passo", "blocos", "parecer", "concluir", "segundoOlhar"]);
      exigeEtapa(5);
      insist(body.segundoOlhar === undefined || typeof body.segundoOlhar === "boolean", 422, "INVALID_BLOCKS", "Pedido de segundo olhar inválido.");
      insist(Number.isInteger(body.passo) && body.passo >= 0 && body.passo <= BLOCOS_REVISAO, 422, "INVALID_BLOCKS", "Passo da revisão inválido.");
      insist(str(body.parecer, 4000), 422, "INVALID_BLOCKS", "Parecer longo demais.");
      f.data.revisao = { ...(f.data.revisao || {}), passo: body.passo, blocos: lerBlocos(body.blocos, BLOCOS_REVISAO), parecer: body.parecer };
      if (body.concluir === true) {
        exigeAnalista();
        insist(blocosCompletos(f.data.revisao.blocos, BLOCOS_REVISAO), 422, "REVIEW_INCOMPLETE", "Marque os 7 blocos (ajuste exige comentário).");
        f.data.revisao.analistas = [...f.analysts];
        f.data.revisao.concluidaEm = agora.toISOString();
        f.analysts = [];
        avancar(6);
        // 5.5 · Revisão seletiva (fluxos da versão nova): sem caso obrigatório e sem pedido, a validação por
        // outro analista é dispensada com o motivo registrado e a análise segue para a Confirmação.
        const olhar = segundoOlharObrigatorio({ result: ctx.evaluation?.result, n2b: f.data.n2b });
        f.data.revisao.segundoOlhar = { ...olhar, pedido: body.segundoOlhar === true };
        // Quatro olhos: na versão completa a validação por outro analista é sempre obrigatória.
        const quatroOlhos = ctx.evaluation?.method?.workflowPolicy?.fourEyes === true;
        if (quatroOlhos) f.data.revisao.segundoOlhar = { obrigatorio: true, motivos: ["Quatro olhos: toda avaliação da versão completa é validada por outra pessoa"], pedido: false };
        if (Array.isArray(f.data.n1?.pontos) && !olhar.obrigatorio && !quatroOlhos && body.segundoOlhar !== true) {
          f.data.validacao = { dispensada: true, motivo: "Revisão seletiva: sem segundo olhar obrigatório (não é Converter, não está na zona de revisão e a N2b não foi dispensada).", em: agora.toISOString() };
          avancar(7);
        }
      }
      break;
    }
    case "validacao": {
      shape(body, ["action", "revision", "passo", "blocos", "parecer", "ciente", "concluir"]);
      exigeEtapa(6);
      insist(Number.isInteger(body.passo) && body.passo >= 0 && body.passo <= BLOCOS_VALIDACAO, 422, "INVALID_BLOCKS", "Passo da validação inválido.");
      insist(str(body.parecer, 4000) && typeof body.ciente === "boolean", 422, "INVALID_BLOCKS", "Parecer ou confirmação inválidos.");
      f.data.validacao = { ...(f.data.validacao || {}), passo: body.passo, blocos: lerBlocos(body.blocos, BLOCOS_VALIDACAO), parecer: body.parecer, ciente: body.ciente };
      if (body.concluir === true) {
        exigeAnalista();
        insist(!f.analysts.some((id) => revisores.includes(id)) && !revisores.includes(ctx.actorId), 422, "REVIEWER_CANNOT_VALIDATE", "A validação precisa ser feita por outro analista, diferente de quem revisou.");
        insist(blocosCompletos(f.data.validacao.blocos, BLOCOS_VALIDACAO), 422, "VALIDATION_INCOMPLETE", "Marque os 9 blocos (ajuste exige comentário).");
        insist(body.parecer.trim().length >= 10 && body.ciente === true, 422, "VALIDATION_INCOMPLETE", "Registre o parecer do validador (mín. 10 caracteres) e confirme a validação.");
        insist(ctx.evaluation?.completed_at && (!f.data.n2?.avaliacao || ctx.evaluation.id === f.data.n2.avaliacao), 409, "DISEC_REQUIRED", "A avaliação DISEC concluída na N2 não é mais a vigente. Refaça a N2.");
        f.data.validacao.analistas = [...f.analysts];
        f.data.validacao.concluidaEm = agora.toISOString();
        f.analysts = [];
        avancar(7);
      }
      break;
    }
    case "confirmar": {
      shape(body, ["action", "revision", "ciente"]);
      exigeEtapa(7);
      exigeAnalista();
      insist(f.analysts.every(ehAdmin), 422, "ADMIN_REQUIRED", "A confirmação é feita somente por admin ou superadmin.");
      insist(body.ciente === true, 422, "AWARENESS_REQUIRED", "Confirme que revisou o painel antes de aprovar.");
      if (isMetodoCompleto(ctx.evaluation?.method) || f.data.workflow === WORKFLOW_VERSION) {
        insist(ctx.evaluation?.completed_at && ctx.evaluation.id === f.data.n2?.avaliacao,409,"DISEC_REQUIRED","Confira a avaliação vigente antes da confirmação.");
      } else {
        insist(ctx.evaluation?.approved_at && ctx.evaluation.published, 409, "PUBLICATION_REQUIRED", "Aprove e publique a avaliação DISEC antes de concluir a confirmação.");
      }
      // 2.3 e 5.5 · Segundo olhar obrigatório (zona de revisão; nos fluxos da versão nova também Converter e N2b
      // dispensada): a trilha só é publicada depois de um segundo analista validar.
      const olhar = segundoOlharObrigatorio({ result: ctx.evaluation.result, n2b: Array.isArray(f.data.n1?.pontos) ? f.data.n2b : null });
      const quatroOlhos = ctx.evaluation.method?.workflowPolicy?.fourEyes === true;
      const obrigatorio = quatroOlhos || (Array.isArray(f.data.n1?.pontos) ? olhar.obrigatorio : (ctx.evaluation.result?.reviewBandPillars || []).length > 0);
      if (obrigatorio) {
        const validadores = f.data.validacao?.concluidaEm ? f.data.validacao.analistas || [] : [];
        const motivo = quatroOlhos ? "Quatro olhos (versão completa)" : olhar.motivos.join("; ") || "Nota na zona de revisão do corte";
        insist(validadores.some((id) => id !== ctx.evaluation.evaluator), 409, "SECOND_REVIEW_REQUIRED", `${motivo}: a trilha só é publicada depois de um segundo analista validar.`);
      }
      f.data.confirmacao = { ok: true, por: [...f.analysts], em: agora.toISOString(), autor: ctx.actorId };
      avancar(8);
      break;
    }
    case "nao-publicar": {
      shape(body, ["action", "revision", "motivo"]);
      exigeEtapa(7);
      exigeAnalista();
      insist(f.analysts.every(ehAdmin), 422, "ADMIN_REQUIRED", "A confirmação é feita somente por admin ou superadmin.");
      const motivo = text(body.motivo, "Motivo", 2000, 10).trim();
      const decisao = { ok: false, motivo, por: [...f.analysts], em: agora.toISOString(), autor: ctx.actorId };
      f.data.confirmacao = decisao;
      f.data.recusas = [...(f.data.recusas || []), decisao];
      delete f.data.validacao;
      f.analysts = [];
      avancar(6);
      break;
    }
    default:
      insist(false, 422, "INVALID_ACTION", "Ação do fluxo desconhecida.");
  }
  return f;
}

async function loadStartupProtocols(c, startupIds) {
  const ids = [...new Set((startupIds || []).filter(Boolean))];
  const map = new Map();
  if (!ids.length) return map;
  const rows = (await c.query(
    `SELECT DISTINCT ON (startup_id, phase) startup_id, phase, protocol, created_at
       FROM (
         SELECT startup_id, stage AS phase, protocol, created_at
           FROM adtis.startup_stage_entry WHERE startup_id = ANY($1::uuid[])
         UNION ALL
         SELECT startup_id, phase, protocol, created_at
           FROM adtis.startup_phase_protocol WHERE startup_id = ANY($1::uuid[])
       ) p
      ORDER BY startup_id, phase, created_at DESC`,
    [ids],
  )).rows;
  for (const r of rows) {
    let entry = map.get(r.startup_id);
    if (!entry) {
      entry = {};
      map.set(r.startup_id, entry);
    }
    entry[r.phase] = { protocol: r.protocol, createdAt: r.created_at };
  }
  return map;
}

export async function handleAnalysisFlow({ path, req, res, actor, reply, bodyOf, requestId }) {
  if (!actor.v2) return false;
  const detail = path.match(ITEM);
  if (req.method === "GET" && (path === LIST || detail)) {
    // A fila usa só os campos de ordenação, situação, prazos e atribuição.
    const summary = !detail && new URL(req.url, "http://localhost").searchParams.get("view") === "summary";
    const columns = summary ? `f.analysis_id,f.startup_id,f.stage,f.analysts,f.stage_log,f.revision,f.updated_at,
      jsonb_strip_nulls(jsonb_build_object(
        'workflow',data->'workflow','reuniao',data->'reuniao','prazos',data->'prazos',
        'n1',CASE WHEN data ? 'n1' THEN jsonb_build_object('inputs',jsonb_build_object('indicios',
          jsonb_build_object('primaryVertical',data#>'{n1,inputs,indicios,primaryVertical}'))) END,
        'n2',CASE WHEN data ? 'n2' THEN jsonb_build_object('passo',data#>'{n2,passo}','rota',data#>'{n2,rota}') END,
        'n2b',CASE WHEN data ? 'n2b' THEN jsonb_build_object('necessaria',data#>'{n2b,necessaria}') END,
        'revisao',CASE WHEN data ? 'revisao' THEN jsonb_build_object('passo',data#>'{revisao,passo}','analistas',data#>'{revisao,analistas}') END,
        'validacao',CASE WHEN data ? 'validacao' THEN jsonb_build_object('passo',data#>'{validacao,passo}') END
      )) AS data` : 'f.*';
    reply(
      res,
      200,
      await transaction(actor, async (c) => {
        const rows = (await c.query(
          `SELECT ${columns} FROM adtis.analysis_flow f
           WHERE EXISTS(SELECT 1 FROM adtis.startup_stage_entry t WHERE t.startup_id=f.startup_id AND t.stage='TRIAGEM')
           ${detail ? "AND f.analysis_id=$1" : ""}
           ORDER BY f.updated_at DESC`, detail ? [detail[1]] : [],
        )).rows;
        const protoMap = await loadStartupProtocols(c, rows.map((r) => r.startup_id));
        const items = rows.map(r => ({ ...flowItem(r), protocols: protoMap.get(r.startup_id) || {}, ...(summary ? { summary: true } : {}) }));
        if (detail) {
          insist(items.length, 404, "NOT_FOUND", "Fluxo indisponível.");
          return items[0];
        }
        return {
          items,
          ...(summary && process.env.ADTIS_PRE_CADASTROS ? { preCadastros: await listarPreCadastros(c) } : {}),
          analysts: await analysts(c),
          actorId: actor.id,
        };
      }),
    );
    return true;
  }
  const m = path.match(ITEM);
  if (!m) return false;
  insist(req.method === "POST", 405, "METHOD_NOT_ALLOWED", "Método não permitido.");
  const body = await bodyOf(req);
  const result = await mutation(actor, `POST ${path}`, req.headers["idempotency-key"], body, requestId, async (c) => {
    insist(body && typeof body === "object" && Object.hasOwn(FLOW_ACTIONS, body.action), 422, "INVALID_ACTION", "Ação do fluxo desconhecida.");
    const { a, row } = await loadState(c, m[1]);
    insist(body.revision === (row ? Number(row.revision) : null), 409, "STALE_REVISION", "O fluxo desta startup mudou. Atualize a página para continuar.");
    const people = await analysts(c);
    const current = row
      ? { stage: row.stage, analysts: row.analysts, data: row.data, stageLog: row.stage_log }
      : { stage: etapaInicial(a.state, a.published), analysts: a.assigned_to && people.some((p) => p.id === a.assigned_to) ? [a.assigned_to] : [], data: {}, stageLog: {} };
    // Só os analistas atribuídos a esta startup e o Superadmin operam as etapas; escolher analistas já exige
    // role.grant (authorizeRoute), isto é, o Superadmin.
    if (body.action !== "analistas") {
      const superadmin = (await c.query("SELECT identity.can('superadmin.manage') AS ok")).rows[0]?.ok === true;
      if (body.action === "revisar-sancao") insist(superadmin,403,"FORBIDDEN","A revisão de sanções exige o Superadmin.");
      insist(superadmin || current.analysts.includes(actor.id), 403, "NOT_ASSIGNED_ANALYST",
        "Só os analistas atribuídos a esta startup e o Superadmin podem operar esta etapa.");
    }
    const evaluation = await latestEvaluation(c, a.id);
    const formulario = ["n1", "n2a"].includes(body.action) ? await contextoFormulario(c, a, evaluation) : undefined;
    const next = applyFlowAction(current, { analysis: a, evaluation, people, actorId: actor.id, formulario }, body);
    // Metodologia completa: toda passagem de etapa exige o termo interno assinado com o retrato atual da fase
    // (alterações depois da assinatura exigem reabertura com motivo). Só vale para fluxos dessa versão.
    if ((isMetodoCompleto(evaluation?.method) || current.data?.workflow === WORKFLOW_VERSION) && next.stage >= current.stage && current.stage <= 7) {
      const retrato = stageSnapshot(current.stage, { data: next.data, evaluation: evaluation ? { id: evaluation.id, method_version: evaluation.method_version, payload: evaluation.payload } : null });
      if (next.stage === current.stage) await assertStageEditable(c, a.id, current.stage, retrato);
      else await assertSignedStage(c, a.id, current.stage, retrato);
      // A liberação e o avanço compartilham a transação, inclusive em caso de falha de protocolo.
      if (body.action === "confirmar" && !evaluation.published) {
        if (!evaluation.approved_at) {
          await recordApproval(c,actor,evaluation,"Confirmação na Central de Análises após revisão independente e assinatura do termo.",requestId);
        }
        await c.query("SELECT workflow.publish_result($1,$2)", [evaluation.id, requestId]);
      }
    }
    // 5.6 · Fluxo criado agora: grava o prazo com que a análise entrou.
    if (body.action === "nao-publicar" && (isMetodoCompleto(evaluation?.method) || current.data.workflow === WORKFLOW_VERSION)) {
      // A recusa invalida o parecer anterior e a confirmação. A RLS exige direito de reabertura.
      const reason = ("Publicação recusada: " + next.data.confirmacao.motivo).slice(0, 2000);
      const reopened = await c.query(`UPDATE adtis.disec_phase_term SET revoked_at=now(),revoked_by=identity.actor(),revoke_reason=$2
        WHERE analysis_id=$1 AND stage IN (6,7) AND revoked_at IS NULL RETURNING id,stage`, [a.id,reason]);
      const active = await c.query("SELECT 1 FROM adtis.disec_phase_term WHERE analysis_id=$1 AND stage IN (6,7) AND revoked_at IS NULL", [a.id]);
      insist(!active.rowCount,403,"REOPEN_REQUIRED","Peça ao Superadmin para devolver a publicação à Validação e reabrir os termos.");
      for (const term of reopened.rows) await event(c, actor, "DISEC_TERM_REOPENED", a.id, requestId, null, { stage: term.stage, termId: term.id });
    }
    if (!row && !next.data.prazos) {
      const cfg = (await c.query("SELECT versao, dias FROM adtis.stage_sla_config WHERE id=1")).rows[0];
      if (cfg) next.data.prazos = { versao: Number(cfg.versao), dias: cfg.dias };
    }
    if (body.action === "analistas") await syncEvaluator(c, a, next.analysts, people, requestId);
    const saved = (
      await c.query(
        `INSERT INTO adtis.analysis_flow(analysis_id,startup_id,stage,analysts,data,stage_log,updated_by)
         VALUES($1,$2,$3,$4,$5,$6,identity.actor())
         ON CONFLICT(analysis_id) DO UPDATE SET stage=EXCLUDED.stage,analysts=EXCLUDED.analysts,data=EXCLUDED.data,
           stage_log=EXCLUDED.stage_log,revision=adtis.analysis_flow.revision+1,updated_by=identity.actor(),updated_at=now()
         RETURNING *`,
        [a.id, a.startup_id, next.stage, next.analysts, next.data, next.stageLog],
      )
    ).rows[0];
    const generatedProtocols = [];
    for (const spec of protocolSpecsForFlowTransition(body.action, current.stage, next, body, { evaluation, actorId: actor.id })) {
      generatedProtocols.push(await issuePhaseProtocol(c, {
        startupId: a.startup_id,
        analysisId: a.id,
        phase: spec.phase,
        origin: "AUTOMATIC",
        summary: spec.summary,
        metadata: spec.metadata,
        actor,
        requestId,
      }));
    }
    const protoMap = await loadStartupProtocols(c, [a.startup_id]);
    await event(c, actor, "ANALYSIS_FLOW_" + body.action.toUpperCase().replace("-", "_"), a.id, requestId,
      { stage: current.stage }, { stage: next.stage, analysts: next.analysts.length });
    return {
      status: 200,
      data: {
        ...flowItem(saved),
        protocols: protoMap.get(a.startup_id) || {},
        ...(generatedProtocols.length ? { generatedProtocols } : {}),
      },
    };
  });
  reply(res, result.status, result.data, result.replayed ? { "Idempotency-Replayed": "true" } : {});
  return true;
}
