# Interface e API em um único serviço

Um único processo Node.js agora entrega a interface compilada e atende todas as rotas `/api`, inclusive `POST /api/registry/cnpj`, na mesma porta e domínio. O navegador usa URLs relativas e não precisa de uma segunda porta ou endereço de backend. O proxy do Vite fica restrito ao desenvolvimento.

## Iniciar no Debian com o banco já configurado

Preserve `.env.local`, certificados e banco existentes. Esta versão exige o catálogo de migrações completo, até 078 (`078_institutional_communications.sql`). A gestão de APIs foi introduzida na 061; recibos de entrega, integração e analítica do Filho e oportunidades exigem as migrações posteriores. Consulte o procedimento de migração antes de iniciar esta versão em um banco existente.

```sh
npm ci
npm run build
APP_ORIGIN=http://localhost:3000 npm start
```

Abra `http://localhost:3000`. Esse comando substitui a execução separada de API e interface. Para persistir a configuração, atualize `APP_ORIGIN` em `.env.local`. Variáveis passadas pelo serviço/terminal têm precedência sobre esse arquivo.

`npm run build` sempre gera a interface integrada à API, mesmo se `VITE_STATIC_DEMO=true` estiver definido. `npm start` recusa iniciar sem esse build e também recusa o resultado de `build:preview`. Assim, a demonstração estática não substitui silenciosamente a interface conectada.

`npm run preview` também usa a inicialização unificada, evitando iniciar somente a interface por engano.

## Configuração da hospedagem

Use servidor ou hospedagem com Node.js 22.13+ e Python 3 com o módulo padrão `resource` em Linux; a versão recomendada é Node.js 24 LTS. Configure o build como `npm ci && npm run build` e a inicialização como `npm start`. Entregue o projeto com `dist`, `server`, `shared`, `scripts`, `db`, `package.json` e as dependências de execução instaladas. Subir somente `dist` para hospedagem estática não inicia a API.

| Variável                                                         | Valor                                                                                   |
| ---------------------------------------------------------------- | --------------------------------------------------------------------------------------- |
| `APP_ORIGIN`                                                     | Endereço usado no navegador, por exemplo `https://analise.exemplo.com`, sem barra final |
| `PORT`                                                           | Porta do serviço unificado; padrão `3000`, ou a fornecida pelo provedor                 |
| `HOST`                                                           | Interface de escuta; padrão `0.0.0.0`; use `127.0.0.1` com proxy local                  |
| `DB_HOST`, `DB_PORT`, `DB_NAME`, `DB_APP_PASSWORD`, `DB_CA_PATH` | Conexão PostgreSQL existente, somente no servidor                                       |

`API_PORT` continua válido para `npm run api`; não seleciona a porta de `npm start`. `APP_ORIGIN` é obrigatório e deve coincidir exatamente com a origem do navegador. O servidor mantém a recusa de mutações vindas de outro domínio. O cookie de sessão recebe `Secure` quando essa origem usa HTTPS.

Em um proxy HTTPS (Nginx ou equivalente), encaminhe **todas as rotas** ao mesmo processo Node. Exemplo dentro do virtual host HTTPS já configurado:

```nginx
location / {
    proxy_pass http://127.0.0.1:3000;
    proxy_http_version 1.1;
    proxy_set_header Host $host;
    proxy_set_header X-Forwarded-Proto $scheme;
    proxy_set_header X-Forwarded-For $proxy_add_x_forwarded_for;
}
```

Nesse caso, configure `HOST=127.0.0.1` e `APP_ORIGIN=https://analise.exemplo.com` no serviço. Não crie uma segunda publicação para `/api`. Use o gerenciador de serviços do servidor para manter `npm start` ativo e reiniciá-lo em caso de falha. A API verifica o isolamento do PostgreSQL antes de abrir a porta: falhas de banco impedem iniciar o sistema inteiro.

