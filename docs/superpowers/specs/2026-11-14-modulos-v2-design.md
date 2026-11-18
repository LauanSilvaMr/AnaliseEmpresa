# ADTIS 2.0 — módulos aditivos e sessão de homologação

## Autorização e intenção

O usuário aprovou expressamente implementar MFA, e-mails, contas/permissões, questionários, portal e ranking interno, além de ampliar a sessão demonstrativa. A referência funcional é `docs/PLANO-MESTRE-ADTIS-2.0.md`. A execução prossegue no diretório e branch atuais, preservando todas as alterações locais e funcionalidades legadas. Nenhum commit, push, merge, rebase, deploy, banco, credencial ou conta real pode ser alterado.

## Abordagem e decisões de implementação

Extensão no mesmo Node/PostgreSQL/React, sem trocar autenticação, avaliação ou telas existentes. Novas migrações 014 (identidade) e 015 (questionários/portal) e API `/api/v2`. Ativação explícita `ADTIS_V2_ENABLED=true` para compatibilidade com bancos ainda na versão 013. Não adotar serviço externo de identidade nem segundo banco empresarial.

Decisões do implementador: sessão demonstrativa local de 8 horas; MFA TOTP com códigos de recuperação de uso único; SMTP testado em receptor local e caixa de mensagens local para homologação; novos componentes reutilizam CSS e componentes existentes. O ambiente hospedado preserva sessão curta. O executor de demonstração cria cluster sintético, aplica migrações e inicia aplicação sem usar `.env.local` como destino.

## Contratos entre módulos

### Identidade (014)

- `adtis.v2_account(user_id text REFERENCES app_user, access_role text, permissions jsonb, active boolean, ...)` e `adtis.v2_membership(user_id text,startup_id uuid,can_write boolean)`.
- Papéis: SUPERADMIN, ADMIN delegado, ANALYST, MANAGER, COLLABORATOR. Papéis legados ADMIN somente para Superadmin; os demais mapeiam para ANALISTA ou USUARIO e não ganham poderes globais por esse mapeamento.
- Ator: `{id,name,role,accessRole,permissions:string[],organizationIds:string[]}`. Conta `lsnADMIN` e suas credenciais/autoria são preservadas. Administrador demonstrativo `marina` pode ser ponte Superadmin apenas por sessão demonstrativa já validada.
- Funções SQL compartilhadas `v2_is_super()`, `v2_has_permission(action text)` e `v2_can_access_startup(sid uuid,write boolean DEFAULT false)` verificam ator transacional e associação. Funções confidenciais de autenticação prefixadas `v2_auth_`, concedidas exclusivamente a `app_auth`; o migrador deve revogar o grant amplo a `app_api` ao final.
- Permissões: `accounts.manage`, `questionnaires.manage`, `submissions.review`, `ranking.read`, `portal.read`, `portal.write`, `questionnaires.submit`. Superadmin possui `*`; administradores delegados não concedem direitos superiores aos próprios e respeitam escopo empresarial.
- Exportar `createIdentityService({authQuery})`, retornando `.identity(req)` e `.dispatch({path,method,body,req,actor,requestId}) -> {status,data,headers?}|null`. A API principal resolve sessão própria V2 e pode fornecer o ator legado validado como ponte apenas para ADMIN; o serviço não deve aceitar ator do corpo/requisição.
- Rotas: `/api/v2/auth/login`, `/auth/session`, `/auth/logout`, `/auth/mfa/enroll`, `/auth/mfa/confirm`, `/auth/mfa/disable`, `/auth/recover`, `/auth/reset`, `/auth/accept-invitation`; `/accounts` GET/POST, `/accounts/:id` PATCH, `/invitations` POST, `/mail` GET/POST para inspeção/entrega local autorizada. Login retorna `{actor}` ou `{mfaRequired:true,challengeToken}`; segunda etapa pelo mesmo login com `{challengeToken,code}`. Enrolamento retorna secret/otpauthUri e confirmação retorna recoveryCodes uma única vez.
- Dados de MFA cifrados com `IDENTITY_MFA_KEY`; tokens em hash, prazo e uso único; revogação de sessões; auditoria sem segredos. E-mail não é enviado para destinatários reais durante testes.

### Questionários e portal (015)

- Exportar `dispatchQuestionnaires({path,method,body,actor,requestId,req}) -> {status,data,headers?}|null`, usando `transaction` existente. Pode importar permissões puras do módulo de identidade quando disponíveis; não depender de mudanças na API central.
- Questionários: `/api/v2/questionnaires` GET/POST; `/:id` GET/PUT; `/:id/publish` POST. Publicação retorna token/link. Versões publicadas imutáveis; edição cria nova revisão de rascunho sem modificar versões anteriores.
- Schema JSON `{sections:[{id,title,questions:[{id,label,type,required,options?,min?,max?,condition?}]}]}`. Tipos texto, longText, number, percentage, date, singleChoice, multipleChoice, scale, contact e upload; validação no servidor e sem executar expressões. Condição declarativa por questionId/equals.
- Público: `/api/v2/public/forms/:token` GET e `/draft` POST, `/submit` POST; rascunho identificado por token separado, publicação com expiração e fechamento, submissão final idempotente e imutável.
- Portal: `/api/v2/portal/companies` GET; `/companies/:id` GET; `/companies/:id/profile` PATCH; `/companies/:id/submissions` GET/POST e `/:submissionId` PUT (rascunho), `/:submissionId/submit` POST; `/companies/:id/documents` GET/POST e `/:documentId/content` GET; `/companies/:id/requests` GET/POST/PATCH conforme perfil. Todas as rotas empresariais sob `/api/v2/portal`.
- Reutilizar startup como identidade canônica. Novos dados complementares e vínculos são aditivos. Upload privado em armazenamento local fora de dist, com metadados/hash no banco, tamanho/tipo validados e autorização de download. Não expor notas internas ou dados de outras empresas. Resultados do portal somente aprovados.
- RLS em tabelas novas; políticas adicionais nas tabelas canônicas apenas quando necessárias. Usuários V2 não recebem acesso às rotas legadas por sua sessão V2.

### Integração, telas e ranking

- A API central encaminha `/api/v2/*` antes do bloqueio administrativo legado, com origem, tamanho e rate limit existentes. Métodos públicos explícitos somente; desconhecidos negados.
- Tela `/v2` com contas, segurança/MFA, questionários, ranking interno e portal conforme permissões; adicionar acesso na navegação atual sem remover telas. Login empresarial usa sessão V2. O editor visual permite adicionar seções/perguntas, editar, ordenar, salvar e publicar; não exigir JSON do usuário.
- `/api/v2/ranking` retorna avaliações aprovadas e preliminares, revisões, incompletas e pendências, com nota/posição somente para resultados calculáveis. Notas históricas não são recalculadas. Separar versões metodológicas e origem legada.
- Scripts de homologação não podem acessar bancos de trabalho. Atualizar roteiro antigo para o fluxo atual mantendo cobertura funcional, sem reintroduzir seletor de perfis privilegiados na aplicação.

## Critérios de aceitação

Testes positivos/negativos de login, MFA/replay/recuperação, convite/reset/expiração, SMTP local, delegação/escopos/proteção de Superadmin, versões imutáveis/condicionais/idempotência, isolamento empresarial/anexos/resultados liberados e ranking completo. Executar regressões existentes e jornadas Chromium, incluindo fluxo completo V2. Validar PostgreSQL 18 em cluster descartável se disponível; registrar indisponibilidade sem substituir por acesso ao banco real.
