# Solicitação operacional de caixa ADTIS Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Registrar e acompanhar uma demanda de caixa institucional sem criar identidade, caixa ou acesso.

**Architecture:** Migração077 guarda pedido operacional independente, capacidade aleatória própria e histórico. Handlers separados expõem POST público restrito e revisão administrativa governada; página pública autônoma e módulo administrativo seguem a infraestrutura existente. Notificações internas usam MAILBOX_REQUEST; eventual transporte externo pertence exclusivamente à078.

**Tech Stack:** Node.js22, módulos JavaScript nativos, PostgreSQL16/18, HTML/CSS e runner descartável existente.

**Spec:** docs/superpowers/specs/2026-11-27-adtis-mailbox-request-design.md

## Global Constraints

- Não criar app_user/principal/registration/access_token/credencial/sessão/permissão para solicitante.
- Não afirmar existência, disponibilidade ou criação da caixa por registro manual, nem substituir OTP/cadastro posterior.
- Não enviar e-mail externo, provisionar Google, acessar .env/banco local/Docker, rodar build/testes, fazer branch/commit/push/PR/deploy.
- Subagente só altera077, módulos mailbox-request novos, frontend mailbox novo, spec/plano e testes novos; coordenador integra arquivos compartilhados, grants/catálogos e executa verificações.
- Gate RED central observado e implementação liberada pelo coordenador; build/SQL/HTTP/browser permanecem sob execução central.
- Segredo256bits só em memória/fragmento→POST; persistir exclusivamente SHA256, preparar30min sem PII, acompanhar30dias após submit.
- Nome2–100, organização2–150, finalidade12–500, e-mail externo opcional até254 com consentimento específico; aviso versão2026-11-27.
- Contato permanece não verificado e nunca é destinatário de envio neste incremento.
- account.read + superadmin.manage para leitura; account.review + superadmin.manage + recent() para todas as mutações/replay.

## Review Focus

- Retry após resposta perdida preserva o próprio protocolo sem guardar segredo recuperável nem duplicar tarefa.
- Contato/alias igual de outro pedido nunca dá acesso a seu estado, histórico ou protocolo.
- Revogação de autoridade/reautenticação vale também para resposta administrativa em cache.
- Resposta concorrente não duplica complemento, evento ou notificação; resposta diferente posterior falha.
- Expiração/pagehide/resposta assíncrona antiga não deixa dados privados visíveis ou reabre autoridade.

---

### Task1: Gate RED e contrato persistente

**Files:**
- Create: `tests/v2-mailbox-requests.mjs`
- Create after RED: `db/077_mailbox_request.sql`

**Interfaces:**
- Consumes: `testRuntime(id)`/HTTP existentes; identidade atual e helpers `identity.actor/can/recent/require_permission`, workflow.notification.
- Produces: tabelas privadas mailbox_request/mailbox_request_event/mailbox_request_complement/mailbox_request_admission; funções SQL da spec; helper `identity.can_read_mailbox_request(uuid)`.

- [x] Escrever teste real: primeiro POST prepare espera202 e digest isolado; executar ainda é proibido para este subagente.
- [x] Coordenador executou teste via runner descartável e confirmou RED401 de rota pública ausente (202 esperado), sem erro de fixture/import.
- [x] Recebida liberação explícita de implementação do coordenador.
- [ ] Criar077 com RLS forçada/owner-only/revokes, geração de id/protocolo e autoridade own-only; validar fields jsonb estritos também em SQL.
- [ ] Consumir DRAFT atomicamente; repetir mesmo hash+segredo retorna mesmo resultado; hash diferente falha409. Não inserir nenhuma tabela de identidade existente.
- [ ] Implementar máquina de estados/transições estritas, revisão/trava, pergunta/resposta/cancelamento, retirada e evidência manual; `request` registra somente referência técnica na auditoria.
- [ ] Implementar listagem limitada/detalhe minimizado, possível duplicidade privada e helper de leitura de notificação; notificar superadmins atuais com dedupe sem PII.
- [ ] Coordenador integra077/grants e executa teste focado; resultado esperado PASS dos checks persistentes sem mudança em contagens de identidade/OTP/entrega.

### Task2: Handlers e política HTTP

**Files:**
- Create: `server/mailbox-request-model.mjs`
- Create: `server/mailbox-request-api.mjs`
- Create: `server/mailbox-request-admin-api.mjs`
- Test: `tests/v2-mailbox-requests.mjs`

