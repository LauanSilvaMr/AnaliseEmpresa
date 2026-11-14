# Fase 1 — contrato definitivo de identidade e permissões

> Revisão local de implementação autorizada em 11/11/2026: declarações de “somente documentação”, “não iniciar automaticamente” e “APTA” abaixo registram a etapa anterior, não o estado atual. Os bloqueios A/B/C da auditoria prevalecem até validação. Catálogo normativo: [CONTRATOS](ADTIS-2.0-CONTRATOS.md); política referencial: [RETENCAO](ADTIS-2.0-REFERENCIAS-RETENCAO.md); evidências atuais: [PROGRESSO](ADTIS-2.0-PROGRESSO.md). Não há autorização para ambiente real.

Revisão Fase 0.6, 11/11/2026. Baseline técnica `a5c2074`. Status: contrato documental fechado para implementação futura autorizada. Nada neste documento cria tabelas, funções, endpoints ou permissões em execução. Referências: [baseline](FASE-0-BASELINE.md), [arquitetura](ADTIS-2.0-ARQUITETURA.md), [regressão](ADTIS-2.0-REGRESSAO.md), [roadmap](ADTIS-2.0-ROADMAP.md).

## 1. Escopo e precedência

A Fase 1 acrescentará identidade, cinco perfis, equipes, vínculos, convites, recuperação, capacidades e autorização contextual. Não implementará questionários, ranking novo, reabertura ou portal completo. Esta revisão substitui as alternativas ainda abertas na especificação anterior. IDs D01–D09 identificam decisões normativas; F06-01–F06-25 identificam seus testes de aceite.

A implementação continua dependendo de autorização do usuário. Operar bancos existentes, enviar e-mail real, criar recursos de teste, modificar credenciais ou implantar não está autorizado pela Fase 0.6. Nenhum seed/provisionamento ou mudança de senha/sessão de lsnADMIN será acionado por migração, build ou start.

## 2. D01 — identidade, perfis e projeção legada

**Problema →** três valores legados não representam os cinco perfis; ADMIN e ANALISTA concedem acessos amplos no SQL atual.

**Alternativas →** substituir os valores legados; manter duas identidades; ou conservar uma identidade com concessões explícitas e projeção legada sem poder autorizador.

**Decisão →** manter `adtis.app_user` como única identidade e `adtis.startup` como única empresa. Usar concessões em `identity.user_roles`, templates imutáveis/versionados em `identity.roles`/`role_permissions` e catálogo fechado em `identity.permissions`. Nunca deduzir Superadmin de `app_user.role`.

| Perfil | Representação e projeção para contas novas | Permissões efetivas e escopo | Restrições/delegação |
| --- | --- | --- | --- |
| Superadministrador | Concessão SUPERADMIN GLOBAL, sem expiração; projeção ADMIN. lsnADMIN conserva exatamente seu registro atual | Todas as ações implementadas no contexto INTERNAL; mesmas condições de estado, atribuição, revisão e retenção atuais | Só Superadmin concede SUPERADMIN; concessão não delegável; lsnADMIN protegido inclusive contra autorrebaixamento |
| Administrador subordinado | Concessão ADMIN_DELEGADO com subconjunto explícito de permissões; projeção USUARIO se não tiver ANALISTA | Somente ações e startups concedidas; GLOBAL somente por concessão explícita de Superadmin | Não altera Superadmin; não edita catálogo/templates; não amplia seu escopo; não delega um direito que não seja delegável |
| Analista | Concessão ANALISTA; projeção ANALISTA | Leitura interna das análises atribuídas e respectivas startups; triagem/notas/evidências/comentários/encaminhamento à revisão conforme estado. Revisão independente exige concessão evaluation.review e atribuição de revisor | Sem administração global, aprovação DISEC ou publicação por padrão; sem delegação por ser analista |
| Gestor da startup | Concessão GESTOR_STARTUP e membership ativo por startup; projeção USUARIO se não tiver ANALISTA | No contexto ENTERPRISE: próprio cadastro autorizado, documentos/questionários/pendências/resultados liberados quando esses módulos existirem | Só pode convidar/conceder COLABORADOR_STARTUP na mesma startup com subconjunto empresarial delegável; não cria outro gestor nem transfere controle |
| Colaborador da startup | Concessão COLABORADOR_STARTUP e membership ativo; projeção USUARIO se não tiver ANALISTA | Apenas subconjunto empresarial explicitamente recebido na própria startup | Sem delegação, avaliação interna, notas reservadas, auditoria global ou gestão de contas |

Novas contas recebem ID opaco `u_` + UUID textual, estável e independente do e-mail. `identity.principals` liga esse ID a login/e-mail normalizado único e verificado pelo convite. lsnADMIN continua com login literal exato `lsnADMIN`, sem exigir principal novo para suas sessões existentes. Aliases que colidam, inclusive por caixa, com esse identificador são proibidos. IDs/nomes/autoria das contas históricas não são reescritos.

Para contas novas, a projeção é ADMIN se SUPERADMIN, senão ANALISTA se houver concessão ANALISTA ativa, senão USUARIO. A projeção é atualizada na mesma transação de concessão/revogação. Não é credencial nem autorização. Nenhum ADMIN histórico diferente de lsnADMIN ganha SUPERADMIN por migração; sem principal/concessão explícita permanece fora do login v2. Não ativar contas históricas desativadas nem mudar seus papéis em massa.

Escopos fechados: GLOBAL ou STARTUP(startup_id existente). SUPERADMIN só GLOBAL; gestor/colaborador só STARTUP. ANALISTA GLOBAL significa suas atribuições, nunca todas as análises. ADMIN_DELEGADO GLOBAL permite apenas as ações globais expressamente concedidas. Equipes organizam pessoas/atribuições; membership de equipe sozinho não concede acesso.

