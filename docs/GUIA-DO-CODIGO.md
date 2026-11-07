# ADTIS Hub — guia de leitura e manutenção do código

Este documento explica o que existe no repositório, onde cada comportamento está definido, quais alterações são possíveis e quais outros pontos precisam acompanhar uma mudança. Os comentários de `GUIA DE LEITURA` no início dos arquivos conduzem até este mapa.

A documentação não acrescenta funcionalidades, não altera aparência, dados, cálculos, permissões ou prazos. As descrições são do código atual; propostas futuras não são apresentadas como implementação concluída.

## 1. Por onde começar

1. Leia este guia para entender as camadas e localizar o comportamento que pretende ajustar.
2. Abra o arquivo indicado na seção de manutenção ou no inventário abaixo.
3. Leia seu cabeçalho e os comentários próximos às funções centrais.
4. Confira o contrato correspondente na API e, quando houver persistência, a proteção no PostgreSQL.
5. Identifique se a mudança afeta apresentação, configuração administrativa, regra de negócio ou estrutura do banco.
6. Execute as verificações adequadas antes de publicar.

O projeto usa React/Vite na interface, Node.js na API e PostgreSQL na persistência. Não há IA nas decisões ou automações implementadas.

## 2. Caminho de uma operação

```text
Pessoa utiliza a tela React
  → src/api.js envia uma solicitação para /api
  → server/app.mjs verifica sessão, origem e contrato
  → server/disec.mjs atende os fluxos específicos DISEC
  → shared valida e calcula as regras comuns
  → server/repository.mjs controla transação, revisão e repetição
  → PostgreSQL aplica permissões, isolamento, restrições e gatilhos
  → a API devolve os dados confirmados
  → a tela atualiza o estado exibido
```

Nem toda ação percorre todas as etapas. Uma preferência visual, por exemplo, pode ficar apenas no navegador. Uma simulação DISEC calcula uma saída sem criar avaliação. Uma consulta não equivale a uma gravação.

Na instalação integrada, `npm start` entrega a interface compilada e `/api` no mesmo servidor. O proxy do Vite pertence ao desenvolvimento, não é necessário para separar dois serviços na instalação integrada.

## 3. O que cada camada pode mudar

| Camada | Responsabilidade | Efeito de uma alteração |
|---|---|---|
| `src/` | Telas, interação, navegação, mensagens e apresentação | Muda a experiência do usuário; não substitui autorização ou validação da API |
| `shared/` | Validações e regras reutilizáveis | Pode afetar tanto servidor quanto interface; cálculos precisam manter a metodologia correta |
| `server/` | HTTP, permissões, transações, integrações e consultas | Pode alterar quem acessa, o que é gravado e como os dados são devolvidos |
| `db/` | Estruturas, índices, políticas e gatilhos | Altera garantias persistentes; evolução exige nova migração |
| `scripts/` | Compilar, iniciar, instalar, verificar e empacotar | Pode iniciar serviços, recriar artefatos ou alterar bancos conforme o comando |
| `tests/` | Verificação de comportamento e proteção contra regressões | Não integra a interface; alguns testes criam bancos e serviços temporários |
| `docs/` | Explicação e operação | Orienta a manutenção; não muda o comportamento executado |
| `public/brand/` | Recursos de identidade visual | Modifica a marca exibida; não interfere nas avaliações |
| `dist/` | Saída gerada pelo build | Não editar manualmente: será recriada na próxima compilação |
| `downloads/` | Pacote de instalação distribuído | Deve acompanhar mudanças de distribuição do PostgreSQL |
| `work/`, `.local/` | Trabalho temporário e arquivos locais | Não são fonte das regras da aplicação; podem conter artefatos locais e informações que não devem ser publicadas |

### Arquivos de entrada e configuração na raiz

- **`index.html`:** página mínima em que o React é montado; aponta para `src/main.jsx`. Conteúdo e navegação da aplicação ficam nos componentes.
- **`package.json`:** dependências e comandos npm; a seção de comandos abaixo explica seus efeitos. JSON não aceita comentários.
- **`package-lock.json`:** versões exatas usadas por `npm ci`; não editar manualmente para mudar uma regra de negócio.
- **`vite.config.js`:** portas e encaminhamento de `/api` no desenvolvimento.
- **`.gitignore`:** impede versionar dependências, builds, configurações privadas e arquivos temporários. Não retirar exclusões de arquivos com segredos.
- **`README.md`:** ponto de entrada da documentação e das instruções de instalação.

## 4. Onde ajustar cada necessidade

| Necessidade | Ponto principal | O que conferir junto |
|---|---|---|
| Alterar cores, margens e contraste | `src/styles.css`, `src/onboarding.css`, `src/readability.css` | Ordem de importação, celular, foco, erro e estados desabilitados |
| Renomear páginas e reorganizar navegação | `src/main.jsx` | Rótulos, modais, acesso por perfil e alterações não salvas |
| Alterar campos do cadastro | `src/StartupOnboarding.jsx` | `cleanProfile` no servidor, validações compartilhadas, persistência e dados antigos |
| Acrescentar setores | `shared/sectors.mjs` | Busca, normalização e opções personalizadas |
| Alterar máscara de documento | `shared/input-masks.mjs` | Não mudar os dígitos canônicos nem enfraquecer a validação |
| Alterar validação de CPF/CNPJ | `shared/legal-document.mjs` | Função correspondente no banco por nova migração e testes de documentos válidos/inválidos |
| Alterar consulta cadastral externa | `server/startup-onboarding.mjs` | Tempo limite, resposta sanitizada, token vinculado, disponibilidade externa e cadastro manual |
| Alterar pendências da triagem | `shared/triage.mjs` | Regras da API, gatilhos de transição e justificativa humana |
| Alterar metodologia DISEC em uso | Editor administrativo `src/DisecSettings.jsx` | Criar versão com simulação e justificativa; avaliações existentes preservam a versão original |
| Alterar o algoritmo DISEC | `shared/disec-method.mjs` | Regressão de notas, limites, pendências, históricos e compatibilidade com versões salvas |
| Alterar avaliação legada | `shared/criteria.mjs`, `server/domain.mjs` | Fluxo legado e seu catálogo versionado; não confundir com DISEC |
| Alterar ranking ou gráficos | `src/RankingSummary.jsx`, `src/EvaluationCharts.jsx`, `server/evaluation-metrics.mjs` | Origem real dos indicadores, filtros de empresas ativas e estado sem dados |
| Alterar lixeira, arquivamento e Baú | `server/app.mjs`, `server/repository.mjs`, regras das migrações 010 e 011 | Nova migração para mudanças no banco; prazos, documento reservado, cópia disponível, conflitos e prévia estática |
| Criar um endpoint | `server/app.mjs` ou `server/disec.mjs` | Sessão, papel, origem, campos aceitos, transação, revisão, auditoria e repetição |
| Alterar permissões | API e políticas em nova migração SQL | Testes de acesso permitido e negado; ocultar botão não protege os dados |
| Alterar conexão e endereço | Variáveis usadas em `server/config.mjs` e `server/start.mjs` | Certificado TLS, APP_ORIGIN, porta e ambiente correto; não gravar segredos no Git |
| Acrescentar tabela ou coluna | Nova migração em `db/` | Aplicadores, instalador, diagnóstico, testes e pacote distribuído |
| Alterar exportação | `src/csv.js` e componente que monta as colunas | Permissões, dados pessoais e proteção contra fórmulas de planilha |

