# ADTIS 2.0 — matriz funcional e de permissões consolidada

Data da consolidação: 13/11/2026  
Branch: `feat/adtis-v2`  
Referência de banco: migrações `001`–`033`

Esta matriz substitui, para as Fases 5–14, as recomendações de navegação registradas na auditoria histórica da Fase 1. Os identificadores internos permanecem compatíveis; os nomes exibidos são os cinco perfis de produto.

## Navegação canônica

| Grupo | Itens, na ordem | Regra de visibilidade |
| --- | --- | --- |
| PLATAFORMA | Visão Geral; Ranking; Startups; Triagem Automatizada; Pendências; Análises; Documentos; Relatórios | Cada item exige sua capacidade real. Empresas sem DISEC aparecem em Startups; o Ranking mantém somente resultados oficiais elegíveis. |
| GESTÃO | Gerenciar Dados; Critérios e Versões; Auditoria; Configurações | Capacidades de retenção, critérios, auditoria e ambiente. |
| SUPER ADMIN | Gestão de pessoas; Campanhas e questionários; Supervisão e autorizações | Somente capacidades administrativas explícitas. Analistas sem delegação administrativa não recebem este grupo. |

O contexto empresarial continua usando o portal da própria empresa. Nenhuma página interna é liberada por URL ou estado do frontend: API, funções SQL e RLS revalidam a operação.

## Perfis e responsabilidades

| Perfil | Escopo normal | Pode | Limites obrigatórios |
| --- | --- | --- | --- |
| Superadmin | Interno global | Governança, contas, convites, equipes, campanhas, atribuições, aprovações, publicação, retenção e auditoria | `lsnADMIN` e último Superadmin protegidos; reautenticação; revisão independente; histórico imutável |
| Administrador | Interno, conforme concessão | Operações administrativas e de portfólio explicitamente delegadas | Não concede capacidade que não possui; respeita empresa, equipe, contexto e validade do pai |
| Analista | Carteira, empresa ou análise atribuída | Captação, triagem, avaliação, documentos, planos, tarefas, ranking e relatórios autorizados | Não aprova o próprio trabalho quando vedado; não publica ou decide sem concessão separada |
| Gestor empresarial | Própria empresa | Cadastro, questionários, documentos, planos, resultados liberados, reuniões e colaboradores autorizados | Sem dados internos ou de outra empresa; delegação somente na própria empresa e dentro do catálogo |
| Colaborador | Item, campo ou tarefa delegada | Campos, tarefas e evidências explicitamente concedidos | Sem governança, resultados internos ou gestão ampla da empresa |

## Matriz de capacidade e implementação

Legenda: **G** global; **D** delegado; **C** carteira/atribuição; **E** própria empresa; **P** item próprio; **—** indisponível.

| Funcionalidade | Capacidade/controle | Superadmin | Admin | Analista | Gestor | Colaborador | UI reutilizada | API/SQL principal | Evidência |
| --- | --- | :---: | :---: | :---: | :---: | :---: | --- | --- | --- |
| Contas, perfis, equipes e busca | `account.read`, `team.manage` | G | D | — | — | — | `AccessManager` | `identity.account_page`, `team_list` | `ACCOUNT_PROVISIONING...`, navegador dos cinco perfis |
| Criar/convidar e ativar | `invitation.create` | G | D | — | E para colaborador | — | `AccessManager`, `AccessAcceptance` | `issue_access`, e-mail, frase e aceitação | `ACTIVATION_PHRASE_FLOW...`, `EMAIL_VERIFICATION...` |
| Validade, reenvio e revogação de convite | `invitation.resend/revoke` | G | D | — | E quando concedido | — | `InvitationControls` | migração 032 | `INVITATION_EXPIRATION_PHRASE...` |
| Suspender, reativar, encerrar prazo e sessões | `account.status`, `account.sessions.revoke` | G | D | — | — | — | `AccessManager` | migração 029 | `ACCOUNT_PROVISIONING...`, `SECURITY_CONCURRENT...` |
| Conceder/revogar operações e escopos | `role.grant/revoke` | G | D | — | E restrito | — | `AccessManager` | `identity.assignment`, RLS | matriz `F06_04`, corridas `F06_20` |
| Todas as empresas | `startup.read` | G | D | C | — | — | lista original de Startups | `repository.startups` | navegador e isolamento RLS |
| Ranking oficial | `ranking.read` | G | D | C | somente resultado liberado no portal | — | Ranking original | `identity.ranking_source` | testes unitários de ranking e jornada DISEC |
| Pendências e prazos | capacidade do recurso | G | D | C | E | P | `PendingPanel` ampliado | consultas RLS de captação/workflow/DISEC | jornada completa e worker de prazos |
| Questionários e campanhas | `questionnaire.*` | G | D | leitura quando concedida | responde | responde se concedido | `QuestionnaireBuilder`, `CampaignManager` | `captacao.*` | `BROWSER_UNIFIED...`, captação completa |
| Triagem, entrevista e admissão | `captacao.*` | G | D | C | acompanha própria inscrição | — | `StaffOperations`, `AdmissionPanel` | `captacao.process` | `CAMPAIGN_PROSPECT...` |
| Avaliação e revisão DISEC | `evaluation.*` | G | D | C | — | — | `Assessment`, `StaffOperations` | análise, avaliação, revisão e aprovação | `DISEC_EVALUATION...` |
| Liberação e publicação | `evaluation.publish` | G | D | somente se concedido | consulta liberada | — | central DISEC existente | `workflow.publish_result` | `REVIEW_PUBLISH_IMMUTABLE_HTTP` |
| Reavaliação e histórico | `evaluation.reopen/approve` | G | D | solicita | solicita pelo portal | — | revisão preservada | `workflow.evaluation_revision` | `DISEC_EVALUATION...`, transferência de rascunho |
| Documentos e evidências | `document.*`, `enterprise.document.*` | G | D | C | E | P | página Documentos com `StaffOperations` | armazenamento privado e workflow | ciclo documental e ClamAV sintético |
| Planos, tarefas, metas e mentorias | `workflow.*`, `enterprise.workflow.*` | G | D | C | E | P | Startups + `DevelopmentPlan` | `workflow.plan/task/goal/meeting` | `GOALS_MENTOR...`, tarefas do colaborador |
| Cadastro e campos empresariais | `enterprise.profile/fields.*` | suporte autorizado | — | evento autorizado | E | P | `CompanyProfile`, `DelegatedFields` | migrações 025/027 | perfil completo e delegação granular |
| Auditoria e histórico de segurança | `audit.read` | G | D | — | — | — | Auditoria original ampliada | `audit_event`, `identity.security_history` | novo cenário de convite e `account_audit` |
| Retenção e ambiente | `retention.*`, `environment.read` | G | D | quando concedido | — | — | `AdminData`, `EnvironmentSettings` | funções históricas preservadas | integração, retenção e paridade |

## Invariantes

- O frontend oculta itens sem capacidade, mas não é barreira de segurança.
- Toda mutação sensível revalida sessão, contexto, recurso, escopo, estado e autorização no servidor/SQL.
- O delegante não concede acima das próprias capacidades ou validade.
- Avaliações concluídas e resultados anteriores permanecem imutáveis; reavaliação cria outra versão.
- Aprovação e publicação são operações distintas.
- Códigos, senhas, frases, tokens, digestos e verificadores não aparecem em listagens, logs ou auditoria.
- O Ranking não inventa nota para empresa sem DISEC; a lista administrativa mostra “DISEC pendente”.

