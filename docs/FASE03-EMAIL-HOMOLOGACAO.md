# Fase 03 — homologação do sistema de e-mail

Estado: PARCIAL. Evidência de terminal do operador em 26/11/2026, revisão de referência `a6897027933ec0f05fdd574e9859bb8645e6ee6e`. Não houve execução direta do assistente nem envio externo.

| Verificação | Resultado |
|---|---|
| email:preflight | NOT_CONFIGURED; seleção DEFAULT smtp; SMTP_HOST, SMTP_FROM, APP_ORIGIN, ADTIS_DELIVERY_KEY, DB_HOST, DB_NAME e DB_WORKER_PASSWORD ausentes. pg AVAILABLE; TLS_REQUIRED, sem configuração PEM inválida detectada; banco/conectividade/entrega NOT_CHECKED. |
| test:email:preflight | 16/16, zero falhas, 150,543206 ms. |
| test:email | 14/14, zero falhas, 282,782384 ms; Resend/Brevo simulados, SMTP em transporte local de teste. |
| test:email:isolated | PostgreSQL 18 descartável, network none, mounts [], portas {}, tmpfs; bootstrap 001–065; build 8 páginas/61 scripts. PASS RESEND_RECEIPTS; PASS VERIFIED_REGISTRATION_HTTP_SQL. |

Evidência local: docs/testes-isolados/run-2026-11-26T03-16-13.238Z-de8fbb7d. Os recibos simulados comprovam aceite, adiamento, entrega confirmada por evento e idempotência. O cadastro testado comprova fila, código cifrado, rejeição incorreta, verificação e aprovação pendente. Não comprovam transporte externo nem recebimento real.

Próximos gates: test:registration:isolated (recuperação, ativação, reenvio e sessões conforme cenários executados); verificar configuração local sem revelar valores; preparar banco de homologação autorizado separado do banco legado, preservar credenciais/chaves/volumes; testar contrato TLS app_worker por consulta somente leitura; revisar convites, expiração, limites, tentativas, monitoramento administrativo e confirmar envio/recebimento externo apenas com provedor e caixa autorizados. Não iniciar worker contra fila existente sem autorização. Notificações por e-mail de todos os módulos não estão concluídas (ver docs/EMAIL-PROVEDORES.md); escopo de eventos adicionais será tratado também na fase 24. Não executar Actions, merge ou deploy.

## Segunda rodada — cadastro e isolamento local

Operador executou `test:registration:isolated` com PostgreSQL 18 descartável; migrações 001–065 e 13 cenários PASS, incluindo recuperação assistida de uso único, idempotência, proteção do administrador original, cadastro/revisão/aprovação em três larguras e isolamento de sessões. Evidência: `docs/testes-isolados/run-2026-11-26T12-21-32.541Z-ccc51ef4`. Não houve transporte externo. O checkout não possui .env.local; contêiner adtis-postgres ausente e volume adtis_pgdata existente. adtis-demo-db-1 permanece parado com falha anterior de TLS. Nenhum volume legado pode ser removido ou reaproveitado.

### Perfil explícito para homologação de e-mail (pendente de validação real)

Novo perfil permitido exclusivamente com `--email-homologacao`: contêiner adtis-email-homologacao-db, volume adtis_email_homologacao_pgdata, banco adtis_email_homologacao, porta 55433 publicada apenas em 127.0.0.1, certificados em .local/email-homologacao/certs. O perfil padrão permanece com nomes antigos e suas proteções. O perfil novo recusa configuração de outro perfil, variáveis de conexão/segredos herdados incompatíveis e volume órfão próprio. .env.local somente criado se ausente; o marcador ADTIS_LOCAL_PROFILE separa os perfis. Não executar bootstrap se provisionamento falhar. Não iniciar worker real nesta etapa.

Testes de seleção e incompatibilidade do perfil (4 casos): RED 4 falhas contra implementação vazia, GREEN 4/4 no ambiente Node 22.16.0 do assistente. Docker e PostgreSQL não disponíveis no ambiente do assistente; scripts integrados e novo provisionamento precisam passar no computador do operador antes da homologação. Nenhum banco ou serviço criado remotamente.

### Conflito de porta 55433 e nova tentativa

Operador sincronizou c4e4ab0, executou node --check nos dois scripts e 7/7 testes do perfil e guardas (498,939195 ms). O Docker recusou publicar 127.0.0.1:55433 (status 125); `pg_lsclusters` confirmou PostgreSQL 17 nativo disec_teste em 55433 e main em 5432. Porta 55434 sem listener na consulta do operador. Contêiner da tentativa anterior adtis-email-homologacao-db em created, StartedAt zerado, volume adtis_email_homologacao_pgdata e certificados próprios; .env.local existe com modo 0600. Não se afirma integridade/conteúdo do volume. Para não excluir nem reaproveitar volumes, o perfil explícito usa agora contêiner adtis-email-homologacao-db-55434, volume adtis_email_homologacao_pgdata_55434 e porta 55434. Banco e diretório de certificados permanecem iguais. Recursos da tentativa falha preservados e não devem ser iniciados. O operador pode manter as credenciais, alterando exclusivamente DB_PORT de 55433 para 55434 após backup privado e confirmação do marcador do perfil. Perfil default inalterado; a configuração anterior é recusada. RED 3 falhas/2 passes com perfil antigo; GREEN 5/5 com nova seleção, em cópia local dos dois arquivos (Node 22.16.0). Suíte completa e execução real Docker ainda pendentes no computador do operador. Nenhuma alteração de migrações, volumes, clusters ou serviços externos.

### Terceira rodada — PostgreSQL 16 e contrato TLS

Operador sincronizou efac73e, guardou backup privado de .env.local e alterou somente DB_PORT para 55434. Testes de perfil e guardas: 8/8, zero falhas (578,727682 ms). Duas execuções de db:up -- --email-homologacao retornaram sucesso; contêiner 2219f195acb1 (postgres:16-bookworm) ativo com publicação 127.0.0.1:55434. Primeira tentativa de bootstrap recusou senha fora dos requisitos antes de conectar ao banco. Saída de bootstrap subsequente não fornecida; diagnóstico posterior db:check aprovou 13 verificações, incluindo TLSv1.3, papel API de privilégio mínimo, RLS 13/13 tabelas do escopo, auditoria e proteção DISEC. O diagnóstico confere somente as 13 migrações fundamentais, não comprova catálogo integral. Confirmar as 65 versões exatas no banco e modo ENFORCED_V2 por consulta somente leitura.

Preflight com --database: application CONFIGURED, worker CONFIGURED, pg AVAILABLE, TLS_REQUIRED sem inválidos, database CONTRACT_READY, role_ok/claim_ok/settle_ok/heartbeat_ok/tls_ok todos true. Transporte DEFAULT smtp NOT_CONFIGURED; faltam SMTP_HOST e SMTP_FROM (ou selecionar outro provedor). Conectividade externa e entrega NOT_CHECKED. Nenhum worker real iniciado por estas verificações. Próximos gates: conferência integral do catálogo no PG16, regressão npm test/build, provedor/remetente autorizados, teste controlado de envio e caixa postal, monitoramento e recibos reais (webhook público HTTPS somente em ambiente autorizado). Sem alteração de código, migração ou deploy neste registro.