Múltiplos papéis: união de concessões válidas apenas para a mesma ação, recurso, escopo e contexto ativo. Intersectar com conta ativa, vínculo empresarial quando aplicável, atribuição, estado e proteções obrigatórias. INTERNAL não mistura direitos empresariais; ENTERPRISE não recebe direitos internos de outro papel. O backend valida seleção de contexto e deriva empresa do recurso, nunca de um actor_id/role fornecido pelo navegador. Sem contexto válido, novas contas não acessam negócio; lsnADMIN mantém INTERNAL como padrão.

Delegação: cada concessão derivada tem `parent_assignment_id`, conjunto de permissões, escopo e validade contidos no pai. Templates ficam fixados por versão; editar template não amplia concessões existentes. Avaliar toda a cadeia, inclusive active/validade do concedente de cada elo, em cada autorização, sem ciclos, com profundidade máxima oito; revogar/expirar um ancestral torna descendentes ineficazes na próxima requisição. Concessão direta de Superadmin é raiz. SUPERADMIN, principal.manage e edição de catálogo são não delegáveis. Para convidar é preciso invitation.create e direito de conceder cada ação; convite não é uma elevação autônoma.

Um administrador limitado à startup A só revoga vínculos/concessões de A; não altera `app_user.active`, e-mail, senha ou sessões globais de uma pessoa que pode atuar em B. Gestão global de estado/sessões de terceiros exige permissão GLOBAL específica e não pode atingir Superadmins. Um gestor da empresa nunca recebe gestão global de usuários.

### Catálogo fechado e ligação com operações

Na Fase 1, permissões implementadas são somente as ações da tabela abaixo mais `superadmin.manage`, `principal.manage`, `team.manage` e `membership.manage`. Adicionar ação exige nova versão do catálogo e testes, nunca texto livre enviado pelo cliente. Direitos de módulos ainda ausentes não viram capacidades operacionais. enterprise.profile.write é reservado para cadastro empresarial autorizado: não criar editor de portal antecipadamente para materializar essa capacidade. Leituras de catálogos/métodos por analista limitado a STARTUP retornam apenas versões necessárias a seus recursos autorizados, sem exigir administração global.

| Rotas/recursos existentes ou de identidade | Ação e condição adicional |
| --- | --- |
| GET startups e detalhe empresarial liberado | startup.read (INTERNAL) ou enterprise.profile.read (ENTERPRISE), por startup |
| POST startups e identidade inicial | startup.analysis.create + startup.create + evaluation.create, todas GLOBAL INTERNAL; identidade legal e análise na mesma transação |
| GET analyses/{id}, lista e histórico DISEC | evaluation.read, por análise e escopo; analista precisa assigned_to ou atribuição de REVIEWER |
| triage-refresh/save/evidence e identidade em triagem | evaluation.triage + atribuição/estado; consulta externa é registry.lookup no mesmo escopo |
| POST registry/cnpj | registry.lookup; documento ligado a análise autorizada ou startup.create GLOBAL para cadastro novo; sem revelar cadastros alheios |
| scores, flags, comments e DISEC save/complete | evaluation.edit / evaluation.flag / evaluation.comment / evaluation.disec.edit, respectivamente; guardas atuais de autoria/estado |
| transition | evaluation.triage, evaluation.submit_review ou evaluation.review conforme transição; publicação legada permanece bloqueada |
| criteria GET/POST | criteria.read/manage, manage só GLOBAL |
| disec methods GET/POST e simulate | methodology.read/manage/simulate, manage e simulate só GLOBAL |
| disec approach, ranking e metrics/reports | ranking.read, reports.read; linhas e agregações restritos às startups autorizadas |
| approve DISEC | evaluation.approve; avaliação concluída/mais recente/ativa; ADMIN_SINGLE preservado |
| archived/trash/vault e ações de retenção | retention.read/archive/delete/restore/purge separados, mesmo escopo do alvo |
| audit-events, exportação futura, environment | audit.read/audit.export/environment.read, os globais só com concessão GLOBAL; conteúdo da auditoria por startup só por ligação de alvo resolvida, sem eventos globais |
| identity users/status/sessions de terceiro | account.read/account.status/account.sessions.revoke, ações globais de estado/sessões exigem GLOBAL; alvo Superadmin negado a subordinados |
| identity convites | invitation.create/resend/revoke, mais direito de conceder cada permissão solicitada no mesmo escopo |
| identity papéis/concessões | role.grant/revoke, subconjunto/ancestral; superadmin.manage é adicional para papel SUPERADMIN |
| identity vínculos/equipes | membership.manage/team.manage; não concede poderes de conta global ou herança implícita |

SUPERADMIN recebe o catálogo implementado inteiro, sujeito às proteções. ADMIN_DELEGADO recebe somente subconjunto explícito INTERNAL da tabela, excluindo superadmin.manage/principal.manage/edição de templates e qualquer alteração de Superadmin. ANALISTA recebe evaluation.read/triage/edit/flag/comment/disec.edit/submit_review, registry.lookup e leitura de catálogo/método necessários às próprias atribuições; evaluation.review é concessão adicional de Superadmin/admin autorizado, nunca autorrevisão. Não recebe evaluation.approve, retenção, gestão de critérios, contas ou ambiente por padrão. Solicitar acesso a relatórios/ranking depende de concessão explícita.

GESTOR_STARTUP recebe enterprise.profile.read/write no próprio cadastro e membership.manage/invitation.create/resend/revoke somente para colaboradores do mesmo vínculo; demais ações enterprise de questionários/documentos/resultados só são ativadas quando seus módulos existirem. COLABORADOR_STARTUP recebe subconjunto enterprise fixado no convite/concessão; vazio por padrão. Permissões self-service de sessão/contexto e recuperação não concedem acesso de negócio. Contas sem role continuam autenticáveis, mas sem capacidades de negócio.

