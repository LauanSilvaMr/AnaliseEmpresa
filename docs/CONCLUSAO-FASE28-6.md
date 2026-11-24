# Fase 28.6 — Central de documentos (incremento 1)

Base ab9426eb568cb1145fa151be9e8f9bf4ecf9988f. Solicitação e decisão documental agora disponíveis na central Agenda e Documentos, com links de evidência autorizados. Reutiliza document.read/request/review, revisão otimista e rotas existentes. Prazo é de envio, não validade do documento. Não altera schema, layout principal, main ou produção.

Teste isolado local das funções de contrato: 3 cenários passaram após implementação; teste de integração no adaptador incluído para CI. O repositório completo não pôde ser clonado por falha DNS; build, browser e PostgreSQL não executados localmente. Revisão visual Impeccable estática, sem launcher. Context7 Node assert. A falha preexistente do portal continua aberta. Versionamento de arquivo, validade, histórico ampliado e notificações específicas não concluídos. Fase parcial, não homologada.

## Incremento 2 — histórico de evidências

Histórico cronológico de anexos limpos na Central e no Portal Empresa, com data real de envio, deduplicação na Central e ordem determinística no SQL. Não atribui número de versão nem confunde arquivos distintos com versões de um documento. Sem migração, novos privilégios ou alteração de layout principal. Teste de regressão incluído; execução integral depende do CI. Validade, versionamento semântico e alertas de validade permanecem pendentes.

## Incremento 3 — validade documental

Migração 042 adiciona validade opcional, registrada atomicamente na aprovação pela transição já autorizada e auditada. Central e portal exibem estados válidos, próximos do vencimento (30 dias), vencidos ou sem validade. Prazo de envio continua independente. O backend rejeita validade já vencida na aprovação. A função de data foi exercitada em oito casos isolados; a migração, os testes de integração, o navegador e a suíte completa não foram executados nesta sessão. A renovação de documento aprovado, versionamento semântico e notificações específicas permanecem pendentes. Nenhuma migração aplicada a produção.

## Incremento 4 — notificações de validade

Migração 043 amplia o worker de prazos para documentos aprovados com validade informada, aviso a partir de 30 dias antes da data final e alerta prioritário após o último dia válido no fuso de Fortaleza. Eventos distintos de prazos de envio, deduplicados pela estrutura existente. Mantém kind document para reutilizar RLS existente e expõe event_type derivado da chave de deduplicação. Central e portal exibem rótulos específicos. Corrigida fixture de UUID inválido que causou falha no job Node do commit 1ae8d5f. Sem validação local de SQL ou suíte integral; CI necessário. Renovação e versionamento permanecem pendentes.

## Incremento 5 — renovação e versões

Migração 044 cria cadeia de versões por solicitação, com FK, sucessora única, bloqueio concorrente e autorização no banco. A versão anterior mantém aprovação e anexos; nova versão começa solicitada e exige novas evidências. Alertas futuros da versão antiga cessam após aprovação da sucessora. Central e portal exibem número de versão e substituição. Quatro verificações isoladas da guarda passaram; teste de contrato incluído. Não houve execução SQL, teste HTTP integral ou inspeção visual nesta sessão; homologação não encerrada. Limite de 100 registros por consulta permanece. Não houve deploy.

## Correção de homologação — HTTP 429

O job 138442293090 falhou na linha 544 de v2-approved-ui-browser.mjs: o limite global por IP de 240 requisições/minuto foi atingido pelo conjunto de sessões no loopback. O relógio realtime do runtime agora continua avançando naturalmente, mas permite tick de 61 segundos em fronteiras de cenários (chat e onboarding). O código e os limites de produção permanecem inalterados. A verificação isolada executou o código real do limitador, confirmou a recusa na requisição 241 e a abertura da nova janela após tick, com recusa novamente na requisição 241 da nova janela. O resultado do browser completo depende do CI; não se declara a jornada do portal corrigida.

## Revisão de autorização e homologação

Registrada a rota POST de renovação no inventário fechado, com document.request e resolução de escopo pela solicitação original. O teste isolado do contrato reproduziu a ausência e confirmou a nova regra, sem aceitar GET ou renovação de planos. Acrescentado cenário HTTP no browser para aprovação, validade, sucessora, preservação da versão antiga, recusa de duplicação e acesso empresarial. Jornada do portal agora verifica contexto, estado terminal e diagnóstico de HTTP/JavaScript sem mascarar a falha. A causa do timeout ainda não está comprovada. A suíte completa e o novo cenário dependem do CI. Sem alteração em produção.

## Homologação — correções de causa raiz

