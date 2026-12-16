/**
 * GUIA DE LEITURA — shared/formulario-2026-12-1.mjs
 * Função: BLOCO 4 da fase "Melhoria geral" — formulário 2026.12.1 alinhado ao DISEC. Regras puras e
 *   versionadas (sem IA):
 *   - PERGUNTAS_DISEC: o bloco DISEC (perguntas fechadas, textos do item 6.4). Nas de tipo "ancora", cada
 *     opção corresponde, na ordem, às notas 1 a 5 do critério; "Não sei" deixa o critério em branco.
 *   - validarRespostasDisec: respostas aceitas (gravadas em etapas[1].disec do diagnóstico).
 *   - sugestoesFormulario: resposta fechada → sugestão de nota do critério, autodeclarada (filledBy
 *     'startup' + suggested.rule). Teto de 3, exceto quando a nota da N1 já tem evidência conferida em fonte
 *     oficial (4.2). A vertical e o encaixe viram o enquadramento sugerido (o B1 sai da régua na N1).
 *   - alertasFormulario: alertas de coerência formulário × N1 (4.3), todos de nível "aviso".
 * LGPD: nenhuma pergunta pede dado de paciente, de cliente ou de pessoa física; valores só em faixas; o cargo
 *   de quem decide é uma função, nunca um nome.
 * As versões 2026.11.1 e 2026.11.2 continuam aceitas e pontuadas como antes (as 16 perguntas de Gestão são
 *   as mesmas nas três versões e só alimentam o plano de ação).
 */
export const FORM_VERSAO_DISEC = "2026.12.1";
export const REGRA_FORMULARIO_DISEC = "formulario-disec-2026.12.1";
export const FONTE_FORMULARIO_DISEC = "Formulário 2026.12.1 · bloco DISEC (autodeclarado)";
export const TETO_AUTODECLARADO = 3;
export const NAO_SEI = "ns";

const ancora = (rotulos) => [...rotulos.map((r, i) => [String(i + 1), r]), [NAO_SEI, "Não sei"]];
const opcoes = (lista) => lista.map((x) => (Array.isArray(x) ? x : [x.normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase().replace(/[^a-z0-9]+/g, "_").replace(/^_|_$/g, ""), x]));