**Interfaces:**
- Produces: `handleMailboxRequest({path,req,res,reply,bodyOf,requestId}) -> Promise<boolean>` e `handleMailboxRequestAdmin({path,req,res,actor,reply,bodyOf,requestId}) -> Promise<boolean>`.
- Model: `validateMailboxRequest(body) -> canonicalFields`, `mailboxRequestHash(fields) -> hex64`, `mailboxTokenDigest(token) -> hex64`.
- Routes: público prepare/submit/status/reply/withdraw sob `/api/identity/mailbox-request`; administrativo GET `/api/identity/mailbox-requests[/:id]` e POST `/:id/action`.

- [ ] Implementar shape/tipos/faixas/normalização e formato estrito do segredo; prepare usa randomBytes32; não usar delivery key nem gerar código OTP.
- [ ] Handler público só V2, POST, rate limits definidos na spec; erro INVALID_TOKEN uniforme; reply e withdraw aceitam só capacidade+revisão/campos próprios.
- [ ] Handler admin usa transaction/mutation, valida action/fields por allowlist e retorna Idempotency-Replayed no replay. Dados em cache exigem autorização atual/reautenticação, que coordenador integra também em cached_response/routeContract.
- [ ] Coordenador conecta dispatch após origem/limites e antes de sessão no público; conecta contrato administrativo fechado.
- [ ] Coordenador roda negativos de origem, shape, consentimento, expiração, acesso por segredo alheio e replay após recent_auth vencida. Esperado códigos401/403/409/422 corretos sem efeitos parciais.

### Task3: Página pública e módulo administrativo

**Files:**
- Create: `frontend/pages/caixa-institucional.html`
- Create: `frontend/src/access/mailbox.js`
- Create: `frontend/src/access/mailbox.css`
- Create: `frontend/src/admin/mailbox-requests.js`
- Create additional tests after first gate: `tests/mailbox-ui.test.mjs`, `tests/v2-mailbox-requests-browser.mjs`

**Interfaces:**
- Página standalone com title/detail/content/error; sem dependência de access.js.
- Parser `parseMailboxTrackingLink(hash) -> token|null`; textos `mailboxStateCopy(state) -> {label,help}` sem afirmar provisionamento.
- Admin `renderMailboxRequests({api,panel,node,label,button,can,isCurrent,refresh,notify,setBusy}) -> Promise<void>` seguindo integrations.js. `api(path,body?)` gerencia sessão/reauth/idempotência existentes.

- [ ] Escrever testes de parser/textos e fluxo de navegador antes do respectivo código; coordenador observa RED.
- [ ] Formulário obtém prepare no envio e mantém segredo em memória antes de submit; retry idêntico usa a mesma capacidade. Mostrar link/protocolo e distinção de caixa versus pedido.
- [ ] Implementar status/complemento/retirada, fragmento removido, ausência de storage, textContent, descarte de callbacks e limpeza pagehide; botão de nova tentativa preserva autoridade apenas em memória.
- [ ] Implementar listagem/detalhe/histórico, consentimentos e contato Não verificado; formulário por ação elegível, responsável interno e evidência externa manual; nenhuma ação envia mensagem.
- [ ] Coordenador integra entradas e roda browser1440/390/teclado, XSS e gate de resposta real atrasada após pagehide. Esperado nenhum segredo/PII reaparece e estados finais permanecem honestos.

### Task4: Integração central e verificação final

**Files owned by coordinator:** dispatch/routeContract/cached_response; grants/catálogos/instaladores; entradas acesso/admin;078 notificações/manutenção e documentação operacional.

- [ ] Coordenador integra kind MAILBOX_REQUEST e target para novo detalhe com can_read_mailbox_request; não reutilizar abertura de cadastro pelo mesmo UUID.
- [ ] Conectar retenção90dias após fechamento e rascunho24h a manutenção existente, sem worker próprio; manter aviso fiel ao que foi de fato integrado.
- [ ] Executar teste focado completo e browser; regressões de cadastro OTP, acompanhamento/complemento, MFA e identidade; instaladores16/18 somente pelo runner descartável.
- [ ] Revisar evidências e riscos, especialmente replay revogado, contato não comprovado e inexistência de provisionamento externo; registrar limites sem alegar homologação Google.

Implementação077/modelos/handlers/página pública/admin entregues para integração central. O teste focal inclui SQL/HTTP e navegador1440/390, descarte pagehide/resposta tardia; testes puros em tests/mailbox-ui.test.mjs. Nenhum teste, build, SQL ou Docker foi executado pelo implementador desta frente. As caixas de validação continuam abertas até evidência central. Retenção privada identity.purge_mailbox_request_data() com lotes máximos100; a078 deve conectá-la ao heartbeat existente.
