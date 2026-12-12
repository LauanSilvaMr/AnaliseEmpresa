# ADTIS ID — continuidade de acompanhamento e transição legada

Data: 2026-11-27. Base examinada: `a8e03adf5e34a0e23580f0ddf1f3ed79f6a204ed`, schema 075. Proposta para revisão do integrador; nenhuma implementação de produto, banco, build ou teste foi executada nesta investigação. Brainstorming usado para comparar abordagens; plano curto no fim orientado por writing-plans, sujeito à aprovação deste design.

## Intenção e fronteiras

Permitir que a pessoa volte a acompanhar e responder à própria solicitação depois das 48 horas, mediante nova prova da mesma caixa institucional e protocolo. Permitir que titular autenticado de login legado passe a uma caixa institucional sem trocar `adtis.app_user.id`/UUIDs, credencial, vínculos, privilégios ou histórico. A mudança exige prova da nova caixa e confirmação fresca da senha e, quando cadastrado ou exigido, MFA.

Escopo reservado de implementação: `db/076_identity_continuity.sql`, novos `server/identity-continuity*.mjs`, testes novos e eventual módulo frontend próprio. O integrador altera rotas, catálogo de capacidades, grants, painéis e infraestrutura compartilhada. Não criar branch, commit, push, PR ou deploy nesta missão. Não acessar `.env*`, Docker, banco local ou servidor localhost3000; não executar builds nem testes destrutivos. Migração 078 e módulos centrais de comunicação pertencem ao integrador.

Não criar conta, sessão, concessão de papel, nova fila, novo worker ou mecanismo paralelo de recuperação. Não provisionar caixa, presumir que uma caixa existe, migrar em lote ou alterar automaticamente `lsnADMIN`. Protocolo identifica solicitação; sozinho nunca autoriza leitura. Transição autenticada é somente do próprio titular: permissões administrativas não substituem senha/OTP/MFA dele.

## Estado atual observado

- `066` e `shared/institutional-identity.mjs` definem domínio `adtis.org.br`, ASCII, nome local de 3–64 caracteres com letras/números/pontos e prefixos reservados. O helper JavaScript aceita nome local isolado, mas a função SQL `identity.institutional_login` exige endereço completo.
- `067` cria continuação INVITE de 256 bits com validade de 48 horas. Pedido repetido/inelegível recebe decoy. Código de e-mail de oito dígitos, consentimento e consumo precedem a conta pendente.
- `074/075` aceitam acompanhamento somente enquanto a continuação original ainda vive. `own_registration_id` valida token, registro, principal, consentimento e OTP histórico consumido. Sua autoridade também permite responder ao complemento.
- `075.request_registration_complement` exige `own_registration_id` do digest original. Isso precisa mudar para complemento posterior às 48 horas, sem fazer o digest expirado voltar a funcionar.
- `identity.principal.user_id` é chave textual estável; `login` tem unicidade. Histórico e domínio referenciam `app_user.id`, portanto renomear somente `principal.login` preserva a identidade.
- `069` oferece `password_verified_at`, `mfa_verified_at`, `recent_auth_at`, fator da sessão e verificação MFA. `createAuth.reauthenticate` atualiza autenticação recente, mas não necessariamente `password_verified_at`; não tratar `recent_auth_at` sozinho como senha fresca.

## Abordagens consideradas e decisão proposta

1. Estender `access_token.expires_at` ou emitir novo INVITE: menor alteração aparente, mas reabre capacidade de aceite/recuperação e mistura prova histórica com autorização atual. Descartado.
2. Criar desafio e capacidade exclusivos de acompanhamento, mantendo os helpers de acompanhamento existentes como porta única: exige tabelas pequenas e wrappers SQL, preserva invariantes e evita nova sessão. Recomendado.
3. Consulta autenticada apenas por login normal: não atende titular pendente/suspenso que precisa responder ao complemento. Pode existir depois como conveniência, sem substituir a capacidade.

Para legado, renomear em lote ou aceitar apenas OTP da nova caixa permitiria transferir conta sem prova do titular. Recomenda-se transição própria autenticada, vinculada à sessão, login anterior e credencial atual, com commit atômico e revogação de sessões. Não será criado caminho administrativo de transferência nesta entrega.

## Política exata proposta