/** Bloco DISEC do formulário 2026.12.1 (ordem de exibição). `criterio` é o código do critério DISEC. */
export const PERGUNTAS_DISEC = Object.freeze([
  // Solução e vertical (B1, A1)
  { id: "B1_vertical", bloco: "Sua solução", criterio: "B1", tipo: "escolha", texto: "Em que área da saúde sua solução atua?",
    opcoes: [["V1", "Insumos farmacêuticos ativos (princípios ativos de remédios)"], ["V2", "Reagentes e kits de diagnóstico"], ["V3", "Equipamentos, dispositivos e materiais médico-hospitalares"], ["V4", "Soluções digitais para a saúde"], ["V5", "Inovação social em saúde"], ["V6", "Ciência de fronteira em saúde"], ["ADJ", "Outra área ligada à saúde"], ["OUT", "Fora da saúde"]] },
  { id: "B1_encaixe", bloco: "Sua solução", criterio: "B1", tipo: "escolha", texto: "Como ela se encaixa nessa área?",
    opcoes: [["direct", "É a função principal (direto)"], ["complementary", "Apoia essa área (complementar)"], ["adjacent", "É ligada à saúde, mas não é cuidado nem diagnóstico (adjacente)"]] },
  { id: "A1", bloco: "Sua solução", criterio: "A1", tipo: "ancora", texto: "Em que estágio está a sua solução?",
    opcoes: ancora(["Ainda é uma ideia", "Temos um protótipo testado só pela equipe", "Já testamos com usuários de fora", "Está funcionando em piloto real com usuários da saúde", "Está em operação contínua"]) },
  // Saúde e SUS (B3)
  { id: "B3", bloco: "Saúde e SUS", criterio: "B3", tipo: "ancora", texto: "Como sua solução ajuda o SUS?",
    opcoes: ancora(["Não tem relação com o SUS", "Pode ajudar, mas ainda não sabemos como", "Ajuda de forma indireta", "Ajuda diretamente, ainda sem números", "Ajuda diretamente e já medimos o resultado"]) },
  { id: "B3_problema", bloco: "Saúde e SUS", criterio: "B3", tipo: "marcar", texto: "Qual problema do SUS ela resolve?", opcoes: opcoes(["Acesso", "Fila", "Custo", "Qualidade", "Vigilância", "Outro"]) },
  { id: "B3_nivel", bloco: "Saúde e SUS", criterio: "B3", tipo: "escolha", texto: "Em que nível de atenção ela atua?",
    opcoes: [["primaria", "Atenção primária"], ["especializada", "Atenção especializada"], ["hospitalar", "Hospitalar"], ["gestao", "Gestão ou vigilância"], ["nenhum", "Não se aplica"]] },
  // Quem usa e quem paga (B4)
  { id: "B4", bloco: "Quem usa e quem paga", criterio: "B4", tipo: "ancora", texto: "Vocês conhecem quem usa a solução?",
    opcoes: ancora(["Ainda não", "Temos uma ideia geral", "Conhecemos em parte", "Sabemos bem e já falamos com essas pessoas", "Atendemos esse público e sabemos exatamente o que ele precisa"]) },
  { id: "B4_usa", bloco: "Quem usa e quem paga", criterio: "B4", tipo: "marcar", texto: "Quem usa?", opcoes: opcoes(["Paciente", "Profissional de saúde", "Gestor", "Outro"]) },
  { id: "B4_paga", bloco: "Quem usa e quem paga", criterio: "B4", tipo: "marcar", texto: "Quem decide e paga?", opcoes: opcoes(["Gestor público", "Hospital ou clínica", "Plano de saúde", "Paciente", "Outro"]) },
  // Mercado (A2)
  { id: "A2", bloco: "Mercado", criterio: "A2", tipo: "ancora", texto: "Vocês já têm clientes ou pilotos?",
    opcoes: ancora(["Ainda não", "Temos conversas ou cartas de interesse", "Temos pilotos ou primeiros clientes", "Temos clientes que pagam", "Temos clientes que pagam todo mês ou contrato com instituição"]) },
  { id: "A2_receita", bloco: "Mercado", criterio: "A2", tipo: "faixa", texto: "Qual a faixa de receita anual?",
    opcoes: [["sem", "Ainda sem receita"], ["ate_81mil", "Até R$ 81 mil"], ["ate_360mil", "R$ 81 mil a R$ 360 mil"], ["ate_4_8mi", "R$ 360 mil a R$ 4,8 milhões"], ["acima_4_8mi", "Acima de R$ 4,8 milhões"], ["nao_informar", "Prefiro não informar"]] },
  // Regulatório e PI (A4)
  { id: "A4_anvisa", bloco: "Regulatório e PI", criterio: "A4", tipo: "escolha", texto: "Sua solução precisa de registro na ANVISA?", opcoes: [["sim", "Sim"], ["nao", "Não"], [NAO_SEI, "Não sei"]] },
  { id: "A4", bloco: "Regulatório e PI", criterio: "A4", tipo: "ancora", texto: "Em que situação está o registro?", pulaSe: { id: "A4_anvisa", valor: "nao" },
    opcoes: ancora(["Ainda não começamos", "Já sabemos o que é exigido", "Já demos entrada (ANVISA ou INPI)", "Parte dos produtos já está registrada ou patenteada", "O produto principal está registrado ou patenteado"]) },
  { id: "A4_pi", bloco: "Regulatório e PI", criterio: "A4", tipo: "marcar", texto: "Vocês têm patente, software registrado ou marca?", opcoes: opcoes(["Patente", "Software registrado", "Marca", "Nenhum"]) },
  // Capital (A5)
  { id: "A5", bloco: "Capital", criterio: "A5", tipo: "ancora", texto: "Que recursos a empresa já recebeu?",
    opcoes: ancora(["Só dos fundadores", "Recurso próprio ou prêmio pequeno", "Edital de fomento inicial (como o Centelha)", "Fomento maior ou investidor-anjo", "Rodada de investimento"]) },
  { id: "A5_faixa", bloco: "Capital", criterio: "A5", tipo: "faixa", texto: "Qual a faixa de valor recebido?",
    opcoes: [["ate_100mil", "Até R$ 100 mil"], ["ate_500mil", "R$ 100 mil a R$ 500 mil"], ["ate_2mi", "R$ 500 mil a R$ 2 milhões"], ["acima_2mi", "Acima de R$ 2 milhões"], ["nao_informar", "Prefiro não informar"]] },
  // Equipe (A3)
  { id: "A3", bloco: "Equipe", criterio: "A3", tipo: "ancora", texto: "Como é a equipe hoje?",
    opcoes: ancora(["Uma pessoa só", "Fundadores, mas falta alguém técnico ou de negócio", "Equipe parcial, e sabemos o que falta", "Funções principais cobertas, com pouca experiência em saúde", "Equipe completa, com experiência em saúde"]) },
  { id: "A3_equipe", bloco: "Equipe", criterio: "A3", tipo: "marcar", texto: "Quem existe na equipe?", opcoes: opcoes(["Técnica", "Saúde", "Regulatório", "Comercial", "Gestão"]) },
  // Território e vínculos (B5, B2)
  { id: "B5", bloco: "Território e vínculos", criterio: "B5", tipo: "ancora", texto: "Onde vocês estão?",
    opcoes: ancora(["Fora do Ceará, sem ligação com o estado", "Fora do Ceará, com contato pontual aqui", "Na Grande Fortaleza ou no interior", "Sede ou operação no território do Distrito", "Sede e operação no território, com parceria com instituição local"]) },
  { id: "B5_instituicoes", bloco: "Território e vínculos", criterio: "B2", tipo: "marcar", texto: "Com que instituições vocês já trabalham?", opcoes: opcoes(["Universidade", "Hospital", "Fiocruz Ceará", "Sesa", "Incubadora", "Outra"]) },
  // Interesse no Distrito (C1, C2, C3)
  { id: "C1", bloco: "Interesse no Distrito", criterio: "C1", tipo: "ancora", texto: "Vocês querem entrar no Distrito?",
    opcoes: ancora(["Não por enquanto", "Talvez, ainda sem pedido definido", "Sim, de forma geral", "Sim, sabemos o que queremos", "Sim, sabemos o que queremos e quando"]) },
  { id: "C1_busca", bloco: "Interesse no Distrito", criterio: "C1", tipo: "marcar", texto: "O que vocês buscam?", opcoes: opcoes(["Piloto", "Parceria", "Sede", "Mercado", "Investimento", "Outro"]) },
  { id: "C2", bloco: "Interesse no Distrito", criterio: "C2", tipo: "ancora", texto: "Quando vocês podem participar das próximas etapas?",
    opcoes: ancora(["Não temos disponibilidade", "Só de vez em quando", "Com limitações", "Com regularidade", "Já podemos fechar datas"]) },
  { id: "C2_inicio", bloco: "Interesse no Distrito", criterio: "C2", tipo: "faixa", texto: "Quando poderiam começar?",
    opcoes: [["ate_1m", "Em até 1 mês"], ["ate_3m", "De 1 a 3 meses"], ["ate_6m", "De 3 a 6 meses"], ["mais_6m", "Depois de 6 meses"], [NAO_SEI, "Ainda não sei"]] },
  { id: "C3", bloco: "Interesse no Distrito", criterio: "C3", tipo: "ancora", texto: "Quem decide pela empresa vai participar da reunião?",
    opcoes: ancora(["Ainda não sabemos quem decide", "Sabemos quem é, mas não deve participar", "Participa alguém que fala por essa pessoa", "Participa de parte da reunião", "Participa da reunião toda"]) },
  { id: "C3_cargo", bloco: "Interesse no Distrito", criterio: "C3", tipo: "escolha", texto: "Qual o cargo de quem decide?",
    opcoes: [["fundador", "Sócio(a) fundador(a)"], ["executivo", "Diretor(a) executivo(a)"], ["socio", "Outro(a) sócio(a)"], ["conselho", "Conselho ou investidor"], ["indefinido", "Ainda não definido"]] },
].map((q) => Object.freeze({ ...q, opcoes: Object.freeze(q.opcoes.map((o) => Object.freeze([...o]))) })));

