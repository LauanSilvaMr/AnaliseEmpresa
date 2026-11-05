# Interface e API em um único serviço

Um único processo Node.js agora entrega a interface compilada e atende todas as rotas `/api`, inclusive `POST /api/registry/cnpj`, na mesma porta e domínio. O navegador usa URLs relativas e não precisa de uma segunda porta ou endereço de backend. O proxy do Vite fica restrito ao desenvolvimento.

## Iniciar no Debian com o banco já configurado

Preserve `.env.local`, certificados e banco existentes. Não é necessária uma migração SQL para esta mudança. Na raiz do projeto:

```sh
npm ci
npm run build
APP_ORIGIN=http://localhost:3000 npm start
```

Abra `http://localhost:3000`. Esse comando substitui a execução separada de API e interface. Para persistir a configuração, atualize `APP_ORIGIN` em `.env.local`. Variáveis passadas pelo serviço/terminal têm precedência sobre esse arquivo.

`npm run build` sempre gera a interface integrada à API, mesmo se `VITE_STATIC_DEMO=true` estiver definido. `npm start` recusa iniciar sem esse build e também recusa o resultado de `build:preview`. Assim, a demonstração estática não substitui silenciosamente a interface conectada.

`npm run preview` também usa a inicialização unificada, evitando iniciar somente a interface por engano.

## Configuração da hospedagem

Use servidor ou hospedagem com Node.js 22.13+; a versão recomendada é Node.js 24 LTS. Configure o build como `npm ci && npm run build` e a inicialização como `npm start`. Entregue o projeto com `dist`, `server`, `shared`, `package.json` e as dependências de execução instaladas. Subir somente `dist` para hospedagem estática não inicia a API.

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

A autenticação atual ainda é demonstrativa. O bloqueio existente de `NODE_ENV=production` continua aplicado; `DEMO_MODE=true` continua obrigatório. A execução unificada pode ser validada localmente ou em ambiente demonstrativo de acesso restrito, com `NODE_ENV=development`. Autenticação real é uma etapa separada, necessária antes da operação pública em produção.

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
