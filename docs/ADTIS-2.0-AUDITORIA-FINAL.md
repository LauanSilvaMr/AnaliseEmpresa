# ADTIS 2.0 — auditoria final independente de implementação

**Parecer: NÃO APTA para homologação local como entrega integrada concluída.** Há um incremento funcional e testes aprovados, mas foram reproduzidas falhas de autorização, compatibilidade e seleção de resultados, além de fluxos essenciais incompletos. Os resultados positivos abaixo não aprovam os 25 contratos F06.

Data: 11/11/2026. Diretório auditado: `/home/lsnredhat/Documentos/AnaliseEmpresa-ADTIS-v2`. Branch `feat/adtis-v2`; HEAD `a5c207408f81b458c50fe3e4c41fb83fd162c06c`. A análise inclui as alterações locais e os arquivos novos existentes, não apenas o conteúdo desse commit. Nenhuma correção funcional foi realizada nesta auditoria.

## 1. Escopo e evidências

Foram comparados diretamente Plano Mestre, Arquitetura, Regressão, especificação da Fase 1 e Progresso, além do catálogo de contratos, matriz de cobertura, DDL, backend, frontend e testes. O próprio [progresso:43](/home/lsnredhat/Documentos/AnaliseEmpresa-ADTIS-v2/docs/ADTIS-2.0-PROGRESSO.md:43) declara incremento parcial e não apto; sua lista de pendências na linha 49 corresponde a lacunas encontradas no código. A informação de desenvolvimento encerrado não comprova conclusão funcional.

Os documentos históricos da Fase 0 contêm declarações de aptidão documental expressamente delimitadas pelos avisos de revisão. Elas não certificam a implementação. O gate de identidade continua exigindo os 25 casos completos, conforme [Fase 1:281](/home/lsnredhat/Documentos/AnaliseEmpresa-ADTIS-v2/docs/FASE-1-IDENTIDADE-PERMISSOES.md:281) e [regressão:86](/home/lsnredhat/Documentos/AnaliseEmpresa-ADTIS-v2/docs/ADTIS-2.0-REGRESSAO.md:86).

Evidências desta execução estão em [auditoria-final-2026-11-11](./auditoria-final-2026-11-11/isolated-execution.json): logs, resultados SQL/HTTP, verificações adicionais, imagem do navegador e hashes de preservação. Resultados antigos não foram reutilizados como execuções desta auditoria nem sobrescritos.

## 2. Resultado por módulo

