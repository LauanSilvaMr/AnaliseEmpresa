# ADTIS 2.0 — arquitetura aditiva proposta

> Revisão local de implementação autorizada em 11/11/2026: declarações de “somente documentação”, “não iniciar automaticamente” e “APTA” abaixo registram a etapa anterior, não o estado atual. Os bloqueios A/B/C da auditoria prevalecem até validação. Catálogo normativo: [CONTRATOS](ADTIS-2.0-CONTRATOS.md); política referencial: [RETENCAO](ADTIS-2.0-REFERENCIAS-RETENCAO.md); evidências atuais: [PROGRESSO](ADTIS-2.0-PROGRESSO.md). Não há autorização para ambiente real.

Revisão Fase 0.6, 11/11/2026. Baseline: `a5c2074`. Documento de planejamento, sem DDL executado ou código funcional criado. Ler [baseline](FASE-0-BASELINE.md) e [Plano Mestre](PLANO-MESTRE-ADTIS-2.0.md).

## 1. Decisões e fronteiras

1. Preservar React/Vite, API Node e PostgreSQL; evoluir como aplicação modular no mesmo repositório.
2. Um PostgreSQL inicialmente, com separação lógica. Preservar `adtis` e `adtis.startup` como entidade empresarial canônica.
3. Preservar `adtis.app_user.id` e suas referências históricas. Não criar um `identity.users` concorrente; atributos/vínculos complementares referenciam o usuário existente.
4. Usar `identity`, `captacao` e `workflow` para novas responsabilidades, com grants/RLS explícitos. Nomes finais serão confirmados na implementação.
5. Não dar poder decisório a formulários: respostas/evidências alimentam avaliação humana; notas e métodos mudam apenas por regras aprovadas/versionadas.
6. Preservar as quatro trilhas: Converter, Desenvolver, Conectar, Nutrir. O Plano Mestre do worktree foi corrigido nesta revisão sem alterar o original.
7. Evoluir contratos sem substituir retornos antigos silenciosamente. Separar aprovado, preliminar e publicado.

Fluxo alvo: link/convite → submissão versionada → triagem → vínculo/criação de `adtis.startup` → atribuição → avaliação/revisão → resultado interno → publicação autorizada → acompanhamento. A submissão original continua íntegra após a conversão.

## 2. Módulos e modelo conceitual

| Módulo/schema | Entidades propostas | Integração |
| --- | --- | --- |
| `adtis` | Usuário/startup e avaliações existentes | Manter IDs, FKs, métodos, notas, comentários e operações do Superadmin |
| `identity` | principals, roles, permissions, role_permissions, user_roles, organization_memberships, teams, team_memberships, invitations, invitation_events, account_state, session_audit, session_security, login_throttle, authorization_mode, review_assignments, delivery_secrets | FKs para app_user e startup; escopos/vigência/delegador explícitos; equipe não cria acesso empresarial implícito |
| `captacao` | questionnaires, questionnaire_versions, question_sections, questions, question_options, question_rules, question_library_versions | Seções/perguntas sempre ligadas à versão; biblioteca copiada/fixada por versão, sem alterar publicados |
| `captacao` | question_publications, submissions, submission_answers, submission_drafts, submission_events, submission_attachments, submission_organization_links | Publicação define janela/público; submissão fixa versão e autoria; vínculo refere startup existente |
| `workflow` | document_requirements, document_requests, document_evidence, evaluation_revisions | Requisito/solicitação separado de arquivo; revisão nova aponta avaliação anterior, sem destravar a antiga |
| `workflow` | followup_plans, followup_tasks, followup_interactions, notifications | Dono, prazo, estado e histórico; atividade não recalcula nota |

`adtis.app_user.active` é a única referência de ativação. `identity.account_state` registra ACTIVE (true), SUSPENDED/DISABLED (false), motivo/ator/revisão, em uma transação; inconsistência nega acesso. Convite pendente não cria usuário ativo. Throttle de login não altera active nem sessões. Contrato completo de estados/transições/reativação em D04 da especificação da Fase 1.

Não persistir CPF/CNPJ duplicado desnecessariamente em identidade/CRM. Submissões podem começar sem identidade legal validada; associação ao cadastro operacional só ocorre após verificação, preservando as constraints atuais.

## 3. Identidade, autenticação e autorização — decisões fechadas

A fonte normativa dos contratos de segurança é [Fase 1, D01–D09](FASE-1-IDENTIDADE-PERMISSOES.md). Ali estão registrados Problema → Alternativas → Decisão → Justificativa → Impacto → Testes de aceite. Os testes F06 referidos neste documento estão em [regressão](ADTIS-2.0-REGRESSAO.md). Não há alternativa crítica de identidade/autorização em aberto.

