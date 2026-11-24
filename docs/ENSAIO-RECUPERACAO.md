# Ensaio de recuperação do PostgreSQL — ADTIS 2.0

O teste `tests/v2-backup-recovery.mjs` é executado depois do teste de navegador em `npm run test:ui:isolated`. Ele exige o ID integral de um contêiner criado pelo executor descartável (rede desativada, nenhum volume, nenhum porto publicado). O dump customizado permanece em /tmp desse contêiner. A restauração ocorre em uma base nova com nome aleatório, usando template0, em transação única. Não utiliza .env, DATABASE_URL ou a base operacional.

Compara contagens e hashes de nove tabelas, incluindo migrações, avaliações DISEC, registros empresariais, contas, concessões, tarefas e documentos. Confere RLS, políticas e metadados de funções SECURITY DEFINER, e confirma que a origem não mudou. Os hashes não são publicados e a cópia sintética é descartada.

## Limites
- O exercício é lógico, na mesma instância descartável, com os papéis já criados. Não prova restauração em servidor novo, recuperação pontual de WAL, replicação ou o RTO/RPO de produção.
- Não restaura os objetos físicos anexados, nem segredos externos. Para produção, backup de arquivos privados, papéis, configuração e chaves deve ser tratado separadamente, com teste de recuperação em infraestrutura isolada e acesso restrito.
- Não executar comandos de restauração sobre banco operacional. A ativação de serviços, implantação e política real de backups exigem aprovação e configuração específica.
