# ADTIS 2.0 · Homologação da fase 28.9

## Base auditada

A referência oficial era `feat/adtis-v2-functional-completion-superpowers` no commit `faf5b01`. A cópia inicialmente disponível estava em `4176eeb`. A revisão foi feita em uma cópia isolada da branch oficial. O catálogo da base tinha 58 migrações. Esta entrega acrescenta `059_enterprise_evaluation_stage.sql`. A homologação parte das migrações 001–013, provisiona o Super Administrador de teste e continua até a 059.

A continuação parte do commit local `f44ce53` e acrescenta `060_institution_settings.sql`. A migração registra versões da configuração institucional, restringe a escrita ao Super Administrador com autenticação recente e retorna ao Portal apenas o nome e o e-mail de atendimento, dentro do contexto empresarial autorizado.

A Visão Geral ainda exibia conversões, faixas e minigráficos estáticos em sessão autenticada. O formulário manual anunciava CNPJ opcional, mas exigia CNPJ ao enviar. O hash do painel podia continuar visível durante a revalidação após logout. O teste de reavaliação também esperava a troca do ranking antes de uma segunda publicação, em desacordo com a regra vigente. O instalador por `psql` aplicava somente até 039 e o Portal não recebia a etapa da avaliação manual.

## Alterações

- O cadastro manual aceita CNPJ ou CPF do responsável legal pelo contrato existente. As duas formas passam pelas mesmas validações de documento, reserva de unicidade e persistência. Vertical declarada e tecnologia são armazenadas no catálogo de perfil já existente.
- O Acompanhamento 360 abre empresas sem nota. A edição usa os campos com leitura e escrita autorizadas pela API, protege a revisão contra concorrência e exibe os eventos cadastrais gravados. A vertical de uma avaliação publicada tem precedência sobre a declaração inicial.
- A Visão Geral consolida a carteira, a classificação por faixa, as médias dos resultados publicados e atividades derivadas de datas persistidas. Gráficos e números fixos ficam na prévia. Agenda e documentos estão disponíveis no perfil empresarial. A navegação normal reserva a barra lateral aos ambientes prioritários.
- O ranking continua com uma linha por empresa e posição por versão DISEC. A nota é atualizada na publicação. Há filtro por setor, variação frente à publicação anterior da mesma versão e download CSV com a conta selecionada na aba.
- A sessão precisa ser validada antes que o shell abra um painel indicado na URL. A proteção também vale na transição de saída e na revogação.
- A Central pode solicitar informações ou documentos da empresa pela análise em andamento. A solicitação usa o vínculo empresarial e as permissões existentes de documentos.
- O Portal exibe a etapa autorizada da análise atual. A consulta exige `enterprise.results.read` na empresa selecionada e devolve apenas a etapa. A publicação anterior continua disponível durante a reavaliação.
- Os instaladores por Node e por `psql` usam o mesmo conjunto de migrações até 059, incluindo atualização e reaplicação.
- A imagem de hospedagem inclui health check e o executável ClamAV. O guia descreve TLS, volume privado, atualização de assinaturas, migração, e-mail, restauração e rollback.

## Continuação

- O cadastro inicial aceita uma referência documental pela interface. A API aceita até dez por cadastro e grava cada uma como recebida. Após o cadastro, o operador autorizado pode atribuir a análise, solicitar documentos e emitir convites individuais para representantes da mesma empresa. Os convites usam verificação e aprovação pelos fluxos de identidade existentes.
- A Central distingue devolução de uma avaliação concluída ainda sem publicação e reavaliação de um resultado publicado. A devolução autorizada gera um rascunho com os critérios da versão original e preserva o registro concluído. A administração pode autorizar ou recusar a solicitação.
- O Ranking e o Acompanhamento 360 exibem posições reconstruídas com as publicações da carteira atualmente autorizada. A ordem usa a nota, a versão e os mesmos critérios de desempate do ranking atual. A reconstrução usa empresas atualmente visíveis e, portanto, pode refletir mudanças posteriores de acesso ou arquivamento. A evolução por critério compara avaliações da mesma versão e preserva a diferença entre nota zero e valor ausente.
- O Portal exibe a recomendação armazenada na publicação DISEC e a orientação da revisão documental nos estados de correção e recusa. Os estados são restritos aos documentos da empresa selecionada. A Visão Geral compara os meses correspondentes de duas janelas quando há observações publicadas.
- A Gestão de Pessoas apresenta quatro perfis oficiais. Representante e colaborador são vínculos do perfil empresarial e mantêm as permissões próprias de cada vínculo. Na Administração Avançada, o Super Administrador configura o nome e o e-mail de atendimento exibidos no Portal. A mudança é versionada e vinculada ao responsável.

