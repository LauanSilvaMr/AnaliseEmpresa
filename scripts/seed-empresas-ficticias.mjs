/**
 * GUIA DE LEITURA — scripts/seed-empresas-ficticias.mjs
 * Função: Cadastra 10 empresas fictícias pela API real, pela mesma rota do formulário "Cadastrar startup"
 *   (POST /api/startups): 5 com origem "Sistema interno" e 5 com origem "Sistema formulário"
 *   (intakeOrigin "Sistema Filho", no mesmo formato que a conversão do Diagnóstico Empresarial grava).
 *   Depois leva cada uma a uma etapa diferente pelos endpoints da Central de Análise e do Dash Geral:
 *   cadastrada, em triagem (protocolo), em auditoria, DISEC em andamento (rascunho), avaliada (DISEC concluída), confirmada, publicada
 *   e acompanhamento (protocolo, com plano, metas, tarefas, reunião e documento fictícios).
 * Efeitos: Cria startups, análises, avaliações DISEC fictícias, aprovações, publicações e protocolos.
 *   CNPJs fictícios com dígitos válidos; e-mails no domínio reservado .example. Não envia e-mails.
 * Uso (só ambiente isolado de teste): NODE_ENV=test ADTIS_URL=<servidor descartável> ADTIS_LOGIN=<login>
 *   node scripts/seed-empresas-ficticias.mjs. Sem NODE_ENV=test, sem ADTIS_URL explícito ou apontando para o
 *   servidor operacional local (localhost:3000), o script recusa a execução e não grava nada.
 *   A suíte tests/v2-dash-geral.mjs importa as funções exportadas no banco descartável.
 *   Pede a senha (e o MFA, se exigido). A aprovação e a publicação exigem OUTRA pessoa (o sistema proíbe
 *   aprovar a própria avaliação): o script pede um segundo login; sem ele, as empresas param em "Avaliada".
 *   Variáveis opcionais: ADTIS_PASSWORD, ADTIS_MFA, ADTIS_APROVADOR_LOGIN, ADTIS_APROVADOR_PASSWORD,
 *   ADTIS_APROVADOR_MFA, ou ADTIS_APROVADOR_SESSAO_ARQUIVO (arquivo com uma sessão aprovadora já emitida).
 *   Reexecutar é seguro: empresa já cadastrada é retomada do ponto em que parou, sem repetir passos.
 * Manutenção: Fixtures de desenvolvimento e homologação. Não executar em banco de produção.
 */
import { createInterface } from "node:readline";
import { randomUUID } from "node:crypto";
import { readFile } from "node:fs/promises";

/** CNPJ com dígitos verificadores calculados a partir de uma raiz de 12 dígitos. */
export function cnpj(raiz12) {
  const dv = (base) => {
    const pesos = base.length === 12 ? [5, 4, 3, 2, 9, 8, 7, 6, 5, 4, 3, 2] : [6, 5, 4, 3, 2, 9, 8, 7, 6, 5, 4, 3, 2];
    const r = [...base].reduce((s, c, i) => s + Number(c) * pesos[i], 0) % 11;
    return String(r < 2 ? 0 : 11 - r);
  };
  const d1 = dv(raiz12);
  return raiz12 + d1 + dv(raiz12 + d1);
}

const FILHO = "Sistema Filho";
const empresa = (o) => ({
  name: o.nome,
  sector: o.setor,
  city: o.cidade,
  documentType: "CNPJ",
  document: cnpj(o.raiz),
  profile: {
    legalName: o.razao,
    contactName: o.contato,
    email: o.email,
    phone: o.telefone,
    website: o.site || "",
    summary: o.resumo,
    summaryMode: "DESCRIBED",
    stage: o.estagio,
    state: o.uf,
    postalCode: o.cep,
    address: o.endereco,
    foundationYear: o.fundacao,
    contactRole: o.cargo,
    preferredChannel: o.canal,
    ...(o.formulario
      ? { intakeOrigin: FILHO, intakeNotes: "Encaminhada pelo Diagnóstico Empresarial: " + o.motivo }
      : {}),
  },
});

