# Solicitação operacional de caixa institucional ADTIS

Direção mínima aprovada pelo coordenador em2026-11-27: pedido separado, contato não verificado/consentido, capacidade própria, revisão/encaminhamento/retorno manual, sem afirmar caixa criada. Detalhes abaixo são escolhas de implementação revisáveis. Gate RED observado pelo coordenador: a primeira preparação esperava202 e recebeu401 por rota ausente. Implementação077 entregue para integração e validação central; não declarar PASS antes dos resultados. Base consultada: branch `feat/adtis-v2-functional-completion-superpowers`, migrações até075, sem acessar ambiente, banco, Docker, build ou envio externo.

## Intenção e limites

Quem ainda não possui caixa `@adtis.org.br` precisa registrar uma demanda e acompanhar o atendimento. A solicitação não é cadastro de usuário: não cria `adtis.app_user`, `identity.principal`, credencial, convite, `identity.registration`, sessão, perfil ou permissão. Sua capacidade privada só autoriza ler o próprio pedido, responder a complementos e desistir dele.

O cadastro existente em `server/access-api.mjs` exige endereço institucional, OTP e consentimento; `identity.own_registration_id()` vincula acompanhamento a principal e prova consumida. Essas autoridades não servem para quem ainda não possui caixa. A política sintática de `shared/institutional-identity.mjs` pode validar uma sugestão de identidade, mas nunca comprova disponibilidade ou existência.

O indício de MX Google informado na missão não fornece acesso a Google Admin Directory. Não consultar disponibilidade de alias nem prometer provisionamento automático. Nenhuma ação deste incremento cria caixa ou envia mensagem externa. Registro manual de execução externa não substitui o OTP e o cadastro institucional posterior.

Proposta mínima: contato externo opcional e explicitamente não verificado; acompanhamento somente pelo link privado. Não depender de e-mail para concluir o fluxo. A integração078 fornecida pelo coordenador será a única fila central, caso um incremento posterior prove o contato e autorize comunicação externa.

## Alternativas consideradas

1. Reaproveitar cadastro e token INVITE: menor quantidade de tabelas, mas representa uma identidade antes da prova e mistura autoridades. Descartada.
2. Integrar Google Admin/Directory: permitiria retorno do provedor, mas requer credencial e autorização ausentes. Fora do incremento.
3. Pedido operacional separado, segredo exclusivo, revisão e encaminhamento governados: atende o caso atual e mantém explícita a dependência externa. Escolhida pelo coordenador na revisão da direção mínima.

## Interface pública

Entrada na página de acesso: `Ainda não tenho uma caixa @adtis.org.br` abre `/pages/caixa-institucional.html`. Abaixo do título: `Registre um pedido para a equipe responsável. O envio não cria uma caixa nem concede acesso ao sistema.`

Formulário com nome completo (2–100), instituição/organização (2–150), finalidade (12–500), sugestão de identidade opcional (normalização institucional existente) e e-mail externo opcional (até254, ASCII, sem controles/CRLF; domínio diferente de adtis.org.br). Sem CPF, documento, senha, telefone ou upload. Se preenchido, o e-mail exige checkbox específico, desmarcado: `Autorizo registrar este contato externo e compartilhá-lo com o responsável interno pelo atendimento. O endereço ainda não foi verificado e nenhuma mensagem será enviada por este formulário.` Consentimento obrigatório separado para registrar e analisar o pedido, com versão do aviso exibida e gravada. Sem checkbox pré-marcado. Orientação junto à finalidade: `Não informe senhas, documentos ou outros dados sensíveis.`

Conclusão: `Pedido registrado`, protocolo `ADTIS-CAIXA-<UUID sem hífens>`, link/código privado, validade e botão `Acompanhar pedido de caixa`. Texto fixo: `Guarde seu link privado. O protocolo e o e-mail não permitem consultar o pedido. Este registro não confirma a existência ou a criação de uma caixa.` Não afirmar envio, recebimento externo ou aprovação de conta.

Acompanhamento em `/pages/caixa-institucional.html?mode=status#caixa/<64 hex minúsculos>`. Remover fragmento imediatamente; segredo só em memória e corpo de POST, sem query, storage, cookie, log, analytics ou cabeçalho. Entrada manual aceita apenas código ou link da própria origem/página. Página mostra protocolo, situação, datas, expiração e mensagens públicas separadas das notas internas; formulário de complemento quando aberto; desistência com confirmação local clara. Textos com `textContent`, limites de tamanho também no servidor. Reutilizar CSS existente e controles semânticos; foco no título/erro após mudança e status acessível.

