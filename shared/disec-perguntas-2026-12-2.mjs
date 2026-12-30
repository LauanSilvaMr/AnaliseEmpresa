/**
 * Perguntas da versão 2026.12.2 do método DISEC (itens 3.1, 3.2, 6.1 a 6.3). Texto final do BLOCO 6.
 *
 * Cada critério tem UMA pergunta-chave fechada (`keyQuestion`): as opções são as âncoras de 1 a 5 do critério,
 * na ordem (marcar a opção N sugere a nota N), mais "Não sei", que deixa o critério em branco (nunca nota 1).
 * Até 2 perguntas de apoio por critério:
 *  - N1 (pesquisa de mesa): começam com verbo de pesquisa e terminam com a fonte entre parênteses; nada que
 *    dependa de conversar com a startup;
 *  - N2 (reunião): fala de conversa, curta, que o analista lê em voz alta.
 * As perguntas de apoio antigas saem desta versão, mas ficam guardadas nas versões anteriores do método.
 * Minimização (LGPD): sobre fundadores, guarda-se só a conclusão e a fonte, nunca o perfil copiado da pessoa.
 */
export const PERGUNTAS_VERSAO = "2026.12.2";
export const FONTE_REUNIAO = "Reunião";
export const NAO_SEI = "Não sei";

const k = (text, phase, sources, why) => ({ text, phase, sources, why });
const a = (id, text) => ({ id, text, required: false });

/** Pergunta-chave, momento e fontes por critério (tabela de 3.1 com o texto final de 6.2 e 6.3). */
export const PERGUNTAS_CHAVE = Object.freeze({
  technology: k("Em que estágio está a solução?", "desk", ["Formulário", "Site", "Demonstração pública", "Publicações"], "O estágio da solução mostra quanto falta para chegar ao SUS."),
  traction: k("Que tração a empresa comprova?", "desk", ["Formulário", "PNCP", "Notícias", "Site (clientes citados)"], "Clientes e pilotos mostram se alguém já usa a solução."),
  team: k("Como a equipe cobre as funções-chave?", "desk", ["Formulário", "Site", "Perfis profissionais públicos (só a conclusão)"], "A equipe certa reduz o risco de execução do piloto."),
  regulatory: k("Em que situação está a regularização?", "desk", ["Formulário", "ANVISA", "INPI"], "Sem regularização, a solução não pode ser usada no SUS."),
  capital: k("Que capital a empresa já captou?", "desk", ["Formulário", "Resultados de editais", "Notícias"], "O capital mostra se a empresa sustenta um piloto."),
  vertical: k("Qual a vertical principal e o encaixe?", "desk", ["Formulário", "CNAE", "Site (régua do B1)"], "A vertical diz se a solução cabe nas prioridades do Distrito."),
  sus: k("Que benefício ao SUS está comprovado?", "desk", ["Formulário", "PNCP", "Publicações", "Notícias"], "O Distrito prioriza soluções com benefício real ao SUS."),
  territory: k("Qual o vínculo com o território?", "desk", ["Município IBGE (automático)", "Formulário", "Site"], "O Distrito quer gerar valor no Ceará."),
  anchor: k("Que relação a solução tem com a âncora?", "interview", [FONTE_REUNIAO, "Contatos públicos prévios (N1)"], "A sinergia com a âncora abre caminho para cooperação."),
  persona: k("Quão bem a startup conhece quem usa e quem paga?", "interview", [FONTE_REUNIAO, "Formulário (ponto de partida)"], "Conhecer quem usa e quem paga indica chance de adoção."),
  intention: k("Qual a intenção de entrar no Distrito?", "interview", [FONTE_REUNIAO, "Formulário (ponto de partida)"], "Sem intenção clara, a conversão não avança."),
  availability: k("Que disponibilidade a startup assume?", "interview", [FONTE_REUNIAO], "Datas assumidas mostram se o processo pode andar."),
  decision: k("Como o decisor participa?", "interview", [FONTE_REUNIAO], "Sem o decisor, nenhum acordo se fecha."),
});

