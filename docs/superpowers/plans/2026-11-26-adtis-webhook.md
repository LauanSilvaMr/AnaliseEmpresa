# Resend: histórico e convergência de recibos

> Execução inline com superpowers:executing-plans, autorizada pela missão institucional; continuar sem novas confirmações para decisões técnicas reversíveis.

**Objetivo:** persistir eventos assinados e reconciliar recibos fora de ordem na arquitetura existente.
**Especificação:** `docs/superpowers/specs/2026-11-26-adtis-webhook-design.md`.
**Restrições:** branch única da missão; sem Actions/deploy/DNS/env real/envio externo; nenhum DDL no banco existente; novas migrações apenas. Retenção 30 dias, limpeza máxima de 200 registros por heartbeat.

## Tarefa 1: recibos duráveis

- [x] Escrever `tests/v2-resend-history.mjs` e executar `node scripts/test-v2-disposable.mjs --resend-history-only`: RED 503 no evento anterior ao aceite.
- [x] Adicionar `db/070_resend_webhook_history.sql`: `identity.record_resend_event(event_id text,payload_hash text,message uuid,receipt_state text,occurred_at timestamptz) RETURNS boolean`; tabela RLS `resend_webhook_event`; serialização por mensagem nos dois caminhos, pendências aplicadas no aceite e precedência sem regressão temporal. Função de recibo anterior privada.
- [x] Registrar migração nos catálogos Node/psql e grants. Endpoint deve encaminhar ID e SHA256 dos bytes brutos; 200 somente após persistência. Assinatura/payload inválidos não persistem.
- [x] Ampliar monitor existente com `delivery.webhookHistory` agregado: pending/applied/ignored/lastReceivedAt/retentionDays; conservar environment.read. Interface administrativa usa os mesmos campos, sem detalhes pessoais.
- [x] GREEN no teste HTTP/worker/PostgreSQL: entrega antecipada, oito replays concorrentes sem duplicação, mesmo ID/outro hash 409, bounce/reclamação antigos prevalecem, estado menor ignorado, assinaturas alteradas/expiradas 401, eventos irrelevantes ignorados, grants privados e retenção.
- [x] Executar `npm test`, `npm run test:email:isolated` e instaladores descartáveis PG16/18; esperado PASS. Registrar falhas encontradas sem relaxar controles.
- [x] Revisar locks, deadlocks, input inválido e exceções; atualizar progresso/API e commit/push incremental via GitHub com expected_sha.

Foco de revisão: corrida webhook/worker em transações distintas; colisão de ID com corpo diferente; gravidade maior com timestamp antigo; replay após limpeza; ausência de vínculo/worker nunca confirmado. Não persistir corpo bruto, destinatários ou tokens e não presumir que entrega confirma leitura ou aprovação de conta.

Publicado via GitHub em 73da1ca, árvore e parent confirmados, fast-forward na branch autorizada.
