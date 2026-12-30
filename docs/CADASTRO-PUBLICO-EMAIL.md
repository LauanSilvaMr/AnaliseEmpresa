# Cadastro público e código por e-mail

## Diagnóstico e correção

A API e o worker independente tinham portas padrão diferentes: 55432 e 5432.
Sem DB_PORT explícita, o processo de entrega podia consultar outro servidor ou
não conectar, enquanto a API persistia normalmente a solicitação. O worker agora
herda a porta da mesma configuração da API, mantendo o papel app_worker.
`npm start` inicia somente HTTP; é necessário iniciar o worker ou usar o modo integrado.
Não foi inspecionado nenhum banco operacional. A divergência foi reproduzida em teste de configuração; no .env.local encontrado, DB_PORT já estava explícita. Portanto, ela não prova a causa de um incidente operacional. Não havia processo HTTP integrado ou worker independente ativo nesta sessão. O teste descartável confirmou que o cadastro fica na fila até executar o worker e que o provedor aceita o envio quando ele a processa.

O transporte já selecionava o template publicado `adtis-validacao-cadastro`
com CODE e LOGO_URL. Foram preservados remetente, templates personalizados,
criptografia, expiração, limites, uso único e aprovação administrativa.
O reenvio agora responde 429 enquanto o worker detém uma lease ativa, sem
consumir a cota nem anunciar uma troca de código que não ocorreu. Após o
intervalo, a troca efetiva invalida o código anterior e mantém a deduplicação.
A migração 085 oferece consulta de estado com o segredo de continuação, sem
expor destinatário, código ou identificador do provedor. A tela consulta esse
estado a cada cinco segundos, mascara o endereço e oferece correção e reenvio.
ACCEPTED significa aceite pelo transporte; somente DELIVERED permite anunciar entrega.

## Teste seguro sem envio real

Pré-requisitos: Node 22, Docker, OpenSSL e imagem postgres:18-bookworm. As suítes criam e
removem contêineres próprios, com tmpfs, sem rede, sem volumes e sem portas.
Não usam o banco indicado em .env.local.

```bash
npm ci
npx playwright install chromium
docker pull postgres:18-bookworm
npm run test:email
npm run test:registration:inline:isolated
npm run test:registration:safety:isolated
npm run test:email:isolated
node scripts/test-v2-disposable.mjs --worker-cli-only
```

A suíte de cadastro abre o formulário real em Chromium (390 e 1440 px), persiste
no PostgreSQL, passa pela fila e pelo worker com o transporte Resend controlado,
confere o endereço e as variáveis, provoca HTTP 503, verifica a falha na tela,
reenvia na mesma solicitação e comprova aceite sem anunciar entrega.
As suítes verificam código incorreto, expirado, reutilizado, limites, revogação
do código anterior, repetição de reenvio, leases e recibos assinados.
O teste worker-cli-only executa o entry point real scripts/delivery-worker.mjs,
com TLS e papel app_worker, e verifica o heartbeat no mesmo PostgreSQL da API,
além do encerramento por SIGTERM. Não envia e-mail externo.

Artefatos locais ficam em docs/testes-isolados/run-*; não publicar códigos ou segredos.

## Servidor e worker no computador

Use uma instalação local de homologação já preparada e migrada. Confira o
alvo antes de aplicar migrações: os comandos abaixo escrevem no banco configurado.
Nunca execute db:migrate contra um banco operacional para este teste.

Defina em .env.local (arquivo ignorado pelo Git):

- DB_HOST, DB_PORT e DB_NAME: exatamente os mesmos para API e worker.
- DB_APP_PASSWORD, DB_AUTH_PASSWORD e DB_WORKER_PASSWORD: papéis separados.
- DB_CA_PATH ou DB_CA_CERT, e DB_TLS_SERVERNAME quando necessário: TLS do PostgreSQL.
- APP_ORIGIN=http://localhost:3000 e PORT=3000.
- ADTIS_DELIVERY_KEY: segredo hexadecimal de 32 bytes, compartilhado por API e worker.
- ADTIS_MFA_KEY: chave da instalação para o restante do fluxo de identidade.
- EMAIL_PROVIDER=resend, RESEND_API_KEY: chave privada válida.
- RESEND_FROM: preserve o remetente autorizado da instalação.
- RESEND_ALLOWED_DOMAINS: domínio autorizado desse remetente.
- RESEND_REGISTRATION_TEMPLATE_ID=adtis-validacao-cadastro.
- EMAIL_LOCAL_RECIPIENTS: somente endereços explicitamente autorizados para teste.
- ADTIS_EMBEDDED_EMAIL_WORKER: deixe ausente para escolher o modo pelos comandos.
- RESEND_WEBHOOK_SECRET: segredo de assinatura, somente na API, para recibos reais.

