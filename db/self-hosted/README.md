# Instalação PostgreSQL — ADTIS 2.0

Os aplicadores Node (`scripts/migrate.mjs`) e psql (`instalar-postgres.sql`) abrangem 001–065. Não alteram senhas técnicas existentes, não criam contas de exemplo e mantêm `LEGACY_ADMIN_ONLY`. A migração 014 exige o `lsnADMIN` original ativo; uma instalação incompatível aborta transacionalmente. Nunca contorne essa pré-condição com seed demonstrativo.

Em instalação vazia, o operador instala primeiro até 013:

```sh
psql -X -U postgres -d postgres -v adtis_install_through=13 -f db/instalar-postgres.sql
```

Depois configura as conexões de migração e provisiona explicitamente a primeira credencial com `scripts/provision-admin.mjs --apply`. O script usa `ADMIN_PASSWORD` fornecida pelo operador e preserva credencial e sessões quando já existem. Não executar para trocar uma senha existente. Nenhum provisionamento é feito pelo build ou start.

Com a pré-condição atendida, o mesmo instalador aplica o alvo completo (065), inclusive ao atualizar uma instalação 013. Repetir o instalador reconcilia permissões sem reaplicar migrações ou rotacionar senhas. Papéis criados por psql ficam inicialmente NOLOGIN; configurar senhas interativamente e habilitar LOGIN de `app_api` e `app_auth` é uma operação explícita do operador. O runner Node cria esses dois papéis com os segredos de 64 caracteres hexadecimais fornecidos, sem substituir segredos existentes.

`app_auth` executa somente sete funções de autenticação. `app_api` executa a allowlist de domínio e usa RLS. `app_worker` pode executar apenas claim/finalização de entrega e processamento de prazos; não lê tabelas de negócio diretamente. Habilitar LOGIN e senha própria de `app_worker` somente se os workers forem utilizados. `app_migrator` permanece separado e fora do runtime HTTP.

A configuração de exemplo está em `config/api.env.example`. Não guardar segredos em arquivos distribuídos. A ativação de `ENFORCED_V2` depende de homologação completa dos contratos F06 e operação explícita fora da API pública. O teste local não autoriza ativar um ambiente existente.

## Workers e integrações

- `npm run worker:deadlines`: processo independente, usa `DB_HOST`, `DB_NAME` e `DB_WORKER_PASSWORD` explícitos; varredura serial a cada minuto. Trava e unicidade no banco coordenam processos simultâneos e reinícios.
- `npm run worker:delivery`: processo independente com a mesma identidade limitada; requer chave de cifra `ADTIS_DELIVERY_KEY`, origem e um transporte Resend, Brevo ou SMTP. Mensagens usam Message-ID determinístico; leases e retry ficam no banco. Uma queda após aceite SMTP e antes do ACK no banco pode causar reentrega com o mesmo Message-ID; o transporte SMTP não oferece exatamente uma entrega.
- SMTP exige TLS direto ou STARTTLS para hosts externos e autenticação. CA interna opcional por `SMTP_CA_CERT`. A verificação de certificado permanece habilitada. O capturador de testes usa apenas loopback, certificado e credenciais sintéticas.
- Uploads requerem `clamscan` ou `ADTIS_SCANNER_PATH`, armazenamento privado e uma base de assinaturas administrada pelo operador. `ADTIS_SCANNER_DATABASE` seleciona a base. Ausência/erro do scanner retorna indisponibilidade; detecção rejeita e remove o arquivo. Atualizar assinaturas não é efeito de build/start.

## Validação exclusivamente descartável

```sh
rtk npm run test:clamav:prepare
rtk npm run test:isolated
rtk npm run test:compatibility:isolated
rtk npm run test:postgres-installer
rtk npm run local:isolated
```

A preparação do ClamAV extrai pacotes somente em `.local/clamav-engine`, sem instalar serviços no host. Os testes usam uma assinatura sintética controlada, sem certificar atualização da base oficial. Cada runner cria o próprio contêiner PostgreSQL 18 sem rede, portas ou mounts, com dados em tmpfs, valida o ID integral e remove somente a própria instância. SQL usa exclusivamente transporte preso ao ID via `docker exec`.

O instalador é validado com instalação vazia até 013, provisionamento sintético, atualização completa, reaplicação e comparação de objetos/políticas/grants com o runner Node. O binário da revisão original é exercitado separadamente com um adaptador de transporte PostgreSQL isolado. Evidências ficam em diretórios únicos em `docs/testes-isolados/`.

Os scripts demonstrativos antigos não são instaladores v2. `30-admin-opcional.sql` recusa criar a antiga conta marina; `seed.mjs` recusa schema v2. O inicializador `scripts/iniciar-local.sh` usa a sessão sintética descartável e não carrega `.env.docker`.