## 5. Avaliação: distinguir três conceitos

Os **quatro pilares da plataforma proposta** são relacionamento/CRM, oportunidades/pipeline, maturidade/desenvolvimento e segurança/continuidade. Isso não muda os **três componentes da avaliação DISEC**: maturidade, alinhamento e prontidão.

A avaliação DISEC inicial tem pesos 40%, 40% e 20%, respectivamente. Cada critério usa a escala da versão da metodologia. O resultado de cada pilar é normalizado para 0–100; a nota final soma as contribuições ponderadas.

- A trilha depende de maturidade e alinhamento, comparados com seus limites sem arredondamento.
- Prontidão participa da nota final e da ordem configurada, sem mudar a trilha.
- Pendência não é zero. Zero precisa ser informado, justificado e acompanhado de evidência.
- Falta em critério obrigatório bloqueia conclusão; opcional ausente segue a renormalização explícita.
- Uma avaliação concluída não é editada; a evolução é registrada em outra avaliação.
- Uma nova metodologia não reescreve avaliações antigas. Até os rascunhos preservam a versão em que começaram.
- A avaliação legada possui regras próprias, inclusive para falta de evidência. Sua saída não deve ser misturada silenciosamente à DISEC.

`defaultMethod` é uma base inicial. Editar esse objeto no código não é um mecanismo para substituir versões já gravadas. A configuração administrativa existe justamente para realizar alterações versionadas.

Consulte também [a metodologia DISEC](AVALIACAO-DISEC.md).

## 6. Retenção e Baú: o que muda e o que não muda

- Arquivar retira a empresa da operação e mantém 30 dias em Arquivadas.
- Excluir envia à Lixeira por 15 dias. Depois, a cópia no Baú permite somente consulta.
- Arquivadas que chegam ao Baú ainda podem ser recuperadas pelo administrador, se não houver outro cadastro em uso com o mesmo documento.
- Lixeira e Baú não participam dos indicadores e listas de empresas ativas; ambos liberam recadastro.
- Um documento na Lixeira ou no Baú pode ser usado em um novo cadastro independente.
- Existe uma versão disponível por documento no Baú. Uma nova exclusão substitui a cópia retida anterior por expurgo limitado; o administrador também pode excluir definitivamente uma cópia na Lixeira ou no Baú.
- O relógio do banco determina os prazos. Uma tela aberta deve atualizar suas listas para refletir o vencimento.
- O índice de reservas e as travas por documento evitam duplicação em chamadas concorrentes.

Os prazos atuais não são parâmetros do editor DISEC. Mudá-los exige evolução coordenada da API, do banco e da simulação estática, acompanhada de testes. Não editar a migração 010 já publicada para tentar atualizar uma instalação existente.

Leia [a mecânica completa](ARQUIVAMENTO-E-BAU.md) e [o guia do banco](GUIA-DO-BANCO.md).

## 7. Banco: como evoluir sem reescrever o passado

A migração mais recente é `011_retention_purge`. As migrações publicadas 001–010 foram preservadas; a evolução de retenção foi acrescentada na 011.

Para uma futura mudança estrutural, criar a próxima migração e atualizar os dois aplicadores: `scripts/migrate.mjs` e `db/self-hosted/10-aplicar-schema.sql`. Conferir também `20-verificar.sql`, diagnóstico do servidor, testes e pacote de distribuição.

A API utiliza `app_api`, que não é proprietário do schema. Migração e administração operacional usam papéis separados. O login de um usuário da aplicação não é um login do PostgreSQL.

As políticas de isolamento e os gatilhos são parte da regra de negócio. Remover uma proteção do banco para fazer uma tela funcionar contorna a causa do problema.

## 8. Configuração e comandos

`package.json` é JSON e não aceita comentários. Esta seção documenta suas responsabilidades sem alterar sua sintaxe.

