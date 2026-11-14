# Catálogo canônico e contratos verificáveis

Revisão de implementação local: substitui as abreviações divergentes de D01/D02. Fonte executável: `shared/permissions.json`. Nomes são exatos; ações desconhecidas são negadas. Nenhum ADMIN legado concede direitos.

## Perfis

SUPERADMIN: todas as ações INTERNAL e contextos empresariais explicitamente selecionados; root lsnADMIN protegido. ADMIN_DELEGADO: nenhum padrão, somente subconjunto concedido. ANALISTA: ações de avaliação listadas em roleActions, somente atribuição ativa para escrita; revisão exige concessão e designação independentes. GESTOR_STARTUP: ações enterprise no próprio vínculo; delega apenas COLABORADOR. COLABORADOR: subconjunto enterprise sem delegação. Equipe não concede direito. Escopo GLOBAL nunca é inferido de vínculo STARTUP.

## Ações

| Ação exata | Escopo máximo ordinário | Contexto | Recente | Delegável |
| --- | --- | --- | --- | --- |
| `startup.read` | STARTUP | INTERNAL | não | sim |
| `startup.create` | STARTUP | INTERNAL | não | sim |
| `evaluation.create` | STARTUP | INTERNAL | não | sim |
| `evaluation.read` | STARTUP | INTERNAL | não | sim |
| `evaluation.triage` | STARTUP | INTERNAL | não | sim |
| `evaluation.edit` | STARTUP | INTERNAL | não | sim |
| `evaluation.flag` | STARTUP | INTERNAL | não | sim |
| `evaluation.comment` | STARTUP | INTERNAL | não | sim |
| `evaluation.disec.edit` | STARTUP | INTERNAL | não | sim |
| `evaluation.submit_review` | STARTUP | INTERNAL | não | sim |
| `evaluation.review` | STARTUP | INTERNAL | não | sim |
| `evaluation.reopen` | STARTUP | INTERNAL | não | sim |
| `ranking.read` | STARTUP | INTERNAL | não | sim |
| `reports.read` | STARTUP | INTERNAL | não | sim |
| `retention.read` | STARTUP | INTERNAL | não | sim |
| `retention.archive` | STARTUP | INTERNAL | não | sim |
| `retention.delete` | STARTUP | INTERNAL | não | sim |
| `retention.restore` | STARTUP | INTERNAL | não | sim |
| `workflow.read` | STARTUP | INTERNAL | não | sim |
| `workflow.manage` | STARTUP | INTERNAL | não | sim |
| `document.read` | STARTUP | INTERNAL | não | sim |
| `document.request` | STARTUP | INTERNAL | não | sim |
| `document.review` | STARTUP | INTERNAL | não | sim |
| `captacao.read` | STARTUP | INTERNAL | não | sim |
| `captacao.triage` | STARTUP | INTERNAL | não | sim |
| `startup.analysis.create` | GLOBAL | INTERNAL | não | sim |
| `registry.lookup` | GLOBAL | INTERNAL | não | sim |
| `criteria.read` | GLOBAL | INTERNAL | não | sim |
| `methodology.read` | GLOBAL | INTERNAL | não | sim |
| `methodology.simulate` | GLOBAL | INTERNAL | não | sim |
| `evaluation.approve` | STARTUP | INTERNAL | 5 min | sim |
| `retention.purge` | STARTUP | INTERNAL | 5 min | sim |
| `criteria.manage` | GLOBAL | INTERNAL | 5 min | sim |
| `methodology.manage` | GLOBAL | INTERNAL | 5 min | sim |
| `audit.export` | GLOBAL | INTERNAL | 5 min | sim |
| `audit.read` | GLOBAL | INTERNAL | não | sim |
| `environment.read` | GLOBAL | INTERNAL | não | sim |
| `account.read` | GLOBAL | INTERNAL | não | sim |
| `team.manage` | GLOBAL | INTERNAL | não | sim |
| `questionnaire.read` | GLOBAL | INTERNAL | não | sim |
| `questionnaire.manage` | GLOBAL | INTERNAL | não | sim |
| `questionnaire.library` | GLOBAL | INTERNAL | não | sim |
| `captacao.metrics` | GLOBAL | INTERNAL | não | sim |
| `account.status` | STARTUP | INTERNAL | 5 min | sim |
| `account.sessions.revoke` | STARTUP | INTERNAL | 5 min | sim |
| `invitation.create` | STARTUP | INTERNAL | 5 min | sim |
| `invitation.resend` | STARTUP | INTERNAL | 5 min | sim |
| `invitation.revoke` | STARTUP | INTERNAL | 5 min | sim |
| `role.grant` | STARTUP | INTERNAL | 5 min | sim |
| `role.revoke` | STARTUP | INTERNAL | 5 min | sim |
| `membership.manage` | STARTUP | INTERNAL | 5 min | sim |
| `superadmin.manage` | GLOBAL | INTERNAL | 5 min | não |
| `principal.manage` | GLOBAL | INTERNAL | 5 min | não |
| `questionnaire.publish` | GLOBAL | INTERNAL | 5 min | sim |
| `enterprise.profile.read` | STARTUP | ENTERPRISE | não | sim |
| `enterprise.profile.write` | STARTUP | ENTERPRISE | não | sim |
| `enterprise.submission.read` | STARTUP | ENTERPRISE | não | sim |
| `enterprise.submission.write` | STARTUP | ENTERPRISE | não | sim |
| `enterprise.document.read` | STARTUP | ENTERPRISE | não | sim |
| `enterprise.document.write` | STARTUP | ENTERPRISE | não | sim |
| `enterprise.workflow.read` | STARTUP | ENTERPRISE | não | sim |
| `enterprise.workflow.write` | STARTUP | ENTERPRISE | não | sim |
| `enterprise.results.read` | STARTUP | ENTERPRISE | não | sim |
| `enterprise.collaborator.manage` | STARTUP | ENTERPRISE | não | sim |

