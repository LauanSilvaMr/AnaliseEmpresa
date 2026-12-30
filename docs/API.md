# API de desenvolvimento — ADTIS

Base: `/api`. Requisições da interface passam pelo proxy Vite. A API escuta em loopback e não habilita CORS. O modo demonstrativo não é adequado para publicação externa.

## Sessão e identidade

### Acompanhamento próprio (migração074)

`POST /identity/registration/status` recebe somente `{token}`, a continuação privada de64caracteres hexadecimais. Permite leitura após o cadastro inline SELF/CAPTURE concluir OTP, senha e consentimento; não autentica a pessoa nem concede acesso. O SQL verifica token/registro/principal/destinatário/prova, consumo dentro da validade OTP original, ausência de revogação e validade atual do token. A validade curta da prova consumida pode já ter terminado; não é estendida a continuação original de até48h. Reabertura depois disso exige novo fluxo de comprovação, ainda pendente.

Resposta sem cache: somente `protocol`, `state` (PENDING_REVIEW/APPROVED/REJECTED), `requestedAt`, `verifiedAt`, `reviewedAt` e `expiresAt`. Não contém PII, justificativa/revisor, estado de conta, sessão ou permissão. Continuação ausente, inválida, não concluída, desconhecida, decoy, expirada ou revogada retorna422 INVALID_TOKEN; origem estrangeira403 e excesso de requisições429. Shape rejeita parâmetros para escolher outra solicitação. Protocolo e e-mail não autorizam consulta.

A página de acesso oferece link privado `?mode=status#solicitacao/TOKEN` após a conclusão. Fragmento removido antes do POST; segredo não é gravado em storage nem enviado na URL da API. Modo status aceita o link completo ou código. Pagehide limpa campos/links/dados e invalida respostas em curso de cadastro, verificação, reenvio e acompanhamento; página restaurada orienta reabrir o link. Aprovação exibida não afirma ativação ou permissões. Nenhum e-mail novo é enviado por esta consulta.

`POST /demo/session`, com `{ "profile": "ADMIN" }`, só funciona no modo demonstrativo explícito. A operação institucional usa `AUTH_MODE=admin`, credencial validada no PostgreSQL e MFA conforme a política abaixo. Não se aceitam papéis ou identidade em cabeçalhos de mutações.

### ADTIS ID e MFA (migrações 066–069)

`POST /auth/login` recebe apenas `username` e `password`. Responde `mfaRequired` e `setupRequired`; quando MFA é obrigatório, `actor` é nulo e o cookie criado fica restrito. A consulta `/session` e todas as operações protegidas recusam esse cookie até a verificação. O cabeçalho `X-ADTIS-Account` seleciona exclusivamente um cookie HttpOnly da conta; o seletor aleatório não é uma credencial. Cancelar o MFA revoga somente a sessão pendente.

| Método e rota | Contrato |
| --- | --- |
| GET `/auth/mfa/status` | Própria sessão por senha; flags de exigência, inscrição e verificação, quantidade de backups restantes e validade da confirmação de senha. Nunca retorna segredo ou códigos. |
| POST `/auth/mfa/setup` | Corpo vazio; própria senha confirmada nos últimos cinco minutos e dispositivo ainda não confirmado. Retorna chave base32 e URI otpauth somente para matrícula. |
| POST `/auth/mfa/verify` | Exatamente um de `code` (seis dígitos) ou `recoveryCode` (20 caracteres hexadecimais). Sessão restrita exige senha recente; sessão já verificada exige `password` atual. `regenerateRecovery:true` substitui todos os backups atomicamente. |
| POST `/auth/reauthenticate` | `password` atual; exige também MFA confirmado nos últimos cinco minutos quando requerido. `MFA_REAUTH_REQUIRED` orienta nova verificação e repetição. |
| POST `/identity/accounts/{id}/mfa-reset` | `account.recovery.request`, escopo de gestão, senha e MFA recentes; justificativa de 12–500 caracteres e Idempotency-Key. Protege lsnADMIN e o próprio ator. Revoga todas as sessões do alvo e exige nova matrícula. |