/** Dados fictícios. Nomes, CNPJs, pessoas, telefones e endereços não correspondem a registros reais. */
export const EMPRESAS_FICTICIAS = [
  // Sistema interno (Cadastrar startup)
  { nome: "Verdana Agrotech", razao: "Verdana Agrotech Ltda (fictícia)", setor: "Agricultura e agronegócio", cidade: "Limoeiro do Norte", uf: "CE", cep: "62930-000", endereco: "Rua Fictícia das Palmeiras, 120", raiz: "901234560001", contato: "Helena Prado", cargo: "Sócia-fundadora", email: "helena@verdana-agrotech.example", telefone: "88991230001", site: "https://verdana-agrotech.example", estagio: "Validação", fundacao: "2021", canal: "WhatsApp", resumo: "Sensores de umidade de solo de baixo custo com recomendação de irrigação por aplicativo para pequenos produtores do semiárido." },
  { nome: "Pulsar Saúde Digital", razao: "Pulsar Saúde Digital Ltda (fictícia)", setor: "Saúde digital", cidade: "Fortaleza", uf: "CE", cep: "60160-230", endereco: "Av. Fictícia Central, 1450, sala 803", raiz: "902345670001", contato: "Rodrigo Teles", cargo: "CEO", email: "rodrigo@pulsar-saude.example", telefone: "85992340002", site: "https://pulsar-saude.example", estagio: "Operação", fundacao: "2019", canal: "E-mail", resumo: "Plataforma de telemonitoramento de pacientes crônicos com alertas para equipes de atenção primária e integração ao prontuário." },
  { nome: "Mareia Logística", razao: "Mareia Logística e Tecnologia Ltda (fictícia)", setor: "Logística e cadeia de suprimentos", cidade: "Caucaia", uf: "CE", cep: "61600-000", endereco: "Rodovia Fictícia, km 12, galpão 4", raiz: "903456780001", contato: "Patrícia Nunes", cargo: "Diretora de operações", email: "patricia@mareia-log.example", telefone: "85993450003", estagio: "Tração", fundacao: "2018", canal: "Telefone", resumo: "Roteirização de entregas de última milha com consolidação de cargas entre pequenos varejistas da região metropolitana." },
  { nome: "Lumen Energia Solar", razao: "Lumen Energia Solar Ltda (fictícia)", setor: "Energias renováveis", cidade: "Sobral", uf: "CE", cep: "62010-000", endereco: "Rua Fictícia do Sol, 88", raiz: "904567890001", contato: "Caio Bezerra", cargo: "Fundador", email: "caio@lumen-solar.example", telefone: "88994560004", estagio: "Ideação", fundacao: "2024", canal: "WhatsApp", resumo: "Modelo de assinatura de energia solar compartilhada para condomínios residenciais de baixa renda com monitoramento remoto." },
  { nome: "Trama Educação", razao: "Trama Educação e Conteúdo Ltda (fictícia)", setor: "Educação e capacitação", cidade: "Juazeiro do Norte", uf: "CE", cep: "63010-000", endereco: "Rua Fictícia da Escola, 300", raiz: "905678900001", contato: "Juliana Matos", cargo: "Cofundadora", email: "juliana@trama-edu.example", telefone: "88995670005", site: "https://trama-edu.example", estagio: "Validação", fundacao: "2022", canal: "E-mail", resumo: "Trilhas de reforço de matemática adaptativas para o ensino fundamental, com painel de acompanhamento para professores." },
  // Sistema formulário (Diagnóstico Empresarial)
  { formulario: true, motivo: "diagnóstico concluído com prioridade alta.", nome: "Cardume Aquicultura", razao: "Cardume Aquicultura Ltda (fictícia)", setor: "Pesca e aquicultura", cidade: "Aracati", uf: "CE", cep: "62800-000", endereco: "Estrada Fictícia do Porto, 45", raiz: "906789010001", contato: "Marcos Lima", cargo: "Sócio", email: "marcos@cardume-aqua.example", telefone: "88996780006", estagio: "Operação", fundacao: "2020", canal: "WhatsApp", resumo: "Monitoramento de qualidade da água em viveiros de camarão com sondas IoT e alertas de oxigênio dissolvido." },
  { formulario: true, motivo: "empresa solicitou contato após o diagnóstico.", nome: "Recicla Já", razao: "Recicla Já Soluções Ambientais Ltda (fictícia)", setor: "Economia circular e reciclagem", cidade: "Maracanaú", uf: "CE", cep: "61900-000", endereco: "Rua Fictícia Verde, 210", raiz: "907890120001", contato: "Ana Beatriz Costa", cargo: "CEO", email: "ana@reciclaja.example", telefone: "85997890007", site: "https://reciclaja.example", estagio: "Tração", fundacao: "2017", canal: "Telefone", resumo: "Marketplace que conecta catadores cooperados a indústrias compradoras de recicláveis, com rastreio de volumes e pagamentos." },
  { formulario: true, motivo: "aderência às verticais de inovação.", nome: "Nexo Fintech", razao: "Nexo Pagamentos Ltda (fictícia)", setor: "Finanças e pagamentos", cidade: "Fortaleza", uf: "CE", cep: "60115-170", endereco: "Rua Fictícia dos Bancos, 77, sala 12", raiz: "908901230001", contato: "Felipe Andrade", cargo: "CTO", email: "felipe@nexo-fintech.example", telefone: "85998900008", estagio: "Validação", fundacao: "2023", canal: "E-mail", resumo: "Conta digital com crédito orientado para microempreendedores, usando histórico de vendas por Pix como base de análise." },
  { formulario: true, motivo: "diagnóstico completo e documentação disponível.", nome: "Mandacaru Bio", razao: "Mandacaru Biotecnologia Ltda (fictícia)", setor: "Biotecnologia", cidade: "Crato", uf: "CE", cep: "63100-000", endereco: "Av. Fictícia da Chapada, 500", raiz: "909012340001", contato: "Larissa Freire", cargo: "Pesquisadora responsável", email: "larissa@mandacaru-bio.example", telefone: "88999010009", estagio: "Ideação", fundacao: "2024", canal: "E-mail", resumo: "Bioinsumos a partir de microrganismos da Caatinga para controle biológico de pragas em culturas de sequeiro." },
  { formulario: true, motivo: "lead com alto potencial de impacto regional.", nome: "Rota Turismo Inteligente", razao: "Rota Turismo Inteligente Ltda (fictícia)", setor: "Turismo e viagens", cidade: "Jijoca de Jericoacoara", uf: "CE", cep: "62598-000", endereco: "Rua Fictícia das Dunas, 9", raiz: "910123450001", contato: "Thiago Sampaio", cargo: "Fundador", email: "thiago@rota-turismo.example", telefone: "88990120010", site: "https://rota-turismo.example", estagio: "Operação", fundacao: "2021", canal: "WhatsApp", resumo: "Roteiros personalizados e venda integrada de passeios de operadores locais, com controle de capacidade por dia." },
].map(empresa);