`analysis.assigned_to` permanece a fonte da atribuição de avaliador; não criar uma segunda autoridade para esse campo. `identity.review_assignments(analysis_id,user_id)` acrescenta somente atribuição de revisor para analistas; lsnADMIN conserva a revisão de análise alheia sem precisar dessa atribuição nova. Não implementar reatribuição de avaliações congeladas nesta fase.

**Justificativa →** conserva FKs e autoria, evita ADMIN implícito e impede somar privilégios de empresas diferentes.

**Impacto →** substituir decisões baseadas somente em role nas três camadas; tabela de revisão SQL em D02. Papéis de aplicação não são logins PostgreSQL.

**Testes de aceite →** F06-01, F06-02, F06-03, F06-04, F06-05 e F06-25.

## 3. D02 — autorização SQL, RLS e funções existentes

**Problema →** políticas permissivas legadas são combinadas por OR; apenas acrescentar uma política por membership não restringe ADMIN/ANALISTA/USUARIO atuais.

**Alternativas →** filtrar só na API; acrescentar políticas permissivas; ou substituir explicitamente predicados permissivos em migração nova, preservando garantias de domínio.

**Decisão →** a futura 014 substituirá as políticas de runtime inventariadas abaixo por predicados de capacidade/escopo. Não editar arquivos 001–013. `identity.can(action, startup_id)` e `identity.can_analysis(action, analysis_id)` serão funções booleanas SECURITY DEFINER, search_path fixo `pg_catalog,pg_temp`, nomes qualificados, proprietário NOLOGIN e sem SQL dinâmico. Retornam false para contexto ausente, revogado ou inconsistente.

Em ENFORCED_V2, os helpers derivam o ator da sessão válida e comparam com contexto `adtis.actor_id`; receberão somente digest da sessão em contexto transacional, nunca token bruto. Validam modo e empresa selecionados pelo backend. Leitura de identidade/permissões e metadados mínimos de análise por helpers internos do proprietário evita recursão de RLS; helpers internos não têm EXECUTE concedido aos runtimes e não retornam linhas privadas. Políticas owner-read limitadas aos objetos necessários permitem FORCE RLS sem recursão; não dar membership/SET ROLE do proprietário a app_api/app_auth.

| Mecanismo real a adaptar na futura 014 | Contrato definitivo |
| --- | --- |
| `app_user` (001/003), hoje sem RLS | Habilitar ENABLE/FORCE na 014; leitura somente self, account.read GLOBAL ou pessoas vinculadas a recursos internos autorizados. Owner-read limitado para funções auth/ACL evita recursão; preservar joins de autoria de lsnADMIN. Sem escrita genérica de runtime |
| `actor_role()` (003), `actor_id()` e contexto em repository | role permanece projeção legada para auditoria/compatibilidade; identidade ativa e sessão/contexto verificados; nenhuma permissão deduzida de ADMIN |
| `startup_read/create/archive` (001/003) | Leitura por startup.read ou DTO empresarial autorizado; removida abertura USUARIO por payload PUBLICADA. Cadastro integrado exige startup.analysis.create + startup.create + evaluation.create; retenção por ações separadas e escopo |
| `analysis_read/create/update` (001/010) | evaluation.read / evaluation.edit / evaluation.review por startup e atribuição; INSERT inicial exige a composição GLOBAL do cadastro integrado; novo papel não acessa todas as análises |
| `score_read/write`, `flag_read/write`, `comment_read/write` (001/002/010) | Autorização da análise pai, estado e autoria; sem leitura ampla por ADMIN/ANALISTA |
| `legal_identity_read/insert/profile_update` (005/008/010) | Escopo/ação e estado de triagem; DTO empresarial sem vazamento de documento ou perfil privado |
| `criteria_read/create` (006), `disec_method_read/write` (009) | criteria.read/manage e methodology.read/manage; alteração global só por permissão GLOBAL |
| `disec_evaluation_read/insert/update` (009/010) | evaluation.read/edit, atribuição e estado; avaliação concluída continua congelada |
| `disec_approval_read/insert` + `protect_disec_approval()` (012) | evaluation.read e evaluation.approve por startup; remover exigência de ADMIN como condição suficiente/necessária, preservando todas as outras guardas e ADMIN_SINGLE |
| `audit_read/insert`, `outbox_insert`, `idem_owner` (001/004) | audit.read com escopo, autor autenticado e ação autorizada; idempotência por ator mais revalidação D08; sem leitura de outbox por navegador |
| `can_edit()`, `protect_analysis()`, `protect_assessment_child()` | Acrescentar capacidade/escopo sem liberar atribuição, estados, revisão pelo autor ou publicação legada |
| `permanently_delete_startup()` (011) | retention.purge GLOBAL/STARTUP explícita e confirmação D06; substituir teste apenas de role; manter nome/revisão/estado/travas e expurgo limitado |
| `auth_credential/create_session/session/revoke_session` (013) | Ampliar contas conforme D03–D04, com mesmas assinaturas de retorno e compatibilidade de lsnADMIN |

Manter guardas de identidade obrigatória, CPF/CNPJ, catálogo de notas, arquivo/relógio, reserva documental, imutabilidade, FKs e exceções owner-only de expurgo. `prevent_audit_mutation`, `protect_disec_evaluation`, `protect_startup_retention` e funções de reserva continuam com limites atuais; não adicionar bypass de negócio para novo Superadmin. Políticas `purge_owner`, `retention_owner_*` e `disec_approval_purge_owner` não são concedidas a runtimes. Novas tabelas identity recebem RLS/FORCE, com DML administrativo só por funções de domínio; credenciais/sessões mantêm isolamento da 013. schema_migration continua metadado operacional de leitura, sem liberar dados empresariais. A adoção de RLS em app_user é mudança planejada, não característica da baseline atual.