const PORID = new Map(PERGUNTAS_DISEC.map((q) => [q.id, q]));
export const BLOCOS_DISEC = Object.freeze([...new Set(PERGUNTAS_DISEC.map((q) => q.bloco))]);

/** Respostas como mapa id → valores. */
const mapa = (respostas) => new Map((Array.isArray(respostas) ? respostas : []).map((r) => [r?.id, Array.isArray(r?.valores) ? r.valores : []]));
const um = (m, id) => m.get(id)?.[0];

/**
 * Valida e normaliza as respostas do bloco DISEC. Devolve `{ ok: true, respostas }` (na ordem do catálogo) ou
 * `{ ok: false, erro }`. As âncoras são obrigatórias ("Não sei" vale); as de marcar e as faixas, opcionais.
 */
export function validarRespostasDisec(respostas) {
  if (!Array.isArray(respostas) || respostas.length > PERGUNTAS_DISEC.length) return { ok: false, erro: "Lista de respostas do bloco DISEC inválida." };
  const vistos = new Map();
  for (const r of respostas) {
    const q = PORID.get(r?.id);
    if (!q || vistos.has(r.id) || !r || typeof r !== "object" || Object.keys(r).some((k) => !["id", "valores"].includes(k)) || !Array.isArray(r.valores))
      return { ok: false, erro: "Resposta do bloco DISEC desconhecida ou repetida." };
    const permitidos = q.opcoes.map(([c]) => c);
    const multipla = q.tipo === "marcar";
    if (r.valores.some((v) => !permitidos.includes(v)) || new Set(r.valores).size !== r.valores.length || (!multipla && r.valores.length !== 1))
      return { ok: false, erro: `Resposta incompatível com a pergunta ${q.id}.` };
    vistos.set(r.id, [...r.valores]);
  }
  for (const q of PERGUNTAS_DISEC) {
    const pula = q.pulaSe && um(vistos, q.pulaSe.id) === q.pulaSe.valor;
    if (pula && vistos.has(q.id)) return { ok: false, erro: `A pergunta ${q.id} é pulada quando ${q.pulaSe.id} é "${q.pulaSe.valor}".` };
    if (!pula && q.tipo === "ancora" && !vistos.has(q.id)) return { ok: false, erro: `Responda a pergunta ${q.id} (vale "Não sei").` };
  }
  return { ok: true, respostas: PERGUNTAS_DISEC.filter((q) => vistos.has(q.id)).map((q) => ({ id: q.id, valores: vistos.get(q.id) })) };
}