Decisões do implementador para revisão: OTP de oito dígitos e 10 minutos; até cinco tentativas por desafio; intervalo de 60 segundos; até três novos envios por sujeito em 15 minutos; capacidade de acompanhamento por 48 horas desde a confirmação bem-sucedida. O novo envio cria desafio separado e revoga o anterior do mesmo sujeito somente depois de admitido pelo limite. Pedido sob cooldown/limite retorna decoy e não revoga desafio legítimo. Nenhum prazo depende de relógio do navegador.

Autenticação recente para transição: senha confirmada nos últimos cinco minutos; se MFA cadastrado ou obrigatório, fator 2 e `mfa_verified_at` nos últimos cinco minutos. Revalidar no início e no commit. Quem tem MFA obrigatório sem dispositivo confirmado precisa concluir configuração existente primeiro. Credencial, estado ativo ou sessão alterados durante o desafio invalidam a transição.

Domínio é estrito no servidor e no SQL: endereço completo normalizado por `identity.institutional_login`, sem subdomínio, plus-tag, Unicode/homóglifo, domínio externo ou prefixo reservado. Usar o mesmo algoritmo existente; não mudar sua política. Não aceitar identificador institucional já pertencente a outro usuário. `lsnADMIN` original é recusado por `user_id`, mesmo se alguém manipular o nome exibido/login.

## Dados novos em 076

Todas as tabelas com RLS habilitada e forçada, política owner-only para `app_migrator`, nenhuma permissão de tabela ao runtime. Funções SECURITY DEFINER com `search_path=pg_catalog,pg_temp`, nomes qualificados e REVOKE de PUBLIC/app_api/app_auth/app_worker no final. O integrador concede só as fachadas explicitamente necessárias.

### Desafio `identity.continuity_challenge`

Campos: `id uuid`, `kind` (`TRACKING_RENEWAL`/`IDENTITY_CHANGE`), `digest text UNIQUE` (SHA256 da continuação aleatória), `subject_key text` (HMAC do sujeito), `registration_id uuid NULL`, `user_id text NULL`, `recipient text NULL`, `source_login text NULL`, `session_hash text NULL`, `credential_fingerprint text NULL`, `verifier text`, `delivery_dedupe text UNIQUE`, `created_at`, `expires_at`, `attempts integer DEFAULT 0`, `consumed_at`, `revoked_at`, `decoy boolean`.

CHECKs: digests/verifier/dedupe hex64; prazo máximo 10 minutos; tentativas 0–5; decoy não tem identidade/registro/destinatário/sessão; linhas reais possuem os campos exigidos por kind. Fingerprint é SHA256 do hash de senha obtido por canal auth, não cópia do hash nem senha. Sujeito é HMAC com domínio de finalidade e a identidade/protocolo normalizados, incluindo entradas inexistentes. Nunca armazenar senha, código ou token em claro. Verifier = HMAC-SHA256 com domínio `adtis-continuity-code-v1`, kind, challenge digest, recipient e protocolo (vazio para transição), separados por NUL.

Índices por `subject_key,created_at`, `user_id` e `registration_id`. Admissão usa advisory lock transacional por subject_key; transição usa também lock de autorização existente e linha principal. Bloqueios são a garantia de um vencedor; não usar índice parcial com `now()`. Contagem de limite considera reais e decoys. Implementar `identity.prune_identity_continuity(max_rows integer DEFAULT1000) RETURNS jsonb`, helper privado owner para078, máximo1000 itens por chamada, removendo somente desafios/grants expirados há sete dias sem referência ativa; preservar principal_transition/security_event e desafios necessários a grants vigentes. Gravar decoy somente quando admitido, evitando crescimento ilimitado durante flood. Admission global por IP permanece a cargo do app.

### Capacidade `identity.registration_tracking_grant`

Campos: `id uuid`, `registration_id uuid NOT NULL`, `user_id text NOT NULL`, `login text NOT NULL`, `digest text UNIQUE`, `challenge_id uuid UNIQUE`, `created_at`, `expires_at`, `revoked_at`. Prazo exatamente 48 horas, sem refresh automático. Ao confirmar novo desafio, revogar capacidades renovadas anteriores da mesma solicitação. Não guardar ciphertext/token em claro nem inserir em `identity.access_token`.

