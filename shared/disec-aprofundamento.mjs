/**
 * N1: roteiro orientativo de pesquisa. N2: perguntas para aprofundamento na entrevista.
 * As respostas são guardadas no registro de cada etapa, sem alterar os pesos da avaliação DISEC.
 * N1 usa fontes públicas ou material já recebido e não exige todas as respostas; N2 confirma as lacunas.
 */
const MESA = {
  technology: [
    'Confira a data e a versão da demonstração disponível (site, demonstração pública).',
    'Identifique testes realizados fora da equipe desenvolvedora (publicações, relatórios públicos).',
    'Compare as funcionalidades anunciadas com as demonstradas (site, documentação pública).',
  ],
  traction: [
    'Verifique se os clientes citados confirmam o uso da solução (sites dos clientes, notícias).',
    'Identifique se cada caso é piloto ou contratação em operação (PNCP, publicações institucionais).',
    'Compare datas e duração dos contratos encontrados (PNCP, portais de transparência).',
  ],
  team: [
    'Identifique quais funções técnicas e de saúde têm cobertura na equipe (site, formulário).',
    'Procure experiência anterior relevante para executar um piloto, guardando só a conclusão (perfis profissionais públicos).',
    'Confira quais funções dependem de parceiros externos (site, publicações institucionais).',
  ],
  regulatory: [
    'Compare a finalidade divulgada com o produto e o titular do registro encontrado, quando aplicável (site, ANVISA).',
    'Confira a situação e a data dos registros ou pedidos citados (ANVISA, INPI).',
    'Procure informações sobre tratamento de dados e segurança da solução (política de privacidade, documentação pública).',
  ],
  capital: [
    'Confira se o recurso anunciado foi aprovado, contratado ou apenas solicitado (resultados de editais, notícias).',
    'Identifique restrições de uso e prazo dos recursos públicos encontrados (editais, termos públicos).',
    'Compare a data dos aportes com o estágio atual informado (notícias, formulário).',
  ],
  vertical: [
    'Identifique o produto principal e sua aplicação concreta em saúde (site, catálogo público).',
    'Compare o enquadramento proposto com os casos de uso apresentados (formulário, site).',
    'Verifique se a solução entrega o produto da vertical ou apoia sua cadeia (site, documentação pública).',
  ],
  sus: [
    'Identifique o indicador usado para demonstrar o benefício ao SUS (publicações, relatórios de pilotos).',
    'Compare o resultado divulgado com a situação anterior ou alternativa utilizada (estudos, relatórios públicos).',
    'Confira o contexto e as limitações das evidências de benefício encontradas (publicações, relatórios públicos).',
  ],
  territory: [
    'Compare a sede cadastral com os locais de operação declarados (Receita, formulário).',
    'Verifique se a instituição local confirma a parceria citada (publicações institucionais, site).',
    'Procure atividades ou projetos executados no Ceará, distinguindo planos de ações concluídas (notícias, publicações institucionais).',
  ],
};