| Módulo | Classificação | Implementação comprovada e limite |
| --- | --- | --- |
| Preservação de `lsnADMIN` | **Com falhas** | Hash e sessões sintéticas sobrevivem à atualização; login real pelo backend e ciclo administrativo passam. Compatibilidade do servidor antigo falha nas ações críticas em modo LEGACY_ADMIN_ONLY: A07/F04. Preservação integral não certificada. |
| Autenticação e sessões | **Parcialmente implementado** | Uma fonte de credenciais/sessões, scrypt, cookie, login por e-mail, contexto, reautenticação e revogação estão codificados. Login novo e reaproveitamento de convite consumido foram testados. Faltam cobertura completa de estados, recuperação, concorrência, throttle e entrega. |
| Cinco perfis e permissões | **Com falhas** | Catálogo, concessões explícitas, ancestralidade e escopo existem; elevação indevida testada e negada. Guardas ADMIN_ONLY e projeções incorretas impedem fluxos autorizados: F01/F05. |
| Isolamento entre startups e RLS | **Parcialmente implementado** | Dois vínculos empresariais foram separados em SQL/HTTP e ator falsificado foi negado. Falha de leitura de cache SQL após perda de autorização: F02. Matriz completa, anexos, exportações e troca de contexto não certificados. |
| Migrações e integridade referencial | **Parcialmente implementado** | Atualização sintética 013→017, reaplicação e senhas técnicas estáveis passaram. FKs de novos dados e imutabilidade existem. Instalador self-hosted e verificador permanecem na 012; não há paridade operacional: F10. |
| Retenção e expurgo | **Parcialmente implementado** | Hold impede expurgo e desfaz a operação; sem hold, submissão, plano e solicitação documental sobrevivem desvinculados. Não foram testados todos os vínculos/gerações/arquivos; guardas legadas ainda limitam delegados. |
| Construtor e publicação de questionários | **Parcialmente implementado** | Editor real de seções/perguntas, tipos, condições, biblioteca, prévia, rascunho, revisão, publicação e duplicação; API idempotente e versão publicada imutável testadas. Templates, biblioteca com linhagem/versionamento completo, máscaras e operação visual de todo o ciclo de publicação estão incompletos. |
| Captação, rascunhos e submissões | **Parcialmente implementado** | Gestor de startup existente salva rascunho e conclui envio com persistência real no PostgreSQL, revisão e congelamento. Não há jornada inicial por link para prospect sem startup, público INVITED operacional nem conversão completa em novo cadastro: F08. Salvamento é manual. |
| Anexos e evidências | **Parcialmente implementado** | Há utilitário privado com validação de assinatura, limite e scanner obrigatório, metadados e testes unitários. **Fluxo operacional de upload/download e scanner integrado não implementado**: F07. |
| Metodologia DISEC e quatro trilhas | **Implementado e validado** | Núcleo de cálculo existente preservado; testes de pesos 40/40/20, cortes, pendência versus zero, versionamento e quatro trilhas passaram. Esta classificação se limita ao cálculo; não certifica a jornada completa de avaliação/reabertura. |
| Avaliação, aprovação e histórico | **Parcialmente implementado** | Avaliações/versões e guardas históricas permanecem. Backend antigo ainda exige ADMIN em operações delegáveis; frontend novo não oferece bancada ao analista. Reabertura cria solicitação, sem ciclo substituto operacional: F01/F06. |
| Ranking interno e integração com relatórios | **Com falhas** | Endpoint real inclui preliminares/incompletas e referência oficial por método. Seleção da versão mais recente falha com Date do PostgreSQL: F03. Ranking legado, filtros, CSV e relatórios não foram unificados. |
| Pendências e acompanhamento | **Parcialmente implementado** | Existem tabelas e POSTs de solicitação documental, pedido de revisão, plano, tarefa e interação. GET de planos retorna 404; avanço de estados não é oferecido e UPDATE está revogado: F06. |
| Portal empresarial | **Parcialmente implementado** | DTO reduzido da própria empresa, formulários, submissões próprias e resumos de documentos/planos. Sem edição cadastral, colaboração completa, envio de evidências, ações de tarefas e resultados liberados. Permissão de perfil é exigida para abrir todo o portal. |
| Relatórios e indicadores | **Parcialmente implementado** | Relatório legado e métricas existentes preservados; novo endpoint tem contagens acumuladas e função pura testada. Painel executivo novo, filtros/exportações coerentes com ranking, funil completo, carga/evolução não entregues. Endpoint novo não foi validado de ponta a ponta nesta auditoria. |
| Notificações operacionais | **Não implementado** | Tabela/outbox e abstração de entrega existem, mas não há produtor/consumidor persistente e interface conectada de notificações. Sino antigo mostra atividades explicitamente de exemplo: F09. |
| Transição/importação do legado | **Não implementado** | Não foi encontrado fluxo operacional de inventário/importação/mapeamento idempotente previsto na Fase 10. Manter as telas antigas não implementa essa transição. |
| Layout e navegação originais | **Implementado, mas não testado** | CSS original preservado byte a byte; navegador validou entrada administrativa, Equipe→construtor, largura desktop e ausência de overflow a 390px. A classificação refere-se à preservação visual **integral**, que não foi testada em todas as telas ou comparada por pixels com o baseline. |
| Build e verificações estáticas | **Implementado e validado** | Build integrado passou; 78 arquivos JS/MJS passaram em node --check; git diff --check passou. JSX foi compilado pelo Vite. Isso não substitui testes funcionais por perfil. |

## 3. Falhas e lacunas por gravidade

Gravidade **alta** indica bloqueio de contrato essencial de segurança, resultado ou jornada. Não foi demonstrada exploração pública crítica nem vazamento de credenciais de produção. Ausência de uma exploração demonstrada não aprova os módulos pendentes.

### F01 — Alta: capacidades válidas não liberam as rotas e a bancada de avaliação