### Histórico `identity.principal_transition`

Campos: `id uuid`, `user_id text`, `old_login text`, `new_login text`, `challenge_id uuid UNIQUE`, `request_id uuid`, `changed_at`. Registro somente por função owner e somente ao commit. `principal.verified_at` passa à data da prova nova; `principal.created_at`, `app_user.id`, credencial, MFA, assignments, memberships e registros antigos permanecem. Auditoria registra ação e alvo estável sem código/token e sem PII em reason livre.

## Renovação do acompanhamento

1. Entrada pública: endereço institucional completo e protocolo `ADTIS-` seguido de 32 hexadecimais, aceitando maiúsculas no prefixo e normalizando para a representação existente. Produzir sempre continuação aleatória de 256 bits, OTP, verificador e envelope selado antes de decidir elegibilidade.
2. SQL identifica registro por protocolo e login exatos. Aceita somente SELF/CAPTURE com selfRegistration booleana verdadeira, sem decoy, usuário/principal/registro/acesso/prova historicamente vinculados, consentimento e prova OTP consumida no prazo original. Aceita estados `PENDING_REVIEW`, `COMPLEMENT_REQUIRED`, `APPROVED`, `REJECTED`.
3. A validade de 48 horas do INVITE original pode ter acabado. Seu consumo e a prova OTP devem ter ocorrido no prazo histórico. Acesso revogado ou prova revogada impedem renovação; registro incompleto, convite comum, RECOVERY e legado sem comprovação também.
4. Nova caixa não pode ser fornecida. Destinatário é derivado do login já verificado no registro, que deve continuar correspondendo ao principal. Inexistente, divergente ou limitado: desafio decoy e mesma resposta pública; nunca mensagem de conflito ou ID interno.
5. Desafio real e enqueue078 são atômicos. O browser recebe somente a continuação do desafio, nunca OTP. A caixa recebe código e link com fragmento privado para retomar a etapa de OTP. O link contém a mesma continuação do desafio, não um token INVITE nem capacidade pronta de leitura.
6. Verificação trava desafio, registro e grant; erro incrementa tentativas e retorna o mesmo erro inclusive para decoy. Não lançar exceção após incrementar se isso desfizer a transação: retornar resultado e só então mapear o HTTP.
7. Sucesso consome desafio uma única vez, revalida todas as relações, grava digest de capacidade NOVA e devolve token só nessa resposta. Falha de concorrência/replay não retorna a capacidade do vencedor. Perda da resposta requer nova renovação.
8. Capacidade aceita apenas status e complemento. Não é aceita por access-info, verify-email, resend, accept, recovery, login ou MFA, porque não existe em access_token.

Refatoração SQL limitada: extrair `registration_has_historical_proof(rid uuid) RETURNS boolean` privada sem condição de validade atual; manter revogações/vínculos completos. `own_registration_id(digest text)` mantém o caminho original inalterado e acrescenta caminho de grant vigente com essa prova histórica. `registration_tracking_expiry(rid uuid) RETURNS timestamptz` retorna maior validade vigente entre original e grants, sem reviver original; `registration_tracking_token_expiry(digest text)` dá o prazo da capacidade apresentada. `own_registration_status` e `registration_complement_view` passam a usar a segunda função no `expiresAt`. Pedido administrativo usa primeira função para garantir que há um caminho vigente para a resposta; projeção administrativa mostra prazo efetivo. Não usar `greatest(original.expires_at, grant.expires_at)` para validar o digest original.

## Transição segura de login legado

