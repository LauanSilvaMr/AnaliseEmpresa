/**
 * GUIA DE LEITURA — shared/n1-questionario.mjs
 * N1 · pesquisa de mesa (sem reunião). Questionário próprio, rápido e concreto, decidido em 13/12/2026:
 *   - Maturidade: escala TRL da NASA adaptada a empresas + sinais públicos de maturidade;
 *   - Alinhamento: nossa metodologia, só com o que é público (sem verticais e sem SUS: isso é da N2);
 *   - Prontidão: observação do contato, de 1 a 3 (facilidade, rapidez, disposição, documentos).
 * O DISEC (B1 a C3) fica inteiro na N2, com a reunião. A maturidade geral junta as duas medidas:
 * N1 40% + N2 (DISEC) 60%.
 * Regras escritas e versionadas (sem IA). LGPD: só informação pública da EMPRESA; as caixas escritas recusam
 * e-mail, telefone e CPF; a N1 não pesquisa nem registra receita, faturamento ou valores.
 */
export const N1_VERSAO = "N1-2026.12.3";
export const PESOS_N1 = Object.freeze({ maturidade: 40, alinhamento: 40, prontidao: 20 });
export const PESO_N1_NA_GERAL = 0.4;
export const PESO_N2_NA_GERAL = 0.6;
export const NAO_ENCONTREI = "nao_encontrei";

const SN = Object.freeze([["sim", "Sim"], ["nao", "Não"], [NAO_ENCONTREI, "Não encontrei"]]);
const q = (o) => Object.freeze({ ...o, opcoes: o.opcoes ? Object.freeze(o.opcoes.map((x) => Object.freeze([...x]))) : undefined });

/**
 * Perguntas da N1. `info` é texto de apoio (onde olhar, como decidir), separado da pergunta.
 * Tipos: sn (Sim/Não/Não encontrei) · escolha (uma opção) · marcar (várias) · nivel3 (1 a 3) · texto (caixa escrita).
 */
