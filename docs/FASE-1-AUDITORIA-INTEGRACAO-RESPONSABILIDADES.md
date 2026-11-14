# ADTIS 2.0 — Fase 1: auditoria, integração e responsabilidades

> Registro histórico da auditoria inicial. A navegação e a matriz consolidadas após as Fases 5–14 estão em `docs/ADTIS2-MATRIZ-FUNCIONAL-PERMISSOES-FINAL.md`.

Data da auditoria: 12/11/2026

Worktree: `/home/lsnredhat/Documentos/AnaliseEmpresa-ADTIS-v2`

Branch: `feat/adtis-v2`

Escopo observado: código local e alterações não commitadas, migrações 001–028, sem acesso a banco real, Railway ou credenciais reais.

## 1. Parecer executivo

A plataforma já contém os cinco perfis operacionais, um catálogo canônico de 72 capacidades, autorização contextual, RLS, auditoria, captação, DISEC, ranking, acompanhamento, portal empresarial, administração delegada, notificações e workers. A lacuna principal desta fase não é ausência de módulos centrais: é a integração da experiência e a consolidação de responsabilidades.

Atualmente existem dois pontos de navegação sobre a mesma aplicação:

1. O shell histórico em `src/main.jsx`, necessário para triagem, bancada de análises, retenção, critérios legados, auditoria, diagnóstico e relatórios históricos.
2. O shell ADTIS 2.0 em `src/V2Workspace.jsx`, necessário para contas, campanhas, questionários, operação de captação, acompanhamento, portal empresarial, painel executivo e ranking interno novo.

Os shells não devem ser removidos nesta fase. A integração posterior deve adotar uma única navegação por capacidade e reutilizar as telas de ambos. A remoção antecipada do shell histórico interromperia funções ainda não migradas; manter os dois como entradas equivalentes perpetua duplicidade, rótulos conflitantes e descoberta ruim.

Há três modelos de autorização coexistindo:

- autorização v2 por capacidade, contexto, escopo, vínculo e estado do recurso;
- RLS e funções de domínio no PostgreSQL, que constituem a barreira final;
- guardas legadas por papel, ainda necessárias para sessões antigas e rotas históricas.

Os módulos despachados por `handleV2` são executados antes do inventário central de `routeContract`. Eles aplicam verificações próprias e RLS, mas essa ordem cria dois inventários de autorização. Toda fase seguinte deve atualizar o handler, a capacidade, a função/política SQL, a interface e o teste do perfil correspondente como uma única unidade.

## 2. Perfis canônicos

| Perfil de produto | Identificador atual | Contexto | Concessão inicial | Responsabilidade | Limites obrigatórios |
| --- | --- | --- | --- | --- | --- |
| Superadmin | `SUPERADMIN` | `INTERNAL`, escopo global | Todas as 72 capacidades | Governança global; contas; permissões; metodologia; captação; avaliações; publicação; retenção; auditoria; ambiente | `lsnADMIN` protegido; último Superadmin protegido; reautenticação em ações críticas; não pode romper revisão independente, histórico, RLS ou auditoria |
| Administrador | `ADMIN_DELEGADO` na implementação; “Administrador subordinado” na UI | `INTERNAL`, global ou por startup conforme concessão | Nenhuma capacidade implícita no domínio; a UI sugere um conjunto inicial de 23 ações | Operação e governança delegadas; contas da própria árvore; equipes; atribuições; decisão de admissão; documentos; workflow; ranking e relatórios concedidos | Não gerencia conta superior/externa; não concede ação que não possua; não cria Superadmin; não ultrapassa escopo/contexto/validade da concessão |
| Analista | `ANALISTA` | `INTERNAL`, por carteira/atribuição e startup | 20 ações canônicas | Triagem; avaliação; evidências; parecer; documentos; workflow; ranking e relatórios autorizados | Não decide admissão sem `captacao.decide`; não aprova/publica DISEC sem capacidades próprias; não acessa startup fora da carteira/atribuição; não revisa o próprio trabalho quando a independência é exigida |
| Gestor empresarial | `GESTOR_STARTUP` | `ENTERPRISE`, por vínculo com a empresa | 14 ações `enterprise.*`, limitadas pela concessão efetiva | Cadastro da própria empresa; questionários; documentos; acompanhamento; resultados liberados; colaboradores; reavaliação e reunião | Sem notas internas, resultados não publicados, dados de outras empresas, funções administrativas ou avaliação interna; só delega a subordinados e dentro do próprio vínculo |
| Colaborador | `COLABORADOR` | `ENTERPRISE`, por vínculo e delegação | 4 ações: workflow e campos empresariais, leitura/escrita | Tarefas próprias, evidências e campos explicitamente delegados | Sem gestão de colaboradores; sem perfil completo por padrão; sem metas/reuniões gerenciais; sem resultados e submissões não concedidos; delegação expira e pode ser revogada |