/**
 * Etapa-alvo de cada empresa (mesma ordem de EMPRESAS_FICTICIAS), com a nota de cada critério DISEC (0 a 5)
 * para as que passam pela avaliação. Etapas que exigem a revisão por outra pessoa (CONFIRMADA, PUBLICADA,
 * ACOMPANHAMENTO) só são alcançadas com a conta aprovadora; sem ela, param em AVALIADA.
 */
export const ETAPAS_FICTICIAS = [
  { etapa: "ACOMPANHAMENTO", notas: [5, 4, 4, 5, 4] }, // Verdana Agrotech
  { etapa: "PUBLICADA", notas: [4, 4, 3, 4, 4] },      // Pulsar Saúde Digital
  { etapa: "EM_AVALIACAO" },                          // Mareia Logística — auditoria, DISEC ainda não aberta
  { etapa: "CADASTRADA" },                            // Lumen Energia Solar
  { etapa: "DISEC_ANDAMENTO", notas: [3, 4, 3, 4, 3] }, // Trama Educação — DISEC com metade dos critérios
  { etapa: "CONFIRMADA", notas: [3, 4, 3, 3, 4] },     // Cardume Aquicultura
  { etapa: "PUBLICADA", notas: [3, 3, 2, 3, 3] },      // Recicla Já
  { etapa: "DISEC_ANDAMENTO", notas: [3, 2, 3, 2, 3] }, // Nexo Fintech — DISEC com metade dos critérios
  { etapa: "EM_TRIAGEM" },                            // Mandacaru Bio
  { etapa: "EM_AVALIACAO" },                          // Rota Turismo Inteligente — auditoria, DISEC ainda não aberta
];
const ORDEM = ["CADASTRADA", "EM_TRIAGEM", "EM_AVALIACAO", "DISEC_ANDAMENTO", "AVALIADA", "CONFIRMADA", "PUBLICADA", "ACOMPANHAMENTO"];
export const ROTULO_ETAPA = { CADASTRADA: "Cadastrada", EM_TRIAGEM: "Em triagem", EM_AVALIACAO: "Em auditoria (DISEC não aberta)", DISEC_ANDAMENTO: "DISEC em andamento", AVALIADA: "Avaliada", CONFIRMADA: "Confirmada", PUBLICADA: "Publicada", ACOMPANHAMENTO: "Acompanhamento" };