Ciclo de vida igual à proteção já implementada em `frontend/src/access/access.js`: geração de tela, descarte de resposta assíncrona antiga e limpeza de segredo, formulário, mensagens e links em `pagehide`. Página restaurada pede reabrir o link. Token inválido, revogado, expirado ou desconhecido recebe a mesma mensagem `Link inválido ou expirado.` Não existe consulta por protocolo, nome, alias ou contato externo. Perda/expiração do link não tem recuperação sem nova prova; informar essa limitação, sem abrir recuperação por contato não verificado.

## Credencial e persistência077

Arquivo reservado: `db/077_mailbox_request.sql`, aditivo e independente de076. Novas tabelas privadas no schema `identity`:

- `mailbox_request`: UUID, digest SHA256 único do segredo aleatório de256bits, estado, revisão positiva, protocolo derivado do UUID, dados declarados mínimos, contatos opcionais e consentimentos/versionamentos, datas, expiração/revogação, responsável interno opcional, indicação privada de possível duplicidade e hash canônico da submissão. Não ter `user_id` do solicitante nem FK a principal/registration/access_token.
- `mailbox_request_event`: histórico imutável ordenado por data+id, tipo, autor administrativo ou origem `REQUESTER`, revisão, mensagem pública opcional, nota interna opcional e dados estruturados mínimos. Segredo, PII e conteúdo completo não vão à auditoria geral; evento de segurança registra apenas id do pedido, ação, resultado e requestId.
- `mailbox_request_complement`: id, request_id, mensagem pública, autor/data, resposta/data e cancelamento justificado. Uma rodada aberta, máximo dez rodadas. Mesmas faixas12–2000 para pergunta/resposta; nota de cancelamento12–500. Sem anexos.
- `mailbox_request_admission`: contador global por hora, sem IP ou contato, para limite durável contra criação ilimitada entre processos.

RLS forçada, proprietário migrador e funções `SECURITY DEFINER` com `search_path=pg_catalog,pg_temp`. Revogar tudo de PUBLIC/app_api/app_auth/app_worker; coordenador integra somente EXECUTE necessário de funções públicas e administrativas. Nenhum grant de tabela. Não acrescentar permissão nova: leitura administrativa exige `account.read` E `superadmin.manage`; mutação exige `account.review` E `superadmin.manage`, sessão ativa e reautenticação recente vigente aplicada no banco, inclusive replay. Uso de segredo público nunca passa por `identity.actor()` nem atribui identidade ao solicitante.

Para repetir submissão sem armazenar segredo recuperável, separar preparação e envio: `prepare` cria apenas rascunho sem PII e retorna uma vez o segredo gerado por `randomBytes(32)` no servidor; armazena só digest e prazo de30min. A interface guarda-o antes de enviar os dados. `submit` consome o rascunho e inicia validade de acompanhamento de30dias. Reenvio com o mesmo segredo e os mesmos campos canônicos retorna o próprio protocolo; conteúdo diferente após submissão falha com conflito. Se a resposta de preparação se perde, só sobra rascunho sem PII, que expira; se a resposta de submissão se perde, o cliente ainda tem a autoridade para repetir. Nunca retornar segredo do banco. O segredo é capacidade de atendimento, não prova da identidade da pessoa ou do contato externo.

Rascunhos expirados não aparecem na lista administrativa. Negar criação de complemento quando o link já não pode respondê-lo. O administrador pode cancelar complemento com justificativa e encerrar um pedido cujo link expirou. Não renovar prazo implicitamente. Retenção proposta para implementação: rascunhos sem PII purgados após24h; pedidos fechados e sem autoridade vigente têm nome/organização/finalidade/contato/perguntas/respostas/notas/retorno externo apagados após90dias do encerramento por função privada de manutenção existente, preservando somente id, estados, datas, autores e códigos de evento sem texto. Pedido aberto sem atividade por90dias pode ser encerrado administrativamente com razão; não apagar silenciosamente demanda aberta. Não criar scheduler/worker próprio; coordenador decide encaixe na manutenção existente antes da liberação. Aviso deve refletir exatamente essa retenção.

## Deduplicação e limites

Limites HTTP propostos, antes de mutação: preparação/submissão5/minuto e20/hora por `req.socket.remoteAddress`, mapa limitado em memória, sem confiar em X-Forwarded-For não validado; status/resposta30/minuto por origem de rede; global durável500 preparações/hora. Mesmo mecanismo e mensagens para qualquer nome, alias ou contato. Mapa cheio falha fechado, sem remover limite vivo. Para o servidor com múltiplos processos, o contador global é transacional; limite por IP em memória não deve ser documentado como proteção distribuída.