### Decisão de nomenclatura

O nome de produto passa a ser **Administrador**. O identificador interno `ADMIN_DELEGADO` pode permanecer por compatibilidade até existir uma migração comprovadamente segura. A interface não deve alternar entre “Administrador”, “Administrador subordinado” e o papel legado `ADMIN` para o mesmo conceito.

## 3. Matriz de funcionalidades e permissões

Legenda: **G** = governa ou executa globalmente; **D** = executa quando explicitamente delegado; **C** = executa na carteira/atribuição; **E** = executa na própria empresa; **P** = executa somente no item próprio/delegado; **—** = sem responsabilidade operacional.

| Domínio / funcionalidade | Capacidade principal | Superadmin | Administrador | Analista | Gestor | Colaborador | Integridade adicional |
| --- | --- | :---: | :---: | :---: | :---: | :---: | --- |
| Sessão, contexto e capacidades | sessão válida + `identity.snapshot` | G | D | C | E | P | conta ativa, sessão não revogada, contexto selecionado |
| Contas e busca | `account.read` | G | D | — | — | — | árvore administrativa; paginação; conta externa invisível |
| Suspender/reativar conta | `account.status` | G | D | — | — | — | reautenticação; revoga sessões; protege `lsnADMIN` e último Superadmin |
| Revogar sessões | `account.sessions.revoke` | G | D | — | — | — | autoridade sobre a conta-alvo; auditoria |
| Convites e recuperação | `invitation.*` | G | D | — | E para colaborador, se concedido | — | token hash/cifrado, uso único, expiração, entrega idempotente |
| Papéis e permissões | `role.grant`, `role.revoke` | G | D | — | E somente para colaborador por fluxo empresarial | — | subconjunto do pai, profundidade, contexto, escopo, validade |
| Vínculos empresariais | `membership.manage` | G | D | — | E para colaboradores pelo fluxo próprio | — | vínculo ativo e isolamento entre empresas |
| Equipes e grupos de permissão | `team.manage`, `role.grant` | G | D | — | — | — | membros dentro da árvore e ações possuídas pelo administrador |
| Empresas: leitura interna | `startup.read` | G | D | C | — | — | carteira/atribuição atual; RLS |
| Empresas: cadastro integrado | `startup.analysis.create` + efeitos exigidos | G | D | somente se receber o conjunto integrado | — | — | identidade legal, empresa e análise na mesma operação |
| Perfil empresarial interno | `startup.profile.write` | G | D | C se concedido | — | — | revisão otimista e histórico de campos |
| Perfil da própria empresa | `enterprise.profile.*`, `enterprise.fields.*` | G por contexto adequado | — | — | E | P | lista de campos, delegação granular, histórico e revisão |
| Captação: leitura/triagem | `captacao.read`, `captacao.triage` | G | D | C | — | — | processo atribuído, estado válido, submissão original imutável |
| Captação: atribuição | `captacao.assign` | G | D | — | — | — | responsável autorizado e evento persistido |
| Captação: decisão | `captacao.decide` | G | D | somente se concedido separadamente | — | — | parecer técnico não equivale a decisão institucional |
| Campanhas e publicações | `questionnaire.read`, `questionnaire.publish` | G | D | — | — | — | versão publicada imutável, janela e público-alvo |
| Construtor de questionários | `questionnaire.manage`, `questionnaire.library` | G | D | — | — | — | validação no servidor; revisão antes da publicação |
| Responder questionários | `enterprise.submission.*` | G por suporte autorizado | — | — | E | somente se concedido | autor, versão e respostas congelados no envio final |
| Arquivos de submissão/documento/tarefa | capacidade do recurso de origem | G | D | C | E | P | armazenamento privado, inspeção obrigatória, vínculo único e autorização no download |
| Avaliação legada | `evaluation.*` | G | D | C | — | — | atribuição, estado, revisão otimista, separação autor/revisor |
| Avaliação DISEC | `evaluation.disec.edit`, `evaluation.submit_review` | G | D | C | — | — | pesos/versionamento preservados; snapshots não recalculados |
| Aprovação DISEC | `evaluation.approve` | G | D | somente revisor independente autorizado | — | — | ação crítica, recente, avaliação atual, autor diferente quando aplicável |
| Publicação de resultado | `evaluation.publish` | G | D | somente se concedido | — | — | somente avaliação aprovada e mais recente; snapshot persistido |
| Pedido de reavaliação | `enterprise.evaluation.request` | G | — | — | E | — | resultado previamente liberado e justificativa |
| Revisão/reabertura interna | `evaluation.reopen`, `evaluation.approve` | G | D | C para solicitar | — | — | original imutável; substituição explícita; uma revisão aberta |
| Ranking interno | `ranking.read` | G | D | C | — | — | resultados preliminares separados de oficiais; escopo autorizado |
| Relatórios DISEC | `reports.read` | G | D | C | — | — | mesma fonte do ranking, filtros e versão metodológica |
| Painel executivo | `reports.read` e `captacao.metrics` | G | D | escopo concedido | — | — | cada métrica respeita o escopo; denominadores explícitos |
| Pendências documentais | `document.*`, `enterprise.document.*` | G | D | C | E | P se concedido | máquina de estados, evidência privada, autor e histórico |
| Planos, tarefas e interações | `workflow.*`, `enterprise.workflow.*` | G | D | C | E | P | quatro trilhas; estado, prazo, responsável, visibilidade e histórico |
| Metas, reuniões e mentoria | `workflow.manage`, `enterprise.meeting.schedule` | G | D | C | E para agendar/acompanhar | — | conflito de agenda, responsável e visibilidade empresarial |
| Carteira de empresas | `role.grant` no contrato atual | G | D | — | — | — | autoria histórica preservada; rascunho aberto exige handoff explícito |
| Notificações | acesso ao evento de origem | G | D | C | E | P | leitura reautorizada; revogação remove visibilidade |
| Retenção, arquivo e restauração | `retention.*` | G | D | leitura/ação apenas se concedida | — | — | legal hold, referências históricas e auditoria |
| Expurgo | `retention.purge` | G | D excepcional | — | — | — | crítico, recente, sem hold, sem apagar história legal obrigatória |
| Auditoria | `audit.read`, `audit.export` | G | D | — | — | — | append-only operacional; exportação crítica e escopada |
| Diagnóstico do ambiente | `environment.read` | G | D | — | — | — | não expor segredos nem afirmar TLS não comprovado |
| Critérios e metodologia | `criteria.*`, `methodology.*` | G | D | leitura/simulação se concedida | — | — | versionamento; fórmulas e pesos somente por requisito aprovado |