| Comando | Para que serve | Efeito relevante |
|---|---|---|
| `npm ci` | Instalar exatamente as dependências do lockfile | Recria a instalação local de dependências |
| `npm run dev` | Desenvolver com API e Vite | Abre dois processos de desenvolvimento |
| `npm run build` | Compilar a aplicação integrada | Recria `dist`, força API real e grava marcador de integração |
| `npm start` / `npm run preview` | Abrir a aplicação integrada | Exige banco configurado, migrações e build integrado; porta padrão 3000 |
| `npm run api` | Iniciar somente a API de desenvolvimento | Não entrega a interface compilada |
| `npm run dev:web` | Iniciar somente o Vite | Depende da API configurada para operações reais |
| `npm run db:up` | Preparar banco local de desenvolvimento | Pode criar contêiner, certificados e configuração local |
| `npm run db:migrate` | Aplicar migrações pelo ambiente de desenvolvimento | Altera schema e permissões; exige credenciais próprias |
| `npm run db:seed` | Carregar exemplos | Grava usuários e empresas fictícias; não é rotina de produção |
| `npm run db:check` | Verificar conexão e proteções | Salva diagnóstico sanitizado em `.local` |
| `npm run db:package` | Gerar pacote SQL | Produz ZIP em `work`; a distribuição em `downloads` é um passo separado |
| `npm run build:preview` | Gerar demonstração estática | Recria `dist` com exemplos; não entrega persistência real |
| `npm test` | Verificar regras e componentes lógicos | Executa a sequência unitária definida no pacote |
| `npm run test:integration` | Verificar API e PostgreSQL | Compila e usa bancos temporários |
| `npm run test:hosting` | Verificar hospedagem integrada | Confere contratos e proteção de entrega de arquivos |
| `npm run test:retention-browser` | Verificar retenção no navegador | Compila e testa lixeira, Baú e consulta em banco isolado |
| `npm run test:preview` | Verificar a demonstração estática | Também recria `dist`; gerar build integrado antes de usar `npm start` |
| `npm run test:postgres-installer` | Verificar instalação e repetição do SQL | Usa recursos temporários de PostgreSQL/Docker |
| `npm run test:browser` | Roteiro legado de navegador | Roteiro próprio; não presumir que verifica todos os módulos atuais |
| `npm run format` | Formatar arquivos | Reescreve formatação; revisar o diff antes de incluir em uma mudança |

As dependências e suas versões estão em `package.json` e `package-lock.json`. Atualizar dependências é uma mudança executável e exige validação; este trabalho de documentação não as atualizou.

### Variáveis mais importantes

| Variável | Uso |
|---|---|
| `APP_ORIGIN` | Origem exata da aplicação, usada na proteção das solicitações |
| `PORT`, `HOST` | Porta e interface de rede da aplicação integrada |
| `API_PORT`, `API_PROXY_TARGET` | API e proxy no desenvolvimento |
| `DB_HOST`, `DB_PORT`, `DB_NAME` | Endereço do PostgreSQL |
| `DB_APP_PASSWORD` | Credencial da API; nunca incluir no Git ou em capturas de tela |
| `DB_ADMIN_USER`, `DB_ADMIN_PASSWORD` | Credenciais do ambiente de migração/desenvolvimento; separadas da API |
| `DB_CA_PATH` | Certificado usado para verificar a conexão TLS |
| `DEMO_MODE` | Habilita o modo demonstrativo atualmente exigido pela API |
| `NODE_ENV` | Contexto de execução; o código atual recusa produção no modo demonstrativo |
| `CHROMIUM_PATH` | Executável alternativo no roteiro de navegador que oferece essa opção |

Não publicar `.env.local` ou `.local`. A documentação não exige copiar credenciais reais para os exemplos.

## 9. Limites atuais que precisam continuar explícitos

- A sessão é demonstrativa; não é autenticação real de produção.
- A avaliação e a triagem usam regras programadas, com decisão humana.
- As evidências podem ser referências e metadados; não há repositório completo de uploads com análise independente de arquivos.
- Outbox é um registro operacional, não a comprovação de envio de mensagens ou atualização em tempo real.
- Ranking e gráficos legados não equivalem a painel consolidado de evolução DISEC.
- CRM completo, pipeline próprio de oportunidades, portal empresarial e plano contínuo de desenvolvimento ainda não estão completos.
- Reter dados no Baú não equivale a apagamento definitivo nem impede um administrador do banco de restaurar cópias externas.

## 10. Como conferir uma manutenção

Para apresentação, conferir build, estados de erro, acessibilidade e telas em computador/celular. Para cálculo, rodar os testes da metodologia e exemplos nos limites. Para API/banco, verificar também acesso negado, concorrência, repetição e rollback. Para migração, testar instalação limpa e atualização repetida sem perda de registros.

Nesta entrega, a verificação adicional compara a transformação dos arquivos antes e depois dos comentários e confirma que SQL publicado, comandos e dependências permaneceram iguais. Isso verifica a ausência de alterações executáveis; não substitui os testes de comportamento da aplicação.

## 11. Inventário de arquivos

Abaixo estão os módulos de código, seus efeitos e os pontos de manutenção. Arquivos gerados e dependências externas não devem receber alterações manuais para mudar o sistema.

### Interface

**[src/main.jsx](../src/main.jsx)**

- **Faz:** Composição principal da interface: navegação, sessão, listas, modais e integração dos módulos.
- **Efeito:** Mantém estado React e chama a API; preferências visuais ficam no navegador.
- **Pode ajustar:** Navegação, organização das telas e eventos. Regras obrigatórias precisam ser validadas também na API e no banco.

**[src/api.js](../src/api.js)**

- **Faz:** Cliente da API e simulação explícita da prévia estática.
- **Efeito:** Na aplicação integrada chama /api; na prévia utiliza exemplos e armazenamento local.
- **Pode ajustar:** Tratamento de respostas e contratos. Nunca confundir dados locais de demonstração com persistência PostgreSQL.

**[src/AdminData.jsx](../src/AdminData.jsx)**

- **Faz:** Gestão de empresas ativas, arquivadas, lixeira, Baú e limpeza de preferências locais.
- **Efeito:** Solicita confirmação e delega ações à API; a consulta dos registros inativos não os reativa.
- **Pode ajustar:** Rótulos e organização dos botões. Prazos, autorização e expurgo ficam no servidor e nas migrações 010/011.

**[src/Assessment.jsx](../src/Assessment.jsx)**

- **Faz:** Espaço de avaliação e triagem com acesso aos fluxos legado e DISEC.
- **Efeito:** Carrega análise, controla alterações não salvas e envia ações com revisão.
- **Pode ajustar:** Apresentação e navegação entre modos. Empresas inativas são somente para consulta; conclusão e alocação são verificadas no servidor.

**[src/DisecSettings.jsx](../src/DisecSettings.jsx)**

- **Faz:** Editor administrativo da metodologia DISEC, com simulação e ativação de versão.
- **Efeito:** Mantém rascunho local e solicita simulação ou gravação pela API.
- **Pode ajustar:** Campos permitidos pelo validador compartilhado. Uma ativação cria versão; não reescreve avaliações antigas.

