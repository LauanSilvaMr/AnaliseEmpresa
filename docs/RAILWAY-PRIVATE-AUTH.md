# ADTIS — testes privados na Railway

Atualização de 11/11/2026: as migrações e a autenticação foram posteriormente validadas somente no Docker descartável PostgreSQL 18.6. Consulte [o relatório da validação](VALIDACAO-PG18-DESCARTAVEL.md), incluindo a correção de privilégios PUBLIC. As observações abaixo sobre ausência de execução referem-se à etapa anterior de implementação; a Railway continua sem acesso ou alteração nesta etapa.

Implementação preparada na branch feat/railway-test-auth. Nenhuma migração, seed, criação de papel, provisionamento, acesso aos bancos ou implantação foi executada durante este trabalho.

## Variáveis

Runtime Node 22: `NODE_ENV=production`, `AUTH_MODE=admin`, `APP_ORIGIN=https://<origem-exata-sem-barra-final>`, `PORT` fornecida pela Railway, `HOST=0.0.0.0` no container.

Banco: `DB_HOST`, `DB_PORT` (normalmente 5432), `DB_NAME`, `DB_APP_PASSWORD` para app_api e `DB_AUTH_PASSWORD` para app_auth. Não usar credenciais de proprietário na API. Gerar senhas independentes com 32 bytes aleatórios em hexadecimal, fora do código. `DATABASE_URL`, PGUSER e PGPASSWORD não são usados: definir explicitamente as variáveis DB_* evita conectar como proprietário por engano.

TLS sempre verifica certificado e hostname. Usar `DB_CA_CERT` (PEM, aceita \n) ou `DB_CA_PATH` (arquivo montado); `DB_TLS_SERVERNAME` quando o hostname do certificado difere do endereço de conexão. Sem CA personalizada usa a confiança do sistema. O endpoint PostgreSQL escolhido deve oferecer TLS com certificado verificável; não existe fallback para conexão sem TLS ou rejectUnauthorized=false.

Preparação futura pelo operador, somente depois de autorização para modificar o banco de testes: `DB_ADMIN_USER`, `DB_ADMIN_PASSWORD`, além das variáveis acima, para `node scripts/migrate.mjs`. O runner prepara app_auth e migrações 001–013 em transação. Não executar contra o PostgreSQL local. Nenhuma migração roda no start ou build.

Depois das migrações, a ação explícita `node scripts/provision-admin.mjs --apply` recebe `ADMIN_PASSWORD` do ambiente secreto (mínimo 12 caracteres, máximo 1024 bytes), cria somente lsnADMIN se ausente, guarda scrypt e revoga sessões anteriores. Não altera perfis existentes incompatíveis e não roda seed. Remover ADMIN_PASSWORD e credenciais administrativas do runtime após a preparação.

## Autenticação

POST /api/auth/login recebe {username,password}; GET /api/session retorna perfil; POST /api/auth/logout revoga a sessão. Mutações exigem Origin exatamente igual a APP_ORIGIN. Cookie hospedado __Host-adtis_session: Secure, HttpOnly, SameSite=Strict, Path=/, sem Domain, duração 15 minutos. Banco recebe SHA-256 do token aleatório de 32 bytes. Contas desativadas, sem ADMIN ou sessões expiradas/revogadas não autorizam requisições. Login tem limite global de 10 tentativas por minuto por processo, apropriado para instância única de testes privados; não configurar réplicas sem rate limiter compartilhado. Erros de credenciais são genéricos.

app_auth não recebe acesso às tabelas; somente USAGE no schema e EXECUTE em quatro funções de autenticação. As funções SECURITY DEFINER têm search_path fixo e nomes de tabelas qualificados. app_api não executa essas funções após os grants gerais do runner. app_migrator é proprietário NOLOGIN. A limpeza de sessões fica reservada ao operador.

Railway, Vercel e NODE_ENV=production forçam autenticação real mesmo com DEMO_MODE=true. A prévia estática continua separada e o build integrado força VITE_STATIC_DEMO=false. O frontend integrado exige login real; a antiga API demonstrativa local permanece disponível somente fora de ambiente hospedado para ferramentas de desenvolvimento.

## Validação e limites

`npm run test:auth`: scrypt, credenciais incorretas, hash de token, persistência simulada entre instâncias, expiração, logout, conta desativada, perfil inadequado, cookies, TLS, bloqueio da demonstração, origem HTTP e limitação de login. Usa banco simulado e requisições em memória, sem abrir portas ou conectar ao PostgreSQL.

`npm test`: regressões locais sem banco. `npm run build`: build integrado preservando arquivos anteriores de dist (emptyOutDir=false), conforme restrição desta tarefa. Para release futura, compilar em checkout/container limpo, evitando assets antigos no pacote.

Não foram executados testes com PostgreSQL real, Docker ou Railway. A compatibilidade SQL e os privilégios precisam ser verificados futuramente em banco descartável PostgreSQL 18 autorizado. A validação de execução atual cobre o handler HTTP e seus controles em memória.

Não criar domínio público nem habilitar exposição pública para o teste. A rede privada Railway não oferece acesso direto ao navegador do operador: providenciar acesso privado autorizado (VPN/túnel/reverse proxy privado com HTTPS) antes do uso. APP_ORIGIN deve corresponder ao endereço privado efetivamente usado. Nenhuma configuração de rede foi alterada aqui.

Referências: https://node-postgres.com/features/ssl e https://www.postgresql.org/docs/18/sql-createfunction.html .

Resultado desta sessão: build e testes de autenticação aprovados; 13 arquivos de regressão aprovados inicialmente. O harness session-client foi corrigido para resolver o import de uuid ao carregar o cliente via data URL, e recebeu teste que impede reconexão administrativa pela demonstração. `npm test` encontra três falhas já existentes em tests/data.test.js: fixtures esperam avaliações publicadas, mas published() as filtra; src/data.js e esse teste não foram alterados nesta tarefa.