/** Filtros de entrada DISEC Meta 4 (saúde, CNPJ, decisor, integridade) conferidos para as empresas fictícias. */
export const FILTROS_PASSA = Object.freeze({
  health: { status: "pass", reason: "" }, cnpj: { status: "pass", reason: "" },
  decisionMaker: { status: "pass", reason: "" }, integrity: { status: "pass", reason: "" },
});

export function exigir(r, ok, etapa) {
  if (!ok.includes(r.status)) throw Error(`${etapa}: HTTP ${r.status} ${r.json?.detail || r.json?.code || JSON.stringify(r.json)}`);
  return r;
}

/**
 * Leva uma empresa até a etapa-alvo pelos mesmos endpoints da Central de Análise e do Dash Geral.
 * Retomável: confere o que já foi feito (protocolos, estado da análise, avaliação DISEC) e segue dali.
 * `api(path, body?)` e `aprovador(path, body?)` devolvem { status, json }; `aprovador` pode ser null.
 * Devolve a etapa realmente alcançada.
 */
export async function avancarEmpresa(api, aprovador, criada, empresa, alvo) {
  const chega = (etapa) => ORDEM.indexOf(alvo.etapa) >= ORDEM.indexOf(etapa);
  const nome = empresa.name;
  const protocolos = async () => (exigir(await api(`/startups/${criada.id}/stage-entries`), [200], `${nome}: protocolos`).json.items || []).map((p) => p.stage);
  if (!chega("EM_TRIAGEM")) return "CADASTRADA";
  if (!(await protocolos()).includes("TRIAGEM"))
    exigir(await api(`/startups/${criada.id}/stage-entries`, { stage: "TRIAGEM", reason: "Cadastro conferido pela equipe; empresa encaminhada para a triagem.", filters: FILTROS_PASSA }), [201, 200], `${nome}: protocolo de triagem`);
  if (!chega("EM_AVALIACAO")) return "EM_TRIAGEM";
  const analise = exigir(await api(`/analyses/${criada.analysisId}`), [200], `${nome}: análise`).json;
  if (analise.state === "EM_TRIAGEM")
    exigir(await api(`/analyses/${criada.analysisId}/transition`, {
      revision: analise.revision, state: "EM_AUDITORIA", justification: "Triagem concluída: CNPJ ativo, contatos e documentação conferidos.",
      triage: { companyStatus: "ATIVA", legalName: empresa.profile.legalName, cnae: "Atividade fictícia para homologação" },
    }), [200], `${nome}: triagem`);
  else if (analise.state !== "EM_AUDITORIA") throw Error(`${nome}: análise em ${analise.state}; o script só avança empresas em triagem ou auditoria.`);
  if (!chega("DISEC_ANDAMENTO")) return "EM_AVALIACAO";
  const caminho = `/disec/analyses/${criada.analysisId}`;
  let av = exigir(await api(caminho), [200], `${nome}: avaliações DISEC`).json.items?.[0];
  if (!av) {
    const metodo = exigir(await api("/disec/methods"), [200], `${nome}: metodologia`).json.items[0];
    if (!metodo) throw Error("Nenhuma metodologia DISEC ativa: cadastre a metodologia antes de avaliar.");
    av = exigir(await api(caminho, { action: "create", methodVersion: metodo.version }), [200], `${nome}: abrir avaliação DISEC`).json.items[0];
  }
  const payload = {
    ...av.payload,
    scores: av.payload.scores.map((s, i) => ({ ...s, value: alvo.notas[i % alvo.notas.length], filledBy: "analyst", justification: "Critério avaliado com as evidências fictícias da entrevista.", evidence: "Documentação fictícia conferida pelo avaliador." })),
    primaryVertical: "V4", verticalFit: "direct", secondaryVerticals: [], verticalReason: "Vertical definida a partir da entrevista fictícia.",
    interviewDate: new Date().toISOString().slice(0, 10), participants: "Equipe de avaliação e " + empresa.profile.contactName,
  };
  if (!chega("AVALIADA")) {
    if (av.completed_at) return "AVALIADA";
    // Rascunho: só a primeira metade dos critérios preenchida; a avaliação segue aberta para o avaliador.
    const metade = Math.ceil(payload.scores.length / 2);
    const rascunho = { ...payload, scores: payload.scores.map((sc, i) => (i < metade ? sc : av.payload.scores[i])) };
    exigir(await api(caminho, { action: "save", id: av.id, revision: av.revision, payload: rascunho }), [200], `${nome}: salvar rascunho DISEC`);
    return "DISEC_ANDAMENTO";
  }
  if (!av.completed_at)
    av = exigir(await api(caminho, { action: "complete", id: av.id, revision: av.revision, payload }), [200], `${nome}: concluir avaliação DISEC`).json.items[0];
  if (!chega("CONFIRMADA") || !aprovador) return "AVALIADA";
  if (!av.approved_at)
    exigir(await aprovador(`/disec/evaluations/${av.id}/approve`, { revision: av.revision, justification: "Revisão independente da avaliação fictícia." }), [201], `${nome}: aprovar avaliação`);
  if (!chega("PUBLICADA")) return "CONFIRMADA";
  if (!av.published_at) exigir(await aprovador(`/disec/evaluations/${av.id}/publish`, {}), [201], `${nome}: publicar resultado`);
  if (!chega("ACOMPANHAMENTO")) return "PUBLICADA";
  if (!(await protocolos()).includes("ACOMPANHAMENTO"))
    exigir(await api(`/startups/${criada.id}/stage-entries`, { stage: "ACOMPANHAMENTO", reason: "Resultado publicado; empresa segue para o acompanhamento." }), [201, 200], `${nome}: protocolo de acompanhamento`);
  await prepararAcompanhamento(api, criada, empresa);
  return "ACOMPANHAMENTO";
}