**Evidência dinâmica A05:** analista com sessão válida, contexto INTERNAL e `identity.can('evaluation.read')=true` recebeu `403 ADMIN_ONLY` em `GET /api/analyses`. O bloqueio geral ainda usa `actor.role === 'ADMIN'` em [server/app.mjs:342](/home/lsnredhat/Documentos/AnaliseEmpresa-ADTIS-v2/server/app.mjs:342). Aprovação DISEC também exige ADMIN em [server/disec.mjs:368](/home/lsnredhat/Documentos/AnaliseEmpresa-ADTIS-v2/server/disec.mjs:368) e no trigger preservado [db/012_disec_approval.sql:87](/home/lsnredhat/Documentos/AnaliseEmpresa-ADTIS-v2/db/012_disec_approval.sql:87). O wrapper de expurgo [db/017_retention_links.sql:34](/home/lsnredhat/Documentos/AnaliseEmpresa-ADTIS-v2/db/017_retention_links.sql:34) continua chamando a função legada com guarda ADMIN.

No frontend, [src/main.jsx:476](/home/lsnredhat/Documentos/AnaliseEmpresa-ADTIS-v2/src/main.jsx:476) encaminha todo usuário v2 diferente de lsnADMIN ao novo workspace. Este oferece contas/construtor/ranking/portal em [src/V2Workspace.jsx:883](/home/lsnredhat/Documentos/AnaliseEmpresa-ADTIS-v2/src/V2Workspace.jsx:883), sem bancada de análise. Existem ainda verificações com alvo nulo em listas que não atendem concessões restritas a STARTUP. A pré-autorização [server/app.mjs:327](/home/lsnredhat/Documentos/AnaliseEmpresa-ADTIS-v2/server/app.mjs:327) não passa o corpo de transition; [server/authorization.mjs:66](/home/lsnredhat/Documentos/AnaliseEmpresa-ADTIS-v2/server/authorization.mjs:66) depende desse corpo para selecionar review versus triage.

**Correção recomendada:** concluir inventário de cada rota, substituir exigências de papel por capacidades/atribuição/estado, adaptar guardas SQL em nova migração e disponibilizar a bancada conforme capacidades. Ler/autorizar o corpo uma vez. Aceite: matriz completa com positivo e negativo por perfil/contexto/startup, incluindo transições e todos os recursos do analista/delegado. Não ampliar acesso removendo apenas o bloqueio ADMIN_ONLY.

### F02 — Alta: cache SQL continua legível após perda de autorização

**Evidência dinâmica A02:** com `app_api`, sessão válida de `limited` e `evaluation.read=false`, uma resposta privada sintética em `adtis.idempotency_record` permaneceu legível. A política em [db/014_identity.sql:197](/home/lsnredhat/Documentos/AnaliseEmpresa-ADTIS-v2/db/014_identity.sql:197) verifica apenas o dono do cache.

O replay **HTTP** após perda de escrita passou e foi negado corretamente. A falha reproduzida está na fronteira SQL, não comprova um vazamento HTTP. A revalidação da API em [server/repository.mjs:127](/home/lsnredhat/Documentos/AnaliseEmpresa-ADTIS-v2/server/repository.mjs:127) não corrige essa política. O contrato D08 exige autorização atual de ação, recursos e campos.

**Correção recomendada:** impedir leitura genérica do payload por runtime e encapsular replay em operação restrita que valide sessão, contexto, ação e todos os alvos/campos antes de expor conteúdo. Persistir metadados suficientes; hoje authorization_context guarda apenas activeContext. Testar perda separada de escrita, leitura e membership, inclusive SQL, respostas com vários alvos e caches legados.

### F03 — Alta: ranking pode selecionar resultado histórico errado

**Evidência dinâmica A01:** valores timestamptz lidos pelo driver pg são Date. Com avaliações da mesma startup/método em 07/01/2026 (nota 20) e 13/01/2026 (nota 80), o algoritmo selecionou a avaliação antiga/20. [shared/ranking.mjs:6](/home/lsnredhat/Documentos/AnaliseEmpresa-ADTIS-v2/shared/ranking.mjs:6) compara `String(Date)` lexicalmente; o desempate na linha 52 usa o mesmo padrão. A chamada do endpoint passa diretamente `r.rows` em [server/v2.mjs:263](/home/lsnredhat/Documentos/AnaliseEmpresa-ADTIS-v2/server/v2.mjs:263).