app_api recebe apenas grants de tabelas/predicados e funções de negócio listados para cada módulo. Substituir GRANT EXECUTE ON ALL FUNCTIONS por allowlist que preserve todas as funções operacionais atuais necessárias e exclua funções auth/internas/owner-only. REVOKE de PUBLIC e privilégios padrão globais em todos os schemas novos; teste também funções criadas depois. Sem superusuário, BYPASSRLS, DDL ou SET ROLE para runtimes. app_user não recebe UPDATE genérico; alterações globais ocorrem por funções específicas. Consultas de contas retornam DTOs autorizados, não a tabela inteira.

**Justificativa →** remove as permissões excessivas na origem e mantém regras de domínio em profundidade. A identidade de serviço da API é fronteira confiável; RLS não pretende proteger contra comprometimento do processo que detém suas credenciais.

**Impacto →** SQL/API devem mudar juntos antes de ativar usuários v2; D09 mantém aplicação antiga funcionando durante a transição.

**Testes de aceite →** F06-04, F06-06, F06-07, F06-08 e F06-24.

## 4. D03 — autenticação unificada sem segunda fonte de credenciais

**Problema →** JS e quatro funções SQL da 013 aceitam apenas lsnADMIN; um segundo armazenamento deixaria indefinidas precedência, cookies e revogação.

**Alternativas →** migrar tudo para tabelas novas; manter dois armazenamentos; ou reutilizar o armazenamento 013 para todos, com metadados aditivos.

**Decisão →** reutilizar `adtis.admin_credential` e `adtis.admin_session` como fontes únicas de credenciais e sessões de todos os perfis, apesar dos nomes históricos. Não renomear/mover tabelas ou colunas nem copiar hashes. A futura 014 amplia as funções por CREATE OR REPLACE com as mesmas assinaturas/retornos, sem editar a migração publicada. lsnADMIN conserva o caminho por ID literal e todos os registros existentes.

| Contrato | Decisão |
| --- | --- |
| Identidade | app_user.id; novos logins em identity.principals; e-mail verificado único, máximo 100 caracteres para preservar o contrato de username atual |
| Senha | Mesmo scrypt atual (N=16384,r=8,p=1,salt=32 bytes,key=64), mínimo 12 caracteres/máximo 1024 bytes para novas senhas; comparação constante; sem rehash/rotação automática de senha existente |
| Login | `/api/auth/login` continua aceitando username/password; backend resolve conta, verifica hash e função SQL reconfirma hash/active/estado/gate sob lock compartilhado antes de criar sessão |
| Sessão | Mesmo token aleatório de 32 bytes e SHA-256 no banco; 15 minutos fixos, sem refresh implícito; login novo revoga apenas a sessão substituída daquele navegador conforme comportamento atual |
| Cookie | Mesmos nomes e atributos: hospedado __Host-adtis_session, local adtis_session; Path=/, HttpOnly, SameSite=Strict, Secure em HTTPS/hospedagem; nenhum cookie novo obrigatório |
| Metadados | identity.session_security, FK por token_hash, só acrescenta recent_auth_at/factor_level/active_context/context_startup_id; ausência em sessão 013 usa created_at como autenticação por senha e não invalida sessão |
| Validação | Sessão não revogada/não expirada, active=true e D04 consistente; conta lsnADMIN ou principal novo registrado; capacidades recalculadas do banco, não congeladas no token |
| `/api/session` | Mantém actor:{id,name,role} e mode atuais, especialmente role=ADMIN/mode=PRIVATE_TEST para lsnADMIN; acrescenta state, contexts, activeContext, capabilities, authorizationVersion, expiresAt e recentAuthUntil; sem hash/token |
| `/api/identity/me` | Mesma projeção autenticada de identidade/capacidades; não tem outra fonte de autorização |
| `/api/auth/logout` | Revoga somente token apresentado e limpa mesmo cookie; nunca chamada pela migração/atualização |
| Sem direitos | Conta ativa autenticada sem concessões recebe sessão e capabilities vazias; negócios retornam 403/404, não se transforma em ADMIN |
| Bloqueio temporário de login | Após cinco falhas em janela de 15 minutos por alias normalizado, negar novos logins por 15 minutos; mesmo tratamento para inexistente. Não muda active nem invalida sessões válidas. Limite geral atual de dez tentativas/minuto/processo permanece |

app_auth continua sem SELECT/INSERT/UPDATE/DELETE em tabelas de negócio, identidade, credenciais ou sessões. Terá USAGE somente para alcançar funções e EXECUTE em allowlist exata: quatro funções existentes `adtis.auth_credential(text)`, `auth_create_session(text,text,text)`, `auth_session(text)`, `auth_revoke_session(text)`; novas `adtis.auth_confirm_recent_session(text,text)`, `auth_login_gate(text)` e `auth_record_login_result(text,boolean)`. Nenhum EXECUTE em cleanup_admin_sessions, funções de permissões, cadastro ou provisionamento. A ampliação do conjunto de funções não amplia privilégios de tabela. auth_create_session adquire o lock compartilhado de autorização antes de reler active/hash/estado/modo e inserir; suspensão/recuperação não podem deixar uma sessão criada tardiamente reaparecer na reativação. auth_revoke_session e confirmação recente usam transação de mudança de sessão com lock exclusivo, sem upgrade de um lock compartilhado já adquirido. As três extensões são contratos futuros, não funções já existentes.

