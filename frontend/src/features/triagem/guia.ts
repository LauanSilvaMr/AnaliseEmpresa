export const CRIT_TXT: Record<string, { q: string; d: string; tip: string }> = {
  A1: {
    q: 'A solução já funciona de verdade?',
    d: 'Este bloco mostra em que fase está o desenvolvimento: se é só ideia, se já foi testada e se existe prova de que funciona. Vale para produto, serviço, processo e programa social.',
    tip: 'Comece pelo site e pelos vídeos da empresa. Depois procure artigos e relatórios que confirmem o que ela diz.',
  },
  A2: {
    q: 'Alguém já usa a solução?',
    d: 'Aqui você procura sinais de que a solução saiu do papel: quem usa, há quanto tempo, em quantos lugares e se o uso está crescendo.',
    tip: 'Procure o nome de clientes e parceiros em outra fonte, como notícia, PNCP ou página do próprio cliente.',
  },
  A3: {
    q: 'A equipe consegue entregar?',
    d: 'Este bloco avalia se as pessoas e os parceiros têm as competências para fazer a solução funcionar e continuar funcionando.',
    tip: 'Registre funções (técnica, saúde, gestão…), nunca nomes. Use a página de equipe e os perfis profissionais públicos.',
  },
  A4: {
    q: 'Está dentro das regras e protegida?',
    d: 'Aqui você verifica o que a lei exige para a solução (registro, autorização, qualidade, dados) e se a criação está protegida.',
    tip: 'Consulte ANVISA e INPI pelo nome e pelo CNPJ. Ausência de resultado não prova irregularidade: marque "Não encontrado".',
  },
  A5: {
    q: 'Como a iniciativa se sustenta?',
    d: 'Este bloco olha de onde vem o dinheiro e se a empresa consegue continuar funcionando, sem pedir valores.',
    tip: 'Registre o tipo de fonte (edital, venda, doação), não o valor. Resultados de editais são públicos.',
  },
  B1: {
    q: 'Em qual área do Distrito ela se encaixa?',
    d: 'Aqui você classifica a solução em uma das seis verticais do Distrito e diz o quanto ela se encaixa. É a parte central do Alinhamento.',
    tip: 'Pense na função principal da solução, não no CNAE. Escolha uma vertical principal e, se houver, uma secundária.',
  },
  B3: {
    q: 'Como ela pode ajudar o SUS?',
    d: 'Este bloco mostra que problema do SUS a solução atende, em que ponto da rede ela entra e se já há prova de benefício. Não é preciso ter contrato com o SUS.',
    tip: 'Use planos de saúde, relatórios públicos e indicadores. Potencial de impacto também conta.',
  },
  B5: {
    q: 'Qual a ligação com o Ceará?',
    d: 'Aqui você vê onde a empresa está, com quem se relaciona no estado e em que fase está a operação local.',
    tip: 'A sede no CNPJ não prova operação. Procure equipe, filial, parceiros e projetos locais. Não penalize empresas de fora só por isso.',
  },
};
export const EX: Record<string, { s: string; steps: string[]; ex: string; ev: string; trl?: string[] }> = {
  'A1.1': {
    s: 'Em que fase de desenvolvimento a solução está hoje, e o que prova isso? Marque o nível mais alto que dá para comprovar, não o que a empresa promete para depois.',
    steps: [
      'Leia a descrição da solução no site e no material enviado.',
      'Procure vídeo, relatório, artigo ou ficha técnica que mostre o que já foi feito.',
      'Marque o maior nível que tem prova. Se houver dúvida entre dois, escolha o menor.',
    ],
    ex: 'O site mostra um vídeo do aplicativo funcionando e um relatório de piloto em uma UBS: isso aponta para o nível 7. Se só existe a apresentação com os planos, são os níveis 1 ou 2.',
    ev: 'Marcar o nível pela intenção ("vamos lançar em 2027") em vez de pelo que já existe.',
    trl: [
      'Só a ideia ou o princípio científico. Programa social: o desejo de atender um grupo.',
      'Há projeto, desenho ou protocolo escrito, mas nada testado.',
      'Um teste inicial mostrou que o princípio funciona, em bancada ou com poucas pessoas.',
      'Existe protótipo ou versão inicial funcionando em ambiente de teste.',
      'Testada em condições parecidas com as reais, com dados ou usuários de verdade.',
      'Funcionando e demonstrada a quem vai usar, em ambiente muito parecido com o final.',
      'Em uso no ambiente real (serviço de saúde, comunidade), em escala de piloto.',
      'Versão final pronta, com registros, validações ou autorizações que o caso exige.',
      'Usada em rotina, em escala real, com resultados comprovados.',
    ],
  },
  'A1.2': {
    s: 'Alguém de fora da empresa já testou e confirmou que a solução funciona?',
    steps: [
      'Procure relatórios de teste, laudos e artigos que citem a solução.',
      'Veja quem fez o teste: a própria empresa ou uma instituição independente.',
      'Marque o nível pela evidência mais forte que você encontrou.',
    ],
    ex: 'Um laudo de universidade confirmando a precisão de um teste rápido é validação externa independente.',
    ev: 'Tratar o teste feito pela própria empresa como se fosse validação independente.',
  },
  'A1.3': {
    s: 'O que a empresa entrega a quem usa: um programa, um aparelho, um reagente, um insumo, um serviço ou uma ação com a comunidade?',
    steps: [
      'Leia a página principal e o catálogo.',
      'Pergunte: o que o cliente recebe nas mãos?',
      'Marque a entrega principal. Se houver mais de uma, escolha a que mais gera resultado.',
    ],
    ex: 'Uma cooperativa que produz fitoterápicos entrega "processo industrial ou fabricação". Um aplicativo de teleconsulta entrega "software".',
    ev: 'Escolher pela área da empresa (saúde) e não pelo que ela entrega.',
  },
  'A1.4': {
    s: 'A empresa tem números que mostram o desempenho da solução?',
    steps: [
      'Procure fichas técnicas, bulas e relatórios com números.',
      'Anote o indicador, a unidade e o período (sem dados pessoais).',
      'Veja se há comparação com algo que já existe.',
    ],
    ex: '"Sensibilidade de 95% em 300 amostras" é resultado documentado. "Alta precisão" sem número é só texto.',
    ev: 'Aceitar adjetivos ("excelente", "inovador") como se fossem indicadores.',
  },
  'A1.5': {
    s: 'A solução consegue ser repetida em outro lugar ou por outra equipe, mantendo o resultado?',
    steps: [
      'Procure manual, protocolo ou guia de implantação.',
      'Veja se já foi implantada em mais de um lugar.',
      'Compare os resultados entre os lugares.',
    ],
    ex: 'Um programa comunitário que funcionou em dois bairros com o mesmo roteiro mostra replicação comprovada.',
    ev: 'Confundir "vender para vários clientes" com "reproduzir o mesmo resultado".',
  },
  'A2.1': {
    s: 'Quem está usando a solução fora da empresa, e qual a prova?',
    steps: [
      'Procure clientes, pilotos e parceiros citados.',
      'Confirme cada nome em outra fonte (notícia, PNCP, página do cliente).',
      'Marque o estágio mais forte que você confirmou.',
    ],
    ex: 'Um contrato publicado no PNCP e uma notícia sobre a implantação na secretaria mostram uso real. Só um logotipo no site não prova nada.',
    ev: 'Contar contrato assinado como uso real. Contrato sem implantação não comprova utilização.',
  },
  'A2.2': {
    s: 'O uso continua ao longo do tempo ou foi só uma vez?',
    steps: [
      'Procure renovações, aditivos e relatórios periódicos.',
      'Veja há quanto tempo a solução é usada.',
      'Considere o ciclo natural do produto (mensal, anual, por safra).',
    ],
    ex: 'Um contrato renovado por dois anos seguidos indica continuidade em ciclos sucessivos.',
    ev: 'Comparar ciclos diferentes: um serviço anual com um mensal.',
  },
  'A2.3': {
    s: 'Em quantos lugares ou regiões a solução funciona?',
    steps: [
      'Procure municípios, unidades e organizações atendidas.',
      'Anote os números separadamente (municípios, estados, unidades).',
      'Marque a abrangência que está comprovada.',
    ],
    ex: 'Atender duas UBS na mesma cidade é "mais de uma unidade na mesma região".',
    ev: 'Somar a abrangência desta pergunta com a adoção da A2.1: aqui é só a escala geográfica. Esta pergunta não entra no cálculo.',
  },
  'A2.4': {
    s: 'O número de usuários, clientes ou atendimentos está crescendo?',
    steps: [
      'Procure relatórios de períodos diferentes.',
      'Compare períodos iguais (ano com ano).',
      'Sem histórico suficiente, deixe como pendente. Se a capacidade for fixa, use "Não se aplica" com justificativa.',
    ],
    ex: 'O relatório de 2023 cita 5 unidades e o de 2024 cita 9: crescimento em uma comparação.',
    ev: 'Concluir crescimento com um único dado, sem ponto de comparação.',
  },
  'A3.1': {
    s: 'A equipe tem as habilidades que a solução precisa para dar certo?',
    steps: [
      'Liste as funções necessárias: técnica, saúde, gestão, regulatório, comercial, produção…',
      'Veja no site e nos perfis públicos quais estão cobertas.',
      'Marque o nível que cobre a entrega atual e o crescimento. Registre funções, nunca nomes.',
    ],
    ex: 'Uma startup com desenvolvedor, médica e gestora cobre técnica, saúde e gestão. Se falta quem cuide do registro na ANVISA, há lacuna regulatória.',
    ev: 'Registrar o nome das pessoas. Anote só as funções.',
  },
  'A3.2': {
    s: 'A equipe já fez algo parecido antes, no mesmo tipo de solução?',
    steps: [
      'Procure projetos concluídos e implantações anteriores.',
      'Veja se a experiência é no mesmo segmento.',
      'Marque o nível pela experiência comprovada.',
    ],
    ex: 'Uma equipe que já implantou um sistema em outros hospitais tem "experiência em implantação equivalente".',
    ev: 'Considerar só o título acadêmico como experiência prática.',
  },
  'A3.3': {
    s: 'Parceiros (universidade, hospital, indústria…) ajudam a cobrir o que a equipe não faz?',
    steps: [
      'Procure convênios, termos e páginas dos parceiros.',
      'Veja o que o parceiro entrega de fato.',
      'Se a equipe já cobre tudo internamente, use "Não se aplica" com justificativa.',
    ],
    ex: 'Um termo de cooperação com a universidade e um artigo em conjunto indicam parceria ativa com resultados.',
    ev: 'Contar uma carta de apoio como se fosse parceria em execução.',
  },
  'A3.4': {
    s: 'Aparece mais de uma pessoa nas funções principais?',
    steps: [
      'Veja no site e nos perfis públicos quem aparece em cada função.',
      'Procure manuais, treinamentos ou certificações publicados.',
      'Sem sinal público, marque A confirmar na N2.',
    ],
    ex: 'Um manual de operação e dois técnicos treinados mostram que a continuidade não depende de uma pessoa.',
    ev: 'Penalizar equipe pequena automaticamente. Equipe pequena não é, por si só, dependência.',
  },
  'A4.1': {
    s: 'A solução precisa de registro ou autorização? Qual é a situação?',
    steps: [
      'Descubra a categoria do produto e para que ele é usado.',
      'Consulte a ANVISA e a norma aplicável.',
      'Marque a situação. Na dúvida, marque "indeterminado" e peça revisão especializada.',
    ],
    ex: 'Um software que apoia decisão clínica pode ter exigência regulatória. Um programa comunitário de educação normalmente não tem.',
    ev: 'Dar parecer jurídico. A N1 só registra o que encontrou.',
  },
  'A4.2': {
    s: 'As autorizações que a solução precisa já estão em dia?',
    steps: [
      'Veja o que a fase atual exige (pesquisa inicial exige menos que venda).',
      'Consulte registros e protocolos publicados.',
      'Marque a situação mais forte que você verificou.',
    ],
    ex: 'Registro ativo na ANVISA, consultado e datado, é "autorizações vigentes e verificadas".',
    ev: 'Presumir irregularidade porque a consulta não trouxe resultado. Nesse caso, use "Não encontrado".',
  },
  'A4.3': {
    s: 'A empresa protegeu o que criou (patente, marca, registro de software, licença)?',
    steps: [
      'Busque no INPI pelo nome da empresa e pelo CNPJ.',
      'Anote o tipo de proteção encontrado.',
      'Considere também licenciamento, segredo industrial e licença aberta.',
    ],
    ex: 'Um registro de programa de computador no INPI e a marca depositada mostram estratégia implementada.',
    ev: 'Achar que patente vale mais que qualquer outra estratégia. Depende do caso.',
  },
  'A4.4': {
    s: 'Existe controle de qualidade, com procedimentos e registros?',
    steps: [
      'Procure certificados, manuais e procedimentos.',
      'Veja se são aplicados com registros, não só descritos.',
      'Veja se alguém independente já auditou.',
    ],
    ex: 'Certificado ISO 13485 e relatório de auditoria independente indicam controles com eficácia confirmada.',
    ev: 'Aceitar um manual sem nenhum registro de uso como controle em funcionamento.',
  },
  'A4.5': {
    s: 'A empresa cuida dos dados que trata (privacidade, acesso, incidentes)?',
    steps: [
      'Procure política de privacidade, responsável e canal do titular.',
      'Veja se há selo ou certificação pública.',
      'Se a solução não trata dados pessoais, use "Não se aplica" com justificativa.',
    ],
    ex: 'Uma política publicada e um encarregado de dados identificado são "responsabilidades e processos documentados".',
    ev: 'Dizer que está "em conformidade com a LGPD" só porque existe uma política.',
  },
  'A5.1': {
    s: 'De onde vem o dinheiro da iniciativa? Marque todas as fontes que encontrou.',
    steps: [
      'Procure resultados de editais (Finep, Funcap, CNPq) e notícias.',
      'Diferencie inscrição, aprovação, contratação e recebimento.',
      'Marque só as fontes comprovadas. Nunca registre valores.',
    ],
    ex: 'Aprovação no edital Centelha e receita de venda direta: marque "Editais públicos" e "Receita operacional".',
    ev: 'Registrar o valor recebido. Só o tipo da fonte é necessário.',
  },
  'A5.2': {
    s: 'A empresa tem um jeito claro de se manter funcionando?',
    steps: [
      'Identifique o modelo: venda, assinatura, licença, contrato público, doação, fomento.',
      'Veja se está só descrito ou já funciona com recursos comprovados.',
      'Empresa financiada só com recursos próprios também pode ter nota máxima.',
    ],
    ex: 'Assinaturas ativas há dois anos mostram sustentabilidade em ciclos sucessivos.',
    ev: 'Dar nota baixa só porque a empresa não tem investidor.',
  },
  'A5.3': {
    s: 'Há sinal público de que a empresa continua no próximo ciclo?',
    steps: [
      'Procure resultado de edital, extrato de contrato e prazo de vigência.',
      'Veja se as atividades essenciais parecem cobertas.',
      'Sem sinal público, marque A confirmar na N2.',
    ],
    ex: 'Um convênio vigente por mais 12 meses e contrato de venda renovado cobrem o próximo ciclo.',
    ev: 'Supor continuidade sem nenhum documento de vigência.',
  },
  'B1.1': {
    s: 'Em qual das seis áreas do Distrito a função principal da solução se encaixa?',
    steps: [
      'Leia a descrição da solução e identifique o que ela faz de mais importante.',
      'Siga a chave de decisão da pergunta: medicamento ou vacina, depois diagnóstico, objeto físico, software, acesso social e por fim pesquisa avançada.',
      'Marque só uma. Se nenhuma servir, use "Saúde adjacente", "Fora das verticais" ou "Indeterminada".',
    ],
    ex: 'Um aplicativo de telemonitoramento de pacientes crônicos é V4 · Soluções Digitais. Um kit de teste rápido para dengue é V2 · Reativos de Diagnóstico. Uma terapia celular em fase de pesquisa é V6 · Ciência de Fronteira.',
    ev: 'Classificar só pelo CNAE da empresa.',
  },
  'B1.2': {
    s: 'A solução também tem uma segunda função, em outra vertical? Esta pergunta é opcional.',
    steps: [
      'Veja se há uma entrega adicional relevante, além da principal.',
      'Escolha só uma vertical e que seja diferente da principal.',
      'Justifique a escolha e informe a aderência dela na pergunta B1.3. Com uma vertical só, a nota máxima da B1 é 4. Com secundária Direta ou Complementar, chega a 5.',
    ],
    ex: 'Uma plataforma digital (V4) que também produz reagentes (V2) pode ter V2 como secundária.',
    ev: 'Marcar a secundária só para melhorar a nota, sem entrega real. Ela exige justificativa e aderência.',
  },
  'B1.3': {
    s: 'A solução faz a função central da vertical escolhida, ajuda quem faz, ou é só usada em saúde?',
    steps: [
      'Releia a vertical principal escolhida.',
      'Pergunte: a solução faz a função central dessa vertical?',
      'Marque direta, complementar ou adjacente. O sistema cruza com B1.1 e sugere a nota.',
    ],
    ex: 'Uma empresa que fabrica o reagente é "direta" em V2. Uma que só distribui reagentes é "complementar".',
    ev: 'Escolher "direta" por otimismo. Na dúvida, marque "Indeterminada" e leve para a N2.',
  },
  'B1.4': {
    s: 'O problema de saúde que a empresa quer resolver está bem explicado?',
    steps: [
      'Procure o problema em uma frase e quem sofre com ele.',
      'Veja se há número e fonte (DATASUS, IBGE, Sesa).',
      'Marque o nível de clareza que você encontrou.',
    ],
    ex: '"Atraso no diagnóstico de hipertensão em adultos da atenção básica, com dados da Sesa" é problema dimensionado.',
    ev: 'Aceitar "melhorar a saúde de todos" como problema claro. Esta pergunta não entra no cálculo.',
  },
  'B3.1': {
    s: 'Que necessidades do SUS essa solução pode atender? Marque todas que fizerem sentido.',
    steps: [
      'Leia a descrição da solução.',
      'Marque as necessidades que ela realmente atende, com a justificativa.',
      'Se houver uma principal, destaque-a na justificativa.',
    ],
    ex: 'Um sistema de agendamento pode atender "redução de filas" e "redução do tempo de espera".',
    ev: 'Marcar tudo. Marque só o que a solução faz de fato.',
  },
  'B3.2': {
    s: 'Em que ponto da rede de saúde a solução pode ser aplicada?',
    steps: [
      'Pense em onde a solução seria instalada ou usada.',
      'Marque os pontos que se aplicam e destaque o principal.',
      'Se quiser, anote se é prevenção, diagnóstico, tratamento, acompanhamento, reabilitação ou gestão.',
    ],
    ex: 'Um teste rápido usado em UBS entra em "Atenção primária" e em "Apoio diagnóstico".',
    ev: 'Marcar a rede inteira por não ter conferido o fluxo de atendimento.',
  },
  'B3.3': {
    s: 'Existe prova de que a solução traz benefício ao SUS? Contrato não é obrigatório.',
    steps: [
      'Procure estudos, pilotos e indicadores de resultado.',
      'Veja se o benefício foi só imaginado ou realmente medido.',
      'Anote o tipo de benefício: assistencial, econômico, operacional, social, territorial…',
    ],
    ex: 'Um piloto que reduziu o tempo de espera em 20% numa UBS é benefício mensurado em ambiente relevante.',
    ev: 'Exigir contrato com o SUS para reconhecer potencial de impacto.',
  },
  'B3.4': {
    s: 'A empresa já tem relacionamento formal com o SUS?',
    steps: [
      'Procure contratos, convênios, pilotos e termos no PNCP e em portais públicos.',
      'Marque o tipo de relação.',
      'Não confunda relacionamento com impacto já demonstrado.',
    ],
    ex: 'Um piloto em andamento numa secretaria municipal é "piloto em execução em serviço do SUS".',
    ev: 'Tratar uma reunião ou visita como contrato. Esta pergunta não entra no cálculo.',
  },
  'B5.1': {
    s: 'Onde fica a sede e onde a empresa realmente trabalha?',
    steps: [
      'Veja o município e a UF no CNPJ.',
      'Procure sinais de operação: equipe, filial, unidade produtiva, atendimento.',
      'Marque a opção que combina sede e operação.',
    ],
    ex: 'Sede em São Paulo com uma equipe técnica e um piloto em Fortaleza: "sede fora do Ceará com operação local comprovada".',
    ev: 'Supor que a sede cadastral prova operação.',
  },
  'B5.2': {
    s: 'A empresa se relaciona com universidades, hospitais, empresas e outras instituições do Ceará?',
    steps: [
      'Procure convênios, projetos e publicações dos parceiros.',
      'Marque os tipos de instituição com vínculo comprovado.',
      'Registre a natureza do vínculo e o resultado produzido.',
    ],
    ex: 'Projeto com a UFC e piloto num hospital de Fortaleza: marque "Universidade" e "Hospital".',
    ev: 'Dar mais peso à quantidade de parceiros ou de funcionários. O que importa é o resultado concreto.',
  },
  'B5.3': {
    s: 'Em que fase está a presença da empresa no Ceará: nenhuma, planejada, em implantação ou em operação?',
    steps: [
      'Procure cronogramas, termos de instalação e projetos locais.',
      'Veja se há atividade, município e prazo definidos.',
      'Empresa de outro estado com operação consolidada aqui conta como implantação concluída.',
    ],
    ex: 'Um piloto em andamento em Sobral é "implantação iniciada ou piloto em execução".',
    ev: 'Penalizar uma empresa de outro estado só por estar fora do Ceará.',
  },
};
export const GUIA = [
  ['1', 'Pesquise só na mesa', 'Use fontes públicas. Nesta etapa não há contato com a empresa.'],
  ['2', 'Leia a pergunta simples', 'Cada pergunta tem uma versão em palavras simples e um passo a passo.'],
  ['3', 'Escolha o que dá para provar', 'Marque a alternativa que a evidência sustenta, não a que a empresa promete.'],
  [
    '4',
    'Diga a situação da pesquisa',
    'Comprovado, Declarado, Não encontrado, A confirmar na N2, Divergente ou Não se aplica.',
  ],
  ['5', 'Sem dados pessoais nem valores', 'Registre funções, não nomes. Registre o tipo de fonte, não o dinheiro.'],
  ['6', 'Pendência não é nota zero', 'O que não foi encontrado vai para a N2 e não derruba a nota.'],
];
export const SIMPLE: Record<string, string> = {
  'A1.1':
    'Pense numa escada de 1 a 9. Embaixo está só a ideia; no meio, um protótipo testado; em cima, a solução pronta e usada todo dia. Descubra em que degrau a solução está hoje, olhando o que já existe e não o que a empresa pretende fazer. Se você só achou a ideia no papel, marque os primeiros degraus. Se achou vídeo, relatório ou teste de verdade, suba.',
  'A1.2':
    'Aqui a pergunta é: alguém que não trabalha na empresa já conferiu se a solução funciona? Pode ser uma universidade, um laboratório, um hospital ou um órgão público. Teste feito só pela própria empresa vale menos. Procure um laudo, um artigo ou um relatório assinado por outra instituição.',
  'A1.3':
    'Responda com uma palavra o que a empresa entrega a quem a contrata: um programa de computador, um aparelho, um produto de laboratório, um insumo, um serviço ou uma ação junto à comunidade. Não é a área da empresa. É o que chega às mãos do cliente.',
  'A1.4':
    'Veja se a empresa mostra números de que a solução dá resultado: quantas pessoas atendeu, quanto tempo economizou, quantos acertos teve. Palavras bonitas como "excelente" não contam. Precisa ter número, unidade e período, e quanto mais ele puder ser conferido, melhor.',
  'A1.5':
    'Pergunte: se outra equipe, em outro lugar, usar a solução do mesmo jeito, ela vai dar o mesmo resultado? Procure um manual, um passo a passo ou uma implantação que já foi repetida em mais de um lugar. Vender para muita gente não é o mesmo que repetir o resultado.',
  'A2.1':
    'Procure quem está usando a solução de verdade, fora da empresa: um cliente, um hospital, uma prefeitura, uma comunidade. Confirme em outra fonte, como uma notícia ou um contrato público. Só o logotipo de um cliente no site não prova nada. Contrato assinado também não, se ninguém começou a usar.',
  'A2.2':
    'Veja se o uso continua com o tempo. Um cliente que renovou o contrato, ou um programa que segue funcionando há anos, mostra que a solução é útil de verdade. Quem usou uma vez e parou mostra o contrário. Compare só coisas parecidas: um serviço anual com outro anual.',
  'A2.3':
    'Conte em quantos lugares a solução já funciona: bairros, municípios, estados ou unidades de saúde. Anote cada número separado. Esta pergunta só ajuda a entender o tamanho da atuação e não entra na nota.',
  'A2.4':
    'Veja se o número de pessoas ou clientes atendidos está subindo. Para saber isso, você precisa de pelo menos dois momentos para comparar, por exemplo o relatório de um ano e o do ano seguinte. Com um único número, não dá para dizer se cresceu. Nesse caso, deixe como pendente.',
  'A3.1':
    'Pense no que é preciso para a solução funcionar: quem programa ou fabrica, quem entende de saúde, quem cuida das regras, quem vende, quem toca o dia a dia. Veja quais dessas funções a equipe já tem. Escreva só a função, nunca o nome da pessoa.',
  'A3.2':
    'A equipe já fez algo parecido antes? Procure projetos concluídos no mesmo tipo de solução, como implantações em hospitais ou programas em comunidades. Experiência de verdade vale mais que diploma.',
  'A3.3':
    'Veja se a empresa tem parceiros que completam o que ela não faz sozinha, como uma universidade, um hospital ou uma indústria. Conte só parceria que está funcionando, com termo, projeto ou resultado. Carta de apoio sozinha não conta. Se a equipe faz tudo sozinha, marque "Não se aplica".',
  'A3.4':
    'Veja quem aparece nas funções principais da empresa. Se tudo gira em torno de uma pessoa só, a operação é frágil. Procure mais de um nome, manuais, treinamentos ou certificações públicas. Equipe pequena não é problema por si só. Sem sinal público, deixe para a N2.',
  'A4.1':
    'Descubra se a solução precisa de alguma autorização para existir, como um registro na ANVISA. Isso depende do que ela faz e de como é usada. Aqui você só anota o que encontrou. Quem decide se está certo ou errado é um especialista, na etapa seguinte.',
  'A4.2':
    'Se a solução precisa de autorização, veja se ela já tem e se está valendo. Consulte os sites oficiais e anote a data da consulta. Se a consulta não achou nada, isso não quer dizer que está errado. Marque "Não encontrado" e leve para a conversa.',
  'A4.3':
    'Veja se a empresa protegeu o que criou: patente, marca, registro do programa ou uma licença. Busque no site do INPI pelo nome da empresa e pelo CNPJ. Cada solução se protege de um jeito. Ter patente não é obrigatório.',
  'A4.4':
    'Procure sinais de que a empresa trabalha com qualidade: certificados, manuais, registros de conferência e auditorias. O importante é que as regras sejam mesmo seguidas, e não só escritas.',
  'A4.5':
    'Se a solução usa informação de pessoas, veja o que a empresa mostra em público: política de privacidade, quem responde pelos dados, canal para o titular e selos ou certificações. Se a solução não usa dados de pessoas, marque "Não se aplica" e explique.',
  'A5.1':
    'Descubra de onde vem o dinheiro da iniciativa: vendas, contratos públicos, editais, doações ou recursos próprios. Marque todas as fontes que você comprovou. Não anote valores. Só o tipo de fonte interessa.',
  'A5.2':
    'Veja se a empresa tem um jeito claro de se manter funcionando. Pode ser venda, assinatura, contrato ou financiamento. Uma empresa que se sustenta com recursos próprios também está bem. Não dê nota baixa só porque ela não tem investidor.',
  'A5.3':
    'Veja se há sinal público de que a empresa segue funcionando nos próximos meses: edital aprovado, contrato com prazo em vigor ou renovação noticiada. Não registre valores. Sem sinal público, deixe para a N2 e não suponha que vai continuar.',
  'B1.1':
    'O Distrito tem seis áreas. Escolha a que mais combina com o que a solução faz de mais importante. Pense na função principal, não no tipo de empresa. Se nenhuma servir, use "Saúde adjacente", "Fora das verticais" ou "Indeterminada".',
  'B1.2':
    'Se a solução também faz outra coisa importante, que pertence a outra área, escolha aqui. A lista é a mesma da vertical principal, com as mesmas siglas (V1 a V6, ADJ, OUT, INDETERMINADA). Escolha só uma, diferente da principal, e explique por quê. Se não houver segunda função, marque "Nenhuma".',
  'B1.3':
    'Depois de escolher a área, diga como a solução se liga a ela. Direta é quando faz a função central da área. Complementar é quando ajuda quem faz. Adjacente é quando só é usada na saúde. Na dúvida, marque "Indeterminada" e leve para a N2.',
  'B1.4':
    'Veja se a empresa explica bem qual problema de saúde quer resolver: quem sofre com ele, onde acontece e qual o tamanho, com números de fontes públicas. "Melhorar a saúde de todos" é vago demais. Esta pergunta não entra na nota.',
  'B3.1':
    'Marque o que a solução ajuda a resolver no SUS, como filas, tempo de espera, acesso, desperdício ou diagnóstico. Marque só o que ela realmente faz. Marcar tudo para parecer melhor atrapalha a análise.',
  'B3.2':
    'Veja em que ponto da rede de saúde a solução entra: posto de saúde, hospital, laboratório, gestão, comunidade. Marque os pontos onde ela pode ser usada de verdade, e destaque o principal.',
  'B3.3':
    'Existe prova de que a solução ajuda o SUS? Pode ser um estudo, um piloto ou um número que mostra melhora. Não é preciso ter contrato com o SUS. Só imaginar o benefício vale menos do que tê-lo medido.',
  'B3.4':
    'Veja se a empresa já tem ligação formal com o SUS: contrato, convênio, piloto ou termo de cooperação. Procure em portais públicos. Uma conversa ou visita não é vínculo. Esta pergunta não entra na nota.',
  'B5.1':
    'Veja onde fica a sede da empresa e onde ela realmente trabalha. O endereço do CNPJ sozinho não prova que existe trabalho no local. Procure equipe, unidade ou projeto. Empresa de fora do Ceará pode ter boa atuação aqui.',
  'B5.2':
    'Veja se a empresa tem ligação com universidades, hospitais, empresas ou órgãos do Ceará. Conte só o que tem prova, como um projeto ou um acordo. Importa o resultado concreto, e não a quantidade de parceiros.',
  'B5.3':
    'Veja em que fase está a presença da empresa no Ceará: nenhuma, só planejada, começando ou já funcionando. Procure cronograma, instalação ou projeto local. Empresa de outro estado não perde pontos só por isso.',
};