/** Perguntas de apoio (no máximo 2 por critério). */
export const PERGUNTAS_APOIO = Object.freeze({
  technology: [a("a1-demo", "Verifique se há demonstração, vídeo ou cliente citado (site, redes)"), a("a1-form", "Compare com o estágio marcado pela startup (formulário)")],
  traction: [a("a2-pncp", "Procure contratos pelo CNPJ (PNCP)"), a("a2-clientes", "Procure clientes ou pilotos citados (site, notícias)")],
  team: [a("a3-formacao", "Verifique formação em saúde e em tecnologia dos fundadores (perfis públicos; guarde só a conclusão)"), a("a3-form", "Compare com as competências marcadas (formulário)")],
  regulatory: [a("a4-anvisa", "Procure registro ou protocolo pelo CNPJ (ANVISA)"), a("a4-inpi", "Procure patente, software ou marca (INPI)")],
  capital: [a("a5-edital", "Procure aprovação em edital (Finep, FUNCAP, Centelha)"), a("a5-rodada", "Procure rodada ou aporte noticiado (notícias)")],
  vertical: [a("b1-cnae", "Verifique se o CNAE combina com a vertical marcada (Receita)"), a("b1-funcao", "Verifique a função em saúde descrita (site)")],
  sus: [a("b3-problema", "Identifique o problema do SUS que a solução ataca (site, formulário)"), a("b3-evidencia", "Procure contrato, piloto ou estudo no SUS (PNCP, publicações)")],
  territory: [a("b5-sede", "Confira sede e operação (município IBGE, Receita)"), a("b5-vinculo", "Procure vínculo com instituição local (site, formulário)")],
  anchor: [a("b2-onde", "Onde a solução seria usada na Fiocruz, na Sesa ou nos hospitais?"), a("b2-quem", "Com quem lá vocês já conversaram?")],
  persona: [a("b4-quem", "Quem usa no dia a dia e quem paga?"), a("b4-como", "Como vocês sabem que essa pessoa precisa disso?")],
  intention: [a("c1-quer", "O que vocês querem no Distrito?"), a("c1-prazo", "Até quando?")],
  availability: [a("c2-datas", "Que datas vocês assumem para os próximos passos?"), a("c2-risco", "Algo pode atrapalhar essas datas?")],
  decision: [a("c3-assina", "Quem assina pela empresa?"), a("c3-aprova", "Alguém mais precisa aprovar?")],
});

/** N2, parte "Por dentro da empresa": confirma A1 a A5 só quando o critério está nos pontos a confirmar (6.3). */
export const CONFIRMAR_NA_REUNIAO = Object.freeze({
  technology: "Pode mostrar a solução funcionando?",
  traction: "Quem são os clientes ou pilotos hoje?",
  team: "Quem faz o quê na equipe?",
  regulatory: "Em que pé está a ANVISA ou a patente?",
  capital: "Como a empresa se financia nos próximos 12 meses?",
});

export const VERBOS_PESQUISA = Object.freeze(["Verifique", "Procure", "Compare", "Identifique", "Confira"]);
export const TERMOS_DE_ENTREVISTA = /\bpergunte\b|na conversa|a startup diz que|na entrevista|na reunião/i;

/** Palavras de um texto, sem a fonte entre parênteses no fim. */
export const palavras = (t) => String(t).replace(/\s*\([^()]*\)\s*$/, "").trim().split(/\s+/).filter(Boolean).length;

/** Opções da pergunta-chave: as âncoras 1..5 do critério, na ordem, e "Não sei" (critério em branco). */
export function opcoesPerguntaChave(criterio, method) {
  const niveis = [];
  for (let n = method.scaleMin; n <= method.scaleMax; n++) niveis.push({ value: n, label: criterio.anchors?.[String(n)] ?? "" });
  return [...niveis, { value: null, label: NAO_SEI }];
}