const rotulo = (q, v) => q.opcoes.find(([c]) => c === v)?.[1] ?? v;

/**
 * Sugestões de nota a partir do bloco DISEC.
 * @param {Array<{id:string,valores:string[]}>} respostas  etapas[1].disec do diagnóstico
 * @param {{ criteria: Array<{id:string,code:string}> }} method
 * @param {{ oficiais?: Iterable<string>, at?: string, fases?: string[] }} [opcoes]  oficiais: ids de critério
 *   cuja nota da N1 tem evidência conferida em fonte oficial (só esses passam do teto de 3); fases: limita aos
 *   critérios dessas fases do método.
 * @returns {{ notas: Array<{id:string,value:number,filledBy:'startup',justification:string,suggested:object}>, enquadramento: {primaryVertical:string,verticalFit:string}|null }}
 */
export function sugestoesFormulario(respostas, method, { oficiais = [], at = new Date().toISOString(), fases } = {}) {
  const m = mapa(respostas);
  const oficial = new Set(oficiais);
  const naFase = (id) => !fases || fases.some((f) => (method?.phases?.[f] || []).includes(id));
  const notas = [];
  for (const q of PERGUNTAS_DISEC) {
    if (q.tipo !== "ancora") continue;
    const v = um(m, q.id);
    if (!v || v === NAO_SEI) continue;
    const c = (method?.criteria || []).find((x) => x.code === q.criterio);
    if (!c || !naFase(c.id)) continue;
    // As perguntas antigas de patente/captação não medem as âncoras da política nova.
    if (method.decisionPolicy && ['regulatory','capital'].includes(c.id)) continue;
    const declarado = Number(v);
    const value = oficial.has(c.id) ? declarado : Math.min(declarado, TETO_AUTODECLARADO);
    const teto = value < declarado ? ` Limitada a ${TETO_AUTODECLARADO} até haver evidência conferida em fonte oficial.` : "";
    notas.push({
      id: c.id,
      value,
      filledBy: "startup",
      justification: `Sugerida pelo formulário ${FORM_VERSAO_DISEC} (autodeclarado): "${rotulo(q, v)}" (opção ${declarado}).${teto} Confira na triagem.`,
      suggested: { value, rule: `${REGRA_FORMULARIO_DISEC}:${q.criterio}`, version: FORM_VERSAO_DISEC, source: FONTE_FORMULARIO_DISEC, at },
    });
  }
  const vertical = um(m, "B1_vertical");
  const encaixe = um(m, "B1_encaixe");
  const enquadramento = vertical ? { primaryVertical: vertical, verticalFit: vertical === "OUT" || vertical === "ADJ" ? "adjacent" : encaixe ?? "" } : null;
  return { notas, enquadramento };
}