## Matriz

| Fase | Estado | Evidência e limite |
| --- | --- | --- |
| 28.9.1 Auditoria | Concluído e validado | GitHub, histórico local, migrações, contratos de sessão e dados conferidos. |
| 28.9.2 Navegação | Concluído e validado | Navegação principal em sessão autenticada, acesso direto por perfil e revogação testados. Módulos retirados preservados para regressão em ambiente isolado. |
| 28.9.3 Cadastro | Concluído e validado | Cadastro, duplicidade, referência documental, convites, solicitação de arquivo e edição auditada. Os painéis de carteira e ranking paginam a apresentação da lista autorizada. |
| 28.9.4 Central de Análises | Concluído e validado | Triagem, atribuição, critérios, aprovação, publicação, solicitação de complemento e devolução para correção. |
| 28.9.5 DISEC | Concluído e validado | Pesos 40/40/20 e cortes em 60 preservados. Testes de pendência, escala, entrevista, publicação e versões. |
| 28.9.6 Ranking Geral | Concluído e validado | Ranking por versão, busca, filtros, variação de nota e histórico de posições reconstruído a partir da carteira autorizada. |
| 28.9.7 Acompanhamento 360 | Concluído e validado | Perfil sem avaliação, histórico de publicações, notas versionadas, evolução por critério e posições reconstruídas. |
| 28.9.8 Visão Geral | Concluído e validado | Indicadores reais, estados vazios, datas persistidas e comparação de períodos com observações. |
| 28.9.9 Gestão de Pessoas | Concluído e validado | Quatro rótulos de perfil, permissões por vínculo, aprovação, recuperação e revogação. |
| 28.9.10 Portal Empresarial | Concluído e validado | Etapa atual, resultados e recomendações publicados, documentos e instruções em caso de devolução. |
| 28.9.11 Administração Avançada | Concluído e validado | Metodologia, simulação e versões, diagnóstico de integrações e configuração institucional versionada. |
| 28.9.12 Frontend | Parcialmente implementado | Auditoria das telas prioritárias e correções de contraste, nomes acessíveis, foco e alvos de toque. Orca validado na solicitação de acesso e no cadastro empresarial. A conformidade integral depende de ensaios assistivos nas demais telas. |
| 28.9.13 Segurança e dados | Parcialmente implementado | Migrações, RLS, escopo de contas, concorrência e revogação cobertos em PostgreSQL descartável. Instalação persistente real não foi acessada. |
| 28.9.14 Preparação para nuvem | Concluído e validado | Imagem de produção executada localmente com PostgreSQL por TLS, sessão segura, health check, ClamAV e volume privado. O guia descreve migração, restauração e rollback para instalação futura. |
| 28.9.15 Homologação integral | Parcialmente implementado | Jornada aprovada localmente. A execução remota segue bloqueada antes da primeira etapa do workflow. |
| GitHub Actions | Bloqueado | A segunda tentativa do workflow 45592465447 terminou com seis falhas sem runner e sem etapas. A causa permanece indeterminada. |
| Homologação em provedor externo | Pendente | Requer provedor de homologação, domínio, banco, volume e serviço de e-mail. |
| Sistema-filho e implantação em produção | Fora do escopo | Nenhuma integração externa do sistema-filho nem implantação em produção foi executada. |

## Comandos e evidências

```sh
npm test
npm run build
npm run test:homologacao
node scripts/test-v2-disposable.mjs --core-ui-only
node scripts/test-v2-disposable.mjs --installer-only
node scripts/test-v2-disposable.mjs --installer-only --postgres16
```

A execução local usou PostgreSQL 18 descartável, Node.js 24 e Chromium do ambiente. O download do Chromium empacotado pelo Playwright recebeu HTTP 403. A evidência foi gerada com o mesmo Playwright e o executável Chromium 155 fornecido pelo ambiente. Cada pasta em `docs/testes-isolados/` registra o cenário, o identificador do contêiner descartável e o resultado das etapas. Os registros exibidos nas capturas são de testes em banco real descartável.

A suíte `npm run test:homologacao` encerrou com código 0. Foram validados cadastro e e-mail isolado, autenticação, sessões, permissões, vínculos por empresa, interface, restauração e jornada. Uma execução adicional na cópia de entrega confirmou 195 testes unitários aprovados e o cadastro responsivo a 320 e 390 px. O build estático validou oito páginas e 49 scripts. [Evidência consolidada](evidencias-homologacao-adtis/fase28-9/execucao-local.json)