1. A função autenticada deriva o titular de `identity.actor()` e sessão selecionada. Recusa lsnADMIN, ator inativo, sem principal, login já institucional ou modo diferente de ENFORCED_V2. Não aceita `userId`, `oldLogin` ou e-mail de contato do formulário como autoridade.
2. Exigir senha corrente e confirmar via auth pool que pertence ao mesmo user_id; usar gate/result de reauth existentes. O serviço usa o contexto da sessão para obter login corrente, consulta `adtis.auth_credential` pelo auth pool, aplica gate/result de reauth existentes e chama `identity.mfa_password_confirm(sessionHash,expectedHash)` pelo canal auth. SQL do início recebe fingerprint e compara com credencial ainda atual. Exigir reauth/MFA recentes no SQL, sem confiar em flags do frontend.
3. Novo login institucional é independente de contatos comerciais. Desafio captura login antigo, destinatário novo, sessão e fingerprint. Se o destino pertence a outro usuário, a mesma resposta queued usa decoy sem envio. Não revelar nome, usuário ou ocupação do destino.
4. OTP novo chega apenas à nova caixa. Confirmação exige a mesma sessão original, senha/MFA ainda frescos, mesmo usuário, login anterior e fingerprint de credencial. Se passaram cinco minutos, confirmar senha/MFA novamente nessa sessão antes do commit; não recomeçar silenciosamente sem novo consentimento.
5. Commit sob advisory lock de autorização e `FOR UPDATE` do principal/desafio/credencial, com ordem documentada única. Revalidar estado, sessão, MFA e unicidade. `UPDATE principal SET login=..., verified_at=clock_timestamp()` mantém user_id. Constraint UNIQUE resolve disputa entre usuários; tratar unique_violation como falha genérica de transição e não deixar alterações parciais.
6. Registrar principal_transition e security_event, consumir desafio, revogar os demais desafios de transição do titular e todas as sessões, inclusive a atual. Revogar tokens INVITE/RECOVERY antigos e materiais de verificação/entrega vinculados ao user_id ou ao login anterior, sem apagar histórico nem alterar o login dos tokens já consumidos. Isso impede usar recuperação emitida para endereço antigo depois da mudança.
7. Revogar grants renovados de acompanhamento do titular. Registros históricos mantêm login anterior; não fabricar prova de nova caixa para esses registros. O fluxo de renovação deles deixa de ser elegível por divergência do principal; essa limitação é explícita, não apagamento de histórico. Nesta entrega o fluxo de transição é para login legado não institucional, portanto não deve atingir cadastros novos institucionais.
8. Resposta `{changed:true,signInRequired:true}`; integrador limpa cookie do slot selecionado. Nenhuma sessão nova automática. Outros slots/abas desse titular ficam inválidos no servidor. Contas de outros titulares no navegador continuam independentes.

## Interfaces JavaScript/HTTP propostas ao integrador

`server/identity-continuity-api.mjs` exporta `createIdentityContinuityService({query,authQuery,transaction,deliveryKey})`. `query` e `authQuery` seguem resultados pg; transaction é o helper existente com ator e `authorizationWrite:true` na transição. Somente conexões/transação/chave são injetadas; criptografia usa imports concretos dos módulos próprios e078, sem callbacks adicionais. Métodos não leem `.env` na construção; deliveryKey é callback do integrador. Sem import de app.mjs e sem criar pool paralelo.

- `startTrackingRenewal({email,protocol},requestId)` → `{queued:true,challengeToken,expiresInSeconds:600,resendAfterSeconds:60}`; rota proposta POST `/api/identity/registration/tracking/renew` (202).
- `confirmTrackingRenewal({challengeToken,email,protocol,code},requestId)` → `{verified:true,trackingToken,expiresInSeconds:172800}`; POST `/api/identity/registration/tracking/renew/confirm` (200). Código errado/decoy/expirado/limite: 422 `INVALID_CONTINUITY_CODE`, mesma mensagem. Campos email/protocol são necessários para recalcular HMAC sem consultar destinatário privado; precisam coincidir com o desafio. Link não os carrega.
- `startPrincipalTransition(actor,{newLogin,password},requestId)` → mesmo contrato queued de desafio; POST `/api/identity/principal/transition` (202).
- `confirmPrincipalTransition(actor,{challengeToken,newLogin,code},requestId)` → `{changed:true,signInRequired:true}`; POST `/api/identity/principal/transition/confirm` (200). Sessão/reauth expirada mantém 401/403 de segurança; posse de caixa/conflito é erro genérico 422.

Schema de corpo fechado; códigos como string oito dígitos; tokens hex64; máximo 100 caracteres por login; nenhum campo adicional aceito. Não aceitar senha em renovação pública. Endpoints públicos passam pelos limites globais, checagem de origem, body limits e cabeçalhos sem cache existentes. Endpoints de transição exigem ator real e seleção de slot existente. HTTP comum é responsabilidade do integrador, não do módulo.