O servidor precisa alcançar o PostgreSQL com certificado válido e `https://brasilapi.com.br` para consultas de CNPJ. Unificar a aplicação elimina a dependência de um segundo processo/publicação, mas não elimina indisponibilidade do provedor cadastral. A consulta mantém timeout e opção de cadastro manual.

## Autenticação e site existente

O comando `npm start` seleciona autenticação real V2 (`AUTH_MODE=admin`, `ADTIS_V2_ENABLED=true`, `DEMO_MODE=false`). A prévia estática é separada. Antes da operação pública, configure PostgreSQL com TLS, credenciais, armazenamento, origem HTTPS e execute a homologação integral. A existência do Dockerfile não comprova implantação em produção.

A prévia Sites existente é estática e permanece demonstrativa. Esta alteração prepara o código para hospedagem com Node.js, mas não migra nem publica esse site e não o conecta automaticamente ao PostgreSQL do Debian. Supabase não é necessário: o serviço unificado pode continuar usando o PostgreSQL próprio.

## Verificar

```sh
npm run test:hosting
npm test
npm run test:integration
```

O teste de hospedagem verifica HTML/JS, navegação, HEAD, arquivos ausentes, recusa de caminhos privados e separação de erros da API. A integração com banco descartável serve a interface compilada e testa sessão, consulta CNPJ com provedor simulado e recusa de origem externa na mesma porta. Consulta real depende do acesso do servidor à BrasilAPI.

Validação desta alteração: testes unitários, hospedagem, integração PostgreSQL e prévia estática passaram. No Chromium, a inicialização por `npm start` carregou sessão e dados do banco. Em um servidor de teste integrado, a consulta de CNPJ passou pelo endpoint real da aplicação até o provedor simulado e preencheu o formulário, sem erros JavaScript. Também foram verificadas a recusa do build estático na inicialização e a geração integrada com a variável de demonstração ativada no ambiente. Não houve publicação nem consulta ao provedor externo real.

Após iniciar, abra a aplicação e confira `/api/health` no mesmo endereço. No cadastro, um CNPJ numérico válido deve gerar `POST /api/registry/cnpj` nesse domínio. Não deve haver requisições do navegador para `localhost:3001` nem chamada direta à BrasilAPI.

## Operação em nuvem com a imagem de produção

A imagem contém a interface compilada, a API Node.js, os scripts de migração, Python 3 para o simulador DISEC e os executáveis do ClamAV. Ela executa com usuário sem privilégios, e seu health check consulta `/api/health` na porta configurada. O Docker com BuildKit instala as dependências a partir de `package-lock.json`. Em um ambiente de build cujo proxy requer uma CA própria para o npm, acrescente `--secret id=npm_ca,src=/caminho/ca.pem` ao comando `docker build`. O certificado é montado durante o `npm ci`. Use a imagem identificada pelo digest para promover o mesmo build entre homologação e produção.

```sh
docker build -t adtis:homologacao .
```

O build executa os testes de integração Node–Python do simulador DISEC na etapa operacional, como usuário `node` e sem rede. Os testes utilizam dados sintéticos, não usam credenciais nem banco e são montados temporariamente a partir do estágio de build. Para conferir a configuração sem Docker, execute `node --test tests/docker-runtime.test.mjs`. A verificação estática não substitui o build real.

O balanceador atende HTTPS e encaminha todas as rotas à aplicação. Para a primeira implantação, use uma instância com armazenamento persistente e um PostgreSQL privado. Várias réplicas da API exigem armazenamento compartilhado para os documentos. Configure a verificação do balanceador em `GET /api/health` e confirme que a resposta indica `status: "ok"` e `tlsVerified: true`.

Para decidir se uma instância pode receber tráfego de escrita, o balanceador também pode consultar `GET /api/readiness`. O endpoint responde com `{"ready":true}` e HTTP 200 quando a conexão aponta para um PostgreSQL disponível, fora de recuperação e com transações de escrita habilitadas. Em caso de falha responde com `{"ready":false}` e HTTP 503.