**Correção recomendada:** comparar timestamps numéricos ou normalizar explicitamente datas válidas antes da ordenação, mantendo desempate determinístico. Testar com Date efetivamente devolvido pelo pg, dias/meses diferentes, aprovação anterior e entrada de novo rascunho. Exigir mesma origem para tabela, filtros, CSV e relatórios.

### F04 — Alta: gate legado não preserva ações críticas de lsnADMIN

**Evidência dinâmica A07:** em LEGACY_ADMIN_ONLY com o contexto que o servidor original fornece (actor_id, sem digest), lsnADMIN é reconhecido e possui criteria.manage, mas recent=false e `require_permission('criteria.manage')` gera `42501 REAUTH_REQUIRED`. [db/014_identity.sql:145](/home/lsnredhat/Documentos/AnaliseEmpresa-ADTIS-v2/db/014_identity.sql:145) exige digest para autenticação recente, enquanto as políticas de criação de critérios/métodos e aprovação nas linhas 186, 188 e 193 já exigem recent nesse modo.

Isso contradiz D09, que promete compatibilidade do servidor antigo no gate inicial, em [Fase 1:252](/home/lsnredhat/Documentos/AnaliseEmpresa-ADTIS-v2/docs/FASE-1-IDENTIDADE-PERMISSOES.md:252). Login/sessões preservados não bastam para certificar todas as funções do administrador. Não houve login, alteração ou consulta à conta real.

**Correção recomendada:** definir e implementar uma transição que preserve o contrato do servidor antigo exclusivamente para a identidade crítica no gate legado, sem abrir fallback para outros ADMIN e sem enfraquecer ENFORCED_V2. Executar o binário baseline contra a migração no descartável, incluindo critérios, metodologia, aprovação, retenção e rollback. A auditoria reproduziu a incompatibilidade SQL; não executou o binário antigo completo.

### F05 — Alta: projeção legada diverge das concessões efetivas e quebra auditoria

**A03:** conceder ANALISTA a uma conta nova com SUPERADMIN vigente trocou sua projeção de ADMIN para ANALISTA. **A04:** após revogar concessões SUPERADMIN, a conta com ANALISTA restante conservou ADMIN; `adtis.actor_role()` retornou ANALISTA e o INSERT de auditoria com o papel devolvido pelo login foi negado com 42501.

Fontes: atualização parcial em [db/015_unified_auth.sql:98](/home/lsnredhat/Documentos/AnaliseEmpresa-ADTIS-v2/db/015_unified_auth.sql:98); revogação sem reprojeção na linha 114; política [db/014_identity.sql:195](/home/lsnredhat/Documentos/AnaliseEmpresa-ADTIS-v2/db/014_identity.sql:195); auditoria envia actor.role em [server/repository.mjs:89](/home/lsnredhat/Documentos/AnaliseEmpresa-ADTIS-v2/server/repository.mjs:89). O contrato exige projeção recalculada na mesma transação de concessão/revogação, [Fase 1:31](/home/lsnredhat/Documentos/AnaliseEmpresa-ADTIS-v2/docs/FASE-1-IDENTIDADE-PERMISSOES.md:31).

**Correção recomendada:** uma rotina canônica calcula SUPERADMIN→ADMIN, senão ANALISTA ativo→ANALISTA, senão USUARIO, considerando revogação e cadeias. Usá-la nas alterações pertinentes, sem reescrever identidades históricas em massa. Testar concessão adicional, revogação direta/ancestral e expiração, inclusive login e mutação auditada subsequente.

### F06 — Alta: pendências, revisões e acompanhamento não completam o ciclo

**A06:** GET `/api/workflow/startups/{id}/plans` pelo Superadmin retornou 404, apesar do contrato de rota em [server/authorization.mjs:106](/home/lsnredhat/Documentos/AnaliseEmpresa-ADTIS-v2/server/authorization.mjs:106). [server/v2.mjs:555](/home/lsnredhat/Documentos/AnaliseEmpresa-ADTIS-v2/server/v2.mjs:555) trata apenas POST nesse grupo. **A08:** UPDATE de document_request, evaluation_revision e task não está concedido; revogação explícita em [db/016_capture_workflow.sql:99](/home/lsnredhat/Documentos/AnaliseEmpresa-ADTIS-v2/db/016_capture_workflow.sql:99).

