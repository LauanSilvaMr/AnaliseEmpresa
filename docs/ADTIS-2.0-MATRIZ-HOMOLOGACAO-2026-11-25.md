# Matriz de implementação e homologação do ADTIS 2.0

Linha de base lida no remoto em 25 de novembro de 2026, commit `c0703b94173479d1f3cdc22fff0b1c2276e5a7ee`. Ambiente local com Node.js 24.22.1, Python 3.12.14 e Docker 29.9.2. Os READMEs e o ZIP descrevem o formulário externo, o contrato de sincronização e o painel Python usados como referências. A instalação do ADTIS carrega migrações de 001 a 061 nessa linha de base.

Cada resultado abaixo indica o alcance da evidência. As verificações unitárias não substituem a homologação com banco, navegador e serviços autorizados.

| Fase | Escopo | Situação registrada | Evidência e próxima verificação |
|---|---|---|---|
| 01 | Auditoria | Parcialmente implementada | Inventário da branch, testes e anexos disponível nesta matriz. Falta verificar os fluxos e contratos em execução. |
| 02 | Verificação, convites, recuperação e e-mail | Parcialmente implementada | Transportes Resend, Brevo e SMTP, fila, worker e códigos cobertos por testes locais. O banco rotula aceite como entrega e o painel não mostra confirmação do destinatário. Homologação real bloqueada por configuração e caixa autorizada. |
| 03 | Formulário do Sistema Filho | Parcialmente implementada | O ZIP contém formulário externo, SQLite, sincronização e testes. O código do formulário ainda não integra a branch oficial. |
| 04 | Identidade, pontuação e privacidade do Filho | Parcialmente implementada | O ZIP contém retomada e LGPD. Sua implementação precisa exigir posse verificada do e-mail, validação da sequência e cálculo no servidor. |
| 05 | Protocolo Pai–Filho | Não implementada | As rotas V1 do anexo pertencem ao receptor Python. A captação interna em `server/capture-api.mjs` usa contratos próprios. |
| 06 | Persistência da integração | Não implementada | O banco existente inclui captação e oportunidades, sem o modelo de diagnósticos e telemetria do protocolo externo. |
| 07 | Analítica do Sistema Filho | Não implementada | O painel Python define métricas, funil, presença de 15 s e inatividade de 2 min. O painel oficial precisa de consultas autorizadas sobre dados reais. |
| 08 | Oportunidades e conversão | Parcialmente implementada | As migrações 046 a 058 cobrem inteligência, filtros e escopos. Falta ligar diagnósticos externos à triagem e à conversão. |
| 09 | Cadastro empresarial | Parcialmente implementada | O commit `738207c` e as suítes de cadastro cobrem CNPJ, consulta e campos empresariais. Falta fechar a matriz dos provedores e a jornada real. |
| 10 | Governança DISEC | Parcialmente implementada | Edição e comparação de metodologia, testes do editor e regras de publicação existentes. Falta validar o ciclo completo de revisão e aprovação com evidências. |
| 11 | Simulador DISEC | Implementada | Administração Avançada compara cortes e recalcula critérios comparáveis usando Python. O relatório registra justificativa, exclusões, transições, variações e sensibilidade, com exportação CSV. |
| 12 | Laboratório e Ciclo de Evidência | Parcialmente implementada | Modelos no frontend e integração do ciclo com atividades do Acompanhamento. Falta comprovar a persistência, o histórico e as permissões próprias dos experimentos. |
| 13 | Inteligência empresarial | Parcialmente implementada | Há recomendações explicáveis, métricas e escopos de portfólio. Faltam verificação do gêmeo digital, índice de confiança, grafo e metodologia de impacto. A previsão depende de dados históricos suficientes. |
| 14 | Acompanhamento 360 | Parcialmente implementada | Operações e projeções cobrem carteira, atividades, documentos, planos e histórico. Falta validar a linha do tempo integrada ao diagnóstico, experimento e comunicação. |
| 15 | Sincronização entre painéis | Parcialmente implementada | Há testes da projeção das publicações oficiais e de reavaliações. Falta executar a jornada após reinício e conferir as interfaces novas. |
| 16 | APIs e integrações | Parcialmente implementada | Administração e migração 061 expõem configuração, tráfego local e sinal do worker. Faltam confirmação de entrega, Sistema Filho e serviços analíticos. |
| 17 | Notificações | Parcialmente implementada | Fila autenticada e automações de prazo existentes. Falta um catálogo unificado de eventos e preferências. |
| 18 | Observabilidade | Parcialmente implementada | Prontidão de escrita, diagnóstico autorizado, agregados HTTP e histórico de 60 minutos por processo, conexões PostgreSQL e fila/worker de e-mail. Pendentes retenção persistente e alertas. |
| 19 | Segurança e permissões | Parcialmente implementada | Sessões, permissões por escopo, RLS e teste de revogação existentes. Falta validação dos fluxos novos e revisão dos privilégios e da retenção. |
| 20 | Layout | Implementada, mas não validada nesta rodada | O build verifica oito páginas e 56 scripts. Capturas da rodada exigem navegador local compatível. |
| 21 | Manutenibilidade | Parcialmente implementada | A Gestão de Pessoas ainda tem 25 scripts e 31 folhas de estilo. A refatoração precisa de regressão visual. |
| 22 | Desempenho | Implementada, mas não validada nesta rodada | `tests/v2-intelligence-benchmark.mjs` define os cenários sintéticos. Metas dependem de medições concluídas no PostgreSQL descartável. |
| 23 | Homologação local | Parcialmente implementada | `npm test` passou com 202 testes na linha de base. Os builds e a verificação do frontend passaram. As suítes isoladas são executadas separadamente. |
| 24 | Documentação e evidências | Parcialmente implementada | Há OpenAPI, guias de banco, e-mail e hospedagem, além de evidências históricas. O manifesto final depende dos resultados desta rodada. |