## 4. Inventário de telas e navegação

| Entrada atual | Telas/componentes | Público por capacidade | Estado | Decisão de integração |
| --- | --- | --- | --- | --- |
| Shell histórico `main.jsx` / Plataforma | Visão geral, Ranking de maturidade, Startups, Triagem automatizada, Pendências, Análises, Documentos, Relatórios | Superadmin, Administrador e Analista conforme capacidades | Necessário; mistura dados persistidos e blocos de demonstração | Preservar componentes e mover seus destinos para a navegação unificada |
| Shell histórico / Gestão | Gerenciar dados, Critérios e versões, Administrador, Auditoria, Configurações | Perfis internos autorizados | Necessário para retenção, critérios legados, auditoria e diagnóstico | Preservar; substituir o destino “Administrador” pelo gerenciador v2 quando a capacidade existir |
| Workspace 2.0 / Painel executivo | `ExecutiveDashboard` | `reports.read` | Integrado | Tornar destino principal de indicadores; manter relatórios históricos como visão especializada |
| Workspace 2.0 / Captação e acompanhamento | `StaffOperations`, `AdmissionPanel`, `CompanyProfile`, `DevelopmentPlan` | capacidades de captação, avaliação, documentos e workflow | Integrado | Destino único para operação nova; fornecer acesso explícito à bancada DISEC/legada necessária |
| Workspace 2.0 / Campanhas | `CampaignManager` | `questionnaire.read/publish` | Integrado | Manter separado do editor, mas dentro da mesma seção “Captação” |
| Workspace 2.0 / Questionários | `Builder`, `QuestionnaireFields` | `questionnaire.read/manage/library/publish` | Integrado | Manter; destacar estado, versão e revisão |
| Workspace 2.0 / Contas | `AccessManager` | `account.read` e ações administrativas | Integrado | Tornar a única interface de contas/equipes/permissões |
| Workspace 2.0 / Ranking e relatórios | `RankingPanel` | `ranking.read` ou `reports.read` | Integrado | Um componente com modos; evitar dois itens com conteúdo quase igual sem descrição clara |
| Contexto empresarial | `EnterprisePortal`, `CompanyProfile`, `DelegatedFields`, `DevelopmentPlan` | capacidades `enterprise.*` | Integrado | Entrada automática quando o contexto é empresarial; separar visualmente gestão e tarefas próprias |
| Entrada pública | `CaptureEntry`, `AccessAcceptance`, `SecurityDialogs` | slug/token válido | Integrado | Preservar fora da navegação autenticada |