O pedido de reabertura em [server/v2.mjs:809](/home/lsnredhat/Documentos/AnaliseEmpresa-ADTIS-v2/server/v2.mjs:809) somente insere REQUESTED. Não cria avaliação substituta, autorização/conclusão do ciclo ou reaprovação. Planos/tarefas não têm jornada de atualização e conclusão. A existência das tabelas e dos POSTs não implementa os estados do Plano Mestre.

**Correção recomendada:** concluir APIs de consulta/transição e suas interfaces, revisionamento, evidências e histórico; criar ciclo substituto preservando avaliação anterior. Só conceder UPDATE junto das guardas de domínio e testes. Aceite: solicitação→evidência→decisão e pedido de reabertura→autorização→nova avaliação→aprovação, com original imutável.

### F07 — Alta: entrega de convites e anexos ainda não são operacionais

[server/access-api.mjs:26](/home/lsnredhat/Documentos/AnaliseEmpresa-ADTIS-v2/server/access-api.mjs:26) enfileira convite, e [server/delivery-secrets.mjs:46](/home/lsnredhat/Documentos/AnaliseEmpresa-ADTIS-v2/server/delivery-secrets.mjs:46) oferece uma abstração de worker. Não há composição com claim/lease/retry persistente e transporte SMTP executável no runtime. O teste de convite usa token sintético preparado pela fixture e não comprova recebimento por destinatário/capturador SMTP. Recuperação também depende desse transporte.

[server/private-storage.mjs:6](/home/lsnredhat/Documentos/AnaliseEmpresa-ADTIS-v2/server/private-storage.mjs:6) não é utilizado pelas rotas do servidor. [src/V2Workspace.jsx:147](/home/lsnredhat/Documentos/AnaliseEmpresa-ADTIS-v2/src/V2Workspace.jsx:147) informa upload indisponível. Não há fluxo HTTP de upload/download autorizado nem scanner operacional. Questionário com upload obrigatório não pode ser concluído pela interface entregue.

**Correção recomendada:** integrar serviço de entrega e armazenamento privado, inspeção/quarentena, autorização em cada objeto e vinculação de metadados. Testar SMTP capturado com falha/retry/deduplicação e arquivos válidos, inválidos, excesso de tamanho, outra startup e recuperação de conta. Não afirmar entrega/inspeção real a partir dos testes unitários de callbacks.

### F08 — Alta: captação depende de startup já cadastrada

Criação de submissão exige startup_id e enterprise.submission.write, [server/v2.mjs:363](/home/lsnredhat/Documentos/AnaliseEmpresa-ADTIS-v2/server/v2.mjs:363) e [db/016_capture_workflow.sql:71](/home/lsnredhat/Documentos/AnaliseEmpresa-ADTIS-v2/db/016_capture_workflow.sql:71). Público INVITED existe no CHECK, mas a operação aceita somente AUTHENTICATED. O vínculo na [server/v2.mjs:445](/home/lsnredhat/Documentos/AnaliseEmpresa-ADTIS-v2/server/v2.mjs:445) associa a startup existente; não implementa a jornada completa de prospect→triagem→nova startup. Não há rota/tela de entrada de formulário por slug disponível para essa jornada.

**Correção recomendada:** definir identidade/autorização inicial de prospect, implementar link/convite com janela e proteção contra abuso, permitir rascunho antes da entidade empresarial validada e converter/associar transacionalmente, com duplicidade verificada e submissão original preservada. Não remover simplesmente membership/RLS para permitir inscrições.

### F09 — Média: funcionalidades administrativas e empresariais anunciadas não têm operação completa

Há tabelas de equipes/vínculos e permissões de sessões/principal, mas não foram encontrados endpoints completos de equipes, gestão de membership, vínculo de principal histórico, revogação de sessões de terceiros, reenvio/revogação de convite. [server/v2.mjs:116](/home/lsnredhat/Documentos/AnaliseEmpresa-ADTIS-v2/server/v2.mjs:116) só implementa estado e grants nesse grupo. A lista em [db/015_unified_auth.sql:118](/home/lsnredhat/Documentos/AnaliseEmpresa-ADTIS-v2/db/015_unified_auth.sql:118) limita a 100, sem paginação navegável/busca; o frontend só oferece três perfis em [src/V2Workspace.jsx:701](/home/lsnredhat/Documentos/AnaliseEmpresa-ADTIS-v2/src/V2Workspace.jsx:701).

