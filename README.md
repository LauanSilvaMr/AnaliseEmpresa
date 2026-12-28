# ADTIS 2.0

O ADTIS reúne cadastro empresarial, triagem, avaliações DISEC, publicação, ranking e acompanhamento. A aplicação Node.js serve o frontend aprovado e a API autenticada na mesma origem, com PostgreSQL como fonte dos registros. O Portal Empresarial tem contexto e permissões próprios.

## Executar com banco já configurado

Use Node.js 22.13+ ou 24 e Python 3 em Linux (módulo padrão `resource`, necessário ao simulador DISEC). A instalação atual deve estar no catálogo completo de migrações 001–116 (`116_disec_company_meeting.sql`). Consulte o guia antes de atualizar um banco existente. Configure as credenciais dos papéis `app_api` e `app_auth`, o certificado do PostgreSQL e a origem do navegador. Para os documentos, configure um diretório privado e o ClamAV. A tabela de variáveis e os procedimentos de migração, restauração e hospedagem estão no [guia de operação](docs/HOSPEDAGEM-INTEGRADA.md).

```sh
npm ci
npm run build
ADTIS_V2_ENABLED=true npm run db:check
APP_ORIGIN=http://localhost:3000 npm start
```

Abra `http://localhost:3000` e entre com uma conta autorizada. `npm start` ativa a autenticação V2 e serve HTTP. Para o cadastro público enviar códigos, configure o provedor e use `npm run start:with-email` ou inicie também `npm run worker:delivery`, com o mesmo banco. A prévia de layout é iniciada com `npm run frontend:review` em `http://localhost:4173` e usa dados de demonstração.

Para criar uma **instalação local nova**, `npm run db:up` prepara o PostgreSQL local e gera a configuração. Use `npm run db:bootstrap:local` com a senha inicial por entrada padrão. O bootstrap verifica a identidade do contêiner, recusa bancos com dados e aplica os catálogos principal e do Web Analytics. Em instalações existentes, confira o banco de destino e siga a estratégia do guia de operação. Se faltar o catálogo do Web Analytics, aplique-o com `npm run db:migrate:analytics` antes de iniciar a aplicação.

Com o catálogo completo aplicado (116 nesta revisão) e o provedor configurado — os recibos Resend foram introduzidos na 062 —, `npm run start:with-email` inicia a aplicação e o worker juntos em homologação local. Em **Administração Avançada → APIs e integrações**, consulte o status de entrega e gerencie BrasilAPI, ViaCEP e Data Stone. [Configuração de e-mail](docs/BACKEND-EMAIL.md)

## Atualizar a metodologia DISEC 2026.12.4

A migração 115 mantém o login por senha inclusive para administradores. A migração 116 permite que a empresa consulte o identificador da análise vigente na Agenda ou N2 e confirme a data combinada no portal. Atualize o banco antes de publicar o servidor e o frontend juntos. Recarregue as abas abertas após a atualização.

- Em Metodologia, o administrador encontra **Gerenciar âncoras e personas**. O catálogo começa vazio.
- Na N1, o Superadmin pode justificar a revisão de uma sanção após salvar a pesquisa. Uma alteração nos riscos exige nova conferência.
- Salve e confira os dados de cada etapa antes da assinatura. Na N2, registre o término e use **Salvar reunião para assinatura**. Se os dados mudarem, reabra o termo com o motivo e confira a nova versão.
- Na Confirmação, a Central registra a aprovação e a publicação na mesma transação. A aprovação exige uma pessoa diferente do avaliador.

Clientes da API devem ler a prévia retornada por `GET /api/analysis-flow/{id}/terms` e enviar a mesma revisão e o mesmo `snapshotHash` ao assinar. Para reabrir, envie `termId`, `stage` e `reason`. Para acompanhamento, use o `evaluationId` do resultado publicado retornado pela consulta. A metodologia completa publica pela ação `confirmar` do fluxo.

Para verificar o fluxo com dados sintéticos, use Docker com a imagem `postgres:18-bookworm` e o Chromium do Playwright.

```sh
node scripts/test-v2-disposable.mjs --metodologia-completa-only
node scripts/test-v2-disposable.mjs --metodologia-completa-browser
```

## Comandos do servidor e autoverificação

Execute na raiz do projeto:

| Ação | Comando |
| --- | --- |
| Ligar ou reiniciar os serviços locais | `npm run reload` |
| Recompilar e reiniciar | `npm run reload:build` |
| Desligar | `npm run reload:stop` |
| Consultar serviços | `npm run reload:status` |
| Diagnóstico rápido | `npm run server:check` |
| Diagnóstico funcional local | `npm run server:check:full` |
| Diagnóstico com integrações descartáveis | `npm run server:check:complete` |
| Listar verificações sem executar | `npm run server:check -- --complete --list` |
| Ajuda | `npm run server:check -- --help` |

O diagnóstico apresenta `[OK]`, `[AVISO]`, `[FALHOU]` e `[NÃO VERIFICADO]`, continua após falhas e salva logs sanitizados e `report.json` em `.local/diagnostics/`, com acesso restrito ao usuário. Código de saída: **0** aprovado no escopo executado; **1** falhas; **2** avisos ou cobertura incompleta; **130** interrompido. Testes ignorados geram aviso, não aprovação integral.

O modo rápido consulta os serviços, o banco, a configuração/contrato de e-mail e a integridade do frontend. O funcional acrescenta tipagem, suíte padrão, sessões persistentes, testes de navegador de empresas/ranking/acompanhamento, Python DISEC/Sistema Filho, Go e build. O completo acrescenta os scripts `*:isolated` cadastrados no `package.json`, sem repetir aliases, e o navegador do Sistema Filho. Confira o plano com `--list`. O completo pode demorar bastante e exige Docker, imagens PostgreSQL, Playwright/Chromium, Python 3 e Go conforme cada suíte.

O script não aplica migrações, não reinicia serviços e não executa seed. O build atualiza artefatos locais. As integrações usam os bancos descartáveis dos runners existentes. Nenhum modo comprova recebimento de e-mail externo ou saúde de produção. A configuração ativa é verificada sem corrigir automaticamente problemas encontrados.

Os diagnósticos atuais usam os nove painéis em operação e o fluxo de oito etapas. `test:journey:isolated` verifica convite Superadmin, aprovação, análise e publicação com dados do Sistema Filho; `test:ui:isolated` verifica os painéis e formulários atuais. Os cenários da administração antiga permanecem disponíveis explicitamente em `test:legacy:journey` e `test:legacy:ui`; eles não homologam a navegação atual. `test:v3` verifica os componentes TSX e sua montagem no shell atual; a comparação com o protótipo antigo, que exige um artefato descontinuado, ficou em `test:legacy:v3-visual`. `test:registration:details:isolated` verifica a consulta de cadastro durante uma atualização concorrente da sessão. `test:database:catalog:isolated` comprova que uma migração pendente impede a aprovação do diagnóstico completo.

[Correções funcionais e resultados de verificação de 07/12/2026](docs/CORRECOES-FUNCIONAIS-2026-12-07.md).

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