export const PERGUNTAS_N1 = Object.freeze([
  // ---------------- Maturidade (TRL NASA adaptada + sinais públicos)
  q({ id: "M1", pilar: "maturidade", tipo: "escolha", texto: "Em que nível de maturidade tecnológica a solução está?",
    info: "Use a escala TRL da NASA adaptada. Marque o nível mais alto que tem evidência pública, não o que a empresa promete.",
    opcoes: [["1", "TRL 1 · Ideia: princípio básico descrito"], ["2", "TRL 2 · Conceito: a aplicação está formulada"], ["3", "TRL 3 · Prova de conceito feita"],
      ["4", "TRL 4 · Protótipo validado em laboratório"], ["5", "TRL 5 · Protótipo testado em ambiente parecido com o real"], ["6", "TRL 6 · Demonstração em ambiente parecido com o real"],
      ["7", "TRL 7 · Piloto em ambiente real"], ["8", "TRL 8 · Produto completo e qualificado"], ["9", "TRL 9 · Produto em uso contínuo, comprovado"], [NAO_ENCONTREI, "Não foi possível identificar"]] }),
  q({ id: "M2", pilar: "maturidade", tipo: "sn", texto: "A solução e o problema que ela resolve estão descritos publicamente?", info: "Olhe o site, as redes oficiais e materiais de imprensa da empresa.", opcoes: SN }),
  q({ id: "M3", pilar: "maturidade", tipo: "sn", texto: "Há demonstração pública da solução funcionando?", info: "Vídeo, demonstração ao vivo, apresentação em evento ou teste aberto.", opcoes: SN }),
  q({ id: "M4", pilar: "maturidade", tipo: "sn", texto: "Há teste com usuários de fora da equipe divulgado?", info: "Notícias, publicações ou depoimentos de quem usou.", opcoes: SN }),
  q({ id: "M5", pilar: "maturidade", tipo: "sn", texto: "Há piloto ou uso em serviço de saúde divulgado?", info: "Hospitais, clínicas, laboratórios ou unidades de saúde citados como local de uso.", opcoes: SN }),
  q({ id: "M6", pilar: "maturidade", tipo: "sn", texto: "Há clientes ou parceiros citados publicamente?", info: "Logos no site, notícias ou contratos em portais oficiais (PNCP). Não anote valores.", opcoes: SN }),
  q({ id: "M7", pilar: "maturidade", tipo: "escolha", texto: "Qual a situação regulatória que aparece em fonte oficial?", info: "Consulte a ANVISA pelo CNPJ. Se a solução não precisa de registro, marque “Não exige registro”.",
    opcoes: [["registrado", "Registrado ou notificado na ANVISA"], ["protocolo", "Protocolo em andamento"], ["nao_exige", "Não exige registro"], [NAO_ENCONTREI, "Não encontrei"]] }),
  q({ id: "M8", pilar: "maturidade", tipo: "marcar", texto: "Que proteção intelectual está registrada no INPI?", info: "Busque pelo nome da empresa e pelo CNPJ no INPI.",
    opcoes: [["patente", "Patente"], ["software", "Programa de computador"], ["marca", "Marca"], ["nenhum", "Nada encontrado"]] }),
  q({ id: "M9", pilar: "maturidade", tipo: "sn", texto: "Há publicação técnica, científica ou relatório de teste?", info: "Artigos, relatórios de validação, apresentações técnicas.", opcoes: SN }),
  q({ id: "M10", pilar: "maturidade", tipo: "sn", texto: "Há fomento, prêmio ou programa de inovação com resultado publicado?", info: "Editais (Finep, Funcap, Centelha), aceleração ou prêmios. Só se existe: não anote valores.", opcoes: SN }),
  q({ id: "M11", pilar: "maturidade", tipo: "marcar", texto: "Que funções a equipe mostra publicamente?", info: "Só a conclusão, sem nomes nem perfis de pessoas.",
    opcoes: [["tecnica", "Técnica"], ["saude", "Saúde"], ["regulatorio", "Regulatório"], ["comercial", "Comercial"], ["gestao", "Gestão"]] }),
  q({ id: "M12", pilar: "maturidade", tipo: "texto", texto: "O que a pesquisa mostrou sobre a maturidade, e onde?", info: "Uma ou duas frases com a conclusão e as fontes. Sem dados pessoais e sem valores." }),
  // ---------------- Alinhamento (nossa metodologia, público; verticais e SUS ficam na N2)
  q({ id: "L1", pilar: "alinhamento", tipo: "sn", texto: "A solução é da área da saúde?", info: "Pelo que a empresa descreve publicamente. As verticais do Distrito são vistas na N2.", opcoes: SN }),
  q({ id: "L2", pilar: "alinhamento", tipo: "escolha", texto: "Onde ficam a sede e a operação?", info: "Cadastro CNPJ (município) e o que a empresa divulga.",
    opcoes: [["fortaleza", "Fortaleza"], ["grande_fortaleza", "Grande Fortaleza"], ["interior_ce", "Interior do Ceará"], ["fora_com_vinculo", "Fora do Ceará, com atuação aqui"], ["fora", "Fora do Ceará, sem atuação aqui"], [NAO_ENCONTREI, "Não encontrei"]] }),
  q({ id: "L3", pilar: "alinhamento", tipo: "marcar", texto: "Com que instituições locais há vínculo público?", info: "Parcerias citadas pela empresa ou pela instituição.",
    opcoes: [["universidade", "Universidade"], ["hospital", "Hospital"], ["fiocruz", "Fiocruz Ceará"], ["sesa", "Sesa"], ["incubadora", "Incubadora ou parque"], ["nenhum", "Nenhum encontrado"]] }),
  q({ id: "L4", pilar: "alinhamento", tipo: "sn", texto: "O público da solução está descrito publicamente?", info: "Quem usa e para quem a solução é feita, como a empresa apresenta.", opcoes: SN }),
  q({ id: "L5", pilar: "alinhamento", tipo: "sn", texto: "A empresa mostra interesse em parcerias, pilotos ou inovação aberta?", info: "Chamadas, páginas de parceria, participação em programas.", opcoes: SN }),
  q({ id: "L6", pilar: "alinhamento", tipo: "sn", texto: "A empresa publica propósito ou missão?", info: "Página institucional ou material oficial.", opcoes: SN }),
  q({ id: "L7", pilar: "alinhamento", tipo: "texto", texto: "O que a pesquisa mostrou sobre o alinhamento, e onde?", info: "Conclusão curta com as fontes. Sem dados pessoais." }),
  // ---------------- Prontidão (1 a 3, pelo contato com a empresa)
  q({ id: "P1", pilar: "prontidao", tipo: "nivel3", texto: "Foi fácil falar com a empresa?", info: "Pelo canal institucional (não pessoal).",
    opcoes: [["1", "1 · Difícil"], ["2", "2 · Razoável"], ["3", "3 · Fácil"]] }),
  q({ id: "P2", pilar: "prontidao", tipo: "nivel3", texto: "A empresa respondeu rápido?", info: "Conte em dias úteis desde o primeiro contato.",
    opcoes: [["1", "1 · Mais de 5 dias úteis"], ["2", "2 · Até 5 dias úteis"], ["3", "3 · Até 2 dias úteis"]] }),
  q({ id: "P3", pilar: "prontidao", tipo: "nivel3", texto: "A empresa mostra disposição para seguir e melhorar?", info: "Quer avançar, aceita ajustes, pergunta os próximos passos.",
    opcoes: [["1", "1 · Pouca"], ["2", "2 · Moderada"], ["3", "3 · Alta"]] }),
  q({ id: "P4", pilar: "prontidao", tipo: "nivel3", texto: "A empresa enviou os documentos pedidos?", info: "Lista da coleta inicial (todos são opcionais).",
    opcoes: [["1", "1 · Nenhum"], ["2", "2 · Parte"], ["3", "3 · Todos ou quase todos"]] }),
  q({ id: "P5", pilar: "prontidao", tipo: "texto", texto: "Como foi o contato com a empresa?", info: "Uma frase. Sem nomes, telefones ou e-mails." }),
]);

