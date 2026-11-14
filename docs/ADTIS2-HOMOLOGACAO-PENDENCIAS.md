# ADTIS 2.0 — homologação das Fases 5–14

Data: 13/11/2026  
Worktree: `/home/lsnredhat/Documentos/AnaliseEmpresa-ADTIS-v2`  
Branch verificada: `feat/adtis-v2`  
Estado: **aprovado para homologação funcional local**

## Resultado executivo

As Fases 5–14 foram implementadas sobre os módulos existentes, sem reconstrução do projeto. O shell original passou a ser a navegação interna canônica; o portal empresarial continua isolado por contexto. A suíte integral encerrou com código de saída zero em PostgreSQL descartável, sem rede, portas ou mounts, com dados sintéticos e descarte confirmado.

Não houve commit, push, deploy, acesso ao Railway, banco real, credencial real ou alteração da conta real `lsnADMIN`.

## Resultado por fase

| Fase | Estado | Entrega principal | Arquivos/evidências |
| --- | --- | --- | --- |
| 1–4, revisão | APROVADO | Matriz, Superadmin, gestão real de contas e verificação por e-mail reutilizados e corrigidos onde necessário | `FASE-1-*`, `AccessManager`, migrações 029/030, jornada completa |
| 5 | APROVADO | Validade de convite, frase opcional, confirmação, substituição, revogação, reenvio seguro, cinco tentativas e ativação em etapas | migrações 031/032; `access-api`, `operations-api`; `INVITATION_EXPIRATION_PHRASE...` |
| 6 | APROVADO | Senha e confirmação, login/logout, recuperação não enumerável, suspensão, expiração, revogação de sessões e reautenticação | migração 029; testes F06 e `SECURITY_CONCURRENT...` |
| 7 | APROVADO | Startups mostra todas as empresas autorizadas, inclusive sem DISEC; Ranking conserva somente oficiais | `repository.startups`, `main.jsx`, testes de ranking/RLS |
| 8 | APROVADO | Pendências reais de captação, entrevista, triagem, DISEC, documentos, reavaliação, plano, tarefa, mentoria e convite, com responsável, urgência, prazo e rota | `WorkspaceTools.jsx`, `repository.mjs` |
| 9 | APROVADO | Revisão, atribuição por nome, aprovação, liberação, publicação e reavaliação integradas em Análises | `StaffOperations`, `Assessment`, jornada DISEC |
| 10 | APROVADO | Jornada de captação a empresa, convite de gestor, portal, colaboradores e delegação granular preservada | `AdmissionPanel`, `EnterprisePortal`, testes de captação/empresa |
| 11 | APROVADO | Uma sidebar original; ordem PLATAFORMA, GESTÃO e SUPER ADMIN; questionários, campanhas e operações compostos no conteúdo principal; mensagens e IDs técnicos corrigidos | `main.jsx`, `V2Workspace`, testes de navegador e imagens |
| 12 | APROVADO | Auditoria operacional e de segurança unificada, filtrável, com autor autenticado ou solicitante não autenticado e sem segredos | migração 033, `/api/audit-events`, tela Auditoria |
| 13 | APROVADO | Unidade, build, banco/RLS, HTTP, segurança, jornadas, cinco perfis, navegador e instaladores | manifesto integral abaixo |
| 14 | APROVADO | Matriz final, 16 critérios classificados, limitações e evidências registradas | este documento e matriz final |

## Migrações finais

| Migração | Finalidade |
| --- | --- |
| `029_account_lifecycle` | provisionamento, acesso temporário, conta, auditoria e encerramento |
| `030_email_verification` | código de e-mail de uso único, tentativas, reenvio e entrega |
| `031_activation_phrase` | frase de ativação vinculada ao convite/destinatário |
| `032_invitation_administration` | validade, substituição/revogação de frase, estado seguro e bloqueio na quinta falha |
| `033_security_history` | leitura autorizada e limitada dos eventos de segurança existentes |

Catálogo, grants, instalador Node, instalador psql, self-hosted e documentação abrangem `001`–`033`. A paridade final foi `1929` objetos/verificações.

## Homologação dos 16 critérios