**[src/DisecAssessment.jsx](../src/DisecAssessment.jsx)**

- **Faz:** Formulário de pontuação DISEC, evidências, entrevista e reavaliação.
- **Efeito:** Carrega versões e avaliações; salva rascunho ou conclui pela API.
- **Pode ajustar:** Ajuda, organização e campos de apresentação. Não calcular uma metodologia alternativa só no navegador.

**[src/DisecResult.jsx](../src/DisecResult.jsx)**

- **Faz:** Apresentação das notas, contribuições, trilha e pendências de uma avaliação DISEC.
- **Efeito:** Exibe o resultado e a metodologia recebidos, sem gravar ou redefinir o status.
- **Pode ajustar:** Formatação e explicações visuais; preservar valores originais e regras de exibição da nota.

**[src/DisecApproach.jsx](../src/DisecApproach.jsx)**

- **Faz:** Lista de abordagem agrupada por versão e trilha DISEC.
- **Efeito:** Consulta a ordem calculada no servidor; não mistura notas de metodologias diferentes.
- **Pode ajustar:** Agrupamento visual e mensagens. Desempates devem respeitar a versão configurada pelo administrador.

**[src/CriteriaManager.jsx](../src/CriteriaManager.jsx)**

- **Faz:** Página de administração que reúne critérios legados e metodologia DISEC.
- **Efeito:** Controla edição e gravação dos catálogos pelo contrato de cada avaliação.
- **Pode ajustar:** Organização dos editores; preservar separação entre os dois motores e confirmação de alterações não salvas.

**[src/EnvironmentSettings.jsx](../src/EnvironmentSettings.jsx)**

- **Faz:** Tela do diagnóstico de ambiente e proteções do PostgreSQL.
- **Efeito:** Consulta somente o relatório sanitizado do servidor.
- **Pode ajustar:** Apresentação de verificações; não expor credenciais nem transformar diagnóstico local em garantia de produção.

**[src/EvaluationCharts.jsx](../src/EvaluationCharts.jsx)**

- **Faz:** Gráficos e resumo por dimensão dos resultados recebidos.
- **Efeito:** Renderiza indicadores sem gravar registros nem recalcular a metodologia.
- **Pode ajustar:** Cores, rótulos e apresentação; manter estados sem dados e não converter ausência em resultado real.

**[src/RankingSummary.jsx](../src/RankingSummary.jsx)**

- **Faz:** Resumo visual e distribuição dos dados do ranking.
- **Efeito:** Deriva apresentação da coleção recebida; não publica ou aprova avaliações.
- **Pode ajustar:** Layout e rótulos; não mudar notas para ajustar o gráfico.

**[src/ReportsPanel.jsx](../src/ReportsPanel.jsx)**

- **Faz:** Painel de relatórios e visualização para impressão.
- **Efeito:** Apresenta métricas e registros recebidos; impressão usa recursos do navegador.
- **Pode ajustar:** Colunas e conteúdo impresso. Respeitar o escopo dos resultados legados e as permissões de consulta.

**[src/LegalDocumentFields.jsx](../src/LegalDocumentFields.jsx)**

- **Faz:** Campos de entrada e máscara do CPF/CNPJ no formulário.
- **Efeito:** Mantém valor de entrada e comunica mudanças ao componente responsável.
- **Pode ajustar:** Textos e acessibilidade; algoritmos de validação ficam em shared e no PostgreSQL.

**[src/LegalIdentityPanel.jsx](../src/LegalIdentityPanel.jsx)**

- **Faz:** Resumo da identidade e complemento de documento na triagem.
- **Efeito:** Exibe identidade mascarada e permite cadastro quando o fluxo autoriza.
- **Pode ajustar:** Apresentação e mensagens; não retirar máscara do CPF nem permitir edição de registro inativo.

**[src/OptionalFiles.jsx](../src/OptionalFiles.jsx)**

- **Faz:** Seleção de arquivos opcionais e verificação local antes do envio de metadados.
- **Efeito:** Lê o arquivo no navegador e comunica seus metadados ao formulário.
- **Pode ajustar:** Ajuda e estados de seleção; este componente não implementa upload ou armazenamento de arquivos.

**[src/SectorPicker.jsx](../src/SectorPicker.jsx)**

- **Faz:** Seletor pesquisável de setores de atuação.
- **Efeito:** Filtra opções e comunica a escolha, incluindo setor personalizado válido.
- **Pode ajustar:** Interação, rótulos e acessibilidade; catálogo e normalização ficam em shared/sectors.mjs.

**[src/StartupOnboarding.jsx](../src/StartupOnboarding.jsx)**

- **Faz:** Formulário de cadastro e resumo das informações de entrada.
- **Efeito:** Coordena consulta de CNPJ, dados informados, arquivos opcionais e criação pela API.
- **Pode ajustar:** Organização do formulário e ajuda. Campos obrigatórios, unicidade e token de consulta continuam validados no servidor.

**[src/TriageWorkspace.jsx](../src/TriageWorkspace.jsx)**

- **Faz:** Edição da triagem e fila de empresas que precisam de análise inicial.
- **Efeito:** Exibe pendências e envia correções, consulta cadastral e encaminhamento humano.
- **Pode ajustar:** Filtros e apresentação; regras de impedimento e revisão permanecem no servidor e em shared/triage.mjs.

**[src/TriageEvidence.jsx](../src/TriageEvidence.jsx)**

- **Faz:** Cadastro e manutenção de referências de evidências da triagem.
- **Efeito:** Solicita inclusão, alteração, arquivamento ou restauração de referências pela API.
- **Pode ajustar:** Rótulos e campos aceitos pelo validador. Não equivale a repositório de arquivos enviados.

**[src/WorkspaceTools.jsx](../src/WorkspaceTools.jsx)**

- **Faz:** Ferramentas de filtros, preferências, pendências e acompanhamento visual.
- **Efeito:** Mantém preferências no navegador e organiza as coleções recebidas.
- **Pode ajustar:** Filtros e preferências de leitura. As listas não constituem um CRM ou plano de desenvolvimento completo.

**[src/workspace.js](../src/workspace.js)**

