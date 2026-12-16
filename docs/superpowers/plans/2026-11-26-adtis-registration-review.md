# Revisão administrativa informada — plano

> Execução inline com superpowers:executing-plans; autonomia da missão e branch única preservadas.

**Objetivo:** mostrar dados de cadastro/verificação/consentimento no fluxo administrativo existente.
**Spec:** docs/superpowers/specs/2026-11-26-adtis-registration-review.md.

- [x] Estender tests/v2-registration-sessions.mjs com estado de prova, consentimento/versões e perfil no Chromium; RED no contrato ausente.
- [x] Migração073 com wrapper de registrations, metadados mínimos e helper privado; catálogos Node/psql. API existente sem novo poder.
- [x] Projetar dados em live.js e mostrar detalhes na fila/decisão; scripts15/16 com fase de segurança e filtros. Preservar estilos/escapes e bloqueios.
- [x] GREEN cadastro/inline/segurança com Chromium desktop/390; npm test/build; paridadePG16/18 e revisão independente.
- [x] Atualizar API/matriz e publicar commit/push incremental.

Revisar prova expirada/revogada/legada ausente, segredo não divulgado, histórico após decisão, cliente com permissão revogada e textos XSS. Sem DDL no banco existente, alteração de credenciais reais ou envio externo.

Evidências finais: cadastro run-2026-11-27T10-59-48.706Z-ee6db63c; UI integral run-2026-11-27T10-55-20.994Z-a05fcfad; npm test325/325; instaladores PG16:2202/PG18:2831. Revisão independente sem achados. Publicação b4d9fd608461994d5d1f051e45c8dff33bbcf05c confirmada no remoto, árvore 1e4efdfe76c26f8195f41b01d0e7abeeb022aa2f, após execução limpa, sem rebuild concorrente.