## Suítes locais

- A homologação inclui os testes do editor metodológico, dos experimentos e do Ciclo de Evidência, além da suíte Python pelo comando `npm run test:disec:python`.
- Na linha de base, a execução exploratória de todos os arquivos `*.test.*` teve 251 aprovações e 10 falhas. Quatro arquivos importam módulos do frontend legado removido. Seis precisam de um banco de desenvolvimento na porta 55432. O runner descartável é o caminho para os roteiros atuais de PostgreSQL.
- A instalação do Chromium pelo Playwright retornou HTTP 403 do CDN. Há Chromium de sistema disponível e a compatibilidade deve ser verificada no roteiro de navegador.
- A configuração real dos provedores e do worker não estava presente no checkout dedicado. Para confirmar recebimento, a rodada real exige um ambiente autorizado e uma caixa de teste indicada pelo responsável.

## Ordem de implementação

1. Incorporar as suítes recentes e fixar a referência de homologação.
2. Tratar recibos de e-mail e estados operacionais sem usar o aceite do transporte como confirmação de entrega.
3. Integrar e proteger o formulário externo, depois validar a comunicação com o receptor e o armazenamento em PostgreSQL descartável.
4. Provar o fluxo de analítica e conversão com permissões e dados persistidos.
5. Completar governança, simulação, laboratório, inteligência e integração operacional com os módulos existentes.
6. Executar a jornada integral, os cenários de falha, os benchmarks e a regressão visual, atualizando o manifesto com a evidência produzida.

## Resultados desta atualização

- Suíte principal ampliada: 213 testes, zero falhas.
- Simulador DISEC em Python: 5 testes, zero falhas.
- PostgreSQL 16 descartável: paridade Node e psql confirmada em 1.854 verificações na migração 061.
- Build integrado, verificação e build do frontend: concluídos na linha de base.

## Recibos Resend

- Fases 02 e 16, migração 062. O aceite do transporte tem estado próprio. O webhook Resend autenticado confirma entrega ao servidor destinatário e registra adiamentos, devoluções, reclamações, supressões e falhas. Brevo e SMTP continuam com confirmação no nível do transporte.
- A suíte principal passou com 214 testes. Os builds e a verificação do frontend passaram. A suíte isolada de e-mail confirmou aceite, adiamento, entrega e idempotência com HTTP e PostgreSQL 18.
- Paridade Node e psql na migração 062 com 1.869 verificações no PostgreSQL 16 e 2.404 no PostgreSQL 18. A confirmação de recebimento real continua condicionada a configuração e caixa autorizadas.

## Receptor do Sistema Filho

- Fases 05 e 06, migração 063. As seis rotas do receptor gravam catálogo, progresso, pontuação calculada, revisões e telemetria. Os testes descartáveis cobrem deduplicação, conflitos, rejeição de resultado incompatível, sequência, revogação e exclusão.
- O emissor Python homologou a publicação do catálogo contra o receptor HTTP e o PostgreSQL 18. A suíte principal passou com 214 testes. Paridade dos instaladores na migração 063 em 2.020 verificações no PostgreSQL 16 e 2.610 no PostgreSQL 18.
- A jornada do formulário externo, as consultas paginadas e a recuperação com os dados da integração seguem pendentes neste marco. [Contrato e modelo de persistência](SISTEMA-FILHO-INTEGRACAO.md)

