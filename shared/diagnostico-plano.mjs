/**
 * Reaproveitamento do resultado do Diagnóstico Empresarial (formulário público, versões 2026.11.1 e 2026.11.2).
 *  - planoDeAcao: o mesmo plano de ação que o respondente vê no fim do formulário (ações das respostas "Não"
 *    e das opções não marcadas, da área mais fraca para a mais forte);
 *  - trilhaProvavel: trilhas possíveis só pela Maturidade do formulário, até a N1 medir o Alinhamento;
 *  - sugestaoN1: nota sugerida (1 a 3) dos critérios de Maturidade da N1 a partir das respostas declaradas.
 * O catálogo abaixo é cópia do `Q` de frontend/pages/sistema-filho.html; tests/diagnostico-plano.test.mjs
 * confere que os dois continuam iguais.
 */
/**
 * Versões pontuadas do formulário: as 16 perguntas pontuadas (índices 0 a 15) são as mesmas. A 2026.11.2
 * acrescenta o índice 16 (vertical declarada, não pontua), que o plano e a sugestão da N1 ignoram.
 * Fonte única para o servidor (server/child-payload.mjs) e a interface.
 */
/** 2026.12.1 (BLOCO 4) repete as 16 perguntas de Gestão e acrescenta o bloco DISEC (shared/formulario-2026-12-1.mjs). */
export const FORM_VERSOES_PONTUADAS = Object.freeze(["2026.11.1", "2026.11.2", "2026.12.1"]);
export const FORM_VERSAO_PLANO = FORM_VERSOES_PONTUADAS[0];
export const versaoComPlano = (versao) => FORM_VERSOES_PONTUADAS.includes(versao);
export const DIMENSOES_DIAGNOSTICO = [
  "Estratégia e gestão",
  "Solução e tecnologia",
  "Processos e operação",
  "Público e relacionamento",
  "Finanças e captação de recursos",
];
export const QUANDO = ["Esta semana", "Neste mês", "Em até 60 dias", "Em até 90 dias"];

/** Mesmas faixas do resultado público; só existe nível com resultado válido. */
export const NIVEIS_MATURIDADE = ["Inicial", "Em desenvolvimento", "Estruturada", "Avançada"];
export function nivelMaturidade(percentual) {
  if (typeof percentual !== "number" || !Number.isFinite(percentual) || percentual < 0 || percentual > 100) return null;
  return NIVEIS_MATURIDADE[percentual < 35 ? 0 : percentual < 60 ? 1 : percentual < 80 ? 2 : 3];
}


const sn = (d, acao) => ({ d, tipo: "sn", acao });
const ck = (d, opcoes) => ({ d, tipo: "ck", opcoes });
/** Uma entrada por pergunta, na ordem do formulário (índice 0 a 15). */
export const ACOES_DIAGNOSTICO = [
  sn(0, "Escreva a missão e de 3 a 5 objetivos, e divulgue para a equipe."),
  ck(0, ["Escreva metas claras e mensuráveis.", "Marque uma reunião fixa mensal para revisar resultados.", "Anote as decisões importantes e quem as tomou.", "Revise o plano a cada três meses."]),
  sn(0, "Teste ideias novas em pequena escala antes de implantar."),
  sn(1, "Peça a 5 pessoas de fora que usem e comentem o que você oferece."),
  ck(1, ["Escreva como funciona, passo a passo.", "Avalie registrar o nome ou a marca.", "Confira as regras da LGPD para os dados que você coleta.", "Colete e registre o feedback de quem usa."]),
  sn(1, "Documente as tarefas principais e treine mais de uma pessoa em cada uma."),
  sn(2, "Escreva os 3 processos mais importantes, com passos e responsáveis."),
  ck(2, ["Crie um checklist simples de qualidade.", "Liste fornecedores e parceiros e avalie-os a cada 6 meses.", "Use uma planilha para controlar estoque ou agenda.", "Anote prazo e custo de cada entrega."]),
  sn(2, "Configure backup automático em nuvem ou em um HD externo."),
  sn(1, "Adote uma ferramenta digital simples, como uma planilha compartilhada, para organizar tarefas e dados."),
  sn(3, "Crie um registro simples de atendimentos ou vendas mensais."),
  sn(3, "Monte um perfil básico com idade, região e necessidade, usando dados que já existem."),
  ck(3, ["Crie um perfil com o que a organização faz e para quem.", "Peça indicações às pessoas já atendidas.", "Procure 2 ou 3 parceiros que atendem o mesmo público.", "Anote cada contato recebido em uma planilha."]),
  sn(4, "Registre entradas e saídas em uma planilha todo mês."),
  ck(4, ["Monte um orçamento simples para os próximos 12 meses.", "Calcule o custo de cada serviço ou produto.", "Liste editais, doações e financiamentos compatíveis.", "Estime quanto deve entrar nos próximos 12 meses."]),
  sn(4, "Separe uma reserva mensal até cobrir 3 meses de despesas."),
];