A primeira confirmação ou renovação retorna dez `recoveryCodes`, exibidos uma vez. Eles não usam localStorage nem cache de idempotência. Contadores TOTP e consumo de backups são protegidos por lock no banco. Cinco falhas em quinze minutos bloqueiam novas tentativas. Confirmar a matrícula revoga as outras sessões da identidade. A recuperação de senha não remove MFA.

Novas concessões Superadmin/Administrador e concessões de qualquer ação marcada como crítica exigem MFA, inclusive em perfil Analista. A regra também acompanha alterações das ações de uma concessão. Contas privilegiadas anteriores conservam transição explícita, e lsnADMIN preserva acesso original até adesão pelo titular. O painel de pessoas distingue exigência e dispositivo confirmado. Essa compatibilidade não equivale à homologação do MFA real dos titulares.

O HTTP precisa de `ADTIS_MFA_KEY` ou `ADTIS_MFA_KEY_PATH`, independente da chave de entrega de e-mail. `npm run mfa:key` gera uma chave local privada com CSPRNG e preserva arquivos existentes. Em produção, o caminho é explícito; ausência/configuração inválida retorna 503 MFA_UNAVAILABLE. Incluir a chave em backup seguro junto ao banco; sua perda impede decifrar os autenticadores. Modelo sem credenciais em `.env.mfa-http.example`.

