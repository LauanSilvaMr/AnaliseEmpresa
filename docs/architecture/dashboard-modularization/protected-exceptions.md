# Exceções autorizadas ao manifesto protegido

O `protected-baseline.json` congela 140 arquivos. Cada linha abaixo registra uma alteração autorizada
explicitamente pelo responsável, com o hash atualizado no manifesto.

## 2026-12-07 · Gestão de Pessoas: "convite" passa a ser "Adicionar pessoa"

Autorização: pedido do responsável ("remova a parte de convite e transforme em adicionar, pois só quem
pode adicionar é o superadmin"), com liberação explícita para alterar os arquivos da Gestão de Pessoas.

Arquivos com hash atualizado (somente textos de interface):

- `frontend/pages/gestao-pessoas.html`
- `frontend/src/panels/gestao-pessoas/scripts/script-03.js`
- `frontend/src/panels/gestao-pessoas/scripts/script-06.js`
- `frontend/src/panels/gestao-pessoas/scripts/script-18.js`
- `frontend/src/panels/gestao-pessoas/scripts/script-20.js`
- `frontend/src/panels/gestao-pessoas/scripts/script-23.js`

Fora do manifesto, no mesmo pedido: `db/093_superadmin_supervised_invitation.sql` (aditiva: o Superadmin
pode indicar o admin delegado que supervisiona a pessoa adicionada), `db/runtime-grants.sql`,
`scripts/migration-catalog.mjs`, `server/app.mjs` (código INVALID_SUPERVISOR), `frontend/src/integrations/live.js` (botão e seção visíveis só ao
Superadmin) e `server/access-api.mjs` (cadastro de pessoa interna exige `superadmin.manage`; convites do
Portal Empresa seguem como antes). Cópias anteriores: `docs/testes-isolados/manual-1796645146482/gestao-pessoas-antes/`.