const prioridade = (pct) => (pct < 50 ? "Alta" : pct < 70 ? "Média" : "Baixa");
const valoresDe = (respostas, indice) => {
  const r = (respostas || []).find((x) => Number(x?.indice) === indice);
  return Array.isArray(r?.valores) ? r.valores.map(String) : [];
};

/**
 * Plano de ação a partir das respostas ({ indice, valores }[] das etapas 2 a 4). Mesma regra do formulário:
 * cada "Não" e cada opção não marcada vira uma ação; as ações seguem da área mais fraca para a mais forte.
 */
export function planoDeAcao(respostas) {
  const pontos = [0, 0, 0, 0, 0], maximo = [0, 0, 0, 0, 0], feitas = [0, 0, 0, 0, 0], total = [0, 0, 0, 0, 0];
  const pendentes = [];
  ACOES_DIAGNOSTICO.forEach((q, indice) => {
    const v = valoresDe(respostas, indice);
    if (q.tipo === "sn") {
      const sim = v[0] === "1";
      pontos[q.d] += sim ? 4 : 0;
      maximo[q.d] += 4;
      total[q.d] += 1;
      feitas[q.d] += sim ? 1 : 0;
      if (!sim) pendentes.push({ indice, d: q.d, texto: q.acao });
    } else {
      const marcadas = q.opcoes.filter((_, j) => v.includes(String(j))).length;
      pontos[q.d] += marcadas;
      maximo[q.d] += q.opcoes.length;
      total[q.d] += q.opcoes.length;
      feitas[q.d] += marcadas;
      q.opcoes.forEach((acao, j) => { if (!v.includes(String(j))) pendentes.push({ indice, d: q.d, texto: acao }); });
    }
  });
  const pct = pontos.map((p, d) => (maximo[d] ? (p / maximo[d]) * 100 : 0));
  const acoes = pendentes
    .map((a, ordem) => ({ ...a, ordem }))
    .sort((a, b) => pct[a.d] - pct[b.d] || a.ordem - b.ordem)
    .map(({ indice, d, texto }) => ({ indice, dimensao: DIMENSOES_DIAGNOSTICO[d], texto, prioridade: prioridade(pct[d]) }));
  return {
    acoes,
    primeiras: acoes.slice(0, 4).map((a, i) => ({ ...a, quando: QUANDO[i] })),
    praticas: { feitas: feitas.reduce((s, x) => s + x, 0), total: total.reduce((s, x) => s + x, 0) },
    dimensoes: DIMENSOES_DIAGNOSTICO.map((nome, d) => ({
      nome, percentual: Math.round(pct[d]), prioridade: prioridade(pct[d]), praticasFeitas: feitas[d], praticasTotal: total[d],
    })),
  };
}

/**
 * Trilhas possíveis só com a Maturidade do formulário (corte 60). O Alinhamento só é medido na N1, por isso
 * a resposta é sempre um par: "Converter ou Conectar" (Maturidade ≥ 60) ou "Desenvolver ou Nutrir".
 */
export function trilhaProvavel(percentual, corte = 60) {
  // O resultado pode chegar como texto ("55") conforme a origem do diagnóstico.
  const pct = typeof percentual === "string" && percentual.trim() !== "" ? Number(percentual) : percentual;
  if (typeof pct !== "number" || !Number.isFinite(pct)) return null;
  return pct >= corte ? ["Converter", "Conectar"] : ["Desenvolver", "Nutrir"];
}

/** Critérios de Maturidade da N1 que o formulário ajuda a sugerir. */
export const CRITERIOS_SUGERIDOS = ["technology", "traction", "team", "regulatory", "capital"];

/**
 * Nota sugerida (1 a 3) de cada critério de Maturidade a partir das respostas ligadas a ele.
 * Fica no máximo em 3 porque é autodeclarado: acima de 3 a metodologia exige evidência conferida.
 * `ligacoes` é o mapa critério → índices das perguntas (FORMULARIO_POR_CRITERIO da Central).
 */
export function sugestaoN1(respostas, ligacoes) {
  const out = [];
  for (const id of CRITERIOS_SUGERIDOS) {
    const indices = (ligacoes?.[id] || []).filter((i) => i >= 0 && i < ACOES_DIAGNOSTICO.length);
    const partes = [];
    for (const i of indices) {
      const r = (respostas || []).find((x) => Number(x?.indice) === i);
      if (!r || !Array.isArray(r.valores)) continue;
      const q = ACOES_DIAGNOSTICO[i];
      partes.push(q.tipo === "sn" ? Number(r.valores[0] === "1") : Math.min(r.valores.length, q.opcoes.length) / q.opcoes.length);
    }
    if (!partes.length) continue;
    const fracao = partes.reduce((s, x) => s + x, 0) / partes.length;
    const nota = 1 + Math.round(fracao * 2);
    out.push({
      id,
      value: nota,
      justification: `Sugerida pelo formulário do Diagnóstico (autodeclarado): ${Math.round(fracao * 100)}% das práticas ligadas a este critério. Confira na triagem.`,
    });
  }
  return out;
}