### Navegação recomendada para as fases seguintes

| Grupo | Destinos | Regra de exibição |
| --- | --- | --- |
| Visão | Painel executivo, Fila de trabalho, Notificações | mostrar cada destino pela capacidade correspondente |
| Captação | Campanhas, Questionários, Inscrições e admissão | `questionnaire.*` ou `captacao.*` |
| Avaliação | Triagem, Bancada de análises, DISEC, Revisões | `evaluation.*` e atribuição ao recurso |
| Portfólio | Empresas, Ranking, Relatórios | `startup.read`, `ranking.read`, `reports.read` |
| Desenvolvimento | Planos, Tarefas, Metas, Reuniões e Mentores | `workflow.*` |
| Governança | Contas e equipes, Permissões, Auditoria, Retenção, Ambiente | capacidades administrativas específicas |
| Minha empresa | Cadastro, Questionários, Documentos, Plano, Resultados, Colaboradores | contexto `ENTERPRISE` e capacidades `enterprise.*` |

O Superadmin deve iniciar no Painel executivo e enxergar todos os grupos. A autoridade máxima não elimina os controles de reautenticação, independência de revisão, imutabilidade e auditoria.

## 5. Mapa de APIs e serviços

### Entrada, autenticação e acesso público

- `POST /api/auth/login`, `POST /api/auth/logout`, `POST /api/auth/reauthenticate`.
- `GET /api/session`, `GET /api/identity/me`, `POST /api/identity/context`.
- `POST /api/identity/recovery`, `POST /api/identity/accept`.
- `GET /api/health`; `/api/demo/session` existe somente para demonstração local controlada.
- Captação pública: `POST /api/captacao/register`, formulários por slug, rascunho, envio e consulta das próprias inscrições.