- **Faz:** Validação das preferências e filtragem das listas da interface.
- **Efeito:** Deriva ranking e pendências sem modificar a fonte dos registros.
- **Pode ajustar:** Filtros, ordenação e limites de preferências locais; não substituir autorização do servidor por filtro visual.

**[src/data.js](../src/data.js)**

- **Faz:** Exemplos fictícios e rótulos usados na demonstração e na apresentação.
- **Efeito:** Exporta dados estáticos; não é o banco real nem a fonte das avaliações persistidas.
- **Pode ajustar:** Exemplos e rótulos. Alterar exemplos não altera empresas já cadastradas no PostgreSQL.

**[src/csv.js](../src/csv.js)**

- **Faz:** Exportação CSV com proteção contra fórmulas de planilha.
- **Efeito:** Cria um arquivo no navegador a partir das colunas e linhas recebidas.
- **Pode ajustar:** Colunas, separador e nomes dos arquivos; preservar aspas e neutralização de fórmulas.

**[src/styles.css](../src/styles.css)**

- **Faz:** Estilos gerais da aplicação, componentes, estados e responsividade.
- **Efeito:** Altera somente a apresentação, incluindo indicadores visuais de estado.
- **Pode ajustar:** Cores, espaçamento e pontos de quebra; verificar o complemento readability.css e preservar contraste e foco.

**[src/onboarding.css](../src/onboarding.css)**

- **Faz:** Estilos específicos dos formulários de cadastro e triagem.
- **Efeito:** Define apresentação e estados visuais dos campos e seletores.
- **Pode ajustar:** Espaçamento e layout dos formulários; não esconder mensagens de validação ou controles de acessibilidade.

**[src/readability.css](../src/readability.css)**

- **Faz:** Ajustes finais de contraste, legibilidade e espaçamento.
- **Efeito:** Complementa os estilos anteriores conforme a ordem de importação.
- **Pode ajustar:** Contraste e leitura responsiva; verificar também estados de erro, alerta, foco e campos desabilitados.


### Regras compartilhadas

**[shared/disec-method.mjs](../shared/disec-method.mjs)**

- **Faz:** Fonte comum da metodologia DISEC: critérios, pesos, notas, trilhas e desempates.
- **Efeito:** Funções puras: recebem dados e devolvem configuração validada ou resultados; não gravam no banco.
- **Pode ajustar:** Administrador altera metodologia pelo sistema; defaultMethod é a base inicial, não substitui versões já salvas. Sem IA ou execução de fórmulas livres.

**[shared/criteria.mjs](../shared/criteria.mjs)**

- **Faz:** Catálogo inicial e validação dos critérios da avaliação legada.
- **Efeito:** Fornece nomes, dimensões e estrutura permitida ao servidor e à interface.
- **Pode ajustar:** Catálogo legado deve ser versionado pelo fluxo próprio. Não é o editor da metodologia DISEC.

**[shared/triage.mjs](../shared/triage.mjs)**

- **Faz:** Triagem determinística de completude, documentos, situação cadastral e impedimentos.
- **Efeito:** Produz pendências e prioridades sem aprovar empresas automaticamente.
- **Pode ajustar:** TRIAGE_MAX_AGE_DAYS e critérios de pendência; decisão de encaminhamento continua humana.

**[shared/triage-evidence.mjs](../shared/triage-evidence.mjs)**

- **Faz:** Tipos, validação e resumo das referências documentais da triagem.
- **Efeito:** Verifica campos, situação e datas; calcula pendências por evidência.
- **Pode ajustar:** Tipos e regras de validade. Referência documental não equivale a upload, autenticidade ou validação automática.

**[shared/legal-document.mjs](../shared/legal-document.mjs)**

- **Faz:** Verificação comum de formato e dígitos de CPF/CNPJ, incluindo formato alfanumérico suportado.
- **Efeito:** Normaliza e valida o documento localmente, sem consultar serviços externos.
- **Pode ajustar:** Algoritmo somente com revisão e testes; manter compatibilidade com valid_legal_document no PostgreSQL.

**[shared/input-masks.mjs](../shared/input-masks.mjs)**

- **Faz:** Formatação de documento, CNAE, telefone e contagens para apresentação.
- **Efeito:** Converte valores e máscaras sem persistência ou comprovação cadastral.
- **Pode ajustar:** Máscaras e formatos; não alterar o valor canônico necessário à validação e à busca por documento.

**[shared/file-preflight.mjs](../shared/file-preflight.mjs)**

- **Faz:** Pré-verificação local de arquivos e validação dos metadados enviados à API.
- **Efeito:** Verifica tamanho, extensão, assinatura e SHA-256; não armazena conteúdo no servidor.
- **Pode ajustar:** MAX_FILE_BYTES e formatos aceitos; não apresentar metadados do navegador como verificação independente do servidor.

**[shared/sectors.mjs](../shared/sectors.mjs)**

- **Faz:** Catálogo, pesquisa sem acentos e normalização dos setores de atuação.
- **Efeito:** Fornece opções e aceita nomes válidos de setores personalizados.
- **Pode ajustar:** sectorNames, sinônimos de busca e limites; preservar normalização compartilhada com o cadastro.

**[shared/workbench.mjs](../shared/workbench.mjs)**

- **Faz:** Filtros e progresso das telas de critérios e fila de triagem.
- **Efeito:** Deriva listas a partir dos dados recebidos; não modifica notas ou registros.
- **Pode ajustar:** Opções de busca e filtro; preservar a diferença entre nota zero e ausência de informação.


### Servidor

**[server/app.mjs](../server/app.mjs)**

- **Faz:** Entrada HTTP da API: sessões demonstrativas, cadastro, triagem, análises e retenção.
- **Efeito:** Lê e grava no PostgreSQL por transações; valida origem, permissões, corpo e revisões.
- **Pode ajustar:** Novas rotas e contratos passam aqui; cálculo DISEC fica em shared/disec-method.mjs. Não habilita produção nem autenticação real.

**[server/repository.mjs](../server/repository.mjs)**

- **Faz:** Acesso ao banco, auditoria, idempotência e montagem das respostas de empresas e análises.
- **Efeito:** Abre transações com o usuário da operação; controla concorrência e visibilidade das cópias do Baú.
- **Pode ajustar:** Consultas e campos retornados. Preserve isolamento, travas, revisão e proteção de respostas repetidas.