Funções de login/throttle só leem/atualizam os dados auth mínimos por definer, com respostas genéricas. auth_confirm_recent_session recebe digest e hash esperado, reconfirma credencial atual/sessão ativa e grava autenticação recente após backend verificar senha; não renova validade nem token. `identity.login_throttle` é controle de tentativas, não estado de conta; retenção de entradas no máximo 24 horas, limpeza somente por rotina operacional autorizada, fora de build/start. Não armazenar senhas/aliases brutos desnecessários em logs.

Para vincular identidade histórica sem principal, somente Superadmin com principal.manage GLOBAL e autenticação recente pode usar POST `/api/identity/users/{id}/principal`: exige confirmação do ID e e-mail, justificativa, unicidade e proíbe lsnADMIN; não altera ID, active, papel ou hash. Sem credencial anterior, convite de primeiro acesso pode criar a primeira credencial para esse ID, apenas se active já foi explicitamente habilitado por operação própria. Se já existir credencial, aceite exige login e nunca a substitui. Nomes semelhantes ou e-mails de perfis de startups não autorizam fusão automática. A identidade histórica sem vínculo explícito permanece fora do login v2.

Criação/recuperação de credencial ocorre por funções owner-only de consumo de convite/token, expostas ao app_api só em entrypoints restritos que validam token/propósito/autoridade e nunca retornam hashes. app_api não executa funções de leitura de credencial nem tem DML nas tabelas auth. app_auth não recebe operações de negócio para viabilizar convites.

**Justificativa →** há uma identidade e uma fonte de sessões; sessões antigas seguem válidas sem conversão. Nomes históricos não justificam duplicar segredos.

**Impacto →** atualizar auth.mjs e resolução de capacidades sem alterar protocolo administrativo. Testes sintéticos fixam relógio e validam coexistência antes de ativar v2.

**Testes de aceite →** F06-09, F06-10, F06-11, F06-12 e F06-24.

## 5. D04 — estado canônico e transações

**Problema →** account_state independente poderia contradizer app_user.active e permitir acesso por caminho legado.

**Alternativas →** dois estados autorizadores; mudar a referência para tabela nova; ou active canônico com detalhes consistentes e sem poder de reativação isolado.

**Decisão →** `adtis.app_user.active` é a referência de ativação. `identity.account_state` registra status/motivo/ator/revision; só três estados persistentes: ACTIVE (active=true), SUSPENDED (active=false) e DISABLED (active=false). Convite PENDING/ACCEPTED/REVOKED/EXPIRED é entidade separada; PENDING não cria usuário ativo. Bloqueio de tentativas de login é D03, independente de active.

Transições: ACTIVE→SUSPENDED/DISABLED, SUSPENDED→ACTIVE/DISABLED, DISABLED→ACTIVE mediante gestão global autorizada, confirmação recente e justificativa; não há DELETE físico de usuário. Convite novo aceito cria principal/app_user/credencial/concessões/estado em uma transação; convite para usuário com credencial existente exige login dessa mesma identidade, não altera senha e só acrescenta vínculos/concessões autorizados; primeira credencial de identidade histórica segue a exceção explícita e protegida D03. Aceite simultâneo consome token uma vez.

active=false sempre nega login e negócio, inclusive rotas legadas. Para registros históricos sem detalhe, derivar ACTIVE de active=true e DISABLED de false; a migração não escreve/reverte active. Para registros com detalhe contraditório, negar acesso, registrar erro sanitizado e exigir reparo explícito autorizado; nunca corrigir ativando automaticamente. Constraints/triggers diferíveis verificam coerência no commit de novas mudanças. As funções actor_role/auth_session e os helpers de autorização aplicam a mesma regra.

Suspender/desativar: função de domínio trava, verifica revisão/permissão/proteções, muda active+detalhe, revoga todas as sessões do alvo e tokens de recuperação, incrementa authorizationVersion, grava auditoria/outbox, tudo no mesmo commit. Reativar preserva credencial e autoria, mas não remove revoked_at nem revive tokens, vínculos ou papéis revogados; exige login novo e concessões ainda válidas. Não existe transição de lsnADMIN para inativo pela gestão v2.

Ordens concorrentes: toda mudança de estado/papel/membership/delegação/convite e revogação de sessões adquire trava exclusiva transacional comum `adtis:authorization`. Requisições de negócio, criação de sessão e replays usam a correspondente trava compartilhada, depois revalidam sessão/conta e capacidade dentro da transação. /api/session monta identidade e capacidades sob a mesma trava compartilhada. Login/reauth/logout seguem os locks auth de D03, sem tentar promover lock compartilhado a exclusivo dentro da mesma requisição. Estado/revisão são lidos após o lock. Assim, revogação espera a operação em andamento encerrar; após seu commit, requisições novas são negadas. Não prometer cancelamento retroativo de respostas já enviadas. As travas de startup/DISEC/idempotência atuais vêm depois da trava de autorização; nunca reverter essa ordem.

**Justificativa →** active mantém o bloqueio legado, e detalhe não se torna outra autoridade; reativação não ressuscita sessões comprometidas.

**Impacto →** função administrativa única para estado, sem UPDATE genérico; sem cache autorizador entre requisições na Fase 1.

**Testes de aceite →** F06-13, F06-14, F06-15 e F06-20.

## 6. D05 — convites e recuperação

**Problema →** links e recuperação podem atribuir direitos indevidos ou redefinir acesso crítico.

**Alternativas →** senha temporária por e-mail; token reutilizável; ou token aleatório de propósito único e consumo transacional.

**Decisão →** token de 32 bytes, só hash no banco, convite válido por 48 horas e recuperação por 15 minutos. Reenvio de convite revoga token anterior; consumo valida destinatário, escopo, cadeia de delegação ainda válida, prazo e uso único. A concessão solicitada fica fixada por versão/template e não aumenta após emissão. Recuperação de conta normal requer e-mail verificado, não cria papel/conta, revoga todas as suas sessões e tokens de recuperação ao confirmar nova senha; exige login novo.