Em Administração Avançada, **Diagnóstico** exibe requisições, erros, latência, contas ativas, recursos do processo e estado do worker de entrega. `GET /api/environment/operations` requer uma sessão interna com `environment.read`. As janelas de requisições e de atividade são aproximadas por minuto e pertencem à instância da API. Elas se reiniciam junto com o processo. Os contadores do PostgreSQL e o estado do worker vêm do banco compartilhado. O relatório não contém identificadores de contas nem payloads.

| Configuração | Uso |
| --- | --- |
| `APP_ORIGIN`, `HOST`, `PORT` | Origem HTTPS pública exata, interface `0.0.0.0` no contêiner e porta do serviço |
| `DB_HOST`, `DB_PORT`, `DB_NAME` | DNS privado, porta e nome do PostgreSQL gerenciado |
| `DB_APP_PASSWORD`, `DB_AUTH_PASSWORD` | Segredos separados dos papéis `app_api` e `app_auth` |
| `DB_CA_PATH` ou `DB_CA_CERT`, `DB_TLS_SERVERNAME` | CA do provedor e, quando necessário, nome TLS do servidor. A verificação de certificado é obrigatória |
| `DB_ADMIN_USER`, `DB_ADMIN_PASSWORD` | Credenciais do processo de migração dedicado, fora do serviço da API |
| `ADTIS_PRIVATE_STORAGE` | Monte o volume privado em `/app/.local/private-objects`, com proprietário do usuário `node` e modo `0700` |
| `ADTIS_SCANNER_DATABASE` | Monte um diretório de assinaturas atualizadas e legíveis pelo usuário `node`. Atualize-as por processo separado e valide a inspeção durante a homologação |
| `ADTIS_DELIVERY_KEY`, `DB_WORKER_PASSWORD`, `EMAIL_PROVIDER` | Chave de entrega, senha do papel dedicado do worker e provedor escolhido. Configure os segredos do provedor conforme [o guia de e-mail](BACKEND-EMAIL.md) |

Configure os segredos no gerenciador da plataforma e forneça a CA como arquivo montado ou variável protegida. Para tarefas de entrega execute `node scripts/delivery-worker.mjs` em serviço separado. Confirme a habilitação do papel `app_worker` e as permissões com o administrador do banco. Preserve a chave usada para cifrar convites pendentes.

1. Faça snapshot do PostgreSQL e dos objetos privados antes da mudança. Ensaie a restauração de ambos em homologação. Planeje a mesma janela ou ponto de recuperação para metadados e arquivos.
2. Confirme que o PostgreSQL escolhido permite os papéis e as operações de DDL exigidos por `scripts/migrate.mjs`. Teste com uma restauração do banco atual e o mesmo tipo de usuário de migração que será usado na nuvem.
3. Execute `node scripts/migrate.mjs` uma vez com as credenciais de migração. A versão desta entrega exige todas as migrações até 065 antes de receber tráfego. Rode `ADTIS_V2_ENABLED=true npm run db:check` com o papel da API. Em instalações migradas confira o modo V2 e faça login com o Super Administrador já existente antes de abrir o serviço.
4. Suba a aplicação, valide health check e TLS, conclua um cadastro e uma publicação de homologação, teste escopo do Portal e faça upload de um documento que passe pelo scanner configurado. Teste entrega de e-mail para uma caixa autorizada.
5. Monitore falhas HTTP, capacidade e latência do PostgreSQL, disponibilidade de armazenamento, idade das assinaturas e fila de e-mail. Registre apenas metadados operacionais nos logs.
6. Para rollback do código, implante novamente a imagem do digest anterior e valide a compatibilidade do esquema. Se a alteração de esquema exigir recuperação, restaure em um destino separado, valide registros e acessos, e faça a troca controlada. Preserve snapshot e dados da instância original até a validação.

O `compose.yaml` existente descreve uma topologia local. O procedimento de nuvem usa a mesma imagem em um serviço próprio, separado da instância gerenciada de PostgreSQL.