**[server/config.mjs](../server/config.mjs)**

- **Faz:** Carregamento da configuração local e construção da conexão PostgreSQL com TLS.
- **Efeito:** Lê .env.local quando existe; fornece conexões da API ou do administrador de migração.
- **Pode ajustar:** Host, porta, banco e certificados por variáveis de ambiente. Nunca colocar senhas neste arquivo nem desativar a verificação TLS.

**[server/database-status.mjs](../server/database-status.mjs)**

- **Faz:** Diagnóstico sanitizado de permissões, TLS, isolamento e proteções do banco.
- **Efeito:** Consulta metadados e bloqueia a inicialização quando as verificações obrigatórias falham.
- **Pode ajustar:** Ao acrescentar tabelas ou proteções, atualizar a relação verificada; não remover verificações para ocultar falhas.

**[server/disec.mjs](../server/disec.mjs)**

- **Faz:** Rotas de metodologia DISEC, simulação, avaliações, histórico e ordem de abordagem.
- **Efeito:** Persiste versões e avaliações; valida papel, alocação, rascunho e conclusão.
- **Pode ajustar:** Contratos e fluxo de avaliação. Regras matemáticas ficam em shared; versões concluídas permanecem imutáveis.

**[server/domain.mjs](../server/domain.mjs)**

- **Faz:** Regras da avaliação legada, erros de domínio e transições permitidas de análise.
- **Efeito:** Calcula resultados legados e rejeita operações inválidas; não acessa o banco diretamente.
- **Pode ajustar:** Somente a metodologia legada. Não confundir a evidência ausente deste motor com pendência nula da avaliação DISEC.

**[server/evaluation-metrics.mjs](../server/evaluation-metrics.mjs)**

- **Faz:** Agregação dos resultados legados salvos para gráficos e relatórios.
- **Efeito:** Consulta análises de empresas ativas e transforma resultados existentes em indicadores.
- **Pode ajustar:** Agrupamentos e períodos. Não inventar séries históricas nem apresentar estes indicadores como consolidação DISEC completa.

**[server/frontend.mjs](../server/frontend.mjs)**

- **Faz:** Entrega dos arquivos compilados e fallback de navegação da interface integrada.
- **Efeito:** Lê dist com proteção de caminhos; mantém respostas de erro da API separadas do HTML.
- **Pode ajustar:** Tipos de arquivo e regras de entrega; preservar bloqueios de travessia, links simbólicos e arquivos internos.

**[server/runtime.mjs](../server/runtime.mjs)**

- **Faz:** Inicialização comum do servidor e encerramento controlado.
- **Efeito:** Verifica o banco, abre a porta HTTP e encerra conexões ao receber sinais do sistema.
- **Pode ajustar:** Host e porta pelas opções ou ambiente. Novos serviços precisam também de encerramento controlado.

**[server/start.mjs](../server/start.mjs)**

- **Faz:** Inicializador usado por npm start para servir interface e API no mesmo processo.
- **Efeito:** Exige build integrado e APP_ORIGIN válido antes de abrir a porta, normalmente 3000.
- **Pode ajustar:** PORT, HOST e APP_ORIGIN pelo ambiente; não trocar este fluxo pela prévia estática em uma instalação real.

**[server/index.mjs](../server/index.mjs)**

- **Faz:** Inicializador da API separada utilizado no desenvolvimento.
- **Efeito:** Inicia o mesmo runtime sem servir a interface compilada.
- **Pode ajustar:** Configuração de desenvolvimento. Para aplicação integrada, usar server/start.mjs.

**[server/legal-identity.mjs](../server/legal-identity.mjs)**

- **Faz:** Validação do documento recebido e resumo seguro da identidade cadastral.
- **Efeito:** Normaliza CPF/CNPJ e mascara CPF nas respostas; não comprova regularidade cadastral.
- **Pode ajustar:** Mensagens e apresentação. A validação dos dígitos e a unicidade no banco devem continuar compatíveis.

**[server/startup-onboarding.mjs](../server/startup-onboarding.mjs)**

- **Faz:** Normalização do cadastro, consulta BrasilAPI e vínculo temporário do resultado ao usuário.
- **Efeito:** Sanitiza dados externos, limita consultas e resolve tokens para uso no cadastro.
- **Pode ajustar:** Campos aceitos, prazos e mapeamento do provedor. Indisponibilidade externa não deve ser tratada como cadastro validado.


### Operação e scripts

**[scripts/build.mjs](../scripts/build.mjs)**

- **Faz:** Compilação da aplicação integrada usada na instalação real.
- **Efeito:** Recria dist e registra o modo integrado, forçando o uso da API real.
- **Pode ajustar:** Opções de build com compatibilidade de hospedagem; não remover o marcador nem habilitar dados estáticos por engano.

**[scripts/build-preview.mjs](../scripts/build-preview.mjs)**

- **Faz:** Compilação da demonstração estática com exemplos fictícios.
- **Efeito:** Recria dist e escreve fixtures demonstrativas; não exporta o banco de desenvolvimento.
- **Pode ajustar:** Exemplos de demonstração. Não usar esta saída como instalação integrada com persistência.

**[scripts/dev.mjs](../scripts/dev.mjs)**

- **Faz:** Inicialização conjunta da API e do Vite durante desenvolvimento.
- **Efeito:** Abre processos filhos e encerra ambos ao sair ou detectar falha.
- **Pode ajustar:** Opções do Vite por argumentos. Instalação integrada utiliza npm start.

**[scripts/dev-db.mjs](../scripts/dev-db.mjs)**

- **Faz:** Preparação do PostgreSQL local de desenvolvimento com Docker e certificados.
- **Efeito:** Pode criar configuração local, certificados, contêiner e credenciais de desenvolvimento.
- **Pode ajustar:** Parâmetros do ambiente local; não tratar este script como provisionamento de produção nem publicar arquivos gerados com segredos.

**[scripts/migrate.mjs](../scripts/migrate.mjs)**