### Identidade e governança

- Contas: listagem paginada/busca, edição de nome, estado, sessões e principal.
- Concessões: criar/revogar; memberships; equipes e membros; grupos de permissões.
- Convites: listar, criar, reenviar e revogar.
- Atribuições: analista/revisor por análise e transferência de carteira por startup.

### Captação, campanhas e questionários

- Questionários e versões: listar, criar, salvar, enviar à revisão, publicar e duplicar.
- Biblioteca versionada de perguntas.
- Publicações: suspender, encerrar e arquivar.
- Campanhas: listar e criar com objetivo, público, período, critérios e responsável.
- Submissões: criar, salvar, enviar, triar, vincular, converter e consultar.
- Jornada de admissão: status/detalhe, atribuição, avanço, entrevista, conclusão, complementação e decisão.

### Empresas, avaliações e ranking

- Empresas/startups: listar, cadastrar, identidade legal, perfil, arquivo, lixeira, baú, restauração e expurgo.
- Análises legadas: listar/detalhar, triagem, evidências, scores, flags, comentários e transições.
- DISEC: métodos, simulação, abordagem, avaliação, conclusão, aprovação e publicação.
- Ranking/relatórios: `/api/v2/ranking`, exportação, relatórios e painel executivo.

### Portal, documentos e desenvolvimento

- Portal agregado e perfil empresarial.
- Colaboradores e delegação granular de campos de perfil/submissão.
- Arquivos privados: upload e download reautorizado.
- Documentos, revisões, planos, tarefas, interações e mudança de trilha.
- Metas, reuniões, mentores e disponibilidade recorrente.
- Notificações e marcação de leitura.

### Serviços de suporte

| Serviço | Responsabilidade | Estado de integração |
| --- | --- | --- |
| `auth.mjs` / `password.mjs` | sessão, credencial, throttle e reautenticação | integrado |
| `repository.mjs` | transação, contexto SQL, auditoria, idempotência e consultas legadas | integrado |
| `authorization.mjs` | contrato central de rotas e revalidação de replay | integrado às rotas posteriores ao `handleV2`; inventário paralelo nos handlers v2 |
| `private-storage.mjs` / `clamav.mjs` | objeto privado, validação, inspeção e falha fechada | integrado ao fluxo; depende de scanner externo no ambiente operacional |
| `delivery-worker.mjs` / `smtp.mjs` | convite/recuperação, retry e deduplicação | integrado e testável localmente; sem console operacional na UI |
| `deadline-worker.mjs` | prazos próximos/vencidos e notificações persistentes | integrado; sem console operacional na UI |
| `startup-service.mjs` | cadastro integrado de empresa e análise | integrado |
| `ranking-api.mjs` / `shared/ranking.mjs` | fonte única, classificação, filtros e exportação | integrado |

## 6. Mapa de dados