## Formulário externo

- Fases 03 a 05. O serviço Python preserva o HTML das cinco etapas, vincula rascunho e prova de e-mail à sessão e envia os registros pela fila persistente no SQLite. O formulário calcula o resultado no servidor e pode retomar por link de uso único ou com nova prova de e-mail.
- Sete testes Python passaram. A jornada Chromium percorreu as cinco etapas entre 1366×768 e 390×844, verificou rascunho, retomada, pontuação idêntica no PostgreSQL, revogação com novo aceite e exclusão sincronizada.
- O e-mail do formulário foi verificado com transporte sintético. O recebimento por SMTP em uma caixa real e a exportação direta da telemetria detalhada do Pai pelo titular continuam pendentes. [Guia do serviço externo](../integrations/adtis-child/README.md)

## Analítica

- Fase 07, migração 064. O painel interno mostra indicadores, funil de cinco etapas, sessões ao vivo, origem, evolução, perguntas e perfil individual paginado. Os filtros alcançam o CSV, que contém apenas os dados agregados.
- A suíte isolada validou autorização, filtros, perfil, presença recente e exportação. O Chromium exibiu o diagnóstico recém-sincronizado, abriu seu perfil e confirmou os filtros. A consulta agregada usa JIT desativado por função após um timeout observado na primeira execução.
- A suíte principal permaneceu com 214 testes aprovados. A paridade Node e psql foi confirmada no PostgreSQL 16 e 18. A classificação e conversão operacional de oportunidades têm uma entrega própria.

## Oportunidades e restauração

- Fase 08, migração 065. A conclusão do diagnóstico registra uma oportunidade com prioridade explicável. O perfil permite encaminhar, atribuir responsável, registrar contato e vincular uma empresa existente. A conversão cria a oportunidade no Acompanhamento 360 e preserva a origem e a versão externas.
- A integração passou com reautenticação, transições, reenvio idempotente, vínculo, filtros e ausência de avaliação oficial automática. O navegador registrou a triagem a partir do diagnóstico sincronizado. O ensaio descartável restaurou 22 tabelas, incluindo dados do Filho, e conferiu papéis, RLS, funções, restrições e índices.
- Node e psql passaram a paridade da migração 065 em 2.085 verificações no PostgreSQL 16 e 2.690 no 18.

## Continuidade — preflight de e-mail

- Diagnóstico local sem disparo de mensagens, com verificações de formato, parâmetros ausentes e estados separados de transporte, aplicação, worker e webhook. A opção de banco consulta apenas contratos e TLS; não modifica a fila.
- Node.js 22.16.0: 7 testes unitários novos aprovados. Teste de fumaça em ambiente isolado sem configuração confirmou saída sanitizada e bloqueio do acesso ao banco. A consulta PostgreSQL foi testada com adaptador sintético, não com instância real nesta rodada.
- O checkout anterior do Codex não estava acessível. O terminal atual não resolve github.com e não possui Docker nem pg instalado. A alteração foi construída em diretório isolado e os blobs dos três arquivos novos foram conferidos pelos hashes Git antes da publicação. Não houve execução da suíte integral, banco real ou envio externo. A integração visual do preflight e a simulação DISEC seguem como pendências.

- Integração visual do diagnóstico adicionada à Administração Avançada. A API preserva o contrato anterior e acrescenta estados sanitizados de transporte, aplicação e webhook visíveis ao HTTP, sem exigir credenciais do worker no mesmo processo. Os nomes de parâmetros são exibidos na interface somente ao Super Administrador. Quatro testes adicionais de integração do monitor/renderizador foram aprovados (11 testes novos no total); a aplicação completa e o navegador ainda não foram homologados nesta rodada.

## Continuidade — executor analítico DISEC

- Componente Node para chamar o simulador Python já versionado (blob 01f675be), com limites de 10 mil registros, 2 MiB de entrada, 64 KiB de saída, 5 segundos de timeout, 3 segundos de CPU, 512 MiB de espaço virtual e duas execuções concorrentes por processo. Diretório temporário privado, ambiente mínimo sem credenciais, remoção ao término. A matriz e os totais retornados são reconciliados.
- Cinco testes de execução Python efetiva aprovados, incluindo cortes exatos, exclusões, pendências sem zero, concorrência e recusa de mudanças de cálculo não autorizadas. 16 testes novos aprovados nesta rodada. Os testes usam entradas sintéticas locais; não acessam PostgreSQL. A integração HTTP e a interface ainda precisam ser implementadas e homologadas. O modo atual compara cortes, não recalcula critérios históricos.