/**
 * Plano de acompanhamento fictício para uma empresa em ACOMPANHAMENTO: plano, duas metas (uma com progresso),
 * três tarefas (uma vencida), uma reunião agendada e um documento solicitado. Idempotente: se a empresa já tem
 * plano, não cria outro.
 */
export async function prepararAcompanhamento(api, criada, empresa) {
  const nome = empresa.name;
  const existentes = exigir(await api(`/workflow/startups/${criada.id}/plans`), [200], `${nome}: planos`).json.items || [];
  if (existentes.length) return false;
  const eu = exigir(await api("/session"), [200], "Sessão").json.actor.id;
  const dia = (n) => new Date(Date.now() + n * 86400000).toISOString();
  const plano = exigir(await api(`/workflow/startups/${criada.id}/plans`, { title: "Plano de desenvolvimento 2027", route: "Converter", reason: "Plano fictício criado na entrada do acompanhamento." }), [201], `${nome}: plano`).json;
  const meta1 = exigir(await api(`/development/plans/${plano.id}/goals`, { title: "Ampliar clientes ativos", indicator: "Clientes ativos", unit: "clientes", baseline: 0, target: 40 }), [201], `${nome}: meta`).json;
  exigir(await api(`/development/goals/${meta1.id}/update`, { value: 18, state: "ACTIVE", revision: 1, reason: "Atualização fictícia do indicador pelo analista." }), [200], `${nome}: progresso da meta`);
  exigir(await api(`/development/plans/${plano.id}/goals`, { title: "Validar piloto com parceiro", indicator: "Pilotos concluídos", unit: "piloto", baseline: 0, target: 1 }), [201], `${nome}: meta`);
  exigir(await api(`/workflow/plans/${plano.id}/tasks`, { title: "Enviar relatório de impacto do trimestre", assignedTo: eu, visibility: "ENTERPRISE", dueAt: dia(-3) }), [201], `${nome}: tarefa`);
  const t2 = exigir(await api(`/workflow/plans/${plano.id}/tasks`, { title: "Revisar modelo de precificação", assignedTo: eu, visibility: "ENTERPRISE", dueAt: dia(12) }), [201], `${nome}: tarefa`).json;
  exigir(await api(`/workflow/tasks/${t2.id}/transition`, { state: "DOING", revision: 1, reason: "Tarefa iniciada pela equipe fictícia." }), [200], `${nome}: tarefa em andamento`);
  exigir(await api(`/workflow/plans/${plano.id}/tasks`, { title: "Atualizar cadastro de contatos", assignedTo: eu, visibility: "ENTERPRISE", dueAt: dia(25) }), [201], `${nome}: tarefa`);
  const inicio = new Date(Date.now() + 6 * 86400000); inicio.setUTCHours(17, 0, 0, 0);
  exigir(await api(`/development/plans/${plano.id}/meetings`, { title: "Reunião de acompanhamento mensal", startsAt: inicio.toISOString(), endsAt: new Date(inicio.getTime() + 3600000).toISOString(), objectives: "Revisar metas e próximas entregas do plano.", participants: "Analista responsável e " + empresa.profile.contactName }), [201], `${nome}: reunião`);
  exigir(await api(`/workflow/startups/${criada.id}/documents`, { title: "Certidão negativa de débitos", reason: "Documento fictício solicitado para o acompanhamento.", dueAt: dia(10) }), [201], `${nome}: documento`);
  return true;
}