| Esquema | Entidades principais | Responsabilidade |
| --- | --- | --- |
| `adtis` | `app_user`, `admin_credential`, `admin_session`, `startup`, `startup_legal_identity`, `analysis`, `score`, `red_flag`, `analysis_comment`, `criteria_catalog`, `disec_method`, `disec_evaluation`, `disec_approval`, `audit_event`, `outbox_event`, `idempotency_record`, `schema_migration` | núcleo legado preservado, autenticação canônica, empresa, avaliação, DISEC, auditoria e compatibilidade |
| `identity` | `principal`, `assignment`, `permission`, `membership`, `team`, `team_member`, `review_assignment`, `account_state`, `session_security`, `login_throttle`, `access_token`, `delivery_secret`, `security_event`, `authorization_mode`, `authorization_revision`, `permission_group`, `portfolio`, `field_delegation`, `auth_requirement` | RBAC contextual, hierarquia, vínculos, tokens, segurança, carteira e delegação granular |
| `captacao` | `questionnaire`, `version`, `library`, `publication`, `participant`, `campaign`, `submission`, `submission_event`, `attachment`, `process`, `process_event`, `interview`, `supplement` | campanhas, formulários, versões, inscrições, arquivos e admissão |
| `workflow` | `document_request`, `document_evidence`, `evaluation_revision`, `plan`, `task`, `interaction`, `notification`, `legal_hold`, `state_event`, `result_release`, `goal`, `mentor`, `mentor_window`, `meeting`, `company_profile`, `profile_field`, `profile_history`, `deadline_event`, `draft_handoff` | pendências, revisão, desenvolvimento, resultados, histórico e automação de prazo |

As migrações 001–013 permanecem a base histórica. As migrações 014–028 são aditivas e não devem ser compactadas ou reescritas.

## 7. Fluxos integrados e fluxos interrompidos

| Fluxo | Estado observado | Lacuna / próxima decisão |
| --- | --- | --- |
| Login → sessão → contexto → capacidades | integrado | unificar os rótulos de ambiente e o destino inicial por perfil |
| Superadmin → administrador → analista | integrado | apresentar a árvore e o escopo com linguagem mais clara; manter proteção do root |
| Gestor → colaborador → delegação de campos/tarefas | integrado | diferenciar “acesso ao portal” de “campo/tarefa concedido” na interface |
| Questionário → revisão → campanha → publicação | integrado | navegação separa Campanhas e Questionários sem mostrar claramente a relação entre eles |
| Prospect → rascunho → envio → triagem → entrevista → decisão → admissão | integrado | o acesso operacional está dentro de “Captação e acompanhamento”, com excesso de responsabilidades numa tela |
| Empresa → análise → DISEC → aprovação → publicação | integrado entre APIs, mas dividido entre os dois shells | criar passagem direta da operação nova para a bancada de avaliação existente |
| Resultado → ranking → relatório → portal | integrado | consolidar rótulos de ranking/relatório e eliminar exportação demonstrativa do shell legado quando houver backend v2 |
| Reavaliação → substituição → nova publicação | integrado | manter indicação visual forte de original, substituta e estado oficial |
| Documento/tarefa → upload → inspeção → revisão | integrado localmente | scanner real é dependência externa; exibir indisponibilidade operacional sem sugerir sucesso |
| Prazo → worker → notificação | integrado no backend | não há tela de saúde/última execução do worker |
| Convite/recuperação → outbox → SMTP | integrado no backend | não há tela de saúde/falhas/retry do worker |
| MFA | somente fundação fail-closed | `identity.auth_requirement` existe, mas não há provedor, cadastro de fator ou fluxo de verificação; não oferecer ativação na UI antes da implementação completa |
| Legal hold | backend/tabela/políticas | não há interface administrativa explícita para criar/liberar hold e visualizar impacto no expurgo |

## 8. Recursos presentes apenas no backend

1. Requisito de MFA: a migração 028 bloqueia de forma fechada contas marcadas, mas não existe enrollment/verification provider nem interface.
2. Operação dos workers: entrega e prazos têm código, scripts e testes, sem painel de saúde, fila, falhas ou última execução.
3. Legal hold: persistência e proteção de expurgo existem, sem gestão visual dedicada.
4. Eventos técnicos de segurança e revisão de autorização existem no banco, mas a tela de auditoria histórica não os apresenta como uma visão operacional unificada.
5. `draft_handoff` e a disponibilidade recorrente de mentores existem no domínio; a interface expõe os casos principais, porém não oferece uma visão administrativa consolidada desses registros.

## 9. Componentes legados ainda necessários