O portal obriga enterprise.profile.read na [server/v2.mjs:294](/home/lsnredhat/Documentos/AnaliseEmpresa-ADTIS-v2/server/v2.mjs:294), bloqueando um colaborador que tenha só o direito documental; faltam cadastro editável, resultados liberados e administração de colaboradores. Notificações do sino são exemplos na [src/main.jsx:664](/home/lsnredhat/Documentos/AnaliseEmpresa-ADTIS-v2/src/main.jsx:664); workflow.notification tem somente consulta, sem integração operacional de geração/entrega/leitura. Métricas v2 existem em [server/v2.mjs:268](/home/lsnredhat/Documentos/AnaliseEmpresa-ADTIS-v2/server/v2.mjs:268), mas nenhum painel as consome.

**Correção recomendada:** concluir APIs/DTOs por capacidade, navegação e paginação; não divulgar ações de módulos ausentes como operacionais. Permitir carregamento independente de cada módulo empresarial e identificar explicitamente recursos indisponíveis.

### F10 — Média: instaladores, contratos e gates de teste não acompanham a implementação

O migrador Node alcança 017 em [scripts/migrate.mjs:257](/home/lsnredhat/Documentos/AnaliseEmpresa-ADTIS-v2/scripts/migrate.mjs:257), mas [db/self-hosted/10-aplicar-schema.sql:77](/home/lsnredhat/Documentos/AnaliseEmpresa-ADTIS-v2/db/self-hosted/10-aplicar-schema.sql:77) termina na 012 e a verificação [db/self-hosted/20-verificar.sql:13](/home/lsnredhat/Documentos/AnaliseEmpresa-ADTIS-v2/db/self-hosted/20-verificar.sql:13) exige somente doze migrações. Aquele aplicador mantém GRANT EXECUTE genérico na linha 105. Não é caminho compatível de instalação v2. Instalação vazia também precisa documentar a pré-condição lsnADMIN: o teste cria 013, insere identidade/credencial sintéticas e só então aplica 014–017.

A matriz [COBERTURA](./ADTIS-2.0-COBERTURA.md) registra 18 contratos parciais e 7 pendentes, nenhum integralmente aprovado. Os testes com nomes F06 exercitam subconjuntos. O script `test:integration` tradicional continua sem a guarda de destino descartável do harness v2; não foi executado. Há divergências de contratos ainda relevantes, como catálogo que oferece capacidades de módulos ausentes e D01 versus a operação real de papéis/listas.

**Correção recomendada:** reconciliar aplicadores, verificadores, documentação de API e inicialização/rollback; guardar toda suíte de banco antes de executá-la. Materializar cada célula da matriz de autorização, com esperado/obtido e rastreabilidade para as 25 exigências. Não reduzir o critério de aceite para coincidir com a cobertura atual.

### F11 — Média: reautenticação não aplica o throttle contratual

Login chama gate e registro de falhas em [server/auth.mjs:65](/home/lsnredhat/Documentos/AnaliseEmpresa-ADTIS-v2/server/auth.mjs:65). O método reauthenticate na linha 140 verifica senha e confirma sessão, sem essas chamadas. A rota só tem o rate limit geral; o limite específico de login em [server/app.mjs:221](/home/lsnredhat/Documentos/AnaliseEmpresa-ADTIS-v2/server/app.mjs:221) não cobre reauthenticate. Isso contradiz a exigência de throttle da reconfirmação em [Fase 1:202](/home/lsnredhat/Documentos/AnaliseEmpresa-ADTIS-v2/docs/FASE-1-IDENTIDADE-PERMISSOES.md:202).

**Correção recomendada:** aplicar política específica e concorrente de tentativas de reconfirmação, preservando a sessão em senha incorreta e sem extensão de validade. Testar limiares 299/301s, bloqueio, concorrência e fator habilitado. Constatação por análise estática; não foi realizado ataque de força bruta nem teste de carga.

### F12 — Média: resiliência/caches de frontend e sinalização TLS incompletos