- O executor foi ligado à rota POST /api/disec/simulate-portfolio e à área Metodologia e versões. A referência vem da versão persistida e os dados vêm da mesma projeção das publicações oficiais do ranking. As três permissões globais são exigidas. Foram acrescentados filtros de setor, pesquisa e data de publicação UTC, comparação com versões e matriz agregada. Seis novos testes de contratos de serviço e renderização passaram, com dependências de banco/DOM sintéticas; total de 22 testes novos aprovados. A rota HTTP completa, PostgreSQL, regressão visual, auditoria e persistência de cenários precisam de homologação complementar. O resultado continua sendo comparação de cortes, sem recálculo de critérios, e não grava avaliações.

## Continuidade — cobertura das evidências DISEC

- Indicador descritivo coverage-v1 calculado a partir do snapshot e da metodologia original, na consulta existente do histórico. Cobertura global e obrigatória, por pilar, lacunas de preenchimento, entrevista e enquadramento. Não altera nota, ranking ou publicação; não presume validação, atualidade ou autenticidade documental. A Central de Análises mostra a cobertura e os motivos no histórico individual.
- Seis testes novos do módulo puro passaram; reexecução das 22 verificações da rodada anterior e dos seis testes novos: 28 aprovados, zero falhas (Node 22.16.0, Python local). A integração HTTP/DOM completa permanece sem homologação nesta rodada, pois não há checkout completo nem PostgreSQL/Docker no ambiente.

## Continuidade — revisão explicável de propostas metodológicas

- Revisão consultiva method-impact-v1 diferencia mudanças de cálculo, cortes, interpretação de evidências, desempates, exibição, encaminhamentos e identificação. Integra o editor e o JSON exportado; não constitui parecer ou aprovação persistida. Alerta quando a simulação de cortes é parcial e quando evidências históricas precisam ser reavaliadas.
- Corrigida divergência na detecção de reordenação dos critérios entre o executor Node e o simulador Python, pois a ordem pode influenciar o cálculo em ponto flutuante. A proposta exige autorização explícita para comparação somente de cortes. Seis testes novos de revisão e um teste de regressão com Python efetivo. Suítes isoladas disponíveis: 35/35 aprovados, sem falhas. Integração de navegador, fluxo institucional de revisão e aprovação, persistência e recálculo de critérios permanecem pendentes.

## Continuidade — infraestrutura do simulador

- Base auditada: `b8e2b87f9a49ef2676f57f931f2e4c516908cb2b`, migração 065. Confirmada ausência de Python no estágio operacional do Dockerfile. Adicionada a dependência `python3` e verificação de execução real com os seis testes existentes do simulador, durante o build, como usuário `node`, sem rede e sem banco.
- Evidência local: Node.js 22.16.0, `node --test tests/docker-runtime.test.mjs`, 2 falhas esperadas antes da correção e 2 aprovações depois. Teste estático incluído em `npm test`. O build Docker e a suíte integral não foram executados: ambiente sem Docker e sem resolução de github.com para clone. Não se declara homologação da imagem. Nenhuma migração, dado, workflow ou configuração externa foi alterada.
- Guias de hospedagem e e-mail atualizados para o catálogo 065; referências históricas preservadas. Fase 02 permanece parcialmente validada; é necessário construir a imagem e executar a homologação completa em ambiente autorizado.

## Continuidade — diagnóstico de CA e TLS do e-mail

- Reproduzido no Node 22.16.0: `createSecureContext({ca: ...})` aceita texto sem certificado e pode ignorar um certificado inválido após um válido. O preflight anterior poderia informar configuração TLS sem apontar esse defeito.
- A inspeção valida cada certificado X509 e detecta blocos PEM incompletos, preserva a precedência de `DB_CA_CERT` sobre `DB_CA_PATH`, inspeciona a CA local implícita utilizada pelo worker e a CA SMTP quando selecionada. Somente nomes de parâmetros são retornados; ausência de CA explícita continua permitindo a cadeia padrão. Validade estrutural não comprova confiança, vigência nem conectividade TLS.
- Cinco testes unitários novos: baseline extraída da validação anterior com quatro falhas e um sucesso; após a correção, cinco aprovações. A suíte de e-mail e `npm test` incluem a nova verificação. Sem conexão real ao banco ou ao provedor e sem envio. A integração CLI completa e a homologação do worker continuam pendentes neste ambiente.