Run 45394610022: 4 jobs passaram; dois falharam. Colaborador sem enterprise.profile.read recebe company:{id}, comportamento previamente exigido pelo teste HTTP, e o portal mostra Minha empresa. Corrigida expectativa do navegador conforme capability, sem ampliar acesso. A execução de approve_document_validity foi negada pelo runtime-grants.sql, que revoga todas as funções e reaplica allowlist; incluídas explicitamente aprovação e renovação somente para app_api. Testes adicionais de privilégios, isolamento e alerta de validade foram escritos. Não executados nesta sessão. Paginação e inspeção visual permanecem abertas.

## Paginação documental

Consulta interna e portal paginam em lotes de 100, ordenados por created_at DESC,id DESC, com offset parametrizado e validação de entrada. O registro extra detecta próxima página; os controles permitem retorno. Filtros da central são explicitamente limitados à página carregada. O limite de offset é 1.000.000; inserções concorrentes podem deslocar resultados, característica do OFFSET. Foram escritos testes HTTP e browser em viewport mobile para mais de 100 documentos e ausência de sobreposição. Run 45395105845 confirmou 6/6 jobs no commit 0954947; novo commit ainda depende de CI. Sem deploy.

## Busca global e cursor estável

Run 45396005076: 6/6 jobs aprovados no commit dfdcce2. Novo incremento aplica filtros de situação e busca literal em título, motivo e nome de evidência limpa antes da paginação, em ambas as APIs. Navegação por cursor UUID resolve a chave (created_at,id) no mesmo escopo de empresa e evita deslocamento causado por inserções mais recentes. OFFSET legado permanece compatível para consumidores existentes. Cursor depende da existência da âncora; mudanças de estado/filtros podem alterar a lista, não é snapshot transacional entre páginas. Contagem total do portal é independente da página. Adicionados cenários de inserção concorrente, busca global e larguras 390/768/1366/1920. Nova execução ainda necessária. Sem inspeção visual manual ou deploy.

## Ajuste da homologação de busca global

Run 45396720620: cinco jobs aprovados, incluindo jornada completa. O frontend falhou em v2-approved-ui-browser.mjs:343 por seletor ambíguo (option SENT e span.tag Enviado); a transição chegou à interface. O teste agora localiza o artigo pelo título exato do documento e verifica o estado dentro dele, preservando a asserção PostgreSQL subsequente. Nenhuma alteração de regra ou interface. Nova execução necessária para validar os cenários posteriores de paginação por cursor e larguras de tela.

## Revisão final de robustez e evidência visual

Run 45397397661 (3153ce8): 6/6 jobs aprovados, 147/147 testes Node, PASS_DOCUMENT_RENEWAL, PASS_DEADLINE_WORKER e PASS_DOCUMENT_PAGINATION confirmados. A revisão identificou que âncora excluída ou externa retornava lista vazia indistinguível de fim de página e que a central fazia uma consulta de evidência por documento. Novo incremento valida cursor por empresa e RLS, devolve erro uniforme 400 sem revelar existência externa, recupera navegação no início, carrega evidências limpas em uma consulta agrupada, preserva campos e ordem, e adiciona testes negativos (cursor removido/inexistente, externo e pesquisa literal). CI passa a listar explicitamente a branch e publicar capturas sintéticas em oito dimensões com verificações de foco e largura. O resultado anterior não homologa este incremento; requer nova execução e inspeção das imagens. Não foi executado checkout local nem revisão independente; não há declaração de conclusão integral. Sem migração adicional ou deploy.

## Repetição idempotente, índices e limites de validade

A leitura de identity.cached_response em 018/019 e dos wrappers posteriores revelou que POST /api/workflow/documents/:id/renew não possuía regra de replay, e caía em REPLAY_REVALIDATION_REQUIRED. Migração 045 (sem editar migrações publicadas) mantém a cadeia anterior e revalida ator, empresa ativa, permissões document.read e document.request, contexto e vínculo da sucessora antes de devolver a resposta original. Teste HTTP exige mesmo ID e header Idempotency-Replayed na mesma chave e conflito em conteúdo diferente. Adicionados índices de ordenação por empresa e estado e índice parcial de evidências limpas; não se afirma ganho mensurado sem EXPLAIN/benchmark. Casos de validade vencida, fora da janela e substituída acrescentados ao worker. Requer homologação CI; não houve execução local.

## Inspeção visual com imagens reais

Artefato 14924530656 do run 45400794668: oito PNGs extraídos e inspecionados. O teste PASS_DOCUMENT_VIEWPORTS passou; as capturas mostraram rótulos cortados no menu horizontal mobile, título empresarial excessivamente quebrado em 360/390 e alinhamento vertical centralizado em telas largas. Corrigidos somente portal.css e contêiner de busca: margem superior sem centralização vertical, navegação responsiva em grade, cabeçalho empilhado no mobile e busca em grade conforme espaço disponível. Testes acrescentados para largura do menu. Nova captura necessária para confirmar visualmente o resultado; não houve redesign do ZIP ou deploy.