[src/main.jsx:258](/home/lsnredhat/Documentos/AnaliseEmpresa-ADTIS-v2/src/main.jsx:258) mantém Promise.all: um 5xx impede atualizar o conjunto do workspace. As preferências em [src/main.jsx:157](/home/lsnredhat/Documentos/AnaliseEmpresa-ADTIS-v2/src/main.jsx:157) mantêm chaves locais comuns; troca de identidade/contexto não possui prova de isolamento completo. O ranking local em [src/V2Workspace.jsx:836](/home/lsnredhat/Documentos/AnaliseEmpresa-ADTIS-v2/src/V2Workspace.jsx:836) recarrega por authorizationVersion, sem limpar explicitamente o estado ao perder a capacidade. Isso exige teste no mesmo navegador; não se afirma vazamento efetivo de frontend sem essa reprodução.

[server/app.mjs:253](/home/lsnredhat/Documentos/AnaliseEmpresa-ADTIS-v2/server/app.mjs:253) responde tlsVerified=true como constante, característica preexistente que não prova TLS real. Os testes PostgreSQL desta auditoria usam transporte interno ao container isolado e não certificam CA/hostname/TLS de uma instalação.

**Correção recomendada:** isolar carregamentos e erros por módulo; limpar dados privados em troca de contexto/identidade/permissão e usar namespaces apropriados; derivar sinalização TLS da conexão verificada. Testar 401/403/5xx injetados, troca de contas e telas legadas, sem substituir falha por demonstração.

## 4. Segurança e integridade efetivamente observadas

- A 014 remove políticas permissivas anteriores de runtime em [db/014_identity.sql:157](/home/lsnredhat/Documentos/AnaliseEmpresa-ADTIS-v2/db/014_identity.sql:157), habilita FORCE RLS em app_user e usa contexto de sessão. Spoof de actor_id, acesso empresarial alheio e elevação de papel foram negados nas fixtures exercitadas.
- app_auth executou somente sete funções nos schemas auditados; SELECT de negócio foi negado. app_api não leu admin_credential. Allowlist final em [db/runtime-grants.sql:2](/home/lsnredhat/Documentos/AnaliseEmpresa-ADTIS-v2/db/runtime-grants.sql:2). Isso não certifica todos os privilégios/defaults/DDL/SET ROLE possíveis: a matriz integral permanece pendente.
- Novos schemas preservam app_user/startup como entidades canônicas. Migrações 001–013 e três CSS são idênticos ao baseline. As alterações 014–017 preservam registros auth na atualização sintética; histórico novo usa FKs/SET NULL e referências históricas. Respostas/perguntas em JSONB dependem da validação semântica da API; a FK composta liga publicação e versão.
- Hold e expurgo passaram para o subconjunto descrito. A fixture de [tests/v2-integration.mjs:417](/home/lsnredhat/Documentos/AnaliseEmpresa-ADTIS-v2/tests/v2-integration.mjs:417) não cobre todas as gerações da mesma identidade, anexos, equipes ou notificações. Não foi aprovada retenção/anonimização/remoção de novos conteúdos e objetos binários.
- Varredura estática não encontrou chave privada, token de provedor ou URL de credencial de produção nos arquivos examinados. Os três candidatos foram fixtures de testes. Não foram inspecionados credenciais reais, bancos, volumes, configuração Railway ou histórico completo do Git; portanto não há certificado de ausência absoluta de segredo.
- MFA real, SMTP real, scanner real, teste de carga, backup/restauração e rollout não foram executados. A ausência de infraestrutura real não impede testar adaptadores isolados, que ainda precisam ser integrados.

## 5. Testes executados nesta auditoria

Ambiente: Node v22.23.4, npm 10.9.9, Docker 29.9.3, Vite 6.4.5, PostgreSQL 18; navegador Playwright Chromium. Cada resultado corresponde a esta execução.

