// Catálogo fornecido para a pesquisa N1. Índices das opções fazem parte do formato salvo.
export const perguntas = [
  {
    id: 'A1.1',
    criterio: 'A1',
    tipo: 'scale',
    texto: 'Qual é o estágio de desenvolvimento comprovado da solução?',
    opcoes: [
      {
        rotulo: 'Nível 1 · Princípios básicos observados',
        nota: 1,
        descricao: 'Existem fundamentos científicos ou técnicos iniciais.',
      },
      {
        rotulo: 'Nível 2 · Conceito tecnológico formulado',
        nota: 1,
        descricao: 'Existe uma proposta estruturada de funcionamento.',
      },
      {
        rotulo: 'Nível 3 · Prova de conceito experimental',
        nota: 2,
        descricao: 'Existem experimentos iniciais demonstrando a viabilidade.',
      },
      {
        rotulo: 'Nível 4 · Validação em ambiente controlado',
        nota: 3,
        descricao: 'Componentes ou protótipos foram testados em laboratório.',
      },
      {
        rotulo: 'Nível 5 · Validação em ambiente relevante',
        nota: 3,
        descricao: 'Existem testes em condições semelhantes às reais.',
      },
      {
        rotulo: 'Nível 6 · Demonstração em ambiente relevante',
        nota: 4,
        descricao: 'Existe protótipo funcional demonstrado em condições representativas.',
      },
      {
        rotulo: 'Nível 7 · Demonstração em ambiente operacional',
        nota: 4,
        descricao: 'Existe protótipo utilizado em ambiente real.',
      },
      {
        rotulo: 'Nível 8 · Sistema completo e qualificado',
        nota: 5,
        descricao: 'A solução está completa e possui as qualificações aplicáveis.',
      },
      {
        rotulo: 'Nível 9 · Sistema comprovado em operação',
        nota: 5,
        descricao: 'A solução está em utilização real e possui resultados demonstrados.',
      },
    ],
    como: 'Selecionar o maior nível integralmente sustentado pelas evidências. Para soluções sem componente tecnológico aplicável, usar "Não se aplica" com justificativa e avaliar a execução pelos demais critérios.',
    fontes: 'Site, demonstrações, artigos científicos, relatórios técnicos, documentação de testes e materiais enviados.',
    n2: 'Qual versão foi testada, em qual ambiente e com quais resultados?',
  },
  {
    id: 'A1.2',
    criterio: 'A1',
    tipo: 'scale',
    texto: 'Qual é o nível de validação técnica da solução?',
    opcoes: [
      {
        rotulo: 'Ausência confirmada de testes',
        nota: 1,
        descricao: 'A organização informa que ainda não realizou testes.',
      },
      {
        rotulo: 'Testes exploratórios internos',
        nota: 2,
        descricao: 'Existem verificações iniciais realizadas pela própria equipe.',
      },
      {
        rotulo: 'Testes internos documentados',
        nota: 3,
        descricao: 'Existem método, condições e resultados registrados.',
      },
      {
        rotulo: 'Validação externa independente',
        nota: 4,
        descricao: 'Uma instituição independente avaliou a solução.',
      },
      {
        rotulo: 'Validação externa reproduzida',
        nota: 5,
        descricao: 'Os resultados foram reproduzidos em condições relevantes de uso.',
      },
    ],
    como: 'Verificar quem realizou a avaliação e quais resultados foram obtidos.',
    fontes: 'Relatórios de validação, universidades, institutos de pesquisa, publicações científicas e avaliações externas.',
    n2: 'Quem realizou os testes e quais limitações foram identificadas?',
  },
  {
    id: 'A1.3',
    criterio: 'A1',
    tipo: 'class',
    texto: 'Qual é a natureza principal da solução?',
    opcoes: [
      {
        rotulo: 'Software ou plataforma digital',
        nota: null,
        descricao: '',
      },
      {
        rotulo: 'Equipamento ou dispositivo médico',
        nota: null,
        descricao: '',
      },
      {
        rotulo: 'Reagente, teste ou kit diagnóstico',
        nota: null,
        descricao: '',
      },
      {
        rotulo: 'Insumo farmacêutico ou fármaco',
        nota: null,
        descricao: '',
      },
      {
        rotulo: 'Processo industrial ou fabricação',
        nota: null,
        descricao: '',
      },
      {
        rotulo: 'Serviço ou método especializado',
        nota: null,
        descricao: '',
      },
      {
        rotulo: 'Programa de inovação social',
        nota: null,
        descricao: '',
      },
      {
        rotulo: 'Pesquisa científica',
        nota: null,
        descricao: '',
      },
      {
        rotulo: 'Solução híbrida',
        nota: null,
        descricao: '',
      },
      {
        rotulo: 'Outro, mediante descrição',
        nota: null,
        descricao: '',
      },
    ],
    como: 'Identificar o que efetivamente é entregue ao usuário ou instituição. Esta resposta destaca as perguntas prioritárias para o tipo de solução, sem ocultar nenhuma.',
    fontes: 'Catálogo, site, apresentação institucional, ficha técnica e CNAE como informação complementar.',
    n2: 'Qual é a entrega principal e quais componentes são indispensáveis?',
  },
  {
    id: 'A1.4',
    criterio: 'A1',
    tipo: 'scale',
    texto: 'Existem indicadores de desempenho da solução?',
    opcoes: [
      {
        rotulo: 'Ausência confirmada de indicadores',
        nota: 1,
        descricao: '',
      },
      {
        rotulo: 'Indicadores definidos, ainda sem medição',
        nota: 2,
        descricao: '',
      },
      {
        rotulo: 'Resultados iniciais mensurados',
        nota: 3,
        descricao: '',
      },
      {
        rotulo: 'Resultados documentados e comparáveis',
        nota: 4,
        descricao: '',
      },
      {
        rotulo: 'Resultados validados por avaliação independente',
        nota: 5,
        descricao: '',
      },
    ],
    como: 'Registrar indicador, unidade, período e referência comparativa. Exemplos: precisão, sensibilidade, especificidade, tempo de processamento, capacidade produtiva, redução de tempo, pessoas atendidas, melhoria de acesso, eficiência operacional.',
    fontes: 'Relatórios técnicos, estudos, fichas de desempenho e relatórios de impacto.',
    n2: 'Qual indicador demonstra o principal benefício da solução?',
  },
  {
    id: 'A1.5',
    criterio: 'A1',
    tipo: 'scale',
    texto: 'A solução demonstra capacidade de replicação?',
    opcoes: [
      {
        rotulo: 'Só aparece em ambiente experimental ou de laboratório',
        nota: 1,
        descricao: '',
      },
      {
        rotulo: 'Funciona só em condições específicas descritas publicamente',
        nota: 2,
        descricao: '',
      },
      {
        rotulo: 'Método ou kit de implantação descrito publicamente',
        nota: 3,
        descricao: '',
      },
      {
        rotulo: 'Implantada em mais de um local ou equipe, de forma pública',
        nota: 4,
        descricao: '',
      },
      {
        rotulo: 'Implantada repetidamente em vários locais, com resultado consistente publicado',
        nota: 5,
        descricao: '',
      },
    ],
    como: 'Em fonte pública, observar se a solução já foi instalada ou aplicada em mais de um lugar e se o resultado se mantém. O detalhe interno do procedimento fica para a N2.',
    fontes: 'Manuais, protocolos, relatórios de implantação e estudos de caso.',
    n2: 'O que aconteceu quando outra equipe reproduziu a solução?',
  },
  {
    id: 'A2.1',
    criterio: 'A2',
    tipo: 'scale',
    texto: 'Qual é o estágio de adoção externa da solução?',
    opcoes: [
      {
        rotulo: 'Utilização exclusivamente interna confirmada',
        nota: 1,
        descricao: '',
      },
      {
        rotulo: 'Manifestação formal de interesse ou carta de intenção',
        nota: 2,
        descricao: '',
      },
      {
        rotulo: 'Projeto-piloto externo em execução',
        nota: 3,
        descricao: '',
      },
      {
        rotulo: 'Utilização regular por uma organização ou comunidade',
        nota: 4,
        descricao: '',
      },
      {
        rotulo: 'Utilização regular por múltiplas organizações ou comunidades',
        nota: 5,
        descricao: '',
      },
    ],
    como: 'Verificar se a solução está efetivamente sendo utilizada. Um contrato assinado sem implantação não comprova utilização real.',
    fontes: 'PNCP, portais de transparência, páginas de clientes, parceiros, relatórios de implantação e termos de cooperação.',
    n2: 'Quais implantações estão efetivamente em operação?',
  },
  {
    id: 'A2.2',
    criterio: 'A2',
    tipo: 'scale',
    texto: 'Existe continuidade na utilização da solução?',
    opcoes: [
      {
        rotulo: 'Uso encerrado, sem continuidade pública',
        nota: 1,
        descricao: '',
      },
      {
        rotulo: 'Uso pontual, citado uma única vez',
        nota: 2,
        descricao: '',
      },
      {
        rotulo: 'Uso periódico, citado em ocasiões diferentes',
        nota: 3,
        descricao: '',
      },
      {
        rotulo: 'Uso recorrente durante um ciclo completo, com fonte pública',
        nota: 4,
        descricao: '',
      },
      {
        rotulo: 'Renovação ou continuidade visível em ciclos sucessivos (aditivos, clientes que permanecem)',
        nota: 5,
        descricao: '',
      },
    ],
    como: 'Considerar o ciclo natural do produto ou serviço. Em fonte pública, observar renovação de contratos, publicações recorrentes e clientes que seguem aparecendo ao longo do tempo.',
    fontes: 'PNCP (aditivos e renovações), notícias, versões antigas do site (Wayback) e comunicados.',
    n2: 'Desde quando a solução possui utilização contínua?',
  },
  {
    id: 'A2.3',
    criterio: 'A2',
    tipo: 'scale',
    texto: 'Qual é a abrangência da operação?',
    opcoes: [
      {
        rotulo: 'Restrita à equipe desenvolvedora',
        nota: 1,
        descricao: '',
      },
      {
        rotulo: 'Grupo externo experimental',
        nota: 2,
        descricao: '',
      },
      {
        rotulo: 'Uma unidade ou território atendido',
        nota: 3,
        descricao: '',
      },
      {
        rotulo: 'Múltiplas unidades ou territórios na mesma região',
        nota: 4,
        descricao: '',
      },
      {
        rotulo: 'Operação em diferentes regiões ou mercados',
        nota: 5,
        descricao: '',
      },
    ],
    como: 'Escala auxiliar, sem duplicar a nota de adoção.',
    fontes: 'Relatórios de cobertura, parceiros e páginas institucionais.',
    n2: 'Quantas unidades estão efetivamente ativas?',
  },
  {
    id: 'A2.4',
    criterio: 'A2',
    tipo: 'scale',
    texto: 'Há sinais públicos de crescimento da adoção?',
    opcoes: [
      {
        rotulo: 'Sinal público de retração (perda de clientes, encerramento de unidades)',
        nota: 1,
        descricao: '',
      },
      {
        rotulo: 'Estabilidade pública, sem novos clientes ou locais',
        nota: 2,
        descricao: '',
      },
      {
        rotulo: 'Um novo cliente, contrato ou local anunciado no período',
        nota: 3,
        descricao: '',
      },
      {
        rotulo: 'Novos clientes, contratos ou locais anunciados em dois períodos seguidos',
        nota: 4,
        descricao: '',
      },
      {
        rotulo: 'Novos clientes, contratos ou locais em três ou mais períodos seguidos',
        nota: 5,
        descricao: '',
      },
    ],
    como: 'Comparar em fonte pública períodos equivalentes: lista de clientes no site (use o Wayback para ver versões antigas), notícias e contratos novos. Sem histórico público suficiente, manter pendente para a N2. Permitir Não se aplica para iniciativas de capacidade fixa, com justificativa.',
    fontes: 'Site e versões antigas (Wayback), notícias, PNCP, redes profissionais e comunicados.',
    n2: 'Como evoluiu a adoção da solução nos últimos ciclos?',
  },
  {
    id: 'A3.1',
    criterio: 'A3',
    tipo: 'scale',
    texto: 'A equipe possui as competências necessárias?',
    opcoes: [
      {
        rotulo: 'Competências essenciais comprovadamente ausentes',
        nota: 1,
        descricao: '',
      },
      {
        rotulo: 'Cobertura parcial com lacunas críticas',
        nota: 2,
        descricao: '',
      },
      {
        rotulo: 'Competências essenciais para a entrega atual',
        nota: 3,
        descricao: '',
      },
      {
        rotulo: 'Competências para desenvolvimento e implantação',
        nota: 4,
        descricao: '',
      },
      {
        rotulo: 'Competências para desenvolvimento, implantação, acompanhamento e melhoria contínua',
        nota: 5,
        descricao: '',
      },
    ],
    como: 'Registrar funções, sem registrar nomes pessoais. Investigar, conforme aplicabilidade: tecnologia, saúde, pesquisa científica, gestão, operação, regulatório, qualidade, comercial, produção e gestão comunitária.',
    fontes: 'Organograma, apresentação institucional e portfólio de projetos.',
    n2: 'Quais competências ainda precisam ser desenvolvidas ou contratadas?',
  },
  {
    id: 'A3.2',
    criterio: 'A3',
    tipo: 'scale',
    texto: 'Existe experiência comprovada no segmento?',
    opcoes: [
      {
        rotulo: 'Equipe iniciando no setor, conforme declaração explícita',
        nota: 1,
        descricao: '',
      },
      {
        rotulo: 'Formação relacionada sem experiência prática comprovada',
        nota: 2,
        descricao: '',
      },
      {
        rotulo: 'Experiência anterior em projeto do segmento',
        nota: 3,
        descricao: '',
      },
      {
        rotulo: 'Experiência em implantação equivalente',
        nota: 4,
        descricao: '',
      },
      {
        rotulo: 'Múltiplas implantações equivalentes com resultados documentados',
        nota: 5,
        descricao: '',
      },
    ],
    como: 'Considerar projetos concluídos e publicações. Não registrar nomes pessoais.',
    fontes: 'Portfólio institucional, projetos concluídos e publicações técnicas.',
    n2: 'Quais experiências anteriores contribuíram para a solução atual?',
  },
  {
    id: 'A3.3',
    criterio: 'A3',
    tipo: 'scale',
    texto: 'Existem parcerias que complementam a equipe?',
    opcoes: [
      {
        rotulo: 'Lacuna crítica confirmada sem apoio disponível',
        nota: 1,
        descricao: '',
      },
      {
        rotulo: 'Negociação inicial documentada',
        nota: 2,
        descricao: '',
      },
      {
        rotulo: 'Parceria formal com responsabilidades definidas',
        nota: 3,
        descricao: '',
      },
      {
        rotulo: 'Parceria ativa com atividades em execução',
        nota: 4,
        descricao: '',
      },
      {
        rotulo: 'Parceria ativa com resultados comprovados',
        nota: 5,
        descricao: '',
      },
    ],
    como: 'Tipos de parceiro: universidade, instituto de pesquisa, hospital, laboratório, indústria, incubadora, aceleradora, organização social, instituição governamental. Usar "Não se aplica" quando as competências estiverem integralmente cobertas internamente.',
    fontes: 'Convênios, termos de cooperação e páginas dos parceiros.',
    n2: 'Qual entrega concreta o parceiro realizou?',
  },
  {
    id: 'A3.4',
    criterio: 'A3',
    tipo: 'scale',
    texto: 'Há sinais públicos de que a operação não depende de uma só pessoa?',
    opcoes: [
      {
        rotulo: 'Tudo aparece ligado a uma única pessoa, sem outro nome ou função',
        nota: 1,
        descricao: '',
      },
      {
        rotulo: 'Poucas pessoas aparecem, sem sinal de substituto ou de manual',
        nota: 2,
        descricao: '',
      },
      {
        rotulo: 'Mais de uma pessoa aparece nas funções principais (site, perfis ou publicações)',
        nota: 3,
        descricao: '',
      },
      {
        rotulo: 'Funções principais divididas entre equipe e parceiros, com manual ou treinamento público',
        nota: 4,
        descricao: '',
      },
      {
        rotulo: 'Equipe e processos amplos, com certificação ou procedimento público',
        nota: 5,
        descricao: '',
      },
    ],
    como: 'A pesquisa pública só mostra sinais. Veja quem aparece em cada função principal. Não penalizar equipe pequena automaticamente. Sem sinal público, marcar A confirmar na N2.',
    fontes: 'Site, página da equipe, perfis profissionais públicos, manuais, treinamentos e certificações publicados.',
    n2: 'Como a operação continuaria na ausência de um responsável crítico?',
  },
  {
    id: 'A4.1',
    criterio: 'A4',
    tipo: 'class',
    texto: 'Qual é o enquadramento regulatório da solução?',
    opcoes: [
      {
        rotulo: 'Exigência regulatória identificada',
        nota: null,
        descricao: 'Há norma ou autoridade que exige registro, autorização ou notificação.',
      },
      {
        rotulo: 'Dispensa documentada',
        nota: null,
        descricao: 'Há documento oficial que indica que a solução é dispensada.',
      },
      {
        rotulo: 'Enquadramento em análise',
        nota: null,
        descricao: 'A organização ou a autoridade ainda analisa o enquadramento.',
      },
      {
        rotulo: 'Enquadramento indeterminado',
        nota: null,
        descricao: 'As informações disponíveis não permitem concluir.',
      },
      {
        rotulo: 'Não se aplica',
        nota: null,
        descricao: 'Não há enquadramento regulatório aplicável à natureza da solução.',
      },
    ],
    como: 'Não emitir conclusão jurídica automática. Registrar categoria do produto, finalidade de uso, autoridade competente, referência consultada, situação identificada e necessidade de revisão especializada.',
    fontes: 'ANVISA, consultas oficiais e documentação técnica recebida.',
    n2: 'Qual documento fundamenta o enquadramento da solução?',
  },
  {
    id: 'A4.2',
    criterio: 'A4',
    tipo: 'scale',
    texto: 'Qual é a situação das autorizações aplicáveis?',
    opcoes: [
      {
        rotulo: 'Impedimento formal comprovado para a atividade atual',
        nota: 1,
        descricao: '',
      },
      {
        rotulo: 'Exigência reconhecida sem providências confirmadas',
        nota: 2,
        descricao: '',
      },
      {
        rotulo: 'Processo de regularização protocolado',
        nota: 3,
        descricao: '',
      },
      {
        rotulo: 'Atividade autorizada com pendências não impeditivas documentadas',
        nota: 4,
        descricao: '',
      },
      {
        rotulo: 'Autorizações necessárias à fase atual vigentes e verificadas',
        nota: 5,
        descricao: '',
      },
    ],
    como: 'Respeitar o estágio atual de desenvolvimento. Não exigir autorização de comercialização de uma pesquisa inicial quando não for aplicável. Não presumir irregularidade por ausência de resultado na consulta. Encaminhar possíveis impedimentos para revisão humana.',
    fontes: 'Consultas oficiais, atos publicados, protocolos e autorizações.',
    n2: 'Quais autorizações cobrem a atividade atual e qual sua validade?',
  },
  {
    id: 'A4.3',
    criterio: 'A4',
    tipo: 'scale',
    texto: 'Existe estratégia de proteção da propriedade intelectual?',
    opcoes: [
      {
        rotulo: 'Lacuna de titularidade confirmada e sem tratamento',
        nota: 1,
        descricao: '',
      },
      {
        rotulo: 'Ativos identificados sem estratégia definida',
        nota: 2,
        descricao: '',
      },
      {
        rotulo: 'Estratégia de proteção ou licenciamento documentada',
        nota: 3,
        descricao: '',
      },
      {
        rotulo: 'Estratégia implementada',
        nota: 4,
        descricao: '',
      },
      {
        rotulo: 'Estratégia implementada com titularidade e acompanhamento comprovados',
        nota: 5,
        descricao: '',
      },
    ],
    como: 'Identificar: marca, patente, registro de software, desenho industrial, licenciamento, segredo industrial, cessão de direitos, licença aberta ou outro mecanismo. Não considerar automaticamente uma patente superior a um registro de software ou a outra estratégia adequada.',
    fontes: 'INPI, documentação de licenciamento e registros institucionais.',
    n2: 'Quem possui os direitos sobre a solução e como eles são protegidos?',
  },
  {
    id: 'A4.4',
    criterio: 'A4',
    tipo: 'scale',
    texto: 'Existem mecanismos de controle de qualidade?',
    opcoes: [
      {
        rotulo: 'Sinal público de que não há controle de qualidade',
        nota: 1,
        descricao: '',
      },
      {
        rotulo: 'Menção a qualidade sem certificado ou norma citada',
        nota: 2,
        descricao: '',
      },
      {
        rotulo: 'Norma ou boas práticas citadas publicamente (por exemplo BPF, ISO 9001)',
        nota: 3,
        descricao: '',
      },
      {
        rotulo: 'Certificação ou registro regulatório vigente e verificável',
        nota: 4,
        descricao: '',
      },
      {
        rotulo: 'Certificação vigente mais auditoria ou avaliação independente divulgada',
        nota: 5,
        descricao: '',
      },
    ],
    como: 'Investigar o que é público: certificações aplicáveis, registro em órgão regulador, normas seguidas e avaliações independentes. Procedimentos internos ficam para a N2.',
    fontes: 'Certificados, registros ANVISA/INMETRO, selos, relatórios públicos e auditorias divulgadas.',
    n2: 'Como as falhas são identificadas e como a eficácia das correções é avaliada?',
  },
  {
    id: 'A4.5',
    criterio: 'A4',
    tipo: 'scale',
    texto: 'Há sinais públicos de governança e proteção de dados?',
    opcoes: [
      {
        rotulo: 'Sem política de privacidade nem informação pública sobre o tratamento de dados',
        nota: 1,
        descricao: '',
      },
      {
        rotulo: 'Política de privacidade genérica, sem finalidade nem responsável',
        nota: 2,
        descricao: '',
      },
      {
        rotulo: 'Política com finalidades, responsável (encarregado) e canal para o titular dos dados',
        nota: 3,
        descricao: '',
      },
      {
        rotulo: 'Além da política, há selo ou certificação pública (por exemplo ISO 27001 ou 27701)',
        nota: 4,
        descricao: '',
      },
      {
        rotulo: 'Certificação vigente e relatório ou auditoria pública sobre proteção de dados',
        nota: 5,
        descricao: '',
      },
    ],
    como: 'Investigar o que é público: política de privacidade, finalidades, encarregado, canal do titular e certificações. Não classificar uma organização como legalmente conforme só pela existência de uma política. Usar Não se aplica se a solução não trata dados pessoais.',
    fontes: 'Site, política de privacidade, termos de uso, certificados e relatórios públicos de governança.',
    n2: 'Como a organização verifica a aplicação dos controles de proteção de dados?',
  },
  {
    id: 'A5.1',
    criterio: 'A5',
    tipo: 'multi',
    texto: 'Quais são as fontes de financiamento identificadas?',
    opcoes: [
      {
        rotulo: 'Recursos próprios',
        nota: null,
        descricao: '',
      },
      {
        rotulo: 'Receita operacional',
        nota: null,
        descricao: '',
      },
      {
        rotulo: 'Investimento privado',
        nota: null,
        descricao: '',
      },
      {
        rotulo: 'Investimento institucional',
        nota: null,
        descricao: '',
      },
      {
        rotulo: 'Subvenção econômica',
        nota: null,
        descricao: '',
      },
      {
        rotulo: 'Editais públicos',
        nota: null,
        descricao: '',
      },
      {
        rotulo: 'Bolsas de pesquisa',
        nota: null,
        descricao: '',
      },
      {
        rotulo: 'Financiamento bancário',
        nota: null,
        descricao: '',
      },
      {
        rotulo: 'Doações',
        nota: null,
        descricao: '',
      },
      {
        rotulo: 'Convênios',
        nota: null,
        descricao: '',
      },
      {
        rotulo: 'Repasses institucionais',
        nota: null,
        descricao: '',
      },
      {
        rotulo: 'Outra fonte',
        nota: null,
        descricao: '',
      },
      {
        rotulo: 'Não identificado',
        nota: null,
        descricao: '',
      },
    ],
    como: 'Marcar só o que aparece em fonte pública. Diferenciar inscrição, aprovação, contratação e execução. Não registrar valores em dinheiro. O que não aparece em fonte pública fica Não identificado e vai para a N2.',
    fontes: 'Finep, Funcap, CNPq, resultados de editais, portais governamentais e comunicados institucionais.',
    n2: 'Quais fontes de recursos estão efetivamente disponíveis?',
  },
  {
    id: 'A5.2',
    criterio: 'A5',
    tipo: 'scale',
    texto: 'Há sinais públicos de um modelo de sustentabilidade econômica?',
    opcoes: [
      {
        rotulo: 'Sinal público de que não há modelo de sustentação',
        nota: 1,
        descricao: '',
      },
      {
        rotulo: 'Modelo ainda não descrito em fonte pública',
        nota: 2,
        descricao: '',
      },
      {
        rotulo: 'Modelo descrito publicamente (venda, assinatura, licenciamento, serviço, contrato público, fomento)',
        nota: 3,
        descricao: '',
      },
      {
        rotulo: 'Modelo em funcionamento, com clientes, contratos ou apoios públicos identificados',
        nota: 4,
        descricao: '',
      },
      {
        rotulo: 'Modelo sustentado em mais de um ano, com histórico público',
        nota: 5,
        descricao: '',
      },
    ],
    como: 'Procurar no site e na imprensa como a empresa se sustenta: venda direta, assinatura, licenciamento, serviço, contratação pública, fomento ou modelo híbrido. Empresa financiada com recursos próprios pode alcançar a nota máxima. Se nada aparece em fonte pública, deixar para a N2.',
    fontes: 'Site, página de preços ou de clientes, notícias, portais de contratos públicos (PNCP) e resultados de editais.',
    n2: 'Como o modelo atual sustenta as atividades essenciais?',
  },
  {
    id: 'A5.3',
    criterio: 'A5',
    tipo: 'scale',
    texto: 'Há sinais públicos de continuidade financeira?',
    opcoes: [
      {
        rotulo: 'Comunicado ou notícia pública de encerramento ou de falta de recursos',
        nota: 1,
        descricao: '',
      },
      {
        rotulo: 'Depende de recurso anunciado e ainda não aprovado (por exemplo edital em análise)',
        nota: 2,
        descricao: '',
      },
      {
        rotulo: 'Recurso aprovado ou contratado cobre parte do próximo ciclo',
        nota: 3,
        descricao: '',
      },
      {
        rotulo: 'Recursos aprovados ou contratos vigentes cobrem as atividades essenciais',
        nota: 4,
        descricao: '',
      },
      {
        rotulo: 'Mais de uma fonte vigente e pública (contratos, fomento, receita)',
        nota: 5,
        descricao: '',
      },
    ],
    como: 'Usar só o que é público: resultado de edital, extrato de contrato, prazo de vigência. Não registrar valores em dinheiro. Sem sinal público, marcar A confirmar na N2.',
    fontes: 'Resultados de editais, extratos de contrato, portais governamentais e comunicados da empresa.',
    n2: 'Como a operação continuará caso a principal fonte de recursos seja interrompida?',
  },
  {
    id: 'B1.1',
    criterio: 'B1',
    tipo: 'class',
    texto: 'Qual é a vertical principal da solução?',
    opcoes: [
      {
        rotulo: 'V1 · Insumos Farmacêuticos Ativos',
        nota: null,
        descricao:
          'Produz ou desenvolve o que entra no medicamento ou na vacina: princípios ativos (IFA), biofármacos, vacinas, hemoderivados, fitoterápicos, excipientes e processos de síntese ou purificação. Não é: farmácia, distribuidora ou só embalagem.',
      },
      {
        rotulo: 'V2 · Reativos de Diagnóstico',
        nota: null,
        descricao:
          'Detecta ou mede algo em amostra do paciente: reagentes, kits, testes rápidos, biomarcadores, diagnóstico molecular, imunológico e laboratorial, e testes no ponto de cuidado. Não é: o aparelho de imagem (V3) nem o software que lê o resultado (V4).',
      },
      {
        rotulo: 'V3 · Insumos Médico-Hospitalares',
        nota: null,
        descricao:
          'Objeto físico usado no cuidado: dispositivos, equipamentos, materiais de consumo, EPI, órteses, próteses, implantes, curativos, tecnologia assistiva e aparelhos de imagem ou monitoramento. Não é: o software (V4) nem o teste de amostra (V2).',
      },
      {
        rotulo: 'V4 · Soluções Digitais',
        nota: null,
        descricao:
          'Software e dados que mudam o cuidado ou a gestão: prontuário, telessaúde, telemonitoramento, inteligência artificial, apoio à decisão, interoperabilidade, regulação, aplicativos e saúde conectada (IoT). Não é: site institucional nem sistema administrativo genérico.',
      },
      {
        rotulo: 'V5 · Inovação Social',
        nota: null,
        descricao:
          'Tecnologia social que amplia acesso e cuidado onde ele falta: atenção comunitária, populações vulneráveis, educação e promoção da saúde, agentes comunitários, modelos de atendimento e inclusão. Exige público e território definidos.',
      },
      {
        rotulo: 'V6 · Ciência de Fronteira',
        nota: null,
        descricao:
          'Pesquisa avançada com potencial de nova tecnologia em saúde, ainda em desenvolvimento: terapias avançadas (gênica e celular), genômica, nanotecnologia, biologia sintética, bioinformática, novos materiais e novas plataformas.',
      },
      {
        rotulo: 'ADJ · Saúde adjacente',
        nota: null,
        descricao:
          'Atua em saúde, mas fora das seis verticais: prestação de serviço de saúde (clínica, hospital, laboratório de rotina), distribuição, consultoria, bem-estar, nutrição e estética.',
      },
      {
        rotulo: 'OUT · Fora das verticais',
        nota: null,
        descricao: 'Não se enquadra nas verticais do Distrito nem tem relação direta com saúde.',
      },
      {
        rotulo: 'INDETERMINADA · Informação insuficiente',
        nota: null,
        descricao: 'As informações não permitem classificar. Leva a pergunta à N2.',
      },
    ],
    como: 'Identificar a função principal da solução. Não usar exclusivamente o CNAE. Chave de decisão, nesta ordem: (1) é medicamento, vacina ou o que entra neles? V1. (2) detecta algo em amostra do paciente? V2. (3) é objeto físico usado no cuidado? V3. (4) é software ou dado? V4. (5) amplia acesso para um público e território definidos? V5. (6) é pesquisa avançada ainda sem produto? V6. Se duas servirem, escolher a função que gera mais valor para o paciente e colocar a outra em B1.2.',
    fontes: 'Catálogo, descrição funcional, artigos científicos e materiais institucionais.',
    n2: 'Qual é a função central da solução no setor de saúde?',
  },
  {
    id: 'B1.2',
    criterio: 'B1',
    tipo: 'class',
    texto: 'Existe uma vertical secundária?',
    opcoes: [
      {
        rotulo: 'Nenhuma',
        nota: null,
        descricao: 'Não há uma segunda função relevante em outra vertical.',
      },
      {
        rotulo: 'V1 · Insumos Farmacêuticos Ativos',
        nota: null,
        descricao:
          'Produz ou desenvolve o que entra no medicamento ou na vacina: princípios ativos (IFA), biofármacos, vacinas, hemoderivados, fitoterápicos, excipientes e processos de síntese ou purificação. Não é: farmácia, distribuidora ou só embalagem.',
      },
      {
        rotulo: 'V2 · Reativos de Diagnóstico',
        nota: null,
        descricao:
          'Detecta ou mede algo em amostra do paciente: reagentes, kits, testes rápidos, biomarcadores, diagnóstico molecular, imunológico e laboratorial, e testes no ponto de cuidado. Não é: o aparelho de imagem (V3) nem o software que lê o resultado (V4).',
      },
      {
        rotulo: 'V3 · Insumos Médico-Hospitalares',
        nota: null,
        descricao:
          'Objeto físico usado no cuidado: dispositivos, equipamentos, materiais de consumo, EPI, órteses, próteses, implantes, curativos, tecnologia assistiva e aparelhos de imagem ou monitoramento. Não é: o software (V4) nem o teste de amostra (V2).',
      },
      {
        rotulo: 'V4 · Soluções Digitais',
        nota: null,
        descricao:
          'Software e dados que mudam o cuidado ou a gestão: prontuário, telessaúde, telemonitoramento, inteligência artificial, apoio à decisão, interoperabilidade, regulação, aplicativos e saúde conectada (IoT). Não é: site institucional nem sistema administrativo genérico.',
      },
      {
        rotulo: 'V5 · Inovação Social',
        nota: null,
        descricao:
          'Tecnologia social que amplia acesso e cuidado onde ele falta: atenção comunitária, populações vulneráveis, educação e promoção da saúde, agentes comunitários, modelos de atendimento e inclusão. Exige público e território definidos.',
      },
      {
        rotulo: 'V6 · Ciência de Fronteira',
        nota: null,
        descricao:
          'Pesquisa avançada com potencial de nova tecnologia em saúde, ainda em desenvolvimento: terapias avançadas (gênica e celular), genômica, nanotecnologia, biologia sintética, bioinformática, novos materiais e novas plataformas.',
      },
      {
        rotulo: 'ADJ · Saúde adjacente',
        nota: null,
        descricao:
          'Atua em saúde, mas fora das seis verticais: prestação de serviço de saúde (clínica, hospital, laboratório de rotina), distribuição, consultoria, bem-estar, nutrição e estética.',
      },
      {
        rotulo: 'OUT · Fora das verticais',
        nota: null,
        descricao: 'Não se enquadra nas verticais do Distrito nem tem relação direta com saúde.',
      },
      {
        rotulo: 'INDETERMINADA · Informação insuficiente',
        nota: null,
        descricao: 'As informações não permitem classificar. Leva a pergunta à N2.',
      },
    ],
    como: 'Use a mesma lista da vertical principal. Escolha só uma e que não seja a principal. Exige justificativa quando selecionada. Ter ou não ter secundária não dá nota própria nesta versão.',
    fontes: 'Catálogo, descrição funcional e materiais institucionais.',
    n2: 'Qual função secundária gera uma entrega adicional relevante?',
  },
  {
    id: 'B1.3',
    criterio: 'B1',
    tipo: 'class',
    texto: 'Qual é o nível de aderência à vertical principal?',
    opcoes: [
      {
        rotulo: 'Direta',
        nota: null,
        descricao:
          'A solução faz a função central da vertical: fabrica, desenvolve, opera ou presta aquilo que a vertical descreve.',
      },
      {
        rotulo: 'Complementar',
        nota: null,
        descricao:
          'A solução viabiliza quem faz a função central: fornece componente, serviço técnico, validação, logística especializada ou integração.',
      },
      {
        rotulo: 'Adjacente',
        nota: null,
        descricao: 'A solução é usada em saúde, mas atende a uma necessidade genérica, sem função específica na vertical.',
      },
      {
        rotulo: 'Sem aderência',
        nota: null,
        descricao: 'A solução está comprovadamente fora do escopo.',
      },
      {
        rotulo: 'Indeterminada',
        nota: null,
        descricao: 'As informações disponíveis não permitem classificação.',
      },
    ],
    como: 'A combinação entre B1.1 e B1.3 sugere a nota do critério B1. Direta 5, Complementar 4, Adjacente 2, Sem aderência 1 (régua provisória, a homologar). Na dúvida, marcar Indeterminada.',
    fontes: 'Catálogo, descrição funcional e materiais institucionais.',
    n2: 'Em qual atividade da vertical a solução atua diretamente?',
  },
  {
    id: 'B1.4',
    criterio: 'B1',
    tipo: 'scale',
    texto: 'Qual problema de saúde a solução pretende resolver?',
    opcoes: [
      {
        rotulo: 'Problema ainda em definição',
        nota: 1,
        descricao: '',
      },
      {
        rotulo: 'Problema genérico',
        nota: 2,
        descricao: '',
      },
      {
        rotulo: 'Problema e público identificados',
        nota: 3,
        descricao: '',
      },
      {
        rotulo: 'Problema contextualizado com evidências',
        nota: 4,
        descricao: '',
      },
      {
        rotulo: 'Problema dimensionado com indicadores e fontes confiáveis',
        nota: 5,
        descricao: '',
      },
    ],
    como: 'Escala auxiliar, sem duplicar a pontuação da matriz de verticais. Registrar problema, público afetado, contexto, território, indicador e fonte do indicador.',
    fontes: 'DATASUS, IBGE, Sesa Ceará, estudos científicos e apresentações.',
    n2: 'Quais dados demonstram a dimensão do problema identificado?',
  },
  {
    id: 'B3.1',
    criterio: 'B3',
    tipo: 'multi',
    texto: 'Quais necessidades do SUS a solução pode atender?',
    opcoes: [
      {
        rotulo: 'Redução de filas',
        nota: null,
        descricao: '',
      },
      {
        rotulo: 'Redução do tempo de espera',
        nota: null,
        descricao: '',
      },
      {
        rotulo: 'Ampliação do acesso',
        nota: null,
        descricao: '',
      },
      {
        rotulo: 'Redução de custos operacionais',
        nota: null,
        descricao: '',
      },
      {
        rotulo: 'Redução de desperdícios',
        nota: null,
        descricao: '',
      },
      {
        rotulo: 'Diagnóstico precoce',
        nota: null,
        descricao: '',
      },
      {
        rotulo: 'Prevenção de doenças',
        nota: null,
        descricao: '',
      },
      {
        rotulo: 'Segurança do paciente',
        nota: null,
        descricao: '',
      },
      {
        rotulo: 'Eficiência hospitalar',
        nota: null,
        descricao: '',
      },
      {
        rotulo: 'Gestão de estoques',
        nota: null,
        descricao: '',
      },
      {
        rotulo: 'Integração de informações',
        nota: null,
        descricao: '',
      },
      {
        rotulo: 'Assistência farmacêutica',
        nota: null,
        descricao: '',
      },
      {
        rotulo: 'Vigilância em saúde',
        nota: null,
        descricao: '',
      },
      {
        rotulo: 'Cobertura de regiões remotas',
        nota: null,
        descricao: '',
      },
      {
        rotulo: 'Melhoria da atenção primária',
        nota: null,
        descricao: '',
      },
      {
        rotulo: 'Apoio à decisão clínica',
        nota: null,
        descricao: '',
      },
      {
        rotulo: 'Formação de profissionais',
        nota: null,
        descricao: '',
      },
      {
        rotulo: 'Gestão de recursos',
        nota: null,
        descricao: '',
      },
      {
        rotulo: 'Outra necessidade',
        nota: null,
        descricao: '',
      },
      {
        rotulo: 'Sem aplicação identificada',
        nota: null,
        descricao: '',
      },
    ],
    como: 'Escolher a necessidade principal pela descrição pública da solução e relacionar com o plano de saúde ou indicador público. É potencial de aplicação, não prova de resultado.',
    fontes: 'Site da solução, planos de saúde estaduais e municipais, indicadores públicos (DATASUS) e notícias.',
    n2: 'Qual problema do SUS seria priorizado em uma primeira implantação?',
  },
  {
    id: 'B3.2',
    criterio: 'B3',
    tipo: 'multi',
    texto: 'Em qual ponto da rede a solução pode ser aplicada?',
    opcoes: [
      {
        rotulo: 'Atenção primária',
        nota: null,
        descricao: '',
      },
      {
        rotulo: 'Atenção especializada',
        nota: null,
        descricao: '',
      },
      {
        rotulo: 'Atenção hospitalar',
        nota: null,
        descricao: '',
      },
      {
        rotulo: 'Urgência e emergência',
        nota: null,
        descricao: '',
      },
      {
        rotulo: 'Apoio diagnóstico',
        nota: null,
        descricao: '',
      },
      {
        rotulo: 'Apoio terapêutico',
        nota: null,
        descricao: '',
      },
      {
        rotulo: 'Vigilância em saúde',
        nota: null,
        descricao: '',
      },
      {
        rotulo: 'Assistência farmacêutica',
        nota: null,
        descricao: '',
      },
      {
        rotulo: 'Gestão administrativa',
        nota: null,
        descricao: '',
      },
      {
        rotulo: 'Logística e infraestrutura',
        nota: null,
        descricao: '',
      },
      {
        rotulo: 'Saúde comunitária',
        nota: null,
        descricao: '',
      },
      {
        rotulo: 'Outro',
        nota: null,
        descricao: '',
      },
    ],
    como: 'Destacar o ponto de aplicação principal descrito publicamente. Complemento possível: prevenção, diagnóstico, tratamento, acompanhamento, reabilitação ou gestão.',
    fontes: 'Site da solução, materiais públicos de divulgação e registros de produto.',
    n2: 'Em qual unidade ou processo seria iniciada a implantação?',
  },
  {
    id: 'B3.3',
    criterio: 'B3',
    tipo: 'scale',
    texto: 'Há evidências públicas de benefícios para o SUS?',
    opcoes: [
      {
        rotulo: 'Estudo público mostrou ausência de benefício relevante',
        nota: 1,
        descricao: '',
      },
      {
        rotulo: 'Benefício apenas afirmado pela empresa, sem fonte ou indicador',
        nota: 2,
        descricao: '',
      },
      {
        rotulo: 'Benefício com indicador definido e fundamento técnico público',
        nota: 3,
        descricao: '',
      },
      {
        rotulo: 'Benefício medido e publicado (estudo, relatório de piloto ou artigo)',
        nota: 4,
        descricao: '',
      },
      {
        rotulo: 'Benefício publicado em operação real, com comparação (publicação científica ou relatório oficial)',
        nota: 5,
        descricao: '',
      },
    ],
    como: 'Classificar o benefício: assistencial, econômico, operacional, tecnológico, social, territorial ou epidemiológico. Só vale o que está publicado. Não exigir contrato com o SUS. Sem publicação, a nota fica baixa e a confirmação vai para a N2.',
    fontes: 'Artigos científicos, relatórios de pilotos, notícias, sites de secretarias de saúde e repositórios de pesquisa.',
    n2: 'Qual benefício foi mensurado e qual foi a referência de comparação?',
  },
  {
    id: 'B3.4',
    criterio: 'B3',
    tipo: 'scale',
    texto: 'Existe relacionamento comprovado com o SUS?',
    opcoes: [
      {
        rotulo: 'Ausência de relacionamento confirmada',
        nota: 1,
        descricao: '',
      },
      {
        rotulo: 'Contato institucional documentado',
        nota: 2,
        descricao: '',
      },
      {
        rotulo: 'Acordo ou projeto formal ainda sem execução',
        nota: 3,
        descricao: '',
      },
      {
        rotulo: 'Piloto em execução em serviço do SUS',
        nota: 4,
        descricao: '',
      },
      {
        rotulo: 'Utilização regular confirmada por instituição do SUS',
        nota: 5,
        descricao: '',
      },
    ],
    como: 'Escala auxiliar. Identificar o tipo: contrato, convênio, projeto-piloto, pesquisa, termo de cooperação, parceria institucional, prestação de serviço. Não confundir relacionamento institucional com impacto demonstrado.',
    fontes: 'PNCP, portais públicos, hospitais, secretarias e termos institucionais.',
    n2: 'Qual instituição confirma a utilização e em que estágio está a parceria?',
  },
  {
    id: 'B5.1',
    criterio: 'B5',
    tipo: 'class',
    texto: 'Onde estão localizadas a sede e a operação da empresa?',
    opcoes: [
      {
        rotulo: 'Sede no Ceará com operação local comprovada',
        nota: null,
        descricao: '',
      },
      {
        rotulo: 'Sede no Ceará com operação exclusivamente externa confirmada',
        nota: null,
        descricao: '',
      },
      {
        rotulo: 'Sede fora do Ceará com operação local comprovada',
        nota: null,
        descricao: '',
      },
      {
        rotulo: 'Sede e operação fora do Ceará',
        nota: null,
        descricao: '',
      },
      {
        rotulo: 'Sede identificada e operação desconhecida',
        nota: null,
        descricao: '',
      },
    ],
    como: 'A sede cadastral não comprova automaticamente operação efetiva. Registrar município e UF da sede, município e UF de operação, filial, unidade produtiva e equipe local.',
    fontes: 'CNPJ, Receita Federal, páginas institucionais e relatórios operacionais.',
    n2: 'Quais atividades são efetivamente desenvolvidas no Ceará?',
  },
  {
    id: 'B5.2',
    criterio: 'B5',
    tipo: 'multi',
    texto: 'Existem vínculos com o ecossistema cearense?',
    opcoes: [
      {
        rotulo: 'Universidade',
        nota: null,
        descricao: '',
      },
      {
        rotulo: 'Instituto de pesquisa',
        nota: null,
        descricao: '',
      },
      {
        rotulo: 'Hospital',
        nota: null,
        descricao: '',
      },
      {
        rotulo: 'Laboratório',
        nota: null,
        descricao: '',
      },
      {
        rotulo: 'Incubadora',
        nota: null,
        descricao: '',
      },
      {
        rotulo: 'Aceleradora',
        nota: null,
        descricao: '',
      },
      {
        rotulo: 'Empresa local',
        nota: null,
        descricao: '',
      },
      {
        rotulo: 'Fornecedor local',
        nota: null,
        descricao: '',
      },
      {
        rotulo: 'Órgão público',
        nota: null,
        descricao: '',
      },
      {
        rotulo: 'Organização social',
        nota: null,
        descricao: '',
      },
      {
        rotulo: 'Comunidade',
        nota: null,
        descricao: '',
      },
      {
        rotulo: 'Equipe operacional local',
        nota: null,
        descricao: '',
      },
      {
        rotulo: 'Outra instituição',
        nota: null,
        descricao: '',
      },
      {
        rotulo: 'Ausência de vínculo confirmada',
        nota: null,
        descricao: '',
      },
    ],
    como: 'Registrar tipo de instituição, natureza do relacionamento, situação do vínculo, resultado produzido, evidência e município. Não atribuir maior pontuação pela quantidade de funcionários ou parceiros.',
    fontes: 'Convênios, projetos, publicações dos parceiros e páginas institucionais.',
    n2: 'Quais resultados concretos foram produzidos pelas parcerias locais?',
  },
  {
    id: 'B5.3',
    criterio: 'B5',
    tipo: 'scale',
    texto: 'Qual é o estágio de implantação ou expansão no Ceará?',
    opcoes: [
      {
        rotulo: 'Ausência confirmada de operação e de planos locais',
        nota: 1,
        descricao: '',
      },
      {
        rotulo: 'Intenção documentada sem planejamento estruturado',
        nota: 2,
        descricao: '',
      },
      {
        rotulo: 'Planejamento com atividade, município e prazo definidos',
        nota: 3,
        descricao: '',
      },
      {
        rotulo: 'Implantação iniciada ou piloto em execução',
        nota: 4,
        descricao: '',
      },
      {
        rotulo: 'Operação regular comprovada no Ceará',
        nota: 5,
        descricao: '',
      },
    ],
    como: 'Considerar operação consolidada como implantação concluída. Procurar em fonte pública município, parceiro ou prazo no Ceará. Não penalizar empresas de outros estados só pela localização.',
    fontes: 'Notícias, sites de prefeituras e secretarias, PNCP, comunicados de parceiros locais e redes profissionais.',
    n2: 'Qual é o próximo marco de implantação ou continuidade no Ceará?',
  },
];