async function perguntar(texto, oculto = false) {
  const rl = createInterface({ input: process.stdin, output: process.stdout, terminal: true });
  if (oculto) rl._writeToOutput = (s) => { if (s.includes(texto)) process.stdout.write(s); };
  const resposta = await new Promise((r) => rl.question(texto, r));
  rl.close();
  if (oculto) process.stdout.write("\n");
  return resposta;
}

/** Sessão HTTP com login, MFA opcional e reautenticação; ou, com `pronta`, uma sessão já emitida (cookie). */
async function sessao(base, rotulo, login, senha, mfa, pronta = "") {
  let cookie = pronta ? "adtis_session=" + pronta : "";
  const chamar = async (path, body) => {
    const r = await fetch(base + "/api" + path, {
      method: body === undefined ? "GET" : "POST",
      headers: { origin: base, cookie, ...(body !== undefined ? { "Content-Type": "application/json", "Idempotency-Key": randomUUID() } : {}) },
      ...(body !== undefined ? { body: JSON.stringify(body) } : {}),
    });
    const set = r.headers.get("set-cookie");
    if (set && /adtis_session=([^;]+)/.test(set)) cookie = "adtis_session=" + set.match(/adtis_session=([^;]+)/)[1];
    return { status: r.status, json: await r.json().catch(() => ({})) };
  };
  if (pronta) {
    exigir(await chamar("/session"), [200], `Sessão (${rotulo})`);
    return chamar;
  }
  const r = exigir(await chamar("/auth/login", { username: login, password: senha }), [200], `Login (${rotulo})`);
  if (r.json.mfaRequired) exigir(await chamar("/auth/mfa/verify", { code: mfa || (await perguntar(`Código MFA (${rotulo}): `)) }), [200], `MFA (${rotulo})`);
  exigir(await chamar("/auth/reauthenticate", { password: senha }), [200], `Reautenticação (${rotulo})`);
  return chamar;
}