| Verificação | Resultado e evidência |
| --- | --- |
| npm test | **55 testes TAP aprovados; zero falhas**, mais script de métricas legado concluído sem erro. Inclui sete testes v2 puros. [unit.log](./auditoria-final-2026-11-11/unit.log) |
| node --test tests/auth.test.mjs tests/hosting.test.mjs | **5 aprovados; zero falhas**. [auth-hosting.log](./auditoria-final-2026-11-11/auth-hosting.log) |
| npm run build | **Aprovado**: 1614 módulos; CSS index-Dt_6LDef.css. [build.log](./auditoria-final-2026-11-11/build.log) |
| node --check e git diff --check | **78 arquivos JS/MJS; zero erros; diff check aprovado**. JSX validado pelo build. [static-results.json](./auditoria-final-2026-11-11/static-results.json) |
| tests/v2-integration.mjs no descartável | **17 verificações aprovadas**, incluindo migrações, preservação sintética, grants, isolamento, expurgo/hold e vinte pares de tentativas concorrentes de revogar o root protegido. Isso não equivale ao cenário completo de todos os Superadmins/locks. [resultados SQL](./auditoria-final-2026-11-11/ADTIS-2.0-TESTES.json) |
| tests/v2-http.mjs no descartável, com --browser | **10 verificações aprovadas**: sessão, Origin, construtor/idempotência, publicação imutável, replay HTTP revogado, startup alheia, convite/aceite/login, login lsnADMIN, ciclo administrativo e navegador. [resultados HTTP](./auditoria-final-2026-11-11/ADTIS-2.0-HTTP-TESTES.json) |
| Provas independentes A01–A08 | **Oito verificações executadas**: sete reproduziram violações e uma confirmou fluxo ausente. Saída zero significa reprodução confirmada, não aprovação do requisito. [audit-probes.json](./auditoria-final-2026-11-11/audit-probes.json), [código das provas](./auditoria-final-2026-11-11/audit-probes.mjs) |

Para preservar arquivos e evidências anteriores, foram executadas cópias temporárias dos dois testes de banco/HTTP. Somente os imports foram resolvidos para o projeto e os caminhos de artefatos redirecionados; cenários e assertions foram mantidos. Harness e cópias executadas estão no pacote de evidências. Comandos e resultados constam em [isolated.log](./auditoria-final-2026-11-11/isolated.log).

**Isolamento comprovado antes das mutações:** container novo `724e8606d05a203ef2cb4baab5b05c4f6caa6c86a77a44a56948399686962e7c`, imagem postgres:18-bookworm com ID fixado, network=none, mounts=[], portas={}, PGDATA em tmpfs e banco adtis_v2_test. O cliente usa stream via docker exec para esse ID, sem fallback TCP do host. Nenhuma conexão a bancos existentes. A limpeza reinspecionou o destino e removeu somente esse container; disposed=true em [isolated-execution.json](./auditoria-final-2026-11-11/isolated-execution.json).

Não executados: suíte tradicional de integração contra defaults, banco/conta lsnADMIN real, binário antigo completo e rollback, matriz exaustiva de perfis/rotas, SMTP persistente, anexos completos, recuperação E2E, todas as corridas de sessão/revogação, toda a regressão visual, carga e restauração de backup. Não há resultados inventados para esses testes.

## 6. Preservação e conclusão

O manifesto anterior/posterior comparou **163 arquivos**, incluindo código, testes, migrações, os cinco documentos de referência e os cinco arquivos locais protegidos da origem: **zero diferenças**. Os quatro artefatos antigos de teste que poderiam ser sobrescritos também foram preservados. HEAD e branch permaneceram iguais. Só foram gerados build e novos documentos/artefatos desta auditoria. Não houve commit, push, deploy, mudança funcional, alteração de layout, uso de bancos/volumes existentes ou operação Railway.

Ordem recomendada para uma implementação posterior autorizada:

1. Corrigir F01/F02/F04/F05 e a cobertura completa de identidade, permissões, projeções e rollback, sem perder as guardas de domínio.
2. Corrigir F03 e demonstrar ranking correto com datas reais; alinhar tabela, filtro, CSV e relatório.
3. Integrar entrega/recuperação, anexos e captação inicial, então completar documentos, revisões, acompanhamento e portal.
4. Completar administração, notificações, indicadores e transição do legado; reconciliar instaladores e documentação.
5. Reexecutar os 25 contratos completos e a regressão por rota/perfil, incluindo preservação integral de lsnADMIN e layout; só então emitir novo parecer de homologação local.

**Classificação final: NÃO APTA para homologação local.** A suíte existente aprova o incremento que cobre, mas as falhas reproduzidas e os fluxos ausentes impedem certificar a entrega integrada, segura e compatível exigida. Nenhuma implementação foi iniciada como parte desta auditoria.