Não habilite RESEND_REGISTRATION_USE_HTML se desejar o template publicado.
O template padrão recebe CODE e LOGO_URL; templates personalizados conservam
seu contrato anterior (CODE). Não substitua o remetente por um endereço de teste arbitrário.

```bash
npm run db:migrate
npm run db:migrate:analytics
npm run build
npm run start:with-email
```

Abra http://localhost:3000/pages/acesso.html?mode=register e preencha o e-mail
explicitamente autorizado. Alternativamente, use dois terminais na mesma pasta,
com a mesma configuração (sem worker integrado habilitado):

```bash
# Terminal 1
npm start
# Terminal 2
npm run worker:delivery
```

O worker carrega .env.local pelo mesmo módulo da API. Confira o evento
DELIVERY_WORKER_STARTED e o heartbeat administrativo. Logs não contêm códigos.
O processo não deve ser iniciado apenas com npm start quando se espera entrega.

## Aceite real e entrega real: pendências

Foi autorizado nesta conversa um único envio real ao endereço informado pelo
usuário. Executado pelo formulário real, em PostgreSQL descartável, com o worker
app_worker e o template publicado (CODE e LOGO_URL):

- POST /emails: HTTP 200, uma única requisição externa, aceite persistido como ACCEPTED.
- Confirmação de entrega: pendente. GET /emails/{id} retornou HTTP 401 com a chave disponível.
- Webhook HTTPS: ausente no runtime descartável; nenhum recibo real foi persistido.
- Após o envio, a asserção da nova consulta de status encontrou falta de permissão
  no allowlist de runtime. A lista foi corrigida e a consulta foi revalidada pelas
  suítes controladas, sem consumir outra autorização de envio real.

Evidência local: docs/testes-isolados/run-2026-12-03T19-21-48.364Z-ae78de0c/authorized-registration-result.json.
Não inclui código, token, destinatário nem credenciais. O aceite real confirma
que a chave, o remetente e o template usados foram aceitos pelo Resend.
A leitura do estado exige credencial com permissão de leitura; a chave disponível
não autorizou essa consulta. Não foi alterada sua permissão.

O teste manual é separado de CI e exige ADTIS_AUTHORIZED_TEST_RECIPIENT e
`node scripts/test-v2-disposable.mjs --authorized-registration-only`.
Um lock exclusivo em .local/authorized-registration impede repetir o envio da
mesma autorização. Não remova o lock para repetir o envio sem nova autorização.

Para confirmar entrega via aplicação é necessário webhook HTTPS acessível em
/api/webhooks/resend, cadastrado no Resend com o segredo correspondente e eventos
de entrega, adiamento, devolução, reclamação e supressão. Não foi criado webhook,
túnel ou deploy nesta execução. Sem recibo assinado, a tela permanece no aceite,
mesmo que a mensagem apareça na caixa postal.

Referências: [templates e variáveis](https://github.com/resend/resend-skills/blob/main/skills/resend/references/templates.md),
[recibos de entrega](https://github.com/resend/resend-skills/blob/main/skills/resend/references/webhooks.md).

## Resultado da regressão ampliada

`npm test`: 420 aprovados, 8 ignorados, zero falhas.
`npm run test:email`: 49 aprovados.
A suíte ampla `npm run test:registration:isolated` passou pelos testes de sessão,
confirmação e aprovação administrativa, mas parou em timeout na visualização
responsiva do modal administrativo (tests/v2-registration-sessions.mjs:652,
texto da organização declarada). Não é registrada como totalmente aprovada.
As suítes específicas de cadastro inline, segurança, recibos e worker são
executadas separadamente para não esconder esse limite da regressão ampliada.