Recuperação genérica, troca de e-mail/login e redefinição por terceiros são desabilitadas para lsnADMIN na Fase 1, inclusive se o terceiro for outro Superadmin. Não há reset administrativo de senha de terceiros nesta fase. O acesso administrativo atual permanece; recuperação excepcional de lsnADMIN é operação fora deste módulo, sem execução ou script autorizado aqui. Não gerar nova credencial quando o destino não tiver a conta crítica esperada.

Transporte definido: adaptador SMTP transacional, com outbox/deduplicação por operação e capturador SMTP descartável nos testes. Escolha do servidor/credenciais reais é configuração operacional, não alternativa arquitetural. Falha de entrega mantém estado pendente/retry e retorna 202; não declara convite entregue. Tokens transitam em link com fragmento, removido do histórico ao abrir, e corpo POST; não em query de API/log/localStorage. Para retry, guardar o token somente como ciphertext autenticado em identity.delivery_secrets, separado do hash e da outbox auditável, com chave do transporte fora do banco; eliminar ciphertext após entrega/expiração. SMTP worker autorizado recebe o ciphertext por função restrita, nunca via app_auth. Testes usam chave sintética; não gerar/configurar chave real nesta fase. Token em claro só existe em memória no emissor/transporte/destinatário, nunca em log, evento, resposta administrativa ou arquivo.

**Justificativa →** evita senha em texto puro, replay e mudanças de acesso por um administrador limitado à empresa.

**Impacto →** implementar entrega/captura na Fase 1 sem antecipar notificações gerais da Fase 11; sem envio real nesta revisão.

**Testes de aceite →** F06-03, F06-16 e F06-17.

## 7. D06 — proteção do Superadmin e confirmação reforçada

**Problema →** role ADMIN não protege a identidade crítica nem impede remoção concorrente do último Superadmin; confirmação visual não comprova identidade recente.

**Alternativas →** só ocultar ações; só contar na API; ou proteger por invariantes transacionais e autenticação recente.

**Decisão →** lsnADMIN mantém ID/nome/role ADMIN/active/hash e sessões existentes na migração. A 014 adiciona somente sua concessão SUPERADMIN GLOBAL protegida, sem expiração; pré-condições incompatíveis abortam sem alteração. Não há suspensão, exclusão, rebaixamento ou revogação dessa concessão de lsnADMIN pelas APIs v2, nem por ele próprio. Nenhum subordinado altera qualquer Superadmin; só Superadmin gerencia outros Superadmins, sujeitos ao mínimo de um ativo. Alterações do conjunto protegido usam o lock exclusivo D04 e verificação após lock; nenhum caminho alternativo de estado/membership/validade pode retirar a última autoridade. Usuários históricos não são apagados.

Autenticação recente significa senha reconfirmada há no máximo cinco minutos e sessão ainda válida; login real recente usa created_at, inclusive em sessão da 013. POST `/api/auth/reauthenticate` verifica senha pelo app_auth e registra recent_auth_at sem trocar token/cookie, estender expiração ou revogar sessão. Se MFA estiver habilitada para a conta, também exigir fator válido para confirmação; ausência/falha do suporte a um fator já habilitado bloqueia a ação, nunca reduz a exigência. Na Fase 1 sem MFA habilitada, senha recente é o mecanismo obrigatório; não afirmar MFA implantada.

Ações que obrigatoriamente exigem confirmação recente: vincular principal a identidade histórica; criar/reenviar/cancelar convite administrativo; conceder/revogar papéis ou permissões; promover/rebaixar outro Superadmin; suspender/desativar/reativar conta; alterar vínculos empresariais ou de equipe que afetem acesso (inclusive convite de colaborador); revogar sessões de terceiros ou todas as próprias; alterar e-mail/login/MFA das contas em que essa ação seja permitida; criar versão global de critérios/metodologia; aprovar DISEC; excluir definitivamente startup; exportar auditoria ou dados pessoais em lote; futura publicação oficial. Nos dois últimos casos, ausência atual de endpoint não cria funcionalidade nesta fase. Alterar modo de autorização D09 exige operador autorizado fora da API pública, verificação de identidade operacional e auditoria.

Logout de uma sessão, consulta, notas/triagem/comentário e arquivamento/restauração com confirmações atuais não ganham exigência extra. Aceite inicial/recuperação por token têm sua prova própria D05; não exigir sessão prévia para criar a primeira conta. Exigir novamente a confirmação visual/nome/justificativa atual onde já existe. Autenticação recente é requisito adicional de segurança expressamente aprovado nesta Fase 0.6, sem retirar direito de lsnADMIN às operações. Confirmação é vinculada a sessão; revalidar capacidade e idade no commit, inclusive replays críticos. Estado 403 REAUTH_REQUIRED não é 401 nem logout. Senha incorreta na reconfirmação retorna 403 REAUTH_FAILED, preserva sessão e aplica throttle; somente sessão inválida retorna 401.

**Justificativa →** preserva acesso administrativo e impede elevação/desativação por subordinados, corrida e autenticação antiga em ações críticas.

**Impacto →** as guardas são no backend e nas funções de domínio; não dar UPDATE/DELETE direto de contas/concessões a app_api.

**Testes de aceite →** F06-01, F06-18, F06-19 e F06-20.

## 8. D07 — capacidades e frontend

**Problema →** main.jsx usa connect(ADMIN), profile local e Promise.all de recursos administrativos; uma negação pode impedir todo o workspace.

**Alternativas →** continuar por role; inferir direitos pelos erros; ou carregar capacidades/contexto explícitos e módulos independentes.