| Decisão | Contrato definido | Aceite |
| --- | --- | --- |
| D01 | app_user e startup canônicos; SUPERADMIN→ADMIN, ANALISTA→ANALISTA, ADMIN_DELEGADO/GESTOR/COLABORADOR→USUARIO em contas novas sem outro papel; role nunca autoriza sozinho | F06-01–05,25 |
| D01 | GLOBAL/STARTUP e contextos INTERNAL/ENTERPRISE; múltiplos papéis unidos apenas por ação/recurso/contexto; ancestral revogado invalida delegação, limite de profundidade oito | F06-02–05 |
| D02 | Substituir políticas permissivas antigas por capacidade/escopo; helpers seguros, sem recursão; manter RLS/FORCE e guardas de domínio | F06-04,06–08,24 |
| D03 | admin_credential e admin_session continuam como fontes únicas para todos os perfis; nomes/cookies/token/expiração 013 preservados; metadados são aditivos | F06-09–12,24 |
| D04 | active é canônico; suspender/desativar revoga sessões e recuperação; reativar exige login novo; lock comum ordena autorização e revogação | F06-13–15,20 |
| D05 | Convite de 48h e recuperação de 15min, hash de token, SMTP transacional/capturador, consumo único; recuperação genérica não atua sobre lsnADMIN | F06-03,16–17 |
| D06 | lsnADMIN protegido inclusive contra autorrebaixamento; mínimo de um Superadmin ativo; confirmação por senha recente até cinco minutos e MFA se habilitada | F06-01,18–20 |
| D07 | session mantém actor/mode e acrescenta capacidades/escopos; frontend não presume ADMIN; módulos independentes, 401/403 distintos | F06-21–22,25 |
| D08 | Reautorizar ação, recursos e campos antes de replay; 401/403/404 sem payload após revogação; sem reexecutar mutação | F06-15,20,23 |
| D09 | LEGACY_ADMIN_ONLY inicial preserva apenas lsnADMIN no servidor antigo; ENFORCED_V2 só após servidor compatível e aceite completo | F06-01,08–09,24 |

`app_auth` atualmente executa quatro funções 013. O futuro contrato permite exatamente sete entrypoints auth (os quatro atuais mais confirmação recente e dois de throttle), sem DML/SELECT de tabelas e sem funções de negócio; app_api não lê hashes/sessões nem recebe leitura de credenciais. Ambos mantêm privilégios mínimos. Não existe segunda fonte de senha, nem autorização implícita por ADMIN.

Alterações são aditivas nos dados; substituir funções/políticas por nova migração é necessário para retirar permissões excessivas sem apagar histórico. Triggers de congelamento, revisão independente, identidade legal e retenção continuam válidos. As políticas específicas e funções a adaptar estão identificadas individualmente em D02; não basta acrescentar outra política permissiva.

lsnADMIN conserva registro, hash e sessões válidas, sem provisionamento. Concessão protegida SUPERADMIN GLOBAL é acrescentada somente com pré-condições válidas. Ações críticas ganham autenticação recente conforme instrução expressa da Fase 0.6; nenhum direito de negócio é retirado. `/api/session` não muda role/mode antigos e não exige substituir cookie durante a migração.

## 4. Questionários e submissões

Estados: rascunho → revisão → publicado; suspenso/encerrado controlam recebimento; arquivado preserva histórico. Revisão/publicação exige permissões explícitas. Se o mesmo usuário puder revisar/publicar, a política precisa ser expressa, sem criar regra de dupla aprovação não aprovada.

Tipos previstos: texto curto/longo, número, porcentagem, data, escolha única/múltipla, escala, contato e upload. Regras condicionais são dados validados em linguagem restrita, sem JavaScript/SQL/eval fornecidos pelo usuário. Detectar ciclos, referências inexistentes e opções inválidas; condição que oculta campo precisa de regra explícita de retenção/validação.

Uma versão publicada é imutável. Editar cria nova versão; publicações existentes não migram respostas. Submissão fixa questionnaire_version_id, publication_id, autoria e timestamps; respostas referenciam perguntas da mesma versão por integridade referencial composta. Versão de rascunho e controle otimista evitam sobrescritas.

Envio final valida no servidor todas as condições, obrigatoriedades e anexos; congela a submissão original. Complementação cria evento/revisão vinculada, sem reescrever o original. Idempotência cobre autosave/envio/conversão. Publicações expostas têm janela temporal, escopo, proteção de abuso e limites. Um link de captação não concede acesso ao cadastro interno.

Mapeamentos pergunta→critério fixam versões da pergunta, metodologia e algoritmo; autoavaliação permanece separada da nota validada pelo analista. Modelos de captação, maturidade tecnológica/empresarial, DISEC, prontidão e acompanhamento são templates de conteúdo, não novas fórmulas implícitas.