Deduplicação forte é o replay pelo mesmo segredo+hash de submissão; concorrência usa trava da linha. Submissões independentes com perfil canônico igual recebem recibo e autoridade próprios; marcar possível duplicidade apenas na projeção administrativa e agrupar visualmente, sem conectar histórico, retornos, segredo ou protocolo de pedido anterior. Notificação interna de dados declarados equivalentes é deduplicada em janela de24h, sem tornar nenhum pedido invisível na listagem. Não consultar principal/Google para deduplicar, nem retornar `e-mail já cadastrado`, `caixa existente` ou estado de outra pessoa. Pedido duplicado pode ser encerrado individualmente por revisão governada com mensagem pública neutra. O canal público não recebe identificador de agrupamento.

## Estados e governança

| Estado | Exibição pública | Transições administrativas permitidas |
| --- | --- | --- |
| DRAFT | Não submetido; só o formulário local | Apenas submit para RECEIVED |
| RECEIVED | Recebimento registrado | UNDER_REVIEW ou CLOSED_NOT_PROCEEDED |
| UNDER_REVIEW | Em análise operacional | COMPLEMENT_REQUIRED, FORWARDED ou CLOSED_NOT_PROCEEDED |
| COMPLEMENT_REQUIRED | Informações adicionais solicitadas | Resposta volta a UNDER_REVIEW; cancelamento justificado volta a UNDER_REVIEW |
| FORWARDED | Encaminhado; aguardando confirmação externa | CLOSED_WITH_EXTERNAL_RECORD ou CLOSED_NOT_PROCEEDED |
| CLOSED_WITH_EXTERNAL_RECORD | Atendimento encerrado com registro externo | Terminal |
| CLOSED_NOT_PROCEEDED | Atendimento encerrado sem prosseguimento | Terminal |
| WITHDRAWN | Pedido retirado pelo solicitante | Terminal |

Solicitante com segredo vigente pode retirar qualquer pedido não terminal, inclusive durante complemento; cancelar a rodada junto ao evento de retirada. Isso revoga a capacidade de futuras alterações, mas mantém leitura limitada até a expiração original. Não reabrir estados terminais neste incremento. Toda mutação usa revisão otimista e trava de linha; evento e notificação integram a mesma transação. Reenvio idêntico de resposta é idempotente; resposta diferente após conclusão é conflito. Decisão ou encaminhamento com complemento aberto falha.

Encaminhar exige responsável interno ativo elegível que já possua `account.review` e `superadmin.manage`, nota interna12–500 e mensagem pública12–500. O SQL valida as permissões atuais do responsável sem concedê-las; não aceitar e-mail arbitrário nem criar destinatário. Atribuição e histórico são a evidência do encaminhamento dentro do app. A interface explica `Responsável atribuído no sistema; nenhuma comunicação externa foi enviada.` Não permitir ao frontend marcar entrega externa. Registrar contato externo do solicitante não autoriza envio ao endereço não comprovado.

Encerrar com retorno externo exige responsável, tipo `MANUAL_EXTERNAL_REPORT`, data da ocorrência não futura, referência textual de12–200 caracteres (ticket/registro; sem URL ativa ou documento), nota interna12–1000 e mensagem pública12–500. Preservar origem `Registro manual` e quem registrou. Texto fixo junto ao estado: `Uma informação de execução foi registrada administrativamente. Isso não comprova que a caixa funciona. Se você recebeu acesso à caixa institucional, inicie o cadastro e confirme o código enviado para ela.` Não há estado `PROVISIONED`, botão `Ativar conta` ou homologação Google. Não preencher ou consumir OTP a partir desse registro.

Lista administrativa separada de Cadastros de acesso, com protocolo, estado, datas, revisão, possível repetição e responsável; detalhe governado mostra perfil e contato com selo `Não verificado`, consentimentos, histórico, notas internas e ações elegíveis. Filtros fechados por estado e paginação estável. Listar no máximo100; detalhes em endpoint próprio. Não incluir contato nas notificações ou listas gerais. Solicitar complemento usa mensagem pública explícita; justificativa interna nunca vira automaticamente mensagem ao solicitante.

## Interfaces reservadas para implementação