const PORID = new Map(PERGUNTAS_N1.map((x) => [x.id, x]));
export const PILARES_N1 = Object.freeze([["maturidade", "Maturidade"], ["alinhamento", "Alinhamento"], ["prontidao", "Prontidão"]]);

/** Caixas escritas: sem dados pessoais (e-mail, telefone, CPF) e sem valores em dinheiro. Devolve o motivo ou null. */
export function problemaNoTexto(t) {
  const v = String(t ?? "");
  if (/[^\s@]+@[^\s@]+\.[^\s@]+/.test(v)) return "Tire o e-mail: a N1 não guarda dados de contato de pessoas.";
  if (/\b\d{3}\.?\d{3}\.?\d{3}-?\d{2}\b/.test(v)) return "Tire o CPF: a N1 não guarda dados de pessoas.";
  if (/(\(?\d{2}\)?\s?)?9?\d{4}-?\d{4}\b/.test(v.replace(/\b\d{2}\.\d{3}\.\d{3}\/\d{4}-\d{2}\b/g, ""))) return "Tire o telefone: a N1 não guarda dados de contato.";
  if (/R\$\s?\d|\bfaturamento\b|\breceita (anual|mensal)\b/i.test(v)) return "Tire valores e faturamento: a N1 não pesquisa rendimento.";
  return null;
}

/** Valida e normaliza as respostas: { [id]: string | string[] }. Respostas parciais valem (rascunho). */
export function validarRespostasN1(respostas) {
  if (!respostas || typeof respostas !== "object" || Array.isArray(respostas)) return { ok: false, erro: "Respostas da N1 inválidas." };
  const out = {};
  for (const [id, v] of Object.entries(respostas)) {
    const p = PORID.get(id);
    if (!p) return { ok: false, erro: `Pergunta desconhecida: ${id}.` };
    if (p.tipo === "texto") {
      if (typeof v !== "string" || v.length > 1000) return { ok: false, erro: `${id}: texto de até 1.000 caracteres.` };
      const prob = problemaNoTexto(v);
      if (prob) return { ok: false, erro: `${id}: ${prob}` };
      out[id] = v;
      continue;
    }
    const ids = p.opcoes.map(([c]) => c);
    if (p.tipo === "marcar") {
      if (!Array.isArray(v) || v.some((x) => !ids.includes(x)) || new Set(v).size !== v.length) return { ok: false, erro: `${id}: opções inválidas.` };
      if (v.includes("nenhum") && v.length > 1) return { ok: false, erro: `${id}: “nada encontrado” não combina com outras opções.` };
      out[id] = [...v];
      continue;
    }
    if (typeof v !== "string" || !ids.includes(v)) return { ok: false, erro: `${id}: opção inválida.` };
    out[id] = v;
  }
  return { ok: true, respostas: out };
}