**Decisão →** GET `/api/session` é a fonte inicial; preservar actor/mode e acrescentar `capabilities` como lista de {action,scope:{type,id},context}, `contexts`, `activeContext`, `state`, `authorizationVersion`, `expiresAt`, `recentAuthUntil`. Não retornar wildcard ADMIN como capacidade. Contexto novo inicia NONE até seleção validada; lsnADMIN mantém INTERNAL padrão. A função de seleção armazena somente contexto/empresa em session_security, sem trocar token nem alterar recent_auth_at. lsnADMIN recebe todas as ações implementadas compatíveis com sua operação; cada operação mantém guardas de domínio. POST `/api/identity/context` seleciona contexto INTERNAL/ENTERPRISE e startup autorizados; é validado no backend, não concede papéis e não renova sessão. Requisições/keys são vinculadas ao contexto D08.

A interface usa capacidades para navegação/botões e módulos separados com Promise.allSettled ou carregamentos independentes; não requisita auditoria/retensão sem capacidade. 403 afeta somente o módulo e atualiza capacidades sem logout; 403 REAUTH_REQUIRED abre confirmação; 401 exige login real e preserva preenchimento somente em memória. Nunca renovar sessão real por /demo/session. 404 de objeto fora do escopo não mostra dados do objeto. Falha de rede/5xx não se transforma em logout ou troca para demo. Ao mudar identidade/contexto, limpar caches privados e não compartilhar favoritos/preferências identificáveis entre contas; lsnADMIN conserva suas preferências legadas, demais contas usam namespace local próprio, sem copiar dados privados.

DTO empresarial é allowlist de campos liberados; não serializar `startup.payload`, onboarding privado, notas internas, comentários internos, documentos ou audit_event integralmente. Módulos futuros sem implementação ficam indisponíveis com estado explícito, sem dados de exemplo como resposta operacional.

**Justificativa →** separa apresentação de autorização e evita tornar todo usuário administrador ou bloquear o painel inteiro por falta de uma permissão.

**Impacto →** mudar carregamento/navegação em src/main.jsx e src/api.js; preservar todas as telas e operações de lsnADMIN no contexto INTERNAL.

**Testes de aceite →** F06-21, F06-22 e F06-25.

## 9. D08 — idempotência depois de revogação

**Problema →** repository.mjs pode devolver response armazenada antes de executar fn(c); as verificações atuais de alguns IDs não cobrem novos escopos, concessões ou campos.

**Alternativas →** confiar no cache; apagar todos os caches após revogação; ou autorizar novamente antes de ler/devolver resposta, com metadados de recurso/contexto.

**Decisão →** manter chave ator+rota+key e request_hash legados. Acrescentar metadados internos de autorização: ação, recursos IDs/escopos, contexto e versão de projeção. Nunca obter autoridade do conteúdo response. Para cada tentativa: resolver sessão → adquirir lock compartilhado D04 → validar contexto, capacidade de executar ação e consultar todos os recursos/campos da resposta → só então comparar hash e devolver replay. Revalidar autenticação recente para ações críticas. Não exigir o estado de pré-mutação de novo: uma operação já concluída pode ser repetida sem tentar a transição outra vez, desde que ação e resposta continuem autorizadas.

Após revogação de permissão: 403 sem dados; vínculo/objeto fora do escopo: 404 uniforme; sessão revogada/suspensa: 401. Não devolver response, counts, erro de hash ou Idempotency-Replayed em negação. Não reexecutar operação, não alterar registro de sucesso original e não trocar a chave automaticamente. Registrar negação sanitizada separadamente, sem rollback apagar esse evento. Repetição autorizada idêntica devolve mesmo resultado uma vez; corpo/contexto diferente gera 409 somente depois da autorização.

Respostas legadas sem metadados: resolver alvos por registro fixo de contrato por rota (incluindo startup criada e respectiva analysisId), consultar escopos atuais e derivar metadados em memória. Permitir replay só se todos os alvos forem determinados e autorizados; caso indeterminado, 409 REPLAY_REVALIDATION_REQUIRED sem payload e sem reexecutar. A resposta original fica preservada. Para lsnADMIN, cobrir todas as rotas existentes no registro e não bloquear seus replays determináveis. Mudança de autorização exige projeção vigente; se os campos autorizados não cobrem o response inteiro, negar replay em vez de servir um cache mais amplo.

**Justificativa →** idempotência impede duplicidade, mas não congela autorização. O lock define ordem entre operação e revogação sem vazar conteúdo depois do commit desta.

**Impacto →** adaptar mutation e contexto transacional, incluindo rotas de criação, aprovação e gestão de identidade, não só análises.

**Testes de aceite →** F06-15, F06-20 e F06-23.

## 10. D09 — ativação, compatibilidade e sequência de arquivos

**Problema →** aplicar RLS que exige novo contexto antes do novo servidor bloquearia lsnADMIN no código antigo; liberar novos usuários antes da autorização completa abriria acesso.

**Alternativas →** trocar tudo de uma vez; fallback por qualquer ADMIN; ou gate explícito em duas etapas, restrito à identidade crítica.

**Decisão →** a futura 014 cria `identity.authorization_mode` com dois valores e controle owner-only: LEGACY_ADMIN_ONLY (inicial) e ENFORCED_V2. No modo inicial, apenas lsnADMIN ativo/ADMIN possui caminho compatível com os atuais actor_id e quatro funções auth; retorna as mesmas permissões/guardas atuais, sem exigir metadados novos. Nenhum outro ADMIN herda esse fallback. Novos logins/concessões/aceites administrativos v2 ficam bloqueados; não alterar senhas, sessões nem active existentes.

Após testes completos, servidor novo reconhece schema/capacidades e envia contexto de sessão. Somente operador autorizado ativa ENFORCED_V2, sob lock exclusivo e auditoria; não há endpoint público, toggle automático no start ou ação de administrador subordinado. Nesse modo, todos os acessos exigem sessão e contexto D02, incluindo lsnADMIN. Suas sessões 013 válidas são reconhecidas sem troca de token e mantêm INTERNAL padrão. Build antigo não é autorizado a operar nesse modo sem contrato de contexto.

