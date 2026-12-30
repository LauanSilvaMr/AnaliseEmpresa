# ADTIS 2.0 · Roteiro de homologação manual

Use este roteiro na branch `feat/adtis-v2-functional-completion-superpowers`, a partir da entrega funcional `e353e94`. A área de APIs e integrações utiliza as migrações 001 a 061. Todos os resultados abaixo são esperados. Registre o resultado que você observar no [arquivo de execução](REGISTRO-HOMOLOGACAO-MANUAL.csv).

## 1. Prepare o ambiente

- Use Node.js 22 ou 24 e um PostgreSQL dedicado à homologação. Execute `npm ci` na raiz do repositório. Escolha uma instalação nova ou uma cópia de homologação autorizada. Use dados fictícios, contas de teste e arquivos próprios. Ativação de versões, revogação de acessos e restauração devem ocorrer nesse ambiente.
- Para uma **instalação local nova**, tenha o Docker ativo, execute `npm run db:up` e siga o procedimento de criação do primeiro Super Administrador abaixo. Se o comando apontar que já existe outro contêiner ou volume, use a configuração original da instalação correspondente ou prepare outro ambiente de homologação. Preserve o volume.
- Para um **banco de homologação já instalado**, confirme com o responsável se as migrações chegaram à 061. Use as credenciais da instalação e siga o procedimento de migração e backup do [guia de hospedagem](HOSPEDAGEM-INTEGRADA.md#operação-em-nuvem-com-a-imagem-de-produção).

Somente para a instalação nova, use Bash e transmita a senha inicial do Super Administrador por entrada padrão. Escolha pelo menos 16 caracteres com letras e números.

```bash
read -r -s -p "Senha inicial de homologação: " ADTIS_SENHA_INICIAL
printf '\n'
printf '%s' "$ADTIS_SENHA_INICIAL" | npm run db:bootstrap:local
unset ADTIS_SENHA_INICIAL
```

Na raiz do repositório, gere o build integrado e inicie a aplicação na origem escolhida. Estas instruções usam a porta 3000 e restringem o acesso à máquina local.

```bash
npm run build
HOST=127.0.0.1 PORT=3000 APP_ORIGIN=http://localhost:3000 npm start
```

Abra `http://localhost:3000` e mantenha a mesma origem durante a execução. Em uma instalação nova, o primeiro login é `lsnADMIN`, com a senha que você definiu. Em homologação remota, use a URL HTTPS fornecida pelo responsável. A porta 4173 pertence à prévia visual. A jornada deste roteiro usa a aplicação integrada na porta 3000 ou na origem de homologação.

Anote o resultado de `git rev-parse --short HEAD`, a origem, o ambiente, o navegador e sua versão. Separe os perfis em navegadores ou perfis distintos para evitar troca acidental de sessão. Guarde senhas, códigos, links de convite e cookies fora das capturas e do registro de defeitos.

## 2. Separe as contas e os dados

| Item | Preparação |
| --- | --- |
| Super Administrador | Conta de homologação com acesso à Gestão de Pessoas, Administração Avançada e decisões do fluxo. |
| Administrador | Conta interna delegada. Anote as permissões concedidas para aprovar, publicar ou gerir pessoas. |
| Analista Geral | Conta interna com acesso à Empresa A e designação para conduzir sua análise. |
| Representante A | Conta vinculada à Empresa A com acesso aos dados da empresa, aos resultados e aos documentos. Conceda permissão de envio para o caso de upload. |
| Representante B | Conta vinculada somente à Empresa B. Use-a para confirmar a separação das empresas. |
| Colaborador A | Opcional. Vincule-o à Empresa A com permissões menores que as do representante para conferir a restrição. |
| Empresa A | `Empresa A – Homologação – <data ou rodada>`, setor Saúde, Fortaleza, estágio MVP, vertical V4. Para o cadastro sem CNPJ, use o CPF de teste `529.982.247-25` se estiver livre no banco isolado. |
| Empresa B | `Empresa B – Homologação – <data ou rodada>`, com outro setor e outro documento válido reservado para a homologação. Para consultar CNPJ em provedor externo, use um CNPJ autorizado para esse ensaio. |
| Empresa adicional | Use uma empresa distinta para casos de devolução, rejeição ou mudança de versão que precisem de uma análise independente da jornada da Empresa A. |
| Documento | Arquivo PDF de uma página com o texto “Documento sintético de homologação”. Use um título distinto para cada solicitação e cada envio. |
| E-mail | Caixas de homologação que você controla. Casos de entrega precisam do worker, do provedor e de uma origem alcançável pelo destinatário. Endereços `example.invalid` servem para casos sem entrega. |

Para repetir a rodada no mesmo banco, utilize novos documentos de teste e novos destinatários ou restaure um snapshot anterior em um ambiente separado. A unicidade do cadastro é verificada pelo documento informado.

## 3. Ordem de execução

1. **Antes da primeira publicação**. Registre os indicadores iniciais da Visão Geral. Cadastre a Empresa A sem CNPJ, localize-a na carteira, atribua o analista e conclua a triagem. Confira o Ranking antes da primeira publicação e mantenha a Empresa B para o teste de escopo.
2. **Primeira publicação**. Salve um rascunho incompleto e confira a regra de publicação. Complete a avaliação com nota 3 em cada critério da metodologia padrão, obtenha a aprovação e publique. Compare Central, Ranking, Acompanhamento 360, Visão Geral e Portal.
3. **Reavaliação**. Use a mesma versão DISEC e nota 4 nos critérios. Enquanto a segunda avaliação estiver em andamento, compare a etapa atual no Portal com o resultado anterior em vigor. Publique a segunda avaliação e confira o histórico.
4. **Após a jornada**. Reinicie somente a aplicação e verifique a persistência. Depois execute a mudança de metodologia, a revogação de sessões e os casos alternativos em contas ou empresas de teste separadas. Assim você mantém a mesma versão DISEC e as mesmas permissões durante a comparação.

A coluna **Perfil** indica quem faz a ação. Para aprovação e publicação, use contas com as respectivas permissões e observe as regras de revisão do ambiente. As notas esperadas de 60 e 80 usam a configuração inicial com escala de 0 a 5, todos os critérios obrigatórios e pesos 40/40/20. Se o ambiente usa outra versão, registre-a e calcule o esperado pelas regras daquela versão.

## 4. Casos manuais

### Acesso e permissões

| ID | Perfil e fluxo | Passos | Resultado esperado |
| --- | --- | --- | --- |
| M01 | Operador · Serviço integrado | Abra a URL da aplicação e `/api/health` na mesma origem. Carregue novamente a tela de acesso. | A tela de acesso abre e o health check informa estado saudável. A API e a interface usam a origem configurada. |
| M02 | Conta interna · Login e saída | Envie uma senha incorreta e depois a senha correta. Atualize a página, abra um painel autorizado e saia. Depois abra novamente a URL desse painel. | A primeira tentativa falha com mensagem apropriada. A sessão válida funciona após atualização. Após sair, o conteúdo protegido permanece inacessível. |
| M03 | Todos os perfis · Navegação | Entre separadamente como Super Administrador, Administrador, Analista e Representante. Compare o menu e abra uma área disponível para cada perfil. Em uma conta de teste com acesso restrito, abra a URL de um painel interno reservado ao Super Administrador. | Cada perfil vê as áreas das suas concessões. Sessões empresariais ficam no Portal, com acesso correspondente ao vínculo da empresa. Uma rota interna sem concessão mantém o conteúdo restrito. |
| M04 | Candidato e administrador · Solicitação de acesso | Em **Solicite seu cadastro**, use uma caixa de homologação. Registre o pedido, informe um código incorreto e depois o válido. Tente entrar antes da decisão. Em **Gestão de Pessoas → Solicitações de acesso**, aprove o pedido verificado com o perfil previsto. Use outra conta para ensaiar a rejeição. | O código incorreto falha. O código válido verifica o e-mail e mantém o pedido pendente. Após aprovação, o acesso segue as concessões registradas. A conta rejeitada continua impedida de entrar. |
| M05 | Administrador · Convite e vínculo | Em **Gestão de Pessoas → Novo convite** ou nas próximas etapas do cadastro, convide duas pessoas distintas para a Empresa A. Defina validade, permissões e justificativa. Na caixa de homologação, complete a ativação de cada conta e verifique o vínculo. Em outra rodada, revogue ou reemita um convite antes do uso. | Há um registro distinto por destinatário, com a mesma empresa de vínculo. A conta recebe apenas as permissões atribuídas. O convite revogado ou substituído deixa de servir. A confirmação de fila e a entrega na caixa são registradas separadamente. |
| M06 | Super Administrador e conta delegada · Ciclo de vida | Em **Pessoas e convites**, abra a conta delegada. Consulte sessões e histórico. Com a conta conectada em outro perfil de navegador, revogue as sessões e atualize um painel protegido. Use conta de teste separada para suspender, reativar e solicitar recuperação. | A revogação encerra o acesso daquela sessão na próxima validação. A suspensão impede novo acesso. A reativação restaura a possibilidade de login conforme as concessões. A recuperação segue o provedor de e-mail configurado. |

### Cadastro, triagem e documentos

| ID | Perfil e fluxo | Passos | Resultado esperado |
| --- | --- | --- | --- |
| M07 | Administrador ou analista autorizado · Cadastro com CNPJ | Em **Visão Geral → Nova startup**, preencha a Empresa B com CNPJ, nome, localização, ramo e contato. Se a consulta estiver habilitada, confira os dados retornados e complete o que faltar antes de salvar. | A Empresa B fica registrada uma vez. O cadastro aparece nos painéis autorizados. Falhas de consulta ao provedor ficam distinguíveis da validação do formulário. |
| M08 | Administrador ou analista autorizado · Cadastro sem CNPJ | Em **Nova startup**, preencha a Empresa A. Deixe o CNPJ em branco e tente avançar sem CPF. Preencha o CPF de teste do responsável legal, complete as etapas de contato e adicione uma referência documental. Revise e salve. | O campo de CPF é solicitado. A Empresa A aparece na **Visão Geral**, na **Central de Análises** e no **Acompanhamento 360**. A referência integra a análise inicial. Antes da publicação, a empresa fica sem nota ou posição definitivas. |
| M09 | Administrador · Documento inválido e duplicado | Tente avançar com um documento de formato ou dígitos inválidos. Em seguida, use em outro cadastro o documento já vinculado à Empresa A ou B. Recarregue a carteira e busque pelos nomes usados na tentativa. | Há validação ou aviso de duplicidade. Nenhuma empresa adicional é criada com os dados recusados. |
| M10 | Administrador · Próximas etapas do cadastro | Após salvar a Empresa A, use **Abrir cadastro no Acompanhamento** e confira o perfil. Volte e use **Solicitar documento** para criar uma solicitação distinta da referência inicial. | As ações apontam para a empresa recém-criada. O perfil aparece mesmo sem nota. O representante autorizado encontra a solicitação no Portal. |
| M11 | Operador autorizado · Edição do cadastro | Em **Acompanhamento 360**, localize a Empresa A, abra **Editar cadastro**, troque a cidade para Sobral e salve. Atualize a página. Para concorrência, abra previamente o mesmo formulário em duas abas e tente salvar uma alteração desatualizada após a primeira. | A edição autorizada persiste e consta no histórico. A tentativa com revisão antiga solicita atualização ou informa conflito, preservando a alteração que já foi salva. |
| M12 | Administrador e analista · Atribuição | Em **Central de Análises**, filtre pelo nome da Empresa A e abra o registro. Use **Atribuir responsável** para designar o analista. Abra a Central no perfil desse analista. | O responsável fica visível na análise. O analista designado consegue executar as ações previstas nas concessões. |
| M13 | Analista designado · Triagem | Abra a Empresa A na Central. Preencha dados cadastrais da triagem e a justificativa. Confirme a triagem para avançar à avaliação. Atualize a página. | A decisão persiste, a etapa avança e o início da avaliação fica disponível para o analista designado. O Portal autorizado informa a etapa correspondente. |
| M14 | Analista e representante · Solicitação de complemento | Na análise da Empresa A, peça uma informação ou documento com título e instrução específicos. No Portal da Empresa A, abra **Solicitações de documentos**. Depois procure pelo mesmo título usando a conta da Empresa B. | A solicitação aparece com o título e a instrução no Portal autorizado. A Empresa B continua restrita às próprias solicitações. |

### DISEC, aprovação e reavaliação

| ID | Perfil e fluxo | Passos | Resultado esperado |
| --- | --- | --- | --- |
| M15 | Analista · Rascunho incompleto | Inicie a **Avaliação DISEC**. Deixe um critério pendente e atribua zero explícito a outro em uma avaliação de teste. Justifique o zero. Use **Salvar rascunho**, recarregue e tente concluir sem os requisitos obrigatórios. | Os campos voltam como foram gravados. Zero e pendência são distinguíveis. A conclusão permanece bloqueada até completar os critérios e os dados exigidos de entrevista e vertical. |
| M16 | Analista · Cálculo e conclusão | Na Empresa A, preencha todos os critérios obrigatórios com 3 na versão padrão. Informe justificativas, evidências, vertical principal e justificativa da vertical, data e participantes da entrevista. Conclua a avaliação. | Os três pilares e a nota geral resultam em 60 na configuração inicial. O encaminhamento esperado é **Converter**. A avaliação concluída segue para revisão. |
| M17 | Revisor autorizado · Aprovar e publicar | Antes da aprovação, procure a opção de publicação e consulte o Portal. Em seguida, use **Aprovar avaliação DISEC**, informe a justificativa e consulte o Portal de novo. Use **Publicar resultado DISEC** por último. | Antes da aprovação, a publicação fica indisponível. Entre aprovação e publicação, o Portal indica a etapa de espera. A nota, a classificação e a recomendação aparecem como resultado publicado somente após a publicação. |
| M18 | Analista e revisor · Devolução antes de publicar | Em uma análise separada, conclua uma avaliação e solicite devolução para correção antes de publicar. Autorize a solicitação. Em outra avaliação de teste, rejeite a solicitação de devolução. | A correção autorizada abre um novo rascunho e preserva o registro concluído. A solicitação rejeitada fica registrada, mantendo a avaliação original no fluxo correspondente. |
| M19 | Analista e revisor · Reavaliação | Após publicar os 60 pontos da Empresa A, solicite uma reavaliação e autorize-a. Confira o Portal e o Ranking antes de publicar a segunda versão do resultado. Na mesma metodologia, preencha todos os critérios com 4, conclua, aprove e publique. | Durante a reavaliação, o Portal indica a etapa nova e preserva o resultado anterior publicado. Após a publicação, a nota geral passa a 80 na configuração inicial. A evolução é de 20 pontos e as duas avaliações permanecem consultáveis. |

### Painéis e Portal Empresarial

| ID | Perfil e fluxo | Passos | Resultado esperado |
| --- | --- | --- | --- |
| M20 | Interno · Ranking Geral | Busque a Empresa A. Compare a lista antes e depois de publicar. Use filtros de setor, vertical, classificação e versão disponíveis. Abra o detalhe, consulte o histórico e exporte o CSV quando autorizado. | A empresa elegível tem uma linha por versão exibida. A publicação atual define nota e posição. O histórico conserva as duas avaliações. O CSV segue filtros e escopo da conta selecionada. |
| M21 | Interno · Acompanhamento 360 | Encontre a Empresa A antes da avaliação e depois das duas publicações. Na área de avaliações, consulte **Evolução por critério** e **Histórico de posições**. Volte à carteira, faça uma busca sem correspondência e limpe o filtro. | O perfil funciona desde o cadastro. As avaliações publicadas mostram notas e histórico. Critérios comparáveis na mesma versão mudam de 3 para 4. A tela informa quando a busca fica vazia. |
| M22 | Interno · Visão Geral | Anote os indicadores antes do cadastro, depois da triagem e depois de publicar. Compare a carteira, estados, atividades recentes, médias e distribuição com os registros dos outros painéis. Use a mesma conta. | As contagens e as médias refletem os registros autorizados e os resultados publicados. Uma avaliação incompleta não aparece como nota definitiva. Os estados vazios ficam identificados. |
| M23 | Representante A · Resultados e orientação no Portal | Abra **Resultados DISEC** antes da publicação, durante a reavaliação e após a segunda publicação. Confira etapa, nota, classificação, evolução e recomendação. Compare com a última publicação do administrador. | O Portal mostra as informações autorizadas da Empresa A e mantém o resultado anterior até a nova publicação. Anotações internas e avaliações em rascunho permanecem restritas ao fluxo interno. |
| M24 | Representantes A e B · Separação de empresas | Entre em perfis de navegador distintos. Compare o nome, resultados e documentos de cada empresa. Se uma conta de teste estiver vinculada a ambas, troque a empresa selecionada e repita a conferência. | Os dados acompanham o vínculo ou a empresa selecionada. Informações da outra empresa e de sessões internas ficam fora do contexto exibido. |
| M25 | Representante e revisor · Envio, correção e reenvio | Em ambiente com volume e scanner prontos, envie o PDF sintético pela solicitação da Empresa A. O revisor pede correção com orientação. Leia a orientação no Portal, reenvie o PDF corrigido e aprove na conta interna. | O estado acompanha envio, pedido de correção, reenvio e aprovação. A orientação aparece no Portal autorizado. A versão aprovada continua acessível ao representante autorizado. |

No **Histórico de posições**, a comparação é reconstruída com as publicações da carteira atualmente autorizada. Registre alterações de escopo ou arquivamentos se os números mudarem entre rodadas.

### Administração, acessibilidade e persistência

| ID | Perfil e fluxo | Passos | Resultado esperado |
| --- | --- | --- | --- |
| M26 | Super Administrador · Configuração institucional | Em **Administração Avançada → Configuração institucional**, registre os valores iniciais. Tente um e-mail inválido. Salve um nome e um e-mail válidos de homologação com confirmação de senha. Atualize a página e abra o Portal. | O formulário valida o e-mail. A alteração autorizada é persistida, registrada no histórico ou na versão e refletida no atendimento do Portal. |
| M27 | Super Administrador · Simulação DISEC | Em **Administração Avançada → Metodologia DISEC**, simule maturidade 60, alinhamento 60 e prontidão 0 na configuração inicial. Atualize a página e confira a versão ativa e a nota publicada da Empresa A. | A simulação retorna nota final 48 e **Converter** na configuração inicial. O resultado publicado e a versão ativa preservam os valores anteriores. |
| M28 | Super Administrador · Nova versão | Depois da reavaliação da Empresa A, use um ambiente de homologação dedicado para ajustar um critério da metodologia. Simule, ative uma versão com justificativa e senha, e consulte uma avaliação antiga e uma nova. | A versão nova fica disponível para novas avaliações. Os registros anteriores mantêm a versão, os critérios e as notas que receberam. |
| M29 | Qualquer perfil · Layout e teclado | Use largura desktop, 390 px e 320 px. Navegue com Tab e Shift+Tab, abra **Nova startup** com Enter e feche com Escape. Repita no detalhe do Ranking e navegue pelo Portal. | O conteúdo principal permanece utilizável. O foco aparece, chega ao diálogo e retorna ao acionador ao fechar. Rolagem localizada de tabelas pode ser necessária em telas estreitas. |
| M30 | Qualquer perfil · Leitor de tela | Ative Orca, NVDA ou VoiceOver. Registre a combinação de leitor e navegador. Percorra **Solicite seu cadastro**, o formulário de empresa, Central, Ranking, Acompanhamento 360, Gestão de Pessoas, Administração Avançada e Portal conforme o perfil. | Campos e botões são anunciados com nomes e funções úteis. Títulos, estados de erro e obrigatoriedade ficam compreensíveis. Registre os anúncios por tela e o ponto em que perder o foco. |
| M31 | Operador com contas de teste · Reinício | Anote o cadastro editado e as duas notas. Se executou M25, anote também o documento aprovado. No ambiente de homologação, encerre e reinicie somente a aplicação, mantendo PostgreSQL e armazenamento. Faça novo login e reabra a Empresa A e seu Portal. | O cadastro, o histórico e as publicações continuam disponíveis de acordo com as permissões. Se o envio foi homologado, o documento também continua acessível. |

### Casos que dependem de infraestrutura

Execute estes casos quando o ambiente tiver os serviços necessários. Use **Bloqueado** se estavam previstos e a infraestrutura estiver indisponível. Use **Não aplicável** quando o caso estiver fora da rodada. Registre o motivo.

| ID | Pré-condição | Passos | Resultado esperado |
| --- | --- | --- | --- |
| M32 | Homologação HTTPS com PostgreSQL e volume privados | Acesse a URL HTTPS. Confira `/api/health`, autentique-se e verifique os atributos do cookie de sessão nas ferramentas do navegador. Repita um upload limpo e confira o acesso depois de recriar somente a aplicação com o mesmo volume. | O health check indica `status: "ok"` e `tlsVerified: true`. O cookie de sessão aparece com `Secure` e `HttpOnly`. O documento limpo permanece acessível ao perfil autorizado. |
| M33 | Cópia de homologação em destino separado | Faça backup coordenado do PostgreSQL e do armazenamento privado. Restaure em outro destino e aponte uma instância de homologação para ele. Confira a Empresa A, as publicações, os vínculos e um documento aprovado. | A cópia restaurada apresenta os mesmos registros do ponto de backup. Os vínculos continuam limitando o acesso e o documento pode ser aberto pelo usuário autorizado. |
| M34 | Provedor de e-mail, worker e caixa autorizada | Use uma conta de teste para solicitar cadastro, convite ou recuperação. Em cada fluxo, registre separadamente o pedido na aplicação, a aceitação do provedor e o recebimento na caixa. Confirme que o endereço recebido aponta para a origem de homologação. | O pedido entra na fila, o provedor aceita a mensagem e ela chega à caixa autorizada. O código ou link funciona no fluxo esperado, dentro da validade. |
| M35 | Scanner com assinaturas operacionais | Use um artefato de teste aprovado pelo responsável pelo scanner e um PDF limpo. No Portal, tente enviar cada um para uma solicitação de teste. | O scanner recusa o artefato sinalizado e aceita o PDF limpo. A recusa aparece no fluxo e o arquivo rejeitado fica indisponível para consulta. |

### Gestão de APIs

| ID | Perfil e fluxo | Passos | Resultado esperado |
| --- | --- | --- | --- |
| M36 | Super Administrador · APIs e integrações | Em **Administração Avançada → APIs e integrações**, confira BrasilAPI, ViaCEP e Data Stone. Pause o ViaCEP com confirmação de senha e atualize a página. Confirme o efeito a partir de um cadastro de teste. Reative e faça uma consulta. | A pausa persiste e interrompe a consulta ao provedor. A reativação libera novas consultas. A aba de e-mail exibe o último sinal do worker sem divulgar credenciais. |

## 5. Registre o resultado e a correção

Faça uma cópia do [CSV de registro](REGISTRO-HOMOLOGACAO-MANUAL.csv) por rodada ou ambiente. O arquivo usa UTF-8 e ponto e vírgula. Na coluna **Resultado obtido**, descreva o que viu. Escolha **Aprovado**, **Falhou**, **Bloqueado**, **Não aplicável** ou mantenha **Não executado**. Para casos com vários perfis ou dispositivos, adicione uma linha por combinação que você executou.

Para uma falha, use este modelo na planilha, em um arquivo ou em uma issue.

```text
Caso e título
Commit, ambiente e horário
Perfil, empresa de teste, navegador e tamanho da tela
Pré-condições
Passos realizados
Resultado esperado
Resultado obtido
Ocorre sempre ou às vezes
Evidência sem dados sensíveis
Correção aplicada e commit
Resultado da verificação após a correção
```

Quando houver erro HTTP, registre o método, o caminho da rota, o status e o identificador da requisição se estiver disponível. Cubra e-mails, documentos, códigos, tokens e valores de cookies nas imagens. Para retestar uma correção, registre o novo commit e repita o caso a partir das mesmas pré-condições. Se o mesmo defeito aparecer em outro perfil ou dispositivo, registre onde ele se repete.

Para encerrar a rodada, confira especialmente se a Empresa A foi cadastrada uma vez, se a publicação foi refletida nos painéis, se a reavaliação preservou o resultado anterior até publicar, se o Portal respeitou o vínculo e se os dados permaneceram após o reinício. Relacione os casos falhos, bloqueados e não executados no resumo da rodada.

[Matriz e evidências da fase 28.9](FASE28-9-HOMOLOGACAO.md) · [Procedimento de hospedagem, backup e rollback](HOSPEDAGEM-INTEGRADA.md#operação-em-nuvem-com-a-imagem-de-produção)