Escopo STARTUP admite concessão GLOBAL para operador interno autorizado; enterprise exige vínculo STARTUP ativo mesmo quando o administrador muda contexto. GLOBAL na tabela exige concessão global, nunca wildcard por ausência de startup_id.

## Cadastro integrado

`POST /api/startups` exige simultaneamente `startup.analysis.create` GLOBAL, `startup.create` GLOBAL e `evaluation.create` GLOBAL. A capacidade composta é obrigatória e suas duas componentes também: startup.create isolada jamais cria análise. Validar antes do INSERT e antes de replay; RLS INSERT das três tabelas exige a composição. Startup, analysis, legal_identity e evento são uma única transação. Ausência de qualquer capacidade: 403 FORBIDDEN, zero registros parciais.

## Avaliação

evaluation.edit cobre exclusivamente notas legadas; evaluation.disec.edit cobre criar/salvar/concluir DISEC. Não são aliases. evaluation.create é a criação inicial de análise; não libera DISEC nem altera análise congelada. review exige reviewer diferente de assigned_to e designação vigente. SUPERADMIN mantém os bloqueios de domínio existentes, inclusive publicação legada bloqueada.

## Matriz positiva/negativa

| Ator/estado | Contexto/escopo | Operação | Resultado | Efeito | Evento |
| --- | --- | --- | --- | --- | --- |
| SA ativo/recente | INTERNAL GLOBAL | cada ação catalogada | 2xx quando domínio válido | efeito da rota | evento nominal |
| delegado com 3 capacidades integradas | INTERNAL GLOBAL | cadastro válido | 201 | 1 startup+1 analysis+1 identity | STARTUP_CREATED |
| delegado só startup.create | INTERNAL GLOBAL | mesmo cadastro | 403 | zero INSERT | REQUEST_DENIED |
| analista atribuído + disec.edit | INTERNAL STARTUP A | salvar rascunho DISEC | 200 | revisão+1 | evento DISEC da rota |
| analista sem disec.edit | INTERNAL STARTUP A | mesma ação | 403 | zero UPDATE | REQUEST_DENIED |
| gestor vínculo A ativo | ENTERPRISE A | DTO próprio | 200 | nenhum | leitura sem evento obrigatório |
| mesmo gestor | ENTERPRISE B | mesmo GET | 404 | nenhum/campos ausentes | REQUEST_DENIED |
| colaborador | ENTERPRISE A | conceder papel | 403 | nenhum | REQUEST_DENIED |
| qualquer estado suspenso/desativado | qualquer | rota autenticada | 401 | nenhuma mutação | sessão revogada |
| qualquer concessão expirada/ancestral revogado | mesmo objeto | mutação/replay | 403 ou 404 se vínculo perdido | nenhum, cache preservado | REQUEST_DENIED |

Todos os pares ação/perfil fora das listas e de concessão explícita são casos negativos 403. Contexto errado: 403; vínculo/objeto de outra empresa: 404, sem conteúdo. D01 tabela resumida e D02 nomes abreviados devem ser interpretados por este catálogo, sem aliases permissivos.
