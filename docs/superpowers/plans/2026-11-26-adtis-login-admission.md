# Admissão de login por origem — plano

> Execução inline com superpowers:executing-plans; decisões técnicas reversíveis autorizadas pela missão, branch única preservada.

**Objetivo:** impedir que dez tentativas de uma origem bloqueiem login de todas as demais.
**Arquitetura:** createRequestLimiter existente no createApp, dez requisições/minuto por peer TCP, capacidade limitada e relógio injetado. Nenhuma dependência ou migração.
**Spec:** docs/superpowers/specs/2026-11-26-adtis-login-admission.md.

## Tarefa única

- [x] Estender contrato HTTP em tests/auth.test.mjs para duas origens, spoof de cabeçalhos e janela seguinte; executar node --test tests/auth.test.mjs e comprovar RED 429 versus401 na segunda origem.
- [x] Substituir contador global em server/app.mjs pelo limitador existente, mantendo maxRequests10/capacidade2000 e chave TCPpeer.
- [x] GREEN HTTP e npm test; revisão de saturação, enumeração, proxies e escopo; atualizar matriz e publicar commit/push.

Limitações: contagem por processo; peer de proxy pode agrupar clientes; não confiar em cabeçalhos externos. Revisar distribuição e proxies antes de produção. Teste de saturação existente em tests/request-limits.test.mjs continua obrigatório.
