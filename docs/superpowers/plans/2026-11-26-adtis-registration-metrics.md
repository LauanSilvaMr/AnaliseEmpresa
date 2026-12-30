# Indicadores de cadastro — plano de implementação

> Executar inline com superpowers:executing-plans, conforme autonomia e branch única da missão.

**Objetivo:** mostrar funil real e aprovação na área administrativa existente, com minimização e autorização.
**Spec:** docs/superpowers/specs/2026-11-26-adtis-registration-metrics.md.
**Arquitetura:** função SQL SECURITY DEFINER privada por padrão, API de leitura autorizada e módulo de apresentação no painel de integrações. Migração072 aditiva, sem tabela nova.

## Tarefa1 — agregação e contrato

- [x] Criar teste HTTP/SQL com coorte determinística: vazio, pendenteemail, verificado, pendenteanálise, aprovado2h, rejeitado, provaexpirada e registro91dias. Executar RED404 na API.
- [x] Adicionar072_registration_metrics.sql com identity.registration_metrics(integer), grants app_api, catálogo Node/psql em72, API e routeContract. Nenhum grant direto novo.
- [x] GREEN incluindo dias inválidos, escopos negados, sem dados pessoais e helpers privados.

## Tarefa2 — apresentação e revisão

- [x] Integrar frontend/src/admin/registration-metrics.js na área existente de integrações. Select7/30/90, vazio/null, loading, erro e cancelamento lógico de respostas atrasadas.
- [x] Chromium desktop/390: valores reais, troca de período, sessão restrita sem requisição, revogação/erro sem valores antigos; capturas e inspeção limitada Impeccable.
- [x] npm test, build, instaladores PG16/18 e regressão afetada; revisar autorização/fórmulas/escopo e documentação; commit/push na branch exclusiva.

Foco: prova expirada, cadastro legado reiniciado, coorte sem denominador, datas inconsistentes e acesso parcial. Sem fakeemail, mudanças de estado ou métricas inventadas.

Verificação final focada: run-2026-11-27T02-29-17.387Z-8957e63c. Instaladores finais16/18:2201/2830 objetos. Revisão independente final sem achados; publicação e regressão ampla registradas na matriz.