TOTP segue [RFC 6238](https://www.rfc-editor.org/rfc/rfc6238), com SHA1, seis dígitos e passo de 30 segundos, janela de um passo. Passkeys e múltiplos dispositivos por pessoa permanecem pendentes. A substituição do autenticador existente depende do reset administrativo controlado.

### Recibos Resend (migração 070)

`POST /webhooks/resend` recebe bytes JSON brutos assinados por Svix. Exige `svix-id`, `svix-timestamp` dentro de cinco minutos e `svix-signature` válida com `RESEND_WEBHOOK_SECRET`; não usa sessão de navegador. Eventos de entrega reconhecidos precisam da tag `adtis_transactional: "1"`, UUID da mensagem e data nos últimos 30 dias. Eventos irrelevantes são reconhecidos sem registro; assinaturas inválidas retornam 401.

Eventos relevantes retornam 200 somente após persistência. O histórico conserva ID, hash SHA256, mensagem, estado, horários e resultado, sem destinatário ou corpo. Replay do mesmo ID/corpo não duplica efeitos; outro corpo com o mesmo ID retorna 409. Recibo anterior ao aceite fica PENDING e converge atomicamente quando o worker registra a mensagem. APPLIED/IGNORED distinguem avanço e evento sem alteração de estado. A precedência de reclamação/supressão/devolução sobre entrega e desta sobre falha/atraso/aceite vale também para eventos fora de ordem. Entrega não confirma leitura, aprovação ou ativação de conta.

`GET /environment/integrations` mantém `environment.read` e retorna em `management.delivery.webhookHistory` apenas contagens `pending`, `applied`, `ignored`, `lastReceivedAt` e `retentionDays`. Retenção de 30 dias, limpeza limitada a 200 eventos por sinal do worker. Instalação da função anterior de recibo não concede execução ao app_api após a migração. Homologação pública depende do domínio autorizado, endpoint HTTPS e segredo operacional.

### Identidade pela captação (migração 071)

`POST /captacao/register` recebe `slug` UUID de uma chamada pública aberta, `email` institucional, `name`, `phone`, `organization` e `purpose`. Reutiliza o cadastro institucional: 202 com `queued`, `continuationToken`, `expiresInSeconds` e `resendAfterSeconds`. Solicitações somente com slug/e-mail retornam 422. Campanhas privadas, fechadas ou inexistentes retornam 404. O mesmo limite público de solicitações de identidade inclui esta rota.

Use `/pages/acesso.html?mode=register&publication={slug}` para a jornada no formulário existente. OTP, reenvio, senha, consentimento e protocolo usam os endpoints institucionais. A confirmação cria conta inativa e participante sem papel/permissão; aprovação administrativa explícita ativa a conta. Rejeição mantém acesso bloqueado. Aprovação não concede ações internas ou empresariais.

Token histórico de captação não cria principal novo por link sem OTP. `/identity/access-info` informa `requiresInstitutionalRegistration` e o contexto público para reiniciar o cadastro. Convite histórico a principal já existente continua exigindo sua senha atual, preservando as regras anteriores. O caminho SQL antigo recusa novos principals, inclusive se chamado diretamente. Nenhuma conta legada é desativada ou renomeada em lote.

Toda mutação exige `Origin` exatamente igual a `APP_ORIGIN` (padrão local `http://localhost:5173`). Exceto a criação de sessão, mutações exigem `Idempotency-Key` UUID e `Content-Type: application/json`. Mesma chave e conteúdo retornam a resposta original; outro conteúdo com a mesma chave retorna 409. Os registros de idempotência são conservados nesta versão, sem rotina de expiração.

## Rotas

| Método e rota                    | Permissão                                      | Efeito                                     |
| -------------------------------- | ---------------------------------------------- | ------------------------------------------ |
| GET `/health`                    | Sem sessão, somente loopback                   | Saúde do banco                             |
| POST `/demo/session`             | Modo demonstrativo                             | Selecionar identidade fictícia             |
| GET `/session`                   | Sessão válida                                  | Identidade ativa                           |
| GET `/startups`                  | Todos                                          | Usuário recebe apenas publicadas           |
| POST `/startups`                 | ADMIN/ANALISTA                                 | Cadastrar e criar análise alocada ao autor |
| GET `/metrics`                   | Todos                                          | Agregados do escopo autorizado             |
| GET `/analyses`                  | ADMIN/ANALISTA                                 | Lista interna                              |
| GET `/analyses/{id}`             | ADMIN/ANALISTA                                 | Notas, alertas e comentários               |
| POST `/analyses/{id}/scores`     | Autor alocado, EM_AUDITORIA                    | Salvar todas as notas da versão e calcular resultado       |
| POST `/analyses/{id}/transition` | Autor ou revisor independente, conforme estado | Transição validada pela API e banco        |
| POST `/analyses/{id}/flags`      | Autor alocado, EM_AUDITORIA                    | Criar ou resolver alerta                   |
| POST `/analyses/{id}/comments`   | Equipe da avaliação / ADMIN                    | Comentar                                   |
| GET `/audit-events`              | ADMIN                                          | Últimos 100 eventos                        |

## Exemplos de corpos

```json
{
  "name": "Startup fictícia",
  "documentType": "CNPJ",
  "document": "SUBSTITUA_PELO_CNPJ_VALIDO",
  "sector": "Medtech",
  "city": "Fortaleza, CE"
}
```

Salvar notas exige exatamente 33 entradas únicas C1–C33. O exemplo abaixo mostra somente o formato de uma entrada; uma lista parcial é rejeitada.

```json
{
  "revision": 2,
  "justification": "Avaliação fictícia de todos os critérios.",
  "scores": [
    { "criterion": 1, "value": 4, "evidence": "Relatório fictício, página 1." }
  ]
}
```

```json
{
  "revision": 2,
  "state": "EM_AUDITORIA",
  "justification": "Validação cadastral fictícia concluída.",
  "triage": {
    "companyStatus": "ATIVA",
    "legalName": "Empresa fictícia",
    "cnae": "Código de referência fictício"
  }
}
```

Na revisão, `state` pode ser `CONCLUIDA` ou `EM_AUDITORIA`, sempre com justificativa. O autor não pode executar essa revisão. Publicação permanece bloqueada até haver regras aprovadas e pipeline de snapshot.

```json
{
  "revision": 3,
  "title": "Pendência regulatória fictícia",
  "severity": "CRITICO"
}
```

Resolver alerta usa `revision`, `id` do alerta e `resolution` justificada.

## Erros e limites

Erros usam `application/problem+json`, com `status`, `code`, `detail` e `requestId`. Respostas nunca expõem SQL, stack trace ou credenciais.

- 400: JSON inválido ou chave de idempotência ausente.
- 401: sessão ausente/expirada; selecione o perfil novamente.
- 403: origem, papel ou atribuição proibidos.
- 404: recurso não encontrado.
- 409: versão concorrente, transição inválida, publicação bloqueada ou conflito de idempotência.
- 413/415/422: tamanho, tipo ou regras de entrada inválidos.
- 429: limitação de requisições por origem de rede.
- 500: erro interno sanitizado, com correlação.

O limite atual é 128 KiB por corpo e 240 requisições por minuto por IP na API de desenvolvimento. Em produção, aplicar limites distribuídos por IP/usuário na borda e controles de sessão persistentes.

## Arquivamento administrativo

`GET /startups` retorna somente registros ativos. `GET /startups/archived` retorna as arquivadas e exige ADMIN. Cada registro informa `archiveRevision`.

`POST /startups/{id}/archive` e `POST /startups/{id}/restore` exigem ADMIN, Origin válido, Idempotency-Key e o corpo:

```json
{
  "confirmation": "Nome exato da startup",
  "reason": "Justificativa de 8 a 500 caracteres.",
  "revision": 0
}
```

`revision` é a versão de arquivamento recebida da API, distinta da revisão da avaliação. Respostas 200 incluem id, archived e archiveRevision incrementada. Erros: 422 para confirmação/justificativa inválidas; 409 para versão obsoleta ou estado incompatível; 403 para papel não autorizado; 404 para registro inexistente. Repetir a chave/corpo retorna a resposta original.

A alteração, o evento STARTUP_ARCHIVED/STARTUP_RESTORED e a outbox são atômicos. As análises/documentos referenciados e a auditoria não são apagados. Análises arquivadas não podem receber alterações ou comentários, inclusive por chamada direta. Não há endpoint para apagar a conta ADMIN ou reativar outros papéis.

Sessões revalidam o estado ativo da conta a cada requisição; desativação no banco revoga o acesso imediatamente. As contas históricas não-admin ficam desativadas pela migração 003 e o seed não as reativa.

## Diagnóstico administrativo do banco

`GET /environment/database` exige sessão ADMIN. Retorna source, environment, status (`healthy`, `attention` ou `unavailable`), checkedAt, latencyMs quando disponível, checks, tabelas protegidas, papéis técnicos e versões de migração. A resposta não contém credenciais nem mensagens SQL. Cada check tem id, label, status (`passed`/`failed`) e detail. A consulta verifica metadados e a conexão atual, sem executar SQL fornecido pelo usuário ou alterar dados de negócio.

Na prévia estática a mesma operação lê um relatório de publicação com status `not_connected` e checks `pending`; a evidência do desenvolvimento aparece separada em developmentEvidence, com timestamp. Ela não corresponde a uma conexão de produção.

## Identificação obrigatória de startups

POST `/startups` agora exige `documentType` (`CPF` ou `CNPJ`) e `document`, além de name, sector e city. Ausência, formato inválido ou dígitos incorretos retornam 422. O documento é normalizado no servidor e uma duplicidade (inclusive com cadastro arquivado) retorna 409. CNPJ alfanumérico é aceito. A resposta de criação continua id/analysisId, sem documento.

POST `/startups/{id}/identity` completa documento de um cadastro anterior, somente se estiver ativo, em triagem, sem identificação e alocado ao autor. Exige documentType/document e retorna a análise com resumo mascarado. Não permite substituir documentos já registrados. Avançar uma análise sem identificação para EM_AUDITORIA retorna 422 LEGAL_IDENTITY_REQUIRED; o banco também rejeita a transição.

GET `/analyses/{id}` inclui `legalIdentity`, sem o número completo: registered, type/masked quando cadastrado, formatStatus, registryStatus (`NAO_CONSULTADO`) e validatorVersion. Não há verificação externa de situação cadastral ou titularidade nesta versão.


## Catálogo de critérios

`GET /criteria` (ADMIN) retorna `{versions:[{version,revision,items,reason,created_by,created_at}]}` com a versão ativa primeiro. `POST /criteria` (ADMIN) recebe `{baseVersion,items,reason}` e cria uma versão imutável, ativa para novas análises. Requer Idempotency-Key e justificativa de 10 a 1000 caracteres. Concorrência retorna 409 STALE_CATALOG.

Cada item contém `{criterion,dimension,name,description}`: código único de 1 a 1000, dimensão 0 a 3, nome único de 3 a 120 caracteres e descrição de até 1000. São permitidos de 4 a 200 critérios, com ao menos um em cada dimensão. Não há exclusão de versões antigas. Remover um item ou restaurar uma versão é salvar um novo catálogo. As análises já criadas mantêm seu `criteria_version`, catálogo, notas e evidências.

`GET /analyses/{id}` inclui `catalog`. Os payloads de notas devem conter todos e somente os códigos dessa versão, sem depender de uma quantidade fixa de 33. O índice usa arredondamento HALF_UP de `soma × 20 / quantidade`; os pesos por critério continuam uniformes. O resultado inclui `denominator` e `rules.criteriaVersion`. Os gráficos indicam a versão e a quantidade de critérios em cada resultado. Índices de versões diferentes podem ter bases metodológicas diferentes.

## Cadastro enriquecido e consulta cadastral

`POST /registry/cnpj` (ADMIN/ANALISTA) recebe `{document}` e retorna `{registry,lookupToken}`. O documento é validado antes de qualquer consulta. Fonte fixa BrasilAPI, timeout 6s, limite de dez consultas/minuto/ator; CPF não é consultado. Retornos: 422 documento inválido/provedor incompatível; 404 não localizado; 429 limite; 503 falha/indisponibilidade. Esta rota de leitura usa POST para manter o documento fora da URL da API local; não grava dados no banco.

`POST /startups` aceita ainda `profile` e `lookupToken`. `profile` contém legalName, contactName, email, phone, website, summary, stage, state e foundationDate. Quando enviado, contato, e-mail, estágio e descrição de ao menos 30 caracteres são obrigatórios. `lookupToken` prova uma consulta do mesmo documento/autor nos últimos 20 minutos; sem ele a situação permanece não consultada. A pré-triagem é calculada no servidor e não aceita aprovação informada pelo cliente. `GET /analyses/{id}` inclui `onboarding` privado. Veja [CADASTRO-E-AUTOMACAO.md](CADASTRO-E-AUTOMACAO.md).

O campo `sector` no cadastro agora aceita o catálogo amplo de `shared/sectors.mjs` e setores personalizados, com 2 a 80 caracteres e ao menos uma letra. Nomes conhecidos são normalizados; controles e marcação HTML são rejeitados. As quatro opções legadas continuam válidas. O setor de negócio não substitui o CNAE cadastral.


## Atualizar triagem existente

`POST /analyses/{id}/triage-refresh` recebe `{revision}`. Só o autor alocado, com startup ativa em EM_TRIAGEM, pode executá-la. Para CNPJ, reconsulta a fonte e atualiza razão social, UF, abertura e snapshot; para CPF, apenas recalcula as pendências sem consulta externa. Não altera notas nem aprova a análise.

`POST /analyses/{id}/triage-save` recebe `{revision,profile}` com os mesmos campos privados do cadastro. Corrige dados e recalcula as conferências, preservando o snapshot externo (o cliente não pode fornecer `registry`). Ambas exigem sessão, Origin, Idempotency-Key e versão atual. Conflitos retornam 409; erros de fonte preservam os dados. Eventos `TRIAGE_REFRESHED` e `TRIAGE_PROFILE_SAVED` guardam resultados sem contatos. O parâmetro `registryFetcher` da factory HTTP é exclusivo de NODE_ENV=test, nunca uma configuração de usuário.

A lista interna de startups inclui `triageSummary` somente em EM_TRIAGEM: status, priority, pendingCount e completion. A análise interna contém o detalhamento, próximas ações e tarefas humanas. O acesso a dados privados continua sujeito ao RLS.

Situações cadastrais são normalizadas pelos códigos da fonte: 1=NULA, 2=ATIVA, 3=SUSPENSA, 4=INAPTA, 8=BAIXADA. Código desconhecido permanece não identificado, sem aprovação automática. CNAEs numéricos preservam sete dígitos com zero inicial quando necessário. Datas impossíveis são rejeitadas.


### Indicadores de cadastro institucional (migração072)

GET /api/identity/registration-metrics?days=30 exige environment.read, account.read e superadmin.manage, no contexto INTERNAL. days aceita7/30/90; inválido, repetido ou parâmetro desconhecido recebe422. Snapshot somente agregado de cadastros inline SELF/CAPTURE com primeira requested_at na janela; convites administrativos, decoys e solicitações legadas sem perfil inline excluídos. Não representa série histórica.

requests é o denominador; emailVerified requer conta concluída ou prova atual válida/verificada/não revogada. securityCompleted exige conta e consentimento; pendingEmail/pendingSecurity são preliminares e pendingReview/approved/rejected refletem revisão administrativa. completionPercent=100*securityCompleted/requests (null quando vazio). averageApprovalHours mede verified_at→reviewed_at de aprovações com intervalo consistente, null quando ausente. accounts contém totais globais active/suspended/disabled do estado persistido, separados da coorte. Sem nomes, identidades, protocolos ou justificativas. UI usa seção na área Integrações existente; disponibilidade depende da migração e permissões, sem valores inventados em erro.


### Revisão administrativa de cadastro (migração073)

GET `/api/identity/registrations?state=PENDING_REVIEW` conserva contexto interno, `account.read` e `superadmin.manage`, inclusive pelo SQL. Retorna `{items:[...]}` com no máximo100 registros; `state` opcional aceita EMAIL_PENDING/PENDING_REVIEW/APPROVED/REJECTED. Sem paginação neste contrato; a consulta de detalhe da UI atualiza essa mesma lista, recusando abertura se o registro saiu da janela autorizada.

Cada item preserva identidade, UUID, protocolo, origem, revisão, datas e decisão, além de `declaredProfile` (phone/organization/purpose) e `consentAt`. A073 acrescenta `termsVersion`, `privacyVersion` e `emailVerification`: state, verifiedAt, expiresAt, deliveryState e lastFailureAt. Ausência de prova é NOT_RECORDED; precedência: CONSUMED, REVOKED, EXPIRED, VERIFIED, PENDING. `verified_at` no item indica conclusão do cadastro; `emailVerification.verifiedAt` indica verificação do código. Não retorna digest, token, código, segredo de entrega ou verificador. Dados declarados não comprovam vínculo; aprovação não concede permissões.

A UI apresenta Segurança pendente para EMAIL_PENDING com prova VERIFIED, aguardando senha/consentimento; não cria novo estado persistido. A decisão permanece indisponível até PENDING_REVIEW e exige justificativa, revisão e reautenticação existentes. Detalhes em qualquer fase consultam novamente a API e descartam resposta atrasada se mudou aba, solicitação, sessão ou slot de conta. Textos não confiáveis são escapados.

ACCEPTED é aceite pelo transporte; DEFERRED é adiamento, DELIVERED confirma servidor destinatário, BOUNCED devolução, COMPLAINED reclamação e SUPPRESSED supressão. Nenhum desses estados comprova leitura na caixa postal. Integração externa continua dependente do domínio/infraestrutura autorizados.

### Complementos cadastrais (migração075)

O estado `COMPLEMENT_REQUIRED` indica esclarecimentos pendentes e integra o contador `pendingReview` de análise ou complemento. A aprovação/rejeição continua restrita a `PENDING_REVIEW`; ativação direta não contorna a pendência.

- `POST /api/identity/registrations/:id/complements`: `{revision,message}`, mensagem pública de12–2000 caracteres, até dez rodadas. Exige `account.review`, `superadmin.manage`, reautenticação e `Idempotency-Key`, cadastro SELF/CAPTURE concluído e link de acompanhamento ainda válido.
- `POST /api/identity/registrations/:id/complements/cancel`: `{revision,reason}`, motivo interno de12–500 caracteres e mesmas autoridades. Encerra a rodada, preserva histórico e retorna à análise. Pode ser executado após expiração do link; não renova credencial nem aprova cadastro.
- `POST /api/identity/registration/complement`: `{token}`; envelope `{state,revision,expiresAt,canReply,items}`. Cada item tem somente `id,message,requestedAt,response,respondedAt,cancelledAt`. Mesmas provas e validade original do acompanhamento074; não expõe autores ou razões internas.
- `POST /api/identity/registration/complement/reply`: `{token,complementId,revision,response}`; texto de12–2000 caracteres. Responder retorna à análise, sem sessão, ativação ou perfil. Reenvio idêntico é idempotente; alteração posterior falha409. Estado/revisão/rodada incompatível, token inválido, escopo indevido e expiração são recusados.

A resposta e a notificação interna REGISTRATION aos superadministradores vigentes são atômicas e deduplicadas. Nenhum e-mail externo é disparado por este avanço. A listagem administrativa conserva metadados anteriores e acrescenta `complements` com autor e razão de encerramento internos, `trackingExpiresAt` e `canRequestComplement`. Público só lê o texto explicitamente destinado ao titular.

O link continua válido por até48h desde a solicitação original. Renovação com nova prova de posse permanece pendente; não estender a validade administrativamente. Após expirar uma rodada aberta, usar encerramento justificado e prosseguir na análise administrativa.

### Continuidade de identidade (migração076)

`POST /api/identity/registration/tracking/renew {email,protocol}` inicia nova prova de caixa, com resposta opaca uniforme `{queued,challengeToken,expiresInSeconds:600,resendAfterSeconds:60}`. OTP8dígitos,5tentativas,60s entre envios e3admissões por15min, persistentes no banco. `POST .../renew/confirm {challengeToken,email,protocol,code}` consome uma única prova e retorna `{verified,trackingToken,expiresInSeconds:172800}`. O grant aceita os endpoints existentes de status/complemento; a continuação original conserva seu prazo e permanece inválida após expirar. Nada é ativado pela renovação.

`POST /api/identity/principal/transition {newLogin,password}` e `.../confirm {challengeToken,newLogin,code}` são exclusivos do titular legado autenticado. Excluem lsnADMIN. Exigem senha e MFA frescos quando aplicável, com vínculo à sessão e fingerprint da credencial revalidado no início, na fila e na confirmação. A nova caixa deve ser exatamente @adtis.org.br e livre. Preservam identificador, senha, MFA e vínculos; registram histórico e revogam sessões/materiais antigos do titular. O cookie selecionado é limpo, preservando outros slots. Página: `/pages/identity-continuity.html?mode=renew|transition`; desafios por fragmento, removidos da URL e mantidos apenas em memória.

### Solicitação operacional de caixas (migração077)

Página `/pages/caixa-institucional.html`. `POST /api/identity/mailbox-request/prepare {}` entrega capacidade de30min para preparar o formulário. `submit` recebe `{token,name,organization,purpose,requestedIdentity,externalContact,requestConsent:true,contactConsent,noticeVersion:"2026-11-27"}`. Identidade sugerida/contato são opcionais (`null`); contato externo exige consentimento separado e permanece não verificado. O envio entrega protocolo ADTIS-CAIXA e acompanhamento próprio por30dias. Mesmo token/corpo retorna o próprio recibo; corpo diferente conflita. Pedidos independentes nunca compartilham capacidade.

`status {token}`, `reply {token,complementId,revision,response}` e `withdraw {token,revision}` são POST. A consulta mostra somente estados/mensagens públicas, sem contato, notas internas ou responsável. Até10rodadas de complemento, uma aberta, resposta idêntica idempotente. Retirada encerra mutações e mantém leitura mínima até o vencimento original. Capacidade inválida/expirada tem erro uniforme422. Limites públicos: prepare/submit5por minuto e20por hora porIP; leitura/resposta30por minuto;500rascunhos por hora no banco.

`GET /api/identity/mailbox-requests?state=&limit=50&cursor=JSON` e `GET .../:id` exigem account.read+superadmin.manage internos globais. `POST .../:id/action` requer account.review+superadmin.manage, senha/MFA recentes, Idempotency-Key e revisão. Ações: START_REVIEW; REQUEST_COMPLEMENT(message,internalNote opcional); CANCEL_COMPLEMENT(internalNote); FORWARD(responsibleId,internalNote,publicMessage); RECORD_EXTERNAL_REPORT(occurredAt,reference,internalNote,publicMessage); CLOSE(internalNote,publicMessage). Estados terminais: CLOSED_WITH_EXTERNAL_RECORD, CLOSED_NOT_PROCEEDED e WITHDRAWN. Registro externo é manual e não comprova que uma caixa funciona. Nenhuma dessas operações cria principal, credencial, convite, registro de acesso ou envio ao contato externo. Administração: `/pages/administracao-avancada.html?area=caixas`.

### Comunicações centrais (migração078)

`GET /api/communication/preferences` retorna revisão e canais próprios por categoria. `POST` recebe exatamente `{category,email,inbox,revision}`, com Idempotency-Key. SECURITY é obrigatório; REGISTRATION começa com e-mail ativo; BUSINESS,DISEC,OPPORTUNITIES eADMINISTRATION exigem opt-in. Preferências na plataforma começam ativas. `GET /api/communication/catalog` lista eventos e templatesversion1. `GET /api/communication/operations` exige account.read+environment.read+superadmin.manage e retorna agregados por estado/categoria, sem destinatários ou segredos.

Outbox privada e transportes compartilhados com convite/recuperação. Emissão transacional por eventos fechados de cadastro, credencial, identidade, segurança, documentos, acompanhamento, oportunidade e DISEC. Cada envio revalida destinatário, prova, preferência e escopo atuais. Avisos críticos não dependem de conta ainda ativa; nunca levam documentos, notas internas ou avaliações por e-mail. OTP/link privado em envelopeAES256GCM com AAD(kind,dedupe). Não há endpoint genérico de enqueue. Resend/Brevo usam HTML+texto; SMTP multipart/alternative. Aceite do provedor difere de entrega: recibosResend assinados, deduplicados e monotônicos, inclusive anteriores ao settlement.

Worker único alterna as filas, com SKIPLOCKED, lease120s,8tentativas, backoff+jitter/Retry-After e janela23h. Mudança de provedor após tentativa ou aceite incertoSMTP/Brevo impede reenvio automático. Falhas4xxpermanentes terminam a entrega;429/5xxseguem política. Segredos são descartados em aceite/expiração/falha terminal. Retenção: comunicações90dias, webhooks30dias, desafios expirados7dias sem destruir provas auditadas; pedidos de caixa fechados têm PII suprimida após90dias, rascunhos após24h, em lotes limitados no heartbeat. A aplicação sem worker não envia e-mails; configure e verifique a operação antes de ativá-lo.
