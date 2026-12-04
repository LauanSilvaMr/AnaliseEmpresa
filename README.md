# ADTIS 2.0

O ADTIS reúne cadastro empresarial, triagem, avaliações DISEC, publicação, ranking e acompanhamento. A aplicação Node.js serve o frontend aprovado e a API autenticada na mesma origem, com PostgreSQL como fonte dos registros. O Portal Empresarial tem contexto e permissões próprios.

## Executar com banco já configurado

Use Node.js 22.13+ ou 24 e Python 3 em Linux (módulo padrão `resource`, necessário ao simulador DISEC). A instalação atual deve estar no catálogo completo de migrações 001–085 (`085_registration_delivery_status.sql`); consulte o guia antes de atualizar um banco existente. Configure as credenciais dos papéis `app_api` e `app_auth`, o certificado do PostgreSQL e a origem do navegador. Para os documentos, configure um diretório privado e o ClamAV. A tabela de variáveis e os procedimentos de migração, restauração e hospedagem estão no [guia de operação](docs/HOSPEDAGEM-INTEGRADA.md).

```sh
npm ci
npm run build
ADTIS_V2_ENABLED=true npm run db:check
APP_ORIGIN=http://localhost:3000 npm start
```

Abra `http://localhost:3000` e entre com uma conta autorizada. `npm start` ativa a autenticação V2 e serve HTTP. Para o cadastro público enviar códigos, configure o provedor e use `npm run start:with-email` ou inicie também `npm run worker:delivery`, com o mesmo banco. A prévia de layout é iniciada com `npm run frontend:review` em `http://localhost:4173` e usa dados de demonstração.

Para criar uma **instalação local nova**, `npm run db:up` prepara o PostgreSQL local e gera a configuração. Use `npm run db:bootstrap:local` com a senha inicial por entrada padrão. O bootstrap verifica a identidade do contêiner, recusa bancos com dados e aplica os catálogos principal e do Web Analytics. Em instalações existentes, confira o banco de destino e siga a estratégia do guia de operação. Se faltar o catálogo do Web Analytics, aplique-o com `npm run db:migrate:analytics` antes de iniciar a aplicação.

Com o catálogo completo aplicado (085 nesta revisão) e o provedor configurado — os recibos Resend foram introduzidos na 062 —, `npm run start:with-email` inicia a aplicação e o worker juntos em homologação local. Em **Administração Avançada → APIs e integrações**, consulte o status de entrega e gerencie BrasilAPI, ViaCEP e Data Stone. [Configuração de e-mail](docs/BACKEND-EMAIL.md)

## Homologar manualmente

Siga o roteiro da preparação do ambiente até a reavaliação e a conferência após reinício. Use uma cópia do registro por rodada para anotar resultados, evidências e correções. [Roteiro manual](docs/HOMOLOGACAO-MANUAL.md) · [Registro editável](docs/REGISTRO-HOMOLOGACAO-MANUAL.csv)

## Homologar em banco descartável

```sh
npm ci
docker pull postgres:18-bookworm
npx playwright install chromium
npm run test:homologacao
```

O runner cria contêineres com nome único, sem rede, portas publicadas ou volumes do usuário. As capturas e resultados de cada execução são gravados em `docs/testes-isolados/`. Confira a [matriz de homologação da fase 28.9](docs/FASE28-9-HOMOLOGACAO.md).

Para conferir a paridade dos instaladores Node e psql também na versão usada pelo ambiente de desenvolvimento local, execute o teste isolado do PostgreSQL 16.

```sh
docker pull postgres:16-bookworm
node scripts/test-v2-disposable.mjs --installer-only --postgres16
```

## Referências

- [Matriz de implementação e homologação](docs/ADTIS-2.0-MATRIZ-HOMOLOGACAO-2026-11-25.md)
- [Integração do Sistema Filho](docs/SISTEMA-FILHO-INTEGRACAO.md)

- [Metodologia DISEC](docs/AVALIACAO-DISEC.md)
- [Arquitetura](docs/ADTIS-2.0-ARQUITETURA.md)
- [Guia do banco](docs/GUIA-DO-BANCO.md)
- [Convites e entrega de e-mail](docs/BACKEND-EMAIL.md)

Cadastro público: [diagnóstico, testes e comandos locais](docs/CADASTRO-PUBLICO-EMAIL.md).