`server/mailbox-request-model.mjs`: funções puras `validateMailboxRequest(body) -> canonicalFields`, `mailboxRequestHash(canonicalFields) -> hex64`, `mailboxTokenDigest(token) -> hex64`, `publicMailboxState(state) -> {label,help}`. Campos desconhecidos são recusados; token só hex minúsculo64; não registrar corpos.

`server/mailbox-request-api.mjs`: export `handleMailboxRequest({path,req,res,reply,bodyOf,requestId}) -> Promise<boolean>`; `server/mailbox-request-admin-api.mjs`: export `handleMailboxRequestAdmin({path,req,res,actor,reply,bodyOf,requestId}) -> Promise<boolean>`. Handle público só em modo V2/autenticação real habilitados; integração do coordenador ocorre depois de validação de origem e antes da exigência de sessão. Handler administrativo usa `transaction/mutation` existentes, e autorização no banco também em replay.

| Rota proposta | Corpo/consulta | Resultado permitido |
| --- | --- | --- |
| POST `/api/identity/mailbox-request/prepare` | `{}` |202 `{token,expiresInSeconds:1800}` |
| POST `/api/identity/mailbox-request/submit` | `{token,name,organization,purpose,requestedIdentity:null|string,externalContact:null|string,requestConsent:true,contactConsent:boolean,noticeVersion}` |202 `{protocol,state,expiresAt}` |
| POST `/api/identity/mailbox-request/status` | `{token}` |200 `{protocol,state,revision,requestedAt,updatedAt,expiresAt,canReply,canWithdraw,events,complements}`; eventos só mensagem pública/tipo/data; sem PII ou autores |
| POST `/api/identity/mailbox-request/reply` | `{token,complementId,revision,response}` |200 `{ok:true}` |
| POST `/api/identity/mailbox-request/withdraw` | `{token,revision}` |200 `{ok:true}` |
| GET `/api/identity/mailbox-requests` | `state?,limit<=100,cursor?` | Lista administrativa minimizada e cursor |
| GET `/api/identity/mailbox-requests/:id` | Sem campos extras | Detalhe autorizado; nunca digest/segredo |
| POST `/api/identity/mailbox-requests/:id/action` | `{action,revision,...campos estritos da ação}` + Idempotency-Key UUID |200 detalhe/result; ações START_REVIEW, REQUEST_COMPLEMENT, CANCEL_COMPLEMENT, FORWARD, RECORD_EXTERNAL_REPORT, CLOSE |

Funções SQL propostas: `identity.prepare_mailbox_request(digest text, request uuid) RETURNS void`; `identity.submit_mailbox_request(digest text, fields jsonb, request uuid) RETURNS jsonb`; `identity.own_mailbox_request(digest text) RETURNS jsonb`; `identity.reply_mailbox_request(digest text,cid uuid,revision bigint,response text,request uuid) RETURNS void`; `identity.withdraw_mailbox_request(digest text,revision bigint,request uuid) RETURNS void`; `identity.mailbox_requests(limit integer,state text,cursor jsonb) RETURNS jsonb`; `identity.mailbox_request_detail(rid uuid) RETURNS jsonb`; `identity.act_on_mailbox_request(rid uuid,revision bigint,action text,fields jsonb,request uuid) RETURNS jsonb`; `identity.can_read_mailbox_request(rid uuid) RETURNS boolean` para política restrita da notificação MAILBOX_REQUEST (pedido existente, conta ativa, account.read e superadmin.manage no contexto atual). Helpers de autoridade, admissão e retenção privados. Cada função valida shape/tipos/faixas relevantes também em SQL; não confiar somente em Node.

`frontend/src/access/mailbox.js` e `mailbox.css`: página pública autônoma em `frontend/pages/caixa-institucional.html`; exporta parser de fragmento/textos puros e monta elementos da página somente quando o DOM estiver presente. `frontend/src/admin/mailbox-requests.js`: export `renderMailboxRequests({api,panel,node,label,button,can,isCurrent,refresh,notify,setBusy}) -> Promise<void>`, seguindo `integrations.js`; reautenticação segue o wrapper existente de api. Coordenador adiciona entrada pública e pluga módulo no painel, sem subagente editar arquivos compartilhados. Saída da página pública e invalidação administrativa via `isCurrent()` descartam respostas e dados sensíveis. API administrativa reutiliza reautenticação existente e Idempotency-Key, sem guardar senha.

## Comunicação078 e integração do coordenador