- **Faz:** Aplicação ordenada e transacional das migrações, com papéis separados.
- **Efeito:** Altera estruturas e permissões usando credenciais de migração; registra versões aplicadas.
- **Pode ajustar:** Acrescentar novas migrações ao final. Nunca editar uma migração publicada para modificar uma instalação existente.

**[scripts/seed.mjs](../scripts/seed.mjs)**

- **Faz:** Carga de usuários e empresas fictícias para desenvolvimento.
- **Efeito:** Grava dados demonstrativos no banco configurado.
- **Pode ajustar:** Fixtures de testes e desenvolvimento. Não executar em banco real para cadastrar usuários de produção.

**[scripts/check-database.mjs](../scripts/check-database.mjs)**

- **Faz:** Execução do diagnóstico de segurança e conexão do banco.
- **Efeito:** Consulta o diagnóstico e salva relatório sanitizado em .local.
- **Pode ajustar:** Apresentação operacional. Corrigir a causa dos erros, sem omitir verificações.

**[scripts/package-postgres.mjs](../scripts/package-postgres.mjs)**

- **Faz:** Empacotamento dos arquivos de instalação PostgreSQL.
- **Efeito:** Copia db para uma área temporária, calcula hashes e gera ZIP em work.
- **Pode ajustar:** Arquivos distribuídos e documentação; ao mudar SQL, reconstruir o pacote conforme o fluxo de distribuição.

**[scripts/test-browser.mjs](../scripts/test-browser.mjs)**

- **Faz:** Preparação de banco isolado e serviços para o roteiro de navegador legado.
- **Efeito:** Cria banco temporário, inicia processos de teste e remove recursos ao terminar.
- **Pode ajustar:** Roteiro e infraestrutura de teste. O cenário legado pode exigir atualização quando o fluxo de demonstração mudar.

**[scripts/test-postgres-installer.mjs](../scripts/test-postgres-installer.mjs)**

- **Faz:** Teste de instalação limpa e repetição do instalador PostgreSQL.
- **Efeito:** Cria recursos temporários de teste e verifica migrações, isolamento e permissões negativas.
- **Pode ajustar:** Número esperado de migrações e casos de atualização; não apontar o teste para um banco de trabalho real.


### Testes

**[tests/admin-archive.test.mjs](../tests/admin-archive.test.mjs)**

- **Faz:** Verificações de regressão: admin exclusivo: arquivamento, restauração, concorrência, auditoria e revogação.
- **Efeito:** Executa verificações; testes de integração e navegador podem criar bancos e recursos temporários.
- **Pode ajustar:** Acrescentar cenários de comportamento e falha. Não relaxar expectativas para esconder regressão; usar ambiente de teste isolado.

**[tests/browser-flow.mjs](../tests/browser-flow.mjs)**

- **Faz:** Verificações de regressão: jornada legada de avaliação e responsividade.
- **Efeito:** Executa verificações; testes de integração e navegador podem criar bancos e recursos temporários.
- **Pode ajustar:** Acrescentar cenários de comportamento e falha. Não relaxar expectativas para esconder regressão; usar ambiente de teste isolado.

**[tests/criteria-integration.test.mjs](../tests/criteria-integration.test.mjs)**

- **Faz:** Verificações de regressão: catálogos versionados: administração, avaliações variáveis, histórico e isolamento.
- **Efeito:** Executa verificações; testes de integração e navegador podem criar bancos e recursos temporários.
- **Pode ajustar:** Acrescentar cenários de comportamento e falha. Não relaxar expectativas para esconder regressão; usar ambiente de teste isolado.

**[tests/criteria.test.mjs](../tests/criteria.test.mjs)**

- **Faz:** Verificações de regressão: catálogo variável valida adição, remoção, duplicação e dimensões.
- **Efeito:** Executa verificações; testes de integração e navegador podem criar bancos e recursos temporários.
- **Pode ajustar:** Acrescentar cenários de comportamento e falha. Não relaxar expectativas para esconder regressão; usar ambiente de teste isolado.

**[tests/data.test.js](../tests/data.test.js)**

- **Faz:** Verificações de regressão: ranking inclui apenas publicadas, em ordem, e exclui reprovadas.
- **Efeito:** Executa verificações; testes de integração e navegador podem criar bancos e recursos temporários.
- **Pode ajustar:** Acrescentar cenários de comportamento e falha. Não relaxar expectativas para esconder regressão; usar ambiente de teste isolado.

**[tests/database-status.test.mjs](../tests/database-status.test.mjs)**

- **Faz:** Verificações de regressão: falhas do diagnóstico não expõem credenciais e impedem inicialização.
- **Efeito:** Executa verificações; testes de integração e navegador podem criar bancos e recursos temporários.
- **Pode ajustar:** Acrescentar cenários de comportamento e falha. Não relaxar expectativas para esconder regressão; usar ambiente de teste isolado.

**[tests/domain.test.mjs](../tests/domain.test.mjs)**

- **Faz:** Verificações de regressão: referências sintéticas reproduzem índices 46, 67 e 32 no servidor.
- **Efeito:** Executa verificações; testes de integração e navegador podem criar bancos e recursos temporários.
- **Pode ajustar:** Acrescentar cenários de comportamento e falha. Não relaxar expectativas para esconder regressão; usar ambiente de teste isolado.

**[tests/evaluation-metrics.test.mjs](../tests/evaluation-metrics.test.mjs)**

- **Faz:** Verificações de regressão: evaluation-metrics.
- **Efeito:** Executa verificações; testes de integração e navegador podem criar bancos e recursos temporários.
- **Pode ajustar:** Acrescentar cenários de comportamento e falha. Não relaxar expectativas para esconder regressão; usar ambiente de teste isolado.

**[tests/input-preflight.test.mjs](../tests/input-preflight.test.mjs)**

- **Faz:** Verificações de regressão: máscaras formatam CPF, CNPJ, CNAE e telefone sem mudar o valor canônico.
- **Efeito:** Executa verificações; testes de integração e navegador podem criar bancos e recursos temporários.
- **Pode ajustar:** Acrescentar cenários de comportamento e falha. Não relaxar expectativas para esconder regressão; usar ambiente de teste isolado.

**[tests/integration.test.mjs](../tests/integration.test.mjs)**