Rollback de código requer voltar explicitamente a LEGACY_ADMIN_ONLY antes de iniciar servidor antigo: conserva dados, credenciais/concessões e sessões, bloqueia temporariamente acesso v2 de não-lsnADMIN e mantém o administrador. Não aplicar down, restaurar dados por cima ou revogar tokens para simular compatibilidade. O gate não é prova de deploy homologado; migração e ativação reais continuam operações separadas e não autorizadas nesta etapa.

| Ordem | Arquivos futuros | Entrega/aceite |
| --- | --- | --- |
| 1 | shared/permissions.mjs, tests/permissions.test.mjs | D01 e catálogo fechado por ação/contexto; casos de união/delegação |
| 2 | db/014_identity_permissions.sql (confirmar última versão antes de aplicação) | D01–D06/D09, alterações aditivas e substituição de políticas; sem mudar 001–013 |
| 3 | scripts/migrate.mjs, db/self-hosted/10-aplicar-schema.sql e 20-verificar.sql, server/database-status.mjs | Paridade 013/014, gates, grants; não rotacionar senhas técnicas existentes por simples reaplicação |
| 4 | server/identity.mjs, server/authorization.mjs, server/auth.mjs, server/config.mjs | Serviços únicos, sessão/recuperação/SMTP/reauth e capacidades |
| 5 | server/app.mjs, server/disec.mjs, server/repository.mjs | Autorizar todas as rotas atuais e caches antes de liberar subordinados |
| 6 | src/api.js, src/main.jsx, src/AccountsManager.jsx | D07, login/reauth, capacidades e falhas por módulo |
| 7 | tests/identity-integration.test.mjs, tests/identity-browser.mjs e regressões existentes | F06-01–25, mais ID-01–12 históricos; cluster descartável guardado |
| 8 | docs/API.md, docs/openapi.json, guias do código/self-hosted | Contratos, operação/ativação/rollback e evidências |

Os entrypoints futuros incluem os já propostos `/api/identity/users`, `/invitations`, `/invitations/{id}/revoke`, `/invitations/accept`, `/users/{id}/status`, `/users/{id}/roles`, `/users/{id}/sessions/revoke`, `/users/{id}/principal`, `/startups/{id}/memberships`, `/teams` e `/teams/{id}/memberships`, todos com prefixo `/api/identity`. Acrescentar `/invitations/{id}/resend`, `/memberships/{id}/revoke`, `/password-recovery/request` e `/password-recovery/confirm`. Rotas administrativas são JSON+Origin+Idempotency-Key, revisão/justificativa quando altera existente; aceites/recuperação usam prova de token e consumo exatamente uma vez: repetição de token consumido retorna 409 TOKEN_USED uniforme, sem reexecutar nem expor dados. Não usar cache de response ou hash simples do corpo com senha/token nesses endpoints, login ou reauth. Não criar sessão automática no aceite/recuperação; login ocorre pelo endpoint normal. Aplicar proteção de abuso. Consultas limitam página a 100; listar usuários globalmente exige account.read GLOBAL; escopo STARTUP só retorna pessoas vinculadas àquela startup. Mudança de papéis/estado é POST, não PATCH genérico de app_user.

**Justificativa →** preserva a autenticação e operação atuais durante migração/rollout, sem um fallback que eleve contas novas.

**Impacto →** implementação e execução operacional são entregas distintas. Dependência SMTP é um adaptador; ambiente real/provedor não é necessário para começar desenvolvimento isolado, mas entrega/aceite em capturador é necessária para concluir a Fase 1.

**Testes de aceite →** F06-01, F06-08, F06-09 e F06-24, mais toda a matriz antes da ativação.

## 11. Critérios de conclusão e limites de prontidão

Os requisitos ID-01–12 da revisão anterior permanecem: preservação, gestão sem segredos, estados, escopos, delegação, convites, recuperação, sessões, proteção concorrente, equipes, domínio e interface autorizada. Sua concretização agora é D01–D09 e F06-01–25; nenhum requisito foi retirado.

Aceite da implementação futura: 25 casos F06 aprovados com dados sintéticos, cobertura de cada rota/ação por perfil/contexto, fluxo navegador→API→PostgreSQL descartável, teste SMTP capturado, comparação antes/depois de sessão/credencial de lsnADMIN sintético, zero alterações de dados históricos e zero vazamentos entre startups. Nenhuma falha histórica pode esconder regressão nova. O suite legado que cria banco em cluster compartilhado não é harness seguro; corrigir guardas de destino antes de executá-lo.

FASE 0 APTA documentalmente para solicitar autorização de implementação isolada da Fase 1: contratos críticos fechados. Isso não afirma que a Fase 1 esteja implementada, que seus testes tenham passado ou que haja autorização para banco/deploy. Continuam pendências operacionais Railway, schema efetivo, backup/restauração e credenciais técnicas; são gates de implantação, não decisões críticas de identidade em aberto. Não iniciar código funcional sem autorização.

## D10 — Encerramento dos bloqueios A/B/C

Catálogo canônico sem aliases em shared/permissions.json e CONTRATOS; INSERT integrado requer startup.analysis.create + startup.create + evaluation.create, todas GLOBAL INTERNAL. Ações DISEC usam evaluation.disec.edit, nunca evaluation.edit implícita. Política completa de FKs em REFERENCIAS-RETENCAO, com hold transacional e desvinculação sem cascata empresarial. Casos concretos em shared/acceptance-cases.json e regressão; implementação só poderá ser encerrada após resultados executados e rastreados, não por existência do plano.