A paridade dos instaladores comparou 2.332 objetos e suas políticas e permissões. Incluiu instalação, atualização até 059 e reaplicação, preservando as sessões criadas antes da atualização. [Evidência dos instaladores](evidencias-homologacao-adtis/fase28-9/instaladores-paridade.json)

A jornada manual verificou o cadastro, o vínculo com o representante, a distribuição, a triagem, o salvamento parcial, o recebimento de uma solicitação de documento pelo Portal, a aprovação e a publicação. A reavaliação verificou as notas publicadas de 60 e 80 e a evolução de 20 pontos dentro da mesma versão DISEC. A primeira nota continuou disponível no ranking e no Portal até a segunda publicação. Uma nova instância da aplicação consultou os registros no mesmo PostgreSQL e confirmou a persistência.

A execução remota da base `faf5b01` registrou falha. Os jobs consultados não disponibilizaram etapas ou logs, e a causa permanece indeterminada. [GitHub Actions 45503995130](https://github.com/LauanSilvaMr/AnaliseEmpresa/actions/runs/45503995130)

## Capturas dos painéis

As capturas foram feitas com a aplicação autenticada. Foram usados registros sintéticos gravados no PostgreSQL descartável pelos testes.

| Painel | Captura |
| --- | --- |
| Visão Geral | [Desktop](evidencias-homologacao-adtis/fase28-9/visao-geral-publicada-desktop.png) · [celular](evidencias-homologacao-adtis/fase28-9/visao-geral-mobile.png) |
| Central de Análises | [Desktop](evidencias-homologacao-adtis/fase28-9/central-de-analises-desktop.png) |
| Ranking Geral | [Desktop](evidencias-homologacao-adtis/fase28-9/ranking-geral-desktop.png) |
| Acompanhamento Empresarial 360 | [Resultado publicado](evidencias-homologacao-adtis/fase28-9/acompanhamento-360-publicado-desktop.png) · [cadastro editado](evidencias-homologacao-adtis/fase28-9/acompanhamento-360-apos-edicao.png) |
| Gestão de Pessoas | [Super Administrador](evidencias-homologacao-adtis/fase28-9/gestao-de-pessoas-desktop.png) |
| Portal Empresarial | [Celular](evidencias-homologacao-adtis/fase28-9/portal-empresarial-mobile.png) |
| Administração Avançada | [Desktop](evidencias-homologacao-adtis/fase28-9/administracao-avancada-desktop.png) |

## Limites de implantação

O build local usou a CA do proxy no BuildKit. A imagem executou como usuário `node` e atingiu o estado `healthy`. O teste confirmou `tlsVerified: true` em PostgreSQL 18.7, resposta HTTP 200 em `/api/auth/login`, sessão `Secure` e `HttpOnly`, diretório privado `0700` e ClamAV 1.4.6. Na continuação, o scanner rejeitou um arquivo de teste e o arquivo limpo permaneceu no volume após recriar o contêiner. A entrega externa de e-mail e a validação em provedor continuam pendentes. [Evidência do contêiner local](evidencias-homologacao-adtis/fase28-9/continuidade/container-local.json)

## Evidências da continuação

- A suíte local de homologação cobriu 199 testes unitários, os seis grupos de testes em PostgreSQL 18 e a jornada completa até o reinício. O navegador verificou a devolução para correção, as referências e os dois convites do cadastro, a paginação da carteira, a orientação documental e a recomendação DISEC no Portal. [Execução local](evidencias-homologacao-adtis/fase28-9/continuidade/homologacao-local.json)
- A atualização de 059 para 060 preservou as contas e sessões usadas no ensaio. A comparação dos instaladores Node e psql verificou 2.351 objetos, políticas e permissões. [Paridade dos instaladores](evidencias-homologacao-adtis/fase28-9/continuidade/instaladores-paridade.json)
- O axe reportou 87 ocorrências iniciais e zero na última varredura dos dez estados examinados. Os testes manuais verificaram foco, Escape e reflow a 320 px. [Acessibilidade](evidencias-homologacao-adtis/fase28-9/continuidade/acessibilidade.json)
- A imagem executou com PostgreSQL por TLS, sessão segura e health check saudável. O ClamAV rejeitou a assinatura sintética e aceitou o arquivo limpo, que permaneceu no volume após recriar o contêiner. Os testes usaram recursos locais descartáveis. [Contêiner e armazenamento](evidencias-homologacao-adtis/fase28-9/continuidade/container-local.json)
- Capturas autenticadas da continuação. [Evolução por critério](evidencias-homologacao-adtis/fase28-9/continuidade/acompanhamento-360-evolucao.png) · [Recomendação no Portal](evidencias-homologacao-adtis/fase28-9/continuidade/portal-recomendacao-publicada.png) · [Configuração institucional](evidencias-homologacao-adtis/fase28-9/continuidade/administracao-configuracao-institucional.png)

## Reexecução após a falha remota

- A suíte `npm run test:homologacao` encerrou com código 0 em Node.js 22 e Chromium 155. Passaram 199 testes unitários e os seis grupos com PostgreSQL 18 descartável. A jornada confirmou cadastro manual, avaliação, publicação no Portal, reavaliação e persistência depois do reinício.
- Com Node.js 22, os instaladores por Node e psql aplicaram as 60 migrações e apresentaram paridade dentro de cada versão do PostgreSQL. No 16, o teste comparou 1.828 objetos e permissões. No 18, comparou 2.351. Os dois ensaios preservaram a conta, os papéis e as sessões que existiam antes da atualização. O bootstrap local passou a informar a versão do catálogo aplicado.
- A imagem de produção também respondeu em PostgreSQL 16.15 com TLS verificado, health check saudável, autenticação ativa e cookie de sessão `Secure` e `HttpOnly`. O ensaio usou um banco descartável. O contêiner persistente de desenvolvimento ficou fora da reexecução.
- Com Orca 43.1 e Chromium 156, a solicitação de acesso anunciou nome e e-mail como campos obrigatórios. No painel autenticado, o Orca anunciou o botão Nova startup, o diálogo e o primeiro campo. Enter abriu o cadastro e Escape devolveu o foco ao botão. O teste registrou os anúncios na saída de depuração do Orca em Linux.
- O benchmark passou nos cenários obrigatórios de 100, 1.000 e 10.000 empresas. O teste exploratório de 25.000 encontrou erros de tempo e espaço. O de 50.000 atingiu o limite do armazenamento temporário do banco.
- A segunda tentativa dos seis jobs remotos terminou sem runner e sem etapas. A consulta aos logs do job de PostgreSQL 16 devolveu HTTP 404 (`BlobNotFound`). [Tentativa no GitHub Actions](https://github.com/LauanSilvaMr/AnaliseEmpresa/actions/runs/45592465447/attempts/2) · [Evidência da reexecução](evidencias-homologacao-adtis/fase28-9/continuidade/reexecucao-local.json)

## Operação

O `README.md` descreve a execução local. O roteiro manual contém os casos e o registro de execução. O guia de hospedagem cobre variáveis, migrações, backups, restauração e rollback do serviço integrado. [Execução local](../README.md) · [Roteiro manual](HOMOLOGACAO-MANUAL.md) · [Hospedagem integrada](HOSPEDAGEM-INTEGRADA.md)

## Arquivos alterados

| Área | Arquivos principais |
| --- | --- |
| Cadastro, Visão Geral e navegação | `frontend/index.html`, `frontend/src/shell/overview-controller.js`, `frontend/src/shell/scripts/cadastro-startup.js`, `frontend/src/shell/scripts/navegacao.js`, `server/startup-onboarding.mjs` |
| Central, Ranking Geral e Acompanhamento 360 | `frontend/src/integrations/live.js`, `frontend/pages/ranking-geral.html`, `frontend/src/panels/ranking-geral/scripts/ranking.js`, `frontend/src/panels/acompanhamento-360/scripts/acompanhamento.js`, `shared/ranking.mjs` |
| Portal e API do portfólio | `frontend/src/portal/portal.js`, `frontend/src/portal/profile-fields.js`, `server/app.mjs`, `server/v2.mjs`, `server/evaluation-metrics.mjs`, `server/repository.mjs` |
| Banco e instalação | `db/059_enterprise_evaluation_stage.sql`, `db/instalar-postgres.sql`, `db/runtime-grants.sql`, `db/self-hosted/`, `scripts/migration-catalog.mjs` |
| Hospedagem e homologação | `Dockerfile`, `README.md`, `docs/HOSPEDAGEM-INTEGRADA.md`, `scripts/test-v2-disposable.mjs`, `tests/` |

Para obter a lista exata a partir da base auditada, use `git diff --name-status faf5b01..HEAD` na cópia isolada com o commit desta entrega.