Versão mínima não chama envio externo ou `enqueue_communication`. Notificações internas para superadmins ativos devem usar categoria dedicada MAILBOX_REQUEST com política restritiva e alvo identificador do pedido; não usar REGISTRATION se o roteador atual abrir detalhes de outra tabela. Dedupe inclui evento/pedido/destinatário (e janela canônica na admissão repetida); sem nome, contato ou finalidade no payload. O coordenador implementa categoria, alvo seguro e preferências na078, ou adapta mecanismo central equivalente. Não criar fila, worker, transporte ou tabela de delivery077.

Interface futura fornecida pelo coordenador: `identity.enqueue_communication(kind text,uid text,recipient text,reference uuid,metadata jsonb,secret_ciphertext text,dedupe text,expires timestamptz) RETURNS uuid`, privada owner. Se futuramente houver prova de contato, único kind proposto `MAILBOX_CONTACT_CODE`, metadata `{protocol,expiresAt}`, segredo por `sealCommunicationSecret(kind,dedupe,{code,urlPath},key)`. Isso exige novo design de OTP com tentativas/expiração/reenvio e autorização de envio real; não usar kind de convite/cadastro e não o implementar agora. Consentimento sozinho não marca contato verificado.

Integrações que somente o coordenador editará: `server/app.mjs` (dispatch/limites/origem), `server/v2.mjs`, `server/authorization.mjs`, `server/repository.mjs`/SQL cached_response (revalidar autoridade de ação inclusive em replay e trava de autorização), `db/runtime-grants.sql`, instaladores/catálogos de migração/API, `frontend/src/access/access.js`, entrada de login e painel administrativo existente. Falha na078 não pode fazer pedido já persistido aparentar falha: a notificação interna deve ocorrer transacionalmente por mecanismo disponível sem depender de helper inexistente.077 pode ficar implantável antes de078 com lista administrativa e auditoria; integração posterior adiciona notificação central. Não aplicar migração aqui.

## Plano de implementação autorizado pelo coordenador

1. Contrato persistente077 e teste novo `tests/v2-mailbox-requests.mjs`: criar rascunho/submeter/repetir, digest isolado, consentimentos e minimização; provar ausência de qualquer principal/registration/access/caixa nova. Testar funções públicas sem grants de tabela, concorrência e contador global.
2. Módulos Node/modelo e testes HTTP novos: shape fechado, origem, limites, POST/no-store, uniforme INVALID_TOKEN; segredo de outro pedido nunca ampliado por contato/alias/protocolo. Exercitar autorização atual+reauth+revisão/replay em toda ação administrativa, assignee removido e complemento expirado.
3. Módulos públicos/admin novos e testes puros/Playwright novos: preenchimento, link seguro, complemento/retirada, encaminhamento e retorno manual com textos honestos; XSS, desktop1440/celular390, teclado, pagehide e resposta tardia. Coordenador faz pontos de montagem compartilhados.
4. Integração078/catálogos/grants pelo coordenador e validação somente em PostgreSQL descartável16/18 já autorizado: notificação não duplica nem expõe PII, referência abre detalhe autorizado e preferência central respeitada. Regressão de cadastro OTP/complemento/login comprova independência. Registrar evidência sem chamar resultado `homologado Google`.

Plano em `docs/superpowers/plans/2026-11-27-adtis-mailbox-request.md` usando writing-plans; implementação liberada pelo coordenador após RED central; execução e verificação continuam centralizadas. Não executar testes que abram banco, Docker ou build nesta investigação.

## Riscos e decisões que precisam aparecer na revisão

- Link é uma capacidade: quem o recebe pode ver o estado, responder e retirar. Não prova identidade nem contato; aviso deve dizer para não compartilhar. Validade proposta30dias não se confunde com os48h de cadastro atual.
- Sem prova de contato não existe recuperação automática nem mensagem externa; atendimento depende de a pessoa guardar e revisitar o link. Isso é limitação explícita da versão mínima.
- Autodeclarações e referência manual não são evidência autenticada do provedor. Estado operacional encerrado não pode contaminar o cadastro, métricas de aprovação ou credenciais.
- Contadores por IP locais reduzem abuso, mas não substituem limite distribuído por origem. Limite global protege armazenamento sem enumerar e-mails; a equipe deve ajustar valores com tráfego observado.
- Retenção exige integração da manutenção existente antes da liberação; aviso não pode prometer purga ainda ausente. Integração078 deve preservar tratamento restrito de contato e histórico.

Revisão de construção do coordenador: direção mínima aceita; validar especialmente prazo do segredo e encaixe da retenção durante o RED. Não atribuir aceite do usuário aos detalhes escolhidos pelo implementador.