const respondida = (p, v) => (p.tipo === "texto" ? typeof v === "string" && v.trim().length >= 20 : p.tipo === "marcar" ? Array.isArray(v) && v.length > 0 : typeof v === "string" && v !== "");
/** Perguntas ainda sem resposta (texto: pelo menos 20 caracteres). */
export const pendentesN1 = (respostas = {}) => PERGUNTAS_N1.filter((p) => !respondida(p, respostas[p.id]));

/** Valor de 0 a 1 de cada resposta (null = fora da conta). Regra escrita, versão N1-2026.12.3. */
function valor(p, v) {
  if (p.tipo === "texto" || v === undefined || v === "") return null;
  if (p.tipo === "sn") return v === "sim" ? 1 : 0;
  if (p.tipo === "nivel3") return (Number(v) - 1) / 2;
  if (p.id === "M1") return v === NAO_ENCONTREI ? null : (Number(v) - 1) / 8;
  if (p.id === "M7") return { registrado: 1, protocolo: 0.6, nao_exige: null, [NAO_ENCONTREI]: 0 }[v];
  if (p.id === "M8") return Array.isArray(v) && v.length ? (v.includes("nenhum") ? 0 : 1) : null;
  if (p.id === "M11") return Array.isArray(v) && v.length ? v.length / 5 : null;
  if (p.id === "L2") return { fortaleza: 1, grande_fortaleza: 1, interior_ce: 0.75, fora_com_vinculo: 0.4, fora: 0, [NAO_ENCONTREI]: null }[v];
  if (p.id === "L3") return Array.isArray(v) && v.length ? (v.includes("nenhum") ? 0 : Math.min(1, v.length / 2)) : null;
  return null;
}
const media = (xs) => (xs.length ? xs.reduce((s, x) => s + x, 0) / xs.length : null);
const um = (x) => (x == null ? null : Math.round(x * 1000) / 10);

/**
 * Nota da N1 (0 a 100) e dos pilares. Maturidade: metade TRL, metade sinais públicos. Alinhamento e Prontidão:
 * média das respostas. N1 = 40% Maturidade + 40% Alinhamento + 20% Prontidão (mesmos pesos do DISEC).
 */
export function calcularN1(respostas = {}) {
  const vals = (pilar) => PERGUNTAS_N1.filter((p) => p.pilar === pilar).map((p) => [p, valor(p, respostas[p.id])]).filter(([, x]) => x != null);
  const trl = valor(PORID.get("M1"), respostas.M1);
  const sinais = media(vals("maturidade").filter(([p]) => p.id !== "M1").map(([, x]) => x));
  const mat = trl != null && sinais != null ? (trl + sinais) / 2 : trl ?? sinais;
  const ali = media(vals("alinhamento").map(([, x]) => x));
  const pro = media(vals("prontidao").map(([, x]) => x));
  const pilares = { maturidade: um(mat), alinhamento: um(ali), prontidao: um(pro) };
  const partes = Object.entries(PESOS_N1).filter(([k]) => pilares[k] != null);
  const soma = partes.reduce((s, [, w]) => s + w, 0);
  const nota = soma ? Math.round((partes.reduce((s, [k, w]) => s + pilares[k] * w, 0) / soma) * 10) / 10 : null;
  return { versao: N1_VERSAO, pilares, nota, trl: trl == null ? null : Number(respostas.M1) };
}

/** Pontos que a N2 confirma: o que a pesquisa não encontrou (vira lista "Confirmar na reunião"). */
export function pontosDaN1(respostas = {}) {
  return PERGUNTAS_N1.filter((p) => p.pilar === "maturidade" && (respostas[p.id] === NAO_ENCONTREI || (Array.isArray(respostas[p.id]) && respostas[p.id].includes("nenhum") && p.id === "M8")))
    .map((p) => ({ id: `n1:${p.id}`, tipo: "incerteza", criterio: null, texto: `Pesquisa sem resposta: ${p.texto} Pergunte na reunião.` }));
}

/** Maturidade geral da empresa: N1 40% + N2 (DISEC) 60%. Sem as duas, fica pendente (null). */
export function notaGeral(notaN1, notaN2) {
  if (typeof notaN1 !== "number" || typeof notaN2 !== "number") return null;
  return Math.round((notaN1 * PESO_N1_NA_GERAL + notaN2 * PESO_N2_NA_GERAL) * 10) / 10;
}