- `Assessment`, `TriageWorkspace`, `TriageEvidence`, `DisecAssessment`, `DisecApproach` e `DisecResult`: bancada e transições de avaliação ainda não reproduzidas integralmente no workspace 2.0.
- `AdminData`: arquivo, lixeira, baú, restauração e expurgo.
- `CriteriaManager` e `DisecSettings`: catálogo histórico e metodologia versionada.
- `ReportsPanel`, `EvaluationCharts` e resumos: relatórios históricos e leitura das avaliações antigas.
- `EnvironmentSettings`: diagnóstico de banco/ambiente autorizado.
- painéis de auditoria e detalhes da startup em `main.jsx`: ainda contêm funções sem destino equivalente completo.

Esses componentes devem ser reutilizados por rotas de navegação novas. “Legado” descreve a origem, não autoriza exclusão.

## 10. Interfaces duplicadas ou sobrepostas

| Sobreposição | Evidência | Direção |
| --- | --- | --- |
| Ranking histórico × `RankingPanel` v2 | dois destinos e duas fontes de exportação na interface | usar a fonte v2 para operação; manter histórico identificado dentro do detalhe/metodologia |
| Relatórios históricos × Relatórios DISEC v2 × Painel executivo | três entradas com métricas relacionadas | separar por finalidade: Executivo, DISEC e Histórico; usar nomes explícitos |
| “Administrador” histórico × `AccessManager` | o primeiro é uma página do shell antigo; o segundo executa contas/equipes/permissões | `AccessManager` vira destino canônico; preservar apenas subcomponentes históricos sem equivalente |
| Startups histórico × empresa em `StaffOperations` | consulta/detalhe em dois lugares | lista de portfólio única com ações contextuais; operação abre a mesma empresa |
| Pendências/Documentos históricos × documentos do workflow | modelos distintos aparecem como módulos paralelos | apresentar histórico e pendências novas em uma linha do tempo, sem fundir dados ou alterar estados antigos |
| Visão geral histórica × Painel executivo v2 | dois dashboards | painel v2 como entrada; indicadores históricos como seção claramente identificada |

## 11. Mensagens desatualizadas ou ambíguas

As mensagens abaixo devem ser corrigidas nas fases de integração porque aparecem no código compartilhado com a aplicação integrada:

- “Testes privados” como descrição geral do login e do cabeçalho; o ambiente deve usar um rótulo derivado de configuração, sem confundir produto, teste e demonstração.
- nome de arquivo `adtis-ranking-demo-v12.csv` e confirmação “Ranking demonstrativo exportado”; quando autenticado e com backend v2, a exportação deve vir de `/api/v2/ranking/export` e usar nome operacional.
- textos que afirmam que somente Administrador está disponível ou que OIDC ainda não foi integrado, dentro da ajuda histórica; eles não descrevem o modelo atual de cinco perfis e autenticação administrativa integrada.
- “Dados demonstrativos · Novembro de 2026”, “Snapshot demonstrativo” e “atividades de exemplo” devem permanecer somente no build estático de demonstração. Sessões v2 já usam notificações reais.
- nomes técnicos de capacidades exibidos ao usuário (`enterprise.workflow.read`, por exemplo) precisam de rótulos em português e uma descrição do efeito.
- estados internos em inglês (`SUBMITTED`, `APPROVED`, `ACTIVE`) aparecem em partes do portal; devem ter rótulos sem alterar os valores persistidos.

## 12. Riscos de regressão

