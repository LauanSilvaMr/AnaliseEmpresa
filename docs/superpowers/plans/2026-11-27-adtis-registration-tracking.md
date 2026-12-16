# Acompanhamento da própria solicitação — plano

> Execução inline com superpowers:executing-plans; autonomia da missão, branch única e restrições de infraestrutura preservadas.

**Objetivo:** permitir acompanhar com segurança uma solicitação concluída sem abrir acesso ao sistema.
**Arquitetura:** continuação existente, SHA256 e função SQL restrita; POST público de leitura própria e página de acesso existente. Sem identidade/sessão paralela.
**Stack:** Node ESM, PostgreSQL16/18, JavaScript nativo e Playwright.
**Spec:** docs/superpowers/specs/2026-11-27-adtis-registration-tracking.md.

## Restrições

Somente feat/adtis-v2-functional-completion-superpowers; sem nova branch, PR, Actions, merge, deploy ou force push. Preservar .env.local, credenciais, lsnADMIN e banco existente na065. DDL/testes destrutivos somente no runner descartável, rede none/tmpfs/sem volumes. Migração nova074, sem editar migrações aplicadas.

## Foco de revisão

- Token decoy/não consumido não revela estado de outra identidade.
- Consentimento, prova consumida e vínculos devem ser exigidos pelo SQL, não só API.
- Consulta não divulga PII, justificativa interna ou estado de conta/permissões.
- Expiração/revogação e métodos/shape/origem inválidos falham fechados.
- Segredo e conteúdo não ficam em storage, URL após leitura, página restaurada ou resposta tardia.

## Tarefa1 — consulta restrita e apresentação

Arquivos: criar db/074_registration_own_status.sql; acrescentar catálogo scripts/migration-catalog.mjs, db/self-hosted/10-aplicar-schema.sql e grant runtime-grants; server/access-api.mjs recebe status; frontend/src/access/access.js mantém conclusão e implementa retomada; frontend/src/integrations/live.js acrescenta link do login. Testes em tests/v2-inline-registration.mjs, tests/access-ui.test.mjs e testes dedicados se necessários. Documentar API/OpenAPI e evidências.

- [x] Escrever testes SQL/HTTP e navegador para o contrato da spec; executar RED com função/endpoint ausente, apenas após terminar runners que compartilham dist.
- [x] Implementar função própria e endpoint sem dados extras; GREEN dos negativos, paridade e ausência de mutações.
- [x] Implementar UI na página existente; RED/GREEN de link, fragmento, estados e limpeza, 1440/390; preservar cadastro/OTP/recuperação e estilos.
- [x] npm test/build; cadastro/segurança/acesso/UI afetados e paridade PG16/18 em sequência; revisão independente.
- [x] Atualizar progresso/matrizes e publicar commit/push com confirmação remota, sem upgrade do banco existente.

Interfaces: own_registration_status(text) retornaNULL ou os seis campos da spec; POST identity/registration/status uniformiza422; UI nunca autoriza por protocolo. Validade é a original, sem token novo nem extensão silenciosa. Aprovação não cria papel. Complemento e recuperação posterior não fazem parte deste incremento.

Evidência final:326principais; tracking run-2026-11-27T16-43-55.953Z-baa958ee; paridadePG16/18 run-2026-11-27T16-44-40.222Z-25dc4bb5 / run-2026-11-27T16-44-40.218Z-03df98bb (2203/2832objetos); CAPTURE real run-2026-11-27T16-44-53.162Z-e5aa13fd; cadastro/inline/segurança run-2026-11-27T16-45-24.473Z-faafd14e; acesso run-2026-11-27T16-46-55.816Z-70f07ed0. TodosPASS com descarte. Capturas1440/390 inspecionadas; revisão independente sem achados. Publicação incremental desta entrega preparada após verificações, confirmação remota no relatório.
