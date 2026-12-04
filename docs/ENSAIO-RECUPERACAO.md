# Ensaio de recuperação do PostgreSQL — ADTIS 2.0

O teste `tests/v2-backup-recovery.mjs` é executado depois do teste de navegador em `npm run test:ui:isolated`. Ele exige o ID integral de um contêiner criado pelo executor descartável (rede desativada, nenhum volume, nenhum porto publicado). O dump customizado permanece em /tmp desse contêiner. A restauração ocorre em uma base nova com nome aleatório, usando template0, em transação única. Não utiliza .env, DATABASE_URL ou a base operacional.

Compara contagens e hashes de 14 tabelas, incluindo migrações, avaliações DISEC, registros empresariais, contas, concessões, tarefas e documentos. Confere RLS, políticas e metadados de funções SECURITY DEFINER, e confirma que a origem não mudou. Os hashes não são publicados e a cópia sintética é descartada.

## Limites
- O exercício é lógico, na mesma instância descartável, com os papéis já criados. Não prova restauração em servidor novo, recuperação pontual de WAL, replicação ou o RTO/RPO de produção.
- O ensaio físico separado usa o upload sintético do teste de navegador, verifica tamanho e SHA-256 contra metadados PostgreSQL, copia para diretórios privados de backup e restauração, detecta corrupção e confere a origem. Não prova restauração conjunta consistente de banco e objetos em outro servidor, scanner real, criptografia, segredos externos ou recuperação de todos os anexos. Para produção, definir estratégia conjunta, controle de acesso, retenção, RPO/RTO e ensaios isolados.
- Não executar comandos de restauração sobre banco operacional. A ativação de serviços, implantação e política real de backups exigem aprovação e configuração específica.

## Atualização — fase 27.6

Baseline: 3566f4e41ae3fd264a281e3e09aaa1b04dfd2c71; CI [45379990748](https://github.com/LauanSilvaMr/AnaliseEmpresa/actions/runs/45379990748): 136/136 testes Node e 4/5 jobs. PostgreSQL 16 local voltou a passar; falha anterior de conexão não reproduzida, causa definitiva não comprovada. O cenário de permissões falhou na leitura de engajamento do ANALISTA: db/024_portfolio_responsibility.sql exige, além da capacidade, vínculo de carteira ou revisão/análise. O teste agora exige negativa antes do vínculo, cria carteira sintética e mantém a expectativa de leitura autorizada. Nenhum controle de autorização foi relaxado.

O ensaio SQL passa a incluir captacao.attachment, captacao.submission, identity.portfolio, workflow.company_message e workflow.company_opportunity. Compara ainda definições e validade de constraints e índices, e inclui o schema captacao na verificação RLS/ACL/políticas/funções. Exige metadados de anexo do teste anterior. Isso não é auditoria integral de integridade ou otimização de consultas.

O cenário físico verifica uma cópia de arquivo sintético, sem credenciais nem arquivos reais. Scanner simulado CLEAN no upload; a leitura restaurada não certifica nova varredura. A restauração lógica e física são ensaios separados, não uma política de backup de produção. Nenhum comando foi executado contra o banco operacional, nenhuma migração criada, nenhuma alteração de frontend. Context7: Node v22 fs/promises copyFile COPYFILE_EXCL, mkdtemp e SHA-256. Superpowers: análise de logs, reprodução de contrato e verificação. Impeccable: nenhuma alteração visual nesta etapa; launcher não executado. Novo CI necessário.