export const WHY: Record<string, string> = {
  A1: 'Sem saber em que fase a solução está, qualquer conversa sobre apoio ou parceria parte de promessa. Este bloco separa o que já existe do que ainda é plano.',
  A2: 'Uso real é a prova mais forte de que a solução resolve algo. Um piloto, um contrato renovado ou uma comunidade atendida valem mais que uma boa apresentação.',
  A3: 'Uma boa solução depende de quem a executa. Este bloco mostra se há competência para entregar hoje e para crescer sem depender de uma única pessoa.',
  A4: 'Registro, qualidade e proteção da criação evitam riscos para a empresa, para quem usa e para o Distrito. Aqui você só registra o que encontrou, sem dar parecer.',
  A5: 'Uma iniciativa que não se sustenta para de funcionar. Entender a fonte de recursos mostra se a solução chega ao próximo ciclo.',
  B1: 'A vertical decide com qual parte do Distrito a solução conversa. Uma classificação honesta evita promessas de encaixe que não existem.',
  B3: 'O SUS é o grande usuário potencial das soluções do Distrito. Este bloco mostra a necessidade atendida e a prova de benefício, mesmo sem contrato.',
  B5: 'O Distrito existe para gerar valor no Ceará. Este bloco mostra a relação real da empresa com o estado, sem punir quem vem de fora.',
};
export const KW: Record<string, string[]> = {
  'A1.1': ['nome da solução + demonstração', 'nome da empresa + relatório de piloto', 'nome da solução + artigo científico'],
  'A1.2': ['nome da solução + laudo', 'nome da solução + validação clínica', 'nome da empresa + universidade teste'],
  'A1.3': ['nome da empresa + produtos', 'nome da empresa + catálogo', 'nome da empresa + o que fazemos'],
  'A1.4': ['nome da solução + ficha técnica', 'nome da solução + desempenho', 'nome da empresa + relatório de resultados'],
  'A1.5': ['nome da solução + manual de implantação', 'nome da empresa + casos de uso', 'nome da solução + protocolo'],
  'A2.1': ['nome da empresa + cliente', 'CNPJ no PNCP', 'nome da solução + implantação + prefeitura'],
  'A2.2': ['nome da empresa + renovação contrato', 'nome da empresa + aditivo', 'nome da solução + relatório anual'],
  'A2.3': ['nome da solução + municípios atendidos', 'nome da empresa + unidades', 'nome da solução + mapa de atuação'],
  'A2.4': [
    'nome da empresa + relatório 2023 e 2024',
    'nome da solução + número de usuários',
    'nome da empresa + crescimento',
  ],
  'A3.1': ['nome da empresa + equipe', 'nome da empresa + quem somos', 'perfil profissional + empresa (só funções)'],
  'A3.2': ['nome da empresa + projetos anteriores', 'nome da empresa + portfólio', 'nome da empresa + implantações'],
  'A3.3': [
    'nome da empresa + parceria universidade',
    'nome da empresa + termo de cooperação',
    'nome da empresa + hospital parceiro',
  ],
  'A3.4': ['nome da empresa + equipe', 'nome da empresa + treinamento', 'nome da empresa + certificação ISO'],
  'A4.1': ['nome da solução + ANVISA', 'nome da categoria + RDC', 'nome da solução + enquadramento regulatório'],
  'A4.2': ['CNPJ + consulta ANVISA', 'nome da solução + registro', 'nome da empresa + autorização de funcionamento'],
  'A4.3': ['nome da empresa + INPI', 'CNPJ + patente', 'nome da solução + registro de software'],
  'A4.4': ['nome da empresa + ISO 13485', 'nome da empresa + certificação', 'nome da empresa + controle de qualidade'],
  'A4.5': [
    'nome da empresa + política de privacidade',
    'nome da empresa + LGPD encarregado',
    'nome da solução + termo de uso',
  ],
  'A5.1': ['nome da empresa + Finep', 'nome da empresa + Funcap', 'nome da empresa + edital aprovado'],
  'A5.2': ['nome da empresa + modelo de negócio', 'nome da empresa + assinatura planos', 'nome da empresa + receita'],
  'A5.3': ['nome da empresa + resultado edital', 'nome da empresa + extrato de contrato', 'nome da empresa + renovação'],
  'B1.1': ['nome da solução + o que faz', 'nome da empresa + vertical', 'descrição da solução + função principal'],
  'B1.2': ['nome da empresa + outros produtos', 'nome da empresa + linha de negócio', 'nome da solução + segunda aplicação'],
  'B1.3': ['nome da solução + função central', 'nome da empresa + fabrica ou distribui', 'nome da empresa + desenvolve'],
  'B1.4': ['problema de saúde + DATASUS', 'problema de saúde + Sesa Ceará', 'nome da empresa + o problema que resolve'],
  'B3.1': ['nome da solução + SUS', 'nome da solução + atenção primária', 'nome da empresa + secretaria de saúde'],
  'B3.2': ['nome da solução + UBS', 'nome da solução + hospital', 'nome da solução + regulação'],
  'B3.3': ['nome da solução + piloto SUS', 'nome da solução + indicador', 'nome da solução + estudo de impacto'],
  'B3.4': ['CNPJ no PNCP', 'nome da empresa + convênio', 'nome da empresa + termo de cooperação SUS'],
  'B5.1': ['CNPJ + município', 'nome da empresa + Fortaleza', 'nome da empresa + filial Ceará'],
  'B5.2': ['nome da empresa + UFC', 'nome da empresa + UECE', 'nome da empresa + hospital Ceará'],
  'B5.3': ['nome da empresa + instalação Ceará', 'nome da empresa + piloto Ceará', 'nome da empresa + cronograma local'],
};
export const MOD: Record<string, string> = {
  A1: 'Modelo: "Fonte [tipo], consultada em [data], mostra [o que foi visto]. Por isso marquei [alternativa]."',
  A2: 'Modelo: "[Tipo de uso] confirmado em [fonte], em [período]. Marquei [alternativa] porque [motivo curto]."',
  A3: 'Modelo: "Funções identificadas: [lista de funções]. Falta cobertura em [função]. Fonte: [página]."',
  A4: 'Modelo: "Consulta em [base], em [data], retornou [resultado]. Se nada foi encontrado, use Não encontrado."',
  A5: 'Modelo: "Tipo de fonte: [edital, venda, doação…]. Situação: [aprovado, contratado, em vigor]. Sem valores."',
  B1: 'Modelo: "A função principal é [função]. Ela corresponde à vertical [V]. Relação com a vertical: [direta, complementar, adjacente]."',
  B3: 'Modelo: "Necessidade atendida: [necessidade]. Ponto da rede: [ponto]. Evidência: [fonte], consultada em [data]."',
  B5: 'Modelo: "Sede em [município/UF]. Operação local: [sinal encontrado]. Fonte: [página, documento]."',
};
export const TPL = {
  just: [
    'O registro oficial consultado confirma a informação.',
    'O site institucional da empresa descreve esta característica.',
    'Documento público (edital, registro ou publicação) sustenta a resposta.',
    'A informação foi declarada pela empresa e ainda não tem prova; será confirmada na N2.',
    'Não encontrei informação pública sobre este ponto na pesquisa de mesa.',
    'As fontes consultadas trazem informações diferentes entre si.',
    'Este critério não se aplica ao perfil desta empresa.',
  ],
  obs: [
    'Falta consultar o registro oficial.',
    'Voltar nesta pergunta depois de olhar o site da empresa.',
    'Dúvida sobre a atualização da fonte.',
    'Confirmar na N2 com a empresa.',
    'Resposta baseada em fonte indireta.',
  ],
  n2txt: [
    'Peça à empresa um documento que comprove esta informação.',
    'Pergunte como e quando isso foi feito, sem pedir dados pessoais.',
    'Confirme se a informação do site ainda está atual.',
  ],
};