`server/identity-continuity-secrets.mjs` concentra random challenge token, SHA256 e HMAC de código/sujeito/fingerprint com domínios separados. Usa `communication-secrets.mjs` central para envelope; não duplicar AES/GCM. Erros nunca incluem código, token, login, senha, ciphertext ou corpo de provedor.

Fachadas SQL propostas (tipos exatos a conservar no catálogo do integrador):

- `identity.start_tracking_renewal(email text, protocol text, challenge_digest text, subject_key text, verifier text, ciphertext text, dedupe text, request uuid) RETURNS void` — app_api; deriva destinatário/protocolo e chama enqueue privado.
- `identity.confirm_tracking_renewal(challenge_digest text, candidate_verifier text, tracking_digest text, request uuid) RETURNS boolean` — app_api; confirma e cria grant atomicamente.
- `identity.start_principal_transition(new_login text, challenge_digest text, subject_key text, credential_fingerprint text, verifier text, ciphertext text, dedupe text, request uuid) RETURNS void` — app_api com actor/session GUC; não recebe uid.
- `identity.confirm_principal_transition(challenge_digest text, new_login text, candidate_verifier text, request uuid) RETURNS boolean` — app_api com actor/session GUC.
- `identity.continuity_delivery_valid(kind text, reference uuid) RETURNS boolean` — STABLE, somente owner/infra central, sem efeitos; aceita os kinds de comunicação, valida desafio não consumido/revogado e TTL, vínculo atual do registro/prova/principal na renovação e sessão ativa/conta/login/fingerprint/MFA na transição. Claim078 usa esse contrato exato.

Os parâmetros digest/verifier/ciphertext seguem a confiança atual do app_api para gerar material; fronteira contra SQL injection permanece na aplicação e least privilege. SQL deriva todos os relacionamentos/destinatário e revalida mesmo com chamada direta. O aplicativo nunca recebe função de ler verificador ou desafiar usuário arbitrário autenticado.

## Contrato de comunicação 078 aceito

`identity.enqueue_communication(kind text,uid text,recipient text,reference uuid,metadata jsonb,secret_ciphertext text,dedupe text,expires timestamptz) RETURNS uuid`, helper privado owner, sem grant app_api. Chamado de dentro das fachadas 076 na mesma transação do desafio. Instalação completa até 078 é pré-condição para habilitar rotas; função PLpgSQL 076 só resolve helper no runtime.

| Campo | Renovação | Transição |
| --- | --- | --- |
| kind | TRACKING_RENEWAL_CODE | IDENTITY_CHANGE_CODE |
| uid | user_id derivado do registro | identity.actor() |
| recipient | login institucional verificado do registro | novo login institucional validado |
| reference | challenge UUID | challenge UUID |
| metadata | `{protocol,expiresAt}` | `{expiresAt}` |
| secret_ciphertext | envelope central `{code,urlPath}` | envelope central `{code,urlPath}` |
| dedupe | random hex64 exclusivo por envio | idem |
| expires | expires_at do desafio (10min) | idem |

Central: `sealCommunicationSecret(kind,dedupe,{code,urlPath},key)` e open contraparte, AES256GCM com AAD kind+dedupe, chave `ADTIS_DELIVERY_KEY`. `urlPath` somente caminho local allowlisted com fragmento, propostos `/pages/acesso.html?mode=renew#renovar/TOKEN` e `/pages/acesso.html?mode=transition#identidade/TOKEN`, sem código, senha, login, protocolo ou segredo em query. Link é usado para recuperar desafio, seguido de digitação de OTP. Templates estritos por kind; nenhuma mensagem livre, URL externa ou template de convite/recuperação.

Tabela078 acordada: `identity.communication(id,kind,user_id,recipient,reference_id,metadata,secret_ciphertext,dedupe,expires_at,created_at,state)`. `dedupe` é exclusivo por envio, hex64 aleatório, compõe AAD e nunca é reaproveitado por finalidade; `reference_id` contém challenge UUID. Envelope não contém metadata externa nem destinatário editável.