// Trava: dados fictícios nunca no banco operacional. Só roda com NODE_ENV=test e um ADTIS_URL explícito
// que não seja o servidor operacional local.
const OPERACIONAIS = new Set(["http://localhost:3000", "http://127.0.0.1:3000"]);
export function destinoPermitido(env = process.env) {
  if (env.NODE_ENV !== "test") return "defina NODE_ENV=test: este script só roda em ambiente isolado de teste.";
  const url = String(env.ADTIS_URL || "").replace(/\/$/, "");
  if (!url) return "defina ADTIS_URL com o endereço do servidor descartável.";
  let origem; try { origem = new URL(url).origin; } catch { return "ADTIS_URL inválido."; }
  if (OPERACIONAIS.has(origem)) return `${origem} é o servidor operacional local; use um servidor de teste descartável.`;
  return null;
}

async function principal() {
  const recusa = destinoPermitido();
  if (recusa) throw Error("Execução recusada: " + recusa + " Nada foi gravado.");
  const base = process.env.ADTIS_URL.replace(/\/$/, "");
  const login = process.env.ADTIS_LOGIN || (await perguntar("Login (cadastro e avaliação): "));
  const api = await sessao(base, login, login, process.env.ADTIS_PASSWORD || (await perguntar(`Senha de ${login}: `, true)), process.env.ADTIS_MFA);
  // Sessão aprovadora já emitida (arquivo com o valor do cookie adtis_session), sem login por senha.
  const arquivoSessao = process.env.ADTIS_APROVADOR_SESSAO_ARQUIVO;
  const sessaoPronta = arquivoSessao ? (await readFile(arquivoSessao, "utf8")).trim() : "";
  const loginAprovador = sessaoPronta ? "aprovadora" : process.env.ADTIS_APROVADOR_LOGIN ?? (await perguntar("Login de outra pessoa para aprovar e publicar (Enter para pular): ")).trim();
  const aprovador = sessaoPronta
    ? await sessao(base, "aprovadora", "", "", "", sessaoPronta)
    : loginAprovador
    ? await sessao(base, loginAprovador, loginAprovador, process.env.ADTIS_APROVADOR_PASSWORD || (await perguntar(`Senha de ${loginAprovador}: `, true)), process.env.ADTIS_APROVADOR_MFA)
    : null;
  if (!aprovador) console.log("Sem conta aprovadora: as empresas que iriam além param em \"Avaliada\".");
  let criadas = 0, retomadas = 0, puladas = 0;
  for (const [i, e] of EMPRESAS_FICTICIAS.entries()) {
    const r = await api("/startups", e);
    let criada = r.json;
    if (r.status === 409 && r.json?.code === "DOCUMENT_ALREADY_REGISTERED") {
      // Já cadastrada (por exemplo, numa execução anterior): retoma do ponto em que parou.
      const lista = exigir(await api("/startups"), [200], "Listar empresas").json.items;
      const linha = lista.find((x) => String(x.document || "").replace(/\D/g, "") === e.document);
      if (!linha?.analysisId) { puladas++; console.log(`= ${e.name} (CNPJ já usado por outro cadastro; não alterada)`); continue; }
      criada = { id: linha.id, analysisId: linha.analysisId };
      retomadas++;
    } else {
      exigir(r, [201], e.name);
      criadas++;
    }
    const etapa = await avancarEmpresa(api, aprovador, criada, e, ETAPAS_FICTICIAS[i]);
    console.log(`+ ${e.name} — ${e.profile.intakeOrigin === FILHO ? "Sistema formulário" : "Sistema interno"} — ${ROTULO_ETAPA[etapa]}`);
  }
  console.log(`Concluído: ${criadas} criada(s), ${retomadas} retomada(s), ${puladas} pulada(s).`);
}

if (import.meta.url === `file://${process.argv[1]}`) {
  principal().catch((e) => { console.error(e.message); process.exitCode = 1; });
}
