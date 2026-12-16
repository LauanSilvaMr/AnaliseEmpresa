/**
 * Âncoras completas (1 a 5) dos 13 critérios DISEC — Meta 4.
 *
 * Por quê: a versão inicial descreve só as notas 1, 3 e 5; sem descrição, 2 e 4 variam entre analistas.
 * Cada âncora diz o que precisa EXISTIR (observável), não uma opinião. Base: âncoras atuais e o Termo
 * Aditivo (Meta 4). Pesos, escala 1–5, corte 60 e a regra de evidência acima de 3 não mudam: só o texto
 * das âncoras muda, em uma NOVA versão do método (avaliações concluídas ficam com a versão delas).
 *
 * A nova versão é criada pela rota oficial (POST /api/disec/methods), como no editor "Metodologia DISEC":
 * scripts/ativar-ancoras-completas.mjs.
 */
export const ANCORAS_VERSAO = "2026.12.1";
export const NOME_METODO_ANCORAS = "DISEC — metodologia Meta 4 · âncoras 1 a 5";

export const ANCORAS_COMPLETAS = Object.freeze({
  // A — Maturidade
  technology: {
    1: "Só a ideia, sem protótipo",
    2: "Protótipo de bancada ou conceito testado internamente",
    3: "Produto inicial ou protótipo testado com usuários",
    4: "Produto funcionando em piloto real com usuários do setor",
    5: "Produto validado e em operação contínua",
  },
  traction: {
    1: "Nenhum cliente ou piloto",
    2: "Conversas ou cartas de interesse, sem piloto",
    3: "Pilotos ou primeiros clientes",
    4: "Clientes pagantes, ainda sem recorrência",
    5: "Clientes recorrentes ou contrato institucional",
  },
  team: {
    1: "Fundador isolado",
    2: "Fundadores sem as competências técnicas ou de negócio essenciais",
    3: "Equipe parcial, com lacunas identificadas",
    4: "Equipe com as funções-chave cobertas, experiência limitada no setor",
    5: "Equipe completa e com experiência no setor",
  },
  regulatory: {
    1: "Sem regularização",
    2: "Exigências mapeadas, sem protocolo",
    3: "Protocolo em andamento na ANVISA ou no INPI",
    4: "Registro ou patente concedidos para parte do portfólio",
    5: "Produto principal registrado ou patenteado",
  },
  capital: {
    1: "Nenhum recurso além dos fundadores",
    2: "Recurso próprio ou prêmio pequeno, sem fomento",
    3: "Fomento inicial (ex.: Centelha)",
    4: "Fomento relevante ou investimento-anjo",
    5: "Rodada ou capital relevante",
  },
  // B — Alinhamento ao DISEC
  vertical: {
    1: "Fora das verticais",
    2: "Saúde adjacente ou encaixe só adjacente",
    3: "V4 ou V5 com encaixe claro",
    4: "V3 (dispositivo) ou V4 com função clínica",
    5: "V2 ou V6 com encaixe direto",
  },
  anchor: {
    1: "Nenhuma relação com a âncora",
    2: "Relação possível, ainda não descrita",
    3: "Complementar à âncora",
    4: "Uso previsto na âncora, com interlocutor identificado",
    5: "Aplicação direta na âncora",
  },
  sus: {
    1: "Sem relação com o SUS",
    2: "Relação possível com o SUS, não descrita",
    3: "Benefício indireto ao SUS",
    4: "Benefício direto ao SUS, ainda sem medida",
    5: "Impacto direto e mensurável no SUS (ex.: atenção primária)",
  },
  persona: {
    1: "Não conhece a persona",
    2: "Persona descrita de forma genérica",
    3: "Conhece a persona em parte",
    4: "Persona definida, com contato real com ela",
    5: "Atende a persona prioritária com clareza",
  },
  territory: {
    1: "Sem vínculo com o território",
    2: "Vínculo eventual (evento ou contato pontual)",
    3: "Vínculo parcial (ex.: Grande Fortaleza ou interior)",
    4: "Sede ou operação no território",
    5: "Sede e operação no território, com instituição local (ex.: universidade)",
  },
  // C — Prontidão
  intention: {
    1: "Sem interesse",
    2: "Interesse vago, sem pedido",
    3: "Interesse genérico",
    4: "Intenção explícita, sem prazo",
    5: "Intenção explícita e prazo",
  },
  availability: {
    1: "Sem disponibilidade",
    2: "Disponibilidade só eventual",
    3: "Disponibilidade limitada",
    4: "Disponibilidade regular, sem datas fechadas",
    5: "Agenda aberta e compromisso de datas",
  },
  decision: {
    1: "Decisor ausente",
    2: "Decisor identificado, sem contato",
    3: "Decisor indireto",
    4: "Decisor presente em parte das conversas",
    5: "Decisor presente e engajado",
  },
});

const NIVEIS = ["1", "2", "3", "4", "5"];

/** O método tem âncora não vazia em 1, 2, 3, 4 e 5 em todos os critérios? */
export function temAncorasCompletas(config) {
  return (
    Array.isArray(config?.criteria) &&
    config.criteria.length > 0 &&
    config.criteria.every((c) => NIVEIS.every((n) => typeof c.anchors?.[n] === "string" && c.anchors[n].trim().length > 0))
  );
}

/**
 * Nova configuração a partir da ativa: mesmos critérios, pesos, escala, cortes e régua; só as âncoras
 * passam a ter as 5 notas. Critério sem texto aqui mantém as âncoras que já tinha.
 */
export function metodoComAncorasCompletas(base) {
  const config = structuredClone(base);
  config.name = NOME_METODO_ANCORAS;
  for (const c of config.criteria) {
    const ancoras = ANCORAS_COMPLETAS[c.id];
    if (ancoras) c.anchors = Object.fromEntries(NIVEIS.map((n) => [n, ancoras[n]]));
  }
  return config;
}