| Prioridade | Risco | Controle obrigatório |
| --- | --- | --- |
| Crítica | remover o shell histórico e perder bancada, retenção, auditoria ou metodologia | integração por composição; teste de todas as rotas/telas antes de retirar qualquer entrada |
| Crítica | esconder uma ação na UI e assumir que isso autoriza/nega a operação | autorização no backend e PostgreSQL continua obrigatória; testes positivos e negativos |
| Crítica | tornar o Superadmin imune a invariantes de domínio | manter reautenticação, revisão independente, último Superadmin, imutabilidade e auditoria |
| Alta | divergência entre `routeContract` e handlers v2 despachados antes dele | inventário de rota gerado/testado e capacidade declarada ao lado do handler |
| Alta | misturar `ADMIN` legado, `SUPERADMIN` e `ADMIN_DELEGADO` | contrato de tradução único; rótulo de produto “Administrador”; testes de compatibilidade |
| Alta | conceder defaults de UI acima do pai | backend continua validando subconjunto, escopo, contexto, profundidade e validade |
| Alta | trocar carteira e reescrever autoria/avaliação histórica | manter portfolio separado e handoff explícito para rascunhos |
| Alta | fundir avaliação legada e DISEC ou recalcular histórico | métodos/versionamentos separados e snapshots imutáveis |
| Alta | expor dados empresariais ao trocar conta/contexto no navegador | limpar caches privados e usar chave por identidade/contexto/autorização |
| Alta | tratar dependência externa ausente como sucesso | scanner, SMTP e workers falham fechados e exibem estado operacional claro |
| Média | duplicidade de navegação provocar ações em módulo errado | um registro de rotas de UI por capacidade e um único destino canônico por tarefa |
| Média | textos de demonstração em registros operacionais | condicionar conteúdo demonstrativo ao build estático e testar sessão integrada |
| Média | métricas com escopos ou períodos diferentes parecerem comparáveis | mostrar definição, período, escopo e versão da fonte em cada painel |

## 13. Contrato de integração para as próximas fases

Cada funcionalidade nova ou movida deve cumprir, em conjunto:

1. item de navegação condicionado à capacidade e ao contexto;
2. rota HTTP inventariada com método, recurso e capacidade;
3. validação do recurso, estado e vínculo no servidor;
4. política/função SQL com RLS quando o dado for protegido;
5. evento de auditoria para mutações relevantes;
6. idempotência nas mutações repetíveis;
7. teste positivo do perfil responsável;
8. testes negativos por falta de capacidade, escopo alheio, contexto errado, sessão inválida e estado incompatível;
9. preservação do histórico e compatibilidade das migrações 001–028;
10. texto de interface coerente com o ambiente e sem dados demonstrativos operacionais.

## 14. Critérios de saída da Fase 1

- Os cinco perfis e seus limites estão definidos nesta matriz.
- Rotas, serviços, telas e tabelas estão mapeados por domínio.
- Os dois shells e os componentes legados necessários foram identificados.
- Fluxos interrompidos, recursos apenas no backend, duplicidades e mensagens desatualizadas estão registrados.
- A navegação-alvo do Superadmin e dos demais perfis está definida por capacidade.
- Os riscos de regressão e o contrato obrigatório das próximas fases estão registrados.

Esta fase é uma auditoria documental baseada no estado local. Ela não autoriza ativação operacional e não declara homologação completa dos 25 contratos F06.

## 15. Evidência de regressão desta auditoria

Antes de qualquer implementação funcional das fases seguintes, o estado local foi verificado com:

- suíte unitária completa: aprovada;
- build Vite de produção: aprovado;
- regressão v2 descartável: domínio, build, integração SQL, HTTP/navegador, segurança, jornadas, jornada completa, aceites pendentes e paridade dos instaladores aprovados;
- `git diff --check` deste documento: aprovado.

O runner criou o container `d755df86fa9d7f93152c6416ad9765337e7337a45332c0cc50ca2d984dc5e421` com rede desativada, sem mounts, sem portas, PostgreSQL em `tmpfs` e banco `adtis_v2_test`. O manifesto registra `disposed: true`; nenhum container descartável permaneceu em execução. Evidências: `docs/testes-isolados/run-2026-11-12T22-34-33.603Z-38f6d5f4/`.