const REUNIAO = {
  technology: [
    'Qual funcionalidade vocês conseguem demonstrar funcionando hoje?',
    'Quais limitações técnicas ainda impedem o uso no cenário proposto?',
    'Que integração ou infraestrutura seria necessária para iniciar o piloto?',
  ],
  traction: [
    'Quais usos são pagos e quais ainda são testes ou pilotos?',
    'Como vocês acompanham o uso e a continuidade dos clientes?',
    'O que aprenderam com um piloto que não avançou?',
  ],
  team: [
    'Quem ficará responsável pela execução e pelo suporte do piloto?',
    'Qual competência ainda falta para entregar o que foi proposto?',
    'Como o trabalho continua se uma pessoa-chave ficar indisponível?',
  ],
  regulatory: [
    'Que exigências regulatórias se aplicam ao uso proposto e como verificaram isso?',
    'Qual documento demonstra a situação atual e quais pendências permanecem?',
    'Como vocês protegem os dados e tratam incidentes no uso da solução?',
  ],
  capital: [
    'Por quanto tempo os recursos atuais sustentam a operação planejada?',
    'Quais custos do piloto já estão cobertos e quais dependem de captação?',
    'Qual é o plano se o recurso esperado não chegar?',
  ],
  vertical: [
    'Qual problema de saúde o produto principal resolve na prática?',
    'O que vocês entregam diretamente e o que depende de outro fornecedor?',
    'Qual caso de uso demonstra melhor o encaixe na vertical proposta?',
  ],
  sus: [
    'Que resultado do SUS vocês pretendem melhorar e como vão medir?',
    'Com qual situação anterior ou alternativa o resultado será comparado?',
    'Que riscos para usuários e serviços precisam ser acompanhados no piloto?',
  ],
  territory: [
    'Que atividades vocês já realizam no Ceará?',
    'Que parceiro ou estrutura local seria necessário para operar aqui?',
    'Que capacidade ou benefício permaneceria no território após o piloto?',
  ],
  anchor: [
    'Qual área da instituição poderia receber o primeiro piloto?',
    'O que a âncora precisaria disponibilizar para a cooperação funcionar?',
    'Que entrega demonstraria valor para a âncora ao final do piloto?',
  ],
  persona: [
    'Como a pessoa resolve esse problema hoje sem a solução de vocês?',
    'Que evidência mostra disposição de usar ou contratar a solução?',
    'Quem pode dificultar a adoção e como vocês pretendem envolvê-lo?',
  ],
  intention: [
    'Qual resultado concreto vocês esperam obter com a entrada no Distrito?',
    'Que compromisso de equipe e recursos vocês podem assumir?',
    'Que condição faria vocês adiarem ou desistirem da entrada?',
  ],
  availability: [
    'Qual entrega vocês conseguem assumir para os próximos 30 dias?',
    'Quem será responsável por cada próximo passo e em que data?',
    'Que dependência externa pode atrasar o início do piloto?',
  ],
  decision: [
    'O decisor concorda com os compromissos discutidos nesta reunião?',
    'Que aprovações internas faltam antes de formalizar a participação?',
    'Qual será o próximo compromisso formal e quem poderá confirmá-lo?',
  ],
};

for (const bank of [MESA, REUNIAO]) {
  Object.values(bank).forEach(Object.freeze);
  Object.freeze(bank);
}
const VAZIO = Object.freeze([]);

/** Retorna perguntas de orientação, sem modificar os critérios ou notas da versão avaliada. */
export function perguntasAprofundamento(criterio, fase) {
  const bank = fase === 'desk' ? MESA : fase === 'interview' ? REUNIAO : null;
  return bank && Object.hasOwn(bank, criterio) ? bank[criterio] : VAZIO;
}

/** Rascunho: apenas critérios conhecidos, até três respostas de texto com no máximo 1.000 caracteres. */
export function respostasAprofundamentoValidas(respostas, fase) {
  if (respostas === undefined) return true;
  if (!respostas || typeof respostas !== 'object' || Array.isArray(respostas)) return false;
  return Object.entries(respostas).every(([id, items]) => {
    const questions = perguntasAprofundamento(id, fase);
    return questions.length > 0 && Array.isArray(items) && items.length <= questions.length &&
      items.every(text => typeof text === 'string' && text.length <= 1000);
  });
}

/** Contagem compartilhada pela tela e pelo servidor; espaços em branco não concluem uma resposta. */
export function progressoAprofundamento(respostas = {}, fase, criterios) {
  const bank = fase === 'desk' ? MESA : fase === 'interview' ? REUNIAO : {};
  const ids = criterios ?? Object.keys(bank);
  const pendentes = [];
  let total = 0;
  for (const id of ids) for (const [indice, pergunta] of perguntasAprofundamento(id, fase).entries()) {
    total++;
    const texto = respostas?.[id]?.[indice];
    if (typeof texto !== 'string' || !texto.trim()) pendentes.push({ criterio: id, indice, pergunta });
  }
  return { total, respondidas: total - pendentes.length, pendentes, completo: fase === 'desk' || pendentes.length === 0 };
}