## Continuidade — aceite SMTP e encerramento da sessão

- Reproduzido o reenvio potencial: depois de receber 250 ao finalizar DATA, uma recusa de QUIT ou encerramento da conexão era tratado como falha pelo transporte, acionando a liberação para nova tentativa no worker.
- O aceite DATA é preservado; falha de encerramento não reverte a aceitação. Respostas pendentes em socket destruído não ficam aguardando novo evento. Recusa antes do aceite continua sendo falha. Isso não resolve a ambiguidade se a conexão cair antes de receber 250 ou a persistência falhar após aceite.
- Testes com conexão TCP e servidor SMTP sintético local, sem entrega externa: 2 falhas esperadas e 2 aprovações antes da correção; 4/4 após. Reexecução conjunta dos três novos arquivos desta rodada: 11/11, zero falhas, Node.js 22.16.0. Suíte integral, PostgreSQL e provedor real não executados. Fase 03 parcial; sem evidência de chegada em caixa postal.

## Continuidade — interpretação de evidências em simulações

- A API compara os campos semânticos da metodologia persistida com a proposta e retorna `evidenceReview`: REQUIRED, NO_CHANGE_DETECTED ou UNDETERMINED. O painel alerta sobre revisão de evidências ou ausência de informação, mesmo quando o cálculo não muda. Nenhum resultado oficial é alterado.
- Testes locais de contrato com adaptadores sintéticos de banco/DOM e executor injetado: 5 falhas antes e 5 aprovações após a correção, Node 22.16.0. Os arquivos de API e interface da baseline foram conferidos por hash Git. Sem execução de PostgreSQL, Python nesta suíte específica, navegador ou suíte integral. Fases 07–09 continuam parcialmente implementadas; recálculo histórico e governança persistente não foram concluídos.

## Fase 01 da missão de 35 fases — nova referência

A numeração anterior permanece histórica. A [auditoria e recuperação](FASE01-AUDITORIA-RECUPERACAO-35-FASES.md) e a [matriz de 35 fases](ADTIS-2.0-MATRIZ-35-FASES.md) registram os resultados da base 090dd46. Auditoria remota e recuperação disponível verificadas; inspeção do checkout original bloqueada. A fase 01 geral não está aprovada. Não iniciar a fase 02 até reconciliar o checkout original.

## Fechamento da Fase 01 — escopo auditado

O responsável executou o auditor no checkout ativo da referência `7ce2313cd58153f4141d33b9ef31af151b65b94d`: estado limpo, nenhuma divergência, stash ou conflito; 3/3 testes aprovados (622,719841 ms). Fetch e reflog confirmaram o clone ativo. Pesquisa HOME até cinco níveis e inspeção do Git na lixeira não identificaram outra cópia com histórico do ADTIS. **Fase 01 APROVADA no escopo auditado**, conforme [registro de fechamento](FASE01-AUDITORIA-RECUPERACAO-35-FASES.md#fechamento-com-evidência-do-operador--25112026). Esta decisão substitui o bloqueio da seção anterior somente no escopo disponível; checkout histórico inacessível e cópias fora da pesquisa permanecem não verificados. Recálculo recuperado não integrado. Fases 02–35 permanecem pendentes de seus próprios critérios.

## Fechamento da Fase 02 — missão de 35 fases

**APROVADA no escopo de estabilização técnica**, revisão `62baf10e4926b7047fa0b2e092911a42ed366376`. Evidência do operador: Node 22 e 24 com 284/284 cada; build de 8 páginas e 61 scripts; Docker 8/8 DISEC sem rede; Python DISEC 8/8 e portfolio 19/19; PostgreSQL 18 descartável com migrações 001–065 e sete cenários de acesso Chromium aprovados após instalar navegador. Auditoria de manutenção e referências de instalação registradas em [Fase 02](FASE02-ESTABILIZACAO-TECNICA.md#fechamento--26112026). Banco legado preservado sem recuperação comprovada; dívida técnica encaminhada a fases próprias; não significa aprovação das demais fases. Fase 03 liberada, ainda não iniciada. Esta seção substitui o estado parcial anterior da Fase 02 apenas nesse escopo. Sem Actions, merge ou deploy.