/* ------------------------------------------------------------------ 4.3 · alertas formulário × N1 */

/** Divisões CNAE (2 dígitos) compatíveis com cada vertical. Versão 2026.12.1. */
export const CNAE_POR_VERTICAL = Object.freeze({
  V1: ["20", "21", "72"],
  V2: ["20", "21", "26", "32", "72", "86"],
  V3: ["22", "26", "27", "28", "32", "33", "72"],
  V4: ["26", "58", "62", "63", "72", "86"],
  V5: ["72", "85", "86", "87", "88", "94"],
  V6: ["20", "21", "26", "62", "72"],
});
/** Divisões genéricas (comércio, consultoria, serviços de escritório): nunca disparam o alerta sozinhas. */
export const CNAE_NEUTRAS = Object.freeze(["46", "47", "70", "71", "73", "74", "82"]);

/** Vertical marcada é incompatível com o CNAE principal? null quando não dá para dizer. */
export function verticalIncompativelComCnae(vertical, cnae) {
  const div = String(cnae ?? "").replace(/\D/g, "").padStart(7, "0").slice(0, 2);
  if (!CNAE_POR_VERTICAL[vertical] || !/^\d{2}$/.test(div) || div === "00" || CNAE_NEUTRAS.includes(div)) return null;
  return !CNAE_POR_VERTICAL[vertical].includes(div);
}

/**
 * Alertas formulário × N1 (todos "aviso"). Mesma forma de shared/disec-coherence.mjs.
 * ctx: { formulario: respostas do bloco DISEC, cnae: CNAE principal, anvisaRegistro: true|false|undefined
 *   (false = a ANVISA foi consultada para o CNPJ e não há registro), temJustificativaB1: boolean }.
 */
export function alertasFormulario(payload, method, ctx = {}) {
  const out = [];
  const m = mapa(ctx.formulario);
  if (!m.size) return out;
  const codigo = (id) => method?.criteria?.find((c) => c.id === id)?.code ?? id;
  const nota = (id) => (payload?.scores || []).find((s) => s?.id === id)?.value ?? null;
  const add = (code, id, message) => out.push({ code, criterion: codigo(id), level: "aviso", message });

  const a2 = um(m, "A2");
  if (um(m, "A1") === "5" && (!a2 || a2 === "1" || a2 === NAO_SEI) && !(nota("traction") >= 2))
    add("COH-A1A2", "traction", "Formulário diz que a solução está em operação contínua, mas nenhum cliente foi informado nem encontrado na N1 (A2).");

  if (["4", "5"].includes(um(m, "A4")) && ctx.anvisaRegistro === false)
    add("COH-A4-FONTE", "regulatory", "Formulário diz que há produto registrado, mas a ANVISA não tem registro para o CNPJ.");

  const vertical = payload?.primaryVertical || um(m, "B1_vertical");
  if (verticalIncompativelComCnae(vertical, ctx.cnae) === true && !ctx.temJustificativaB1)
    add("COH-B1-CNAE", "vertical", `Vertical ${vertical} incompatível com o CNAE principal (${ctx.cnae}) e sem justificativa.`);

  const inicio = um(m, "C2_inicio");
  const cargo = um(m, "C3_cargo");
  if (["ate_1m", "ate_3m"].includes(inicio) && (!cargo || cargo === "indefinido") && um(m, "C3") !== "5" && um(m, "C3") !== "4")
    add("COH-C1C3", "decision", "Quer começar em até 3 meses e não informou quem decide pela empresa.");

  return out;
}