Fila/worker existentes estendidos pelo integrador: claim consulta `continuity_delivery_valid` antes de abrir envelope, descarta desafio revogado/consumido/expirado, não envia depois de `expires`, não envia decoy. Dedupe/lease/retentativa são centrais. Falha do enqueue reverte desafio; infraestrutura indisponível deve produzir mesmo 503 para todo pedido admitido, inclusive decoy, sem expor elegibilidade. O integrador pode fazer preflight comum antes da decisão privada; não transformar falha de entrega em HTTP dependente da existência da solicitação. Corrida com envio já em transporte pode entregar código obsoleto, mas confirmação sempre o rejeita.

## Interface de usuário e integrações pendentes do integrador

Acesso/status expirado mostra opção de renovar, pede endereço institucional e protocolo e informa que, se os dados corresponderem, chegará código. Depois pede código sem afirmar entrega/ocupação. Sucesso abre status/complemento com token novo, data de expiração e link privado para guardar. O original não é alterado. Mensagem única de erro não distingue email, protocolo, decoy, limite ou código.

Conta legada autenticada oferece trocar para identidade institucional com novo endereço, senha atual, confirmação MFA pelo diálogo existente quando aplicável, OTP e aviso de saída das sessões ao concluir. Guardar novos tokens/senha somente em memória; limpar fragmento antes de fetch e zerar DOM/memória no pagehide. Usar geração/AbortController para respostas tardias não reabrirem dados após sair ou trocar conta. Integrador deve fornecer tela que exige sessão para transição e não misturar desafio com fragmentos INVITE/RECOVERY.

## Riscos e evidências de aceite necessárias

1. Confundir prazo histórico e vigente revive INVITE expirado: testar digest original continua inválido, novo grant lê/responde, ambos falham em accept/recovery/access-info.
2. Troca de principal, recuperação ou revogação durante OTP: confirmação deve falhar; nenhuma FK, UUID, papel ou histórico pode mudar. lsnADMIN recusado por SQL direto e API.
3. Concorrência em OTP/renovação/login: apenas um consumo, apenas um dono do login, sem grant órfão, dupla sessão ou update parcial; testar chamadas simultâneas em banco descartável explicitamente autorizado.
4. Enumeração/abuso: mesmo status/shape/tamanhos reais e decoys, mesmos custos criptográficos antes de lookup, ausência de PII em mensagens, limites por IP+sujeito persistentes, cooldown não revoga OTP legítimo, nenhuma fila para decoy. Igualdade perfeita de tempo de rede/DB não é prometida; não depender de sleep fixo como defesa.
5. MFA: somente recent_auth_at não basta; testar senha antiga, MFA antigo, obrigatório sem enrollment, troca de credencial e reset de MFA durante desafio. Recovery code MFA segue política do serviço existente e produz fator 2; não aceitar token de recuperação de senha como prova MFA.
6. Entrega: enqueue transacional, destino derivado no SQL, dedupe, falhas temporárias, envelope só aberto pelo worker, nenhum segredo em log/diagnóstico/admin. Nunca usar transporte real nos testes.
7. UI: mobile/desktop, fragmento removido, ausência em storage/referrer/logs, múltiplos slots, pagehide/BFCache, respostas atrasadas e necessidade de reabrir link. Estes testes de integração ficam com integrador.

## Plano curto após aprovação do integrador

1. Criar testes unitários novos `tests/identity-continuity-secrets.test.mjs` e `tests/identity-continuity-api.test.mjs` com injeção pg/clock/crypto para contratos fechados, HMAC com finalidade separada, 202 uniforme e nenhuma dependência do ambiente. Executar somente `node --test` nesses testes sem banco após autorização de implementação.
2. Implementar migration076 com tabelas, helpers privados, fachadas e wrappers do acompanhamento. Criar cenário novo `tests/v2-identity-continuity.mjs` para servidor/DB descartáveis; não executar contra estado local075. Integrador atualiza catalog/grants/installer matrix, incluindo PG16/18 e dependência078.
3. Implementar os módulos novos de serviço/secrets conforme assinaturas; validar confirmação atomicamente, fingerprints, limites e erros persistindo tentativas. Nenhuma alteração app.mjs/shared/fila nesta tarefa.
4. Integrador conecta078, rotas, catálogo, grants, projeção administrativa e UI. Testar jornada completa sem transporte real; executar regressões relevantes somente em ambiente descartável autorizado, conferir conta original e token original invariantes.
5. Revisar diff e evidências de concorrência/negação antes de declarar pronto. Nenhuma publicação ou alteração operacional é parte deste design.