| # | Critério | Estado | Evidência |
| ---: | --- | --- | --- |
| 1 | Superadmin gerencia usuários pela interface | APROVADO | `superadmin-provisionamento-conta.png`; navegador dos cinco perfis |
| 2 | Administradores e analistas podem ser criados/convidados | APROVADO | `ADMIN_INVITATION_DELEGATION_TEAMS_AND_SCOPE` |
| 3 | Código por e-mail funciona | APROVADO | `EMAIL_VERIFICATION_ONE_TIME_LIMITS_RESEND_AND_REVOCATION` |
| 4 | Palavra-chave funciona | APROVADO | fluxo, lockout e cenário administrativo de frase |
| 5 | Prazos são respeitados | APROVADO | convite 48h, acesso temporário e worker de prazos |
| 6 | Permissões são concedidas/revogadas corretamente | APROVADO | matriz F06, revogação concorrente e replay revalidado |
| 7 | Gestores e colaboradores ativam contas | APROVADO | jornadas de gestor/colaborador e navegador |
| 8 | Todas as empresas aparecem na visão administrativa autorizada | APROVADO | `/api/startups`, cards sem DISEC e isolamento RLS |
| 9 | Ranking mostra situação coerente | APROVADO | testes unitários, DISEC oficial e separação de pendências em Startups/Pendências |
| 10 | Central de revisão funciona | APROVADO | `DISEC_EVALUATION_APPROVAL_PUBLICATION_AND_VERSIONED_REEVALUATION` |
| 11 | Aprovação/publicação respeitam autorização | APROVADO | `REVIEW_PUBLISH_IMMUTABLE_HTTP` e jornada DISEC |
| 12 | Superadmin usa o workspace principal | APROVADO | `BROWSER_UNIFIED_SUPERADMIN_AND_BUILDER`; ausência da segunda sidebar |
| 13 | Campos críticos são compreensíveis | APROVADO | seletores por nome; rótulos de responsável, frase, prazos e permissões |
| 14 | Layout original permanece reconhecível | APROVADO | capturas desktop/mobile dos cinco perfis |
| 15 | Suíte passa sem regressões | APROVADO | `EXECUCAO.json`: nove grupos PASS |
| 16 | Nenhum banco/credencial real foi alterado | APROVADO | manifesto descartável: `network=none`, sem mounts/ports, `tmpfs=true`, `disposed=true` |

## Testes e evidências

Execução integral final:

`docs/testes-isolados/run-2026-11-13T04-36-08.516Z-f7c13277/`

- `EXECUCAO.json`: unidade, build, integração, HTTP, segurança, jornadas, jornada completa, aceites e instaladores em `PASS`.
- `jornada-completa.json`: 13 cenários, incluindo convite/frase, contas, captação, empresa, DISEC, desenvolvimento, segurança, navegador e carteira.
- `pendencias-aceite.json`: 24 contratos complementares, incluindo matriz dos cinco perfis, duas empresas, RLS, SMTP TLS sintético, ClamAV controlado e troca de identidade.
- `instaladores-paridade.json`: instaladores Node/psql equivalentes.
- Capturas: Superadmin, Administrador, Analista, Gestor e Colaborador em desktop/mobile, mais provisionamento e construtor.

Execução focada final após o novo cenário de convites:

`docs/testes-isolados/run-2026-11-13T04-26-06.886Z-97324a80/`

O build final após os últimos ajustes textuais também foi aprovado. O único aviso é o chunk principal acima de 500 kB; não representa falha funcional.

## Arquivos centrais alterados nesta continuidade

- Banco/instalação: `db/032_invitation_administration.sql`, `db/033_security_history.sql`, `db/runtime-grants.sql`, catálogo e instaladores.
- Backend: `server/access-api.mjs`, `server/operations-api.mjs`, `server/authorization.mjs`, `server/repository.mjs`, `server/app.mjs`.
- Interface: `src/AccessManager.jsx`, `src/V2Workspace.jsx`, `src/main.jsx`, `src/WorkspaceTools.jsx`, `src/StaffOperations.jsx`, `src/GovernancePanels.jsx`, `src/DevelopmentPlan.jsx`, `src/CompanyProfile.jsx`, `src/styles.css`.
- Testes: `tests/v2-complete-journey.mjs`, `tests/v2-http.mjs`.
- Referência funcional: `docs/ADTIS2-MATRIZ-FUNCIONAL-PERMISSOES-FINAL.md`.

## Limitações e pendências não impeditivas

| Item | Estado | Tratamento |
| --- | --- | --- |
| SMTP externo real | NÃO TESTADO por restrição | TLS, retry, lease, deduplicação e ausência de texto claro foram testados com caixa SMTP local sintética. Configuração real exige ambiente explicitamente autorizado. |
| Atualização oficial de assinaturas ClamAV | NÃO TESTADO externamente | Motor real foi exercitado com assinatura sintética controlada; falha fechada foi aprovada. |
| Provedor MFA externo | PENDENTE operacional | A fundação existente falha de forma fechada quando MFA é exigido; enrollment/provedor externo depende de decisão e recurso externo. |
| Deploy/Railway | BLOQUEADO pelas restrições da missão | Nenhuma ação foi realizada. Homologação aqui é local e funcional. |
| Tamanho do bundle | PENDENTE não impeditivo | Vite avisa sobre chunk acima de 500 kB. Uma futura divisão por rota pode reduzir carregamento sem alterar o layout. |

## Riscos residuais

- Configuração incorreta de SMTP, scanner, worker ou segredos no ambiente de homologação deve continuar falhando de forma fechada.
- A matriz e o catálogo precisam ser atualizados juntos ao adicionar capacidades, rotas ou campos.
- O shell interno foi consolidado; o componente `V2Workspace` permanece para o portal empresarial e compatibilidade. Retirá-lo exigiria outra rodada de regressão.
- As alterações locais anteriores e arquivos não rastreados foram preservados conforme ordem de serviço; nenhuma limpeza destrutiva foi executada.