## 5. Anexos e pendências

Conteúdo binário em armazenamento privado, identificadores opacos e metadados mínimos no PostgreSQL. Autorização em cada upload/download e URL temporária, quando adotada. Validar tamanho, quantidade, extensão e assinatura real; usar quarentena/inspeção antes de disponibilizar. Hash auxilia integridade e deduplicação; não comprova autenticidade.

Solicitação documental: solicitada → enviada → em análise → aprovada/rejeitada/necessita correção. Registrar responsável, solicitante, prazo, justificativa, versão da evidência e eventos. Preservar cada envio; rejeição não elimina o original. As verificações locais existentes não equivalem a esse armazenamento.

## 6. Avaliação, revisão, ranking e portal

Preservar legado e DISEC com origem explícita. Resultado interno pode ser preliminar/em revisão/incompleto/com pendência/oficial. Só nota calculável recebe posição; lista não classificada continua visível conforme autorização. Versões incompatíveis não devem ser comparadas silenciosamente; agrupamento por metodologia é padrão até regra aprovada.

API de ranking futura devolve evaluation_id, method_version, score, pillars, route, result_status, approval/publication timestamps e critério de desempate. Filtros, CSV, comparação e relatório usam a mesma fonte. Aprovação administrativa não implica exposição pública. Congelar snapshot de publicação com escopo, versão, autor e aprovação; não liberar publicação legada bloqueada para contornar lacuna.

Reabertura cria revisão com original_id, pedido, autorizador, motivo e estado. Aprovação histórica permanece; resultado substituto só se torna oficial após nova aprovação. A regra de qual versão oficial mostrar durante nova avaliação precisa ser explícita no contrato, mantendo a anterior identificada até substituição autorizada.

Portal usa vínculos explícitos por startup: gestor administra somente campos/colaboradores delegáveis; colaborador recebe subconjunto. Histórico interno, notas reservadas e auditoria global não integram respostas empresariais. Regras comuns de serviço evitam dois cadastros divergentes para a mesma empresa.

## 7. Operação, migrações e continuidade

Nova migração candidata: 014, pois 013 é a última no commit. Conferir sequência efetiva antes de aplicar em qualquer destino. Não editar 001–013; não tratar nome proposto como DDL pronto. Atualizar runner, instalador self-hosted, verificadores e documentação em conjunto.

Autorização para desenvolver não é autorização para conectar/migrar banco existente. Preparação futura de testes deve fixar destino descartável, sem .env real, volumes ou mounts de dados; a verificação de destino ocorre antes da primeira mutação. Runner/provisionamento existentes têm efeitos persistentes e não são ferramentas de diagnóstico.

Manter migração fora de build/start. Rollout D09: 014 com LEGACY_ADMIN_ONLY → servidor compatível → testes/homologação → ativação operacional ENFORCED_V2. Rollback para servidor antigo exige retorno explícito ao gate LEGACY_ADMIN_ONLY, preserva dados/sessões e fecha acesso não-lsnADMIN. Sem down destrutivo. Backup e restauração são requisitos de implantação, não ações executadas aqui.

Notificações internas primeiro; entrega externa via outbox/worker com deduplicação e tentativas rastreáveis. Convites da Fase 1 podem exigir integração transacional mínima; não antecipar todo o módulo de notificações da Fase 11. Retenção de submissões/documentos precisa de política aprovada antes de acoplar expurgo legado.

## 8. Pendências de decisão

- Identificação do deploy Railway e sua sequência real de migrações, sem inferência a partir do ambiente local.
- Servidor SMTP/credenciais e eventual provedor MFA reais: configuração operacional; transporte, recuperação e política de confirmação já estão definidos em D03/D05/D06.
- Nenhuma pendência crítica de escopos, delegação ou confirmação da Fase 1: contratos fechados em D01/D06. Mudanças futuras exigem revisão explícita desses contratos.
- Regra de revisão/publicação e comparabilidade entre metodologias; preservar ADMIN_SINGLE existente até mudança aprovada.
- Política de retenção/legal hold dos novos dados e tratamento de exportações.
- Armazenamento privado e operação da inspeção de arquivos.

O schema auth 013 conserva suas tabelas como fonte única; as políticas novas acrescentam RLS/FORCE a app_user, que hoje não a possui. Isso é parte da futura 014, não mudança executada. Nenhum recurso ou credencial foi criado/configurado. A especificação de SMTP não seleciona fornecedor nem autoriza envio. Ranking/relatórios, revisão versionada, indicadores, carga/recuperação e retenção dos módulos novos permanecem pendências não bloqueantes nos gates do roadmap; não foram implementados. FASE 0 APTA para solicitar autorização de implementação isolada, sem homologação/deploy implícitos.