- **Faz:** Verificações de regressão: API + PostgreSQL 16: permissões, RLS, revisão, idempotência e trilha append-only.
- **Efeito:** Executa verificações; testes de integração e navegador podem criar bancos e recursos temporários.
- **Pode ajustar:** Acrescentar cenários de comportamento e falha. Não relaxar expectativas para esconder regressão; usar ambiente de teste isolado.

**[tests/legal-identity.test.mjs](../tests/legal-identity.test.mjs)**

- **Faz:** Verificações de regressão: valida e normaliza CPF, CNPJ numérico e CNPJ alfanumérico.
- **Efeito:** Executa verificações; testes de integração e navegador podem criar bancos e recursos temporários.
- **Pode ajustar:** Acrescentar cenários de comportamento e falha. Não relaxar expectativas para esconder regressão; usar ambiente de teste isolado.

**[tests/preview.test.mjs](../tests/preview.test.mjs)**

- **Faz:** Verificações de regressão: prévia admin: remove/restaura exemplos localmente sem recalcular notas e bloqueia demais escritas.
- **Efeito:** Executa verificações; testes de integração e navegador podem criar bancos e recursos temporários.
- **Pode ajustar:** Acrescentar cenários de comportamento e falha. Não relaxar expectativas para esconder regressão; usar ambiente de teste isolado.

**[tests/sectors.test.mjs](../tests/sectors.test.mjs)**

- **Faz:** Verificações de regressão: catálogo amplo, sem duplicação e em ordem alfabética pt-BR.
- **Efeito:** Executa verificações; testes de integração e navegador podem criar bancos e recursos temporários.
- **Pode ajustar:** Acrescentar cenários de comportamento e falha. Não relaxar expectativas para esconder regressão; usar ambiente de teste isolado.

**[tests/startup-onboarding.test.mjs](../tests/startup-onboarding.test.mjs)**

- **Faz:** Verificações de regressão: valida contatos e URLs e distingue impedimentos de pendências.
- **Efeito:** Executa verificações; testes de integração e navegador podem criar bancos e recursos temporários.
- **Pode ajustar:** Acrescentar cenários de comportamento e falha. Não relaxar expectativas para esconder regressão; usar ambiente de teste isolado.

**[tests/triage-evidence.test.mjs](../tests/triage-evidence.test.mjs)**

- **Faz:** Verificações de regressão: referências validam campos, datas e endereços sem buscar URLs.
- **Efeito:** Executa verificações; testes de integração e navegador podem criar bancos e recursos temporários.
- **Pode ajustar:** Acrescentar cenários de comportamento e falha. Não relaxar expectativas para esconder regressão; usar ambiente de teste isolado.

**[tests/triage.test.mjs](../tests/triage.test.mjs)**

- **Faz:** Verificações de regressão: triagem calcula completude sem aprovar e detecta divergências e impedimentos.
- **Efeito:** Executa verificações; testes de integração e navegador podem criar bancos e recursos temporários.
- **Pode ajustar:** Acrescentar cenários de comportamento e falha. Não relaxar expectativas para esconder regressão; usar ambiente de teste isolado.

**[tests/workbench.test.mjs](../tests/workbench.test.mjs)**

- **Faz:** Verificações de regressão: busca e filtros da análise preservam códigos e distinguem nota zero de evidência ausente.
- **Efeito:** Executa verificações; testes de integração e navegador podem criar bancos e recursos temporários.
- **Pode ajustar:** Acrescentar cenários de comportamento e falha. Não relaxar expectativas para esconder regressão; usar ambiente de teste isolado.

**[tests/workspace.test.mjs](../tests/workspace.test.mjs)**

- **Faz:** Verificações de regressão: filtros combinam dimensão, pontuação, data e favoritos sem mutar índices.
- **Efeito:** Executa verificações; testes de integração e navegador podem criar bancos e recursos temporários.
- **Pode ajustar:** Acrescentar cenários de comportamento e falha. Não relaxar expectativas para esconder regressão; usar ambiente de teste isolado.

**[tests/retention-browser.mjs](../tests/retention-browser.mjs)**

- **Faz:** Verificações de regressão: lixeira, Baú, consulta sem edição e recuperação em navegador.
- **Efeito:** Executa verificações; testes de integração e navegador podem criar bancos e recursos temporários.
- **Pode ajustar:** Acrescentar cenários de comportamento e falha. Não relaxar expectativas para esconder regressão; usar ambiente de teste isolado.

**[tests/disec-integration.test.mjs](../tests/disec-integration.test.mjs)**

- **Faz:** Verificações de regressão: DISEC HTTP/PostgreSQL: permissões, simulação, versões, pendências, concorrência e histórico imutável.
- **Efeito:** Executa verificações; testes de integração e navegador podem criar bancos e recursos temporários.
- **Pode ajustar:** Acrescentar cenários de comportamento e falha. Não relaxar expectativas para esconder regressão; usar ambiente de teste isolado.

**[tests/hosting.test.mjs](../tests/hosting.test.mjs)**

- **Faz:** Verificações de regressão: hospedagem: interface, navegação, arquivos e API compartilham um servidor.
- **Efeito:** Executa verificações; testes de integração e navegador podem criar bancos e recursos temporários.
- **Pode ajustar:** Acrescentar cenários de comportamento e falha. Não relaxar expectativas para esconder regressão; usar ambiente de teste isolado.

**[tests/disec.test.mjs](../tests/disec.test.mjs)**

- **Faz:** Verificações de regressão: cinco exemplos, cortes completos e prontidão independente da trilha.
- **Efeito:** Executa verificações; testes de integração e navegador podem criar bancos e recursos temporários.
- **Pode ajustar:** Acrescentar cenários de comportamento e falha. Não relaxar expectativas para esconder regressão; usar ambiente de teste isolado.


### Configuração do Vite

**[vite.config.js](../vite.config.js)**

- **Faz:** Configuração do Vite para desenvolvimento e prévia técnica.
- **Efeito:** Define portas e proxy /api; não cria nem hospeda o backend por conta própria.
- **Pode ajustar:** API_PROXY_TARGET e portas de desenvolvimento. O fluxo integrado de npm start usa o servidor Node.

