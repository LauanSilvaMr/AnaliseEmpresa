> **ESTADO DESTA BRANCH (23/11/2026): BACKEND-ONLY.** O frontend anterior do ADTIS 2.0 foi removido por solicitação do responsável pelo projeto. Não há dashboard, páginas React, CSS ou prévia visual nesta branch. O PostgreSQL, a API, a autenticação e o DISEC foram preservados. O envio de códigos por e-mail utiliza a API Resend (ou SMTP), com configuração externa de remetente, segredo e worker. Acesse [instruções e limitações](docs/BACKEND-EMAIL.md). **Não publicar esta branch como site nem mesclar à main até instalar o novo frontend.**

# ADTIS — Maturidade de startups

Aplicação web responsiva em React com API Node.js e PostgreSQL 16. A interface segue a referência visual fornecida: navegação lateral, indicadores, gráficos, ranking e painéis por perfil.

## Executar interface e API juntas

Com o PostgreSQL e `.env.local` já configurados:

```sh
npm ci
npm run build
APP_ORIGIN=http://localhost:3000 npm start
```

Abra `http://localhost:3000`. Um único processo entrega a interface e `/api`, incluindo a consulta de CNPJ. A hospedagem deve executar `npm start`, com `APP_ORIGIN` igual ao domínio do site, e ter acesso ao banco e à BrasilAPI. Publicar somente `dist` não executa a API. O login continua demonstrativo e o bloqueio existente de produção permanece. Consulte [configuração de hospedagem integrada](docs/HOSPEDAGEM-INTEGRADA.md).

## O que já funciona

- Cadastro persistente de startups, com análise alocada ao perfil que a criou.
- Triagem manual demonstrativa: situação cadastral, razão social, CNAE e justificativa.
- Catálogo administrável e versionado de critérios em quatro dimensões (33 iniciais), com notas e referências textuais de evidências.
- Cálculo de média, índice e faixa **no servidor**. Notas positivas sem evidência são zeradas e geram aviso.
- Alertas com severidade, resolução justificada e comentários.
- Envio à revisão, devolução para correção e conclusão por outro analista.
- Proteção contra sobrescrita concorrente por revisão e idempotência nas mutações.
- Estados protegidos por trigger PostgreSQL, RLS e papel de aplicação sem superusuário.
- Auditoria append-only das alterações e negações; eventos outbox gravados na mesma transação.
- Ranking de exemplo com filtros, comparação e exportação CSV; indicadores obtidos pela API.

## Preparação local

Requisitos: Node.js 22 ou superior, npm, Docker e OpenSSL. No ambiente gerenciado, o Docker já está disponível; em outra máquina, inicie o Docker antes dos comandos.

```sh
npm ci
npm run db:up
npm run db:migrate
npm run db:seed
npm run dev
```

O comando `dev` inicia a API na porta **3001** (loopback) e o frontend na porta **5173**. Abra o frontend pelo endereço `http://localhost:5173` na máquina que executa os comandos, ou por uma prévia de porta disponibilizada pelo seu ambiente. Isso não cria um endereço público.

`db:up` cria o contêiner `adtis-postgres`, o volume persistente `adtis_pgdata`, certificado de desenvolvimento e credenciais aleatórias. A conexão com o banco verifica certificado e hostname. O PostgreSQL escuta somente em loopback, na porta **55432**.

`.env.local` e `.local/` não são versionados. Não compartilhe esses arquivos. O bootstrap tem privilégios administrativos apenas para preparação local; a API usa `app_api`, com RLS e sem superusuário. As migrações e o seed podem ser repetidos sem apagar avaliações existentes.

Para iniciar serviços separadamente:

```sh
npm run api
npm run dev:web
```

Se o servidor for reiniciado, recarregue a página ou use **Reconectar**, pois as sessões de demonstração ficam em memória. Alterações no backend exigem reiniciar a API.

## Administrador e remoção de dados

Somente o Administrador está disponível nesta etapa. Não há seletor de perfis nem criação de usuários. Os usuários demonstrativos de outros papéis ficam desativados no banco; identidades históricas são preservadas para manter atribuições e auditoria.

- **Startups → Remover startup**: confirma o nome exato e uma justificativa de 8–500 caracteres, depois arquiva.
- **Ranking → ícone de arquivamento**: mesma confirmação para retirar um exemplo do acompanhamento atual.
- **Gerenciar dados → Arquivadas → Restaurar**: devolve o registro às listas, sem apagar análises nem alterar suas notas.
- **Gerenciar dados → Limpar dados deste navegador**: remove favoritos, visualizações salvas ou restaura preferências de leitura, exigindo digitar LIMPAR.

Na aplicação local com PostgreSQL, remoção/restauração ficam persistidas e geram auditoria/outbox na mesma transação, com idempotência e controle de concorrência. Análises de startups arquivadas não podem ser editadas. A auditoria e a conta Administrador não podem ser apagadas pela interface.

Na prévia hospedada, arquivamento/restauração são simulações persistidas apenas neste navegador, sem gravação em servidor; a justificativa não é guardada no navegador. Os eventos exibidos são locais à aba. As demais operações de cadastro/avaliação continuam exigindo o backend local.

Para avaliar no backend local: cadastre uma startup fictícia, realize a triagem, informe notas e referências textuais para todos os critérios da versão da análise e salve com justificativa. As notas são manuais e os cálculos/verificações são automáticos. Não há análise por IA de documentos. A revisão independente continua obrigatória; a própria avaliação não pode ser aprovada pelo autor, e novas publicações permanecem bloqueadas. Não é criada uma conta extra para contornar essa exigência.

## Validação

```sh
npm test
npm run test:integration
npm run test:browser
npm run build
```

- `test`: 5 testes de dados da interface e segurança de CSV, 6 testes do motor no servidor e 5 testes de filtros/preferências. Os índices 46, 67 e 32 são reproduzidos por **fixtures sintéticas**, pois as análises originais não foram fornecidas.
- `test:integration`: cria bancos descartáveis e verifica também o modo exclusivo do admin, arquivamento/restauração, bloqueio de análises arquivadas e revogação de sessão. A regressão multiperfil usa um servidor com opção explícita exclusiva de NODE_ENV=test; essa opção não é usada pelo aplicativo. A suíte original aplica migrações, verifica API, RLS, transições inválidas, idempotência, concorrência, revisão independente, origem e auditoria; remove o banco ao final.
- `test:browser`: roteiro legado multiperfil da primeira versão, a adaptar antes de usar na interface exclusiva do Administrador. Não foi executado para esta atualização; a ferramenta de navegador gerenciado não estava disponível.
- Capturas do teste de navegador ficam em `test-results/`, ignorado pelo Git.

Os testes de navegador usam `/usr/bin/chromium` neste ambiente. Em outra máquina, defina `CHROMIUM_PATH` para um Chromium compatível.

```sh
npm run format
```

## Limites desta versão

**Somente desenvolvimento com dados fictícios.** O Administrador usa login demonstrativo, ainda sem autenticação corporativa. A API recusa iniciar com `NODE_ENV=production` ou sem `DEMO_MODE=true`; não publique esta configuração como sistema de produção.

- CNPJ não é consultado externamente; a triagem é manual e identificada como demonstrativa.
- Não há upload, antimalware, documentos reais, IA, Redis, worker de outbox, notificações reais, backups ou cópia WORM.
- Referências textuais são declarações humanas de demonstração, não validação de documentos.
- Os nomes dos critérios e as faixas são ilustrativos. A fórmula inicial usa pesos iguais por critério.
- Nenhuma recomendação de avanço é gerada enquanto os limiares não forem aprovados. A publicação de novas análises é bloqueada tanto na API quanto no banco.
- As cinco startups publicadas são exemplos pré-carregados, não análises auditadas reais. Seu histórico gráfico também é ilustrativo.
- A auditoria é append-only para a aplicação, mas ainda não tem particionamento, retenção, pgaudit ou preservação externa.
- Cadastros locais da primeira versão permanecem no navegador; não são importados ou apagados automaticamente.

Antes de produção: integrar OIDC/MFA, completar RBAC/RLS e funções de escrita, aprovar regras e governança, implementar snapshots de publicação e processamento documental, backups/restauração, observabilidade e controles LGPD. Não inserir dados reais nem dados de pacientes.

A fonte externa é opcional: sem Google Fonts, a interface usa fontes do sistema. O restante é servido pela própria aplicação.

## Prévia hospedada e arquitetura

A prévia Sites é **demonstrativa, com arquivamento local de exemplos** e utiliza exclusivamente fixtures fictícias compiladas, nunca uma exportação do banco local. Busca, filtros, comparação, relatórios e navegação funcionam. Cadastro/avaliação exigem a aplicação local com PostgreSQL; tentativas na prévia informam essa restrição. Somente o Administrador demonstrativo está disponível, sem dados confidenciais.

```sh
npm run build:preview
```

O build normal (`npm run build`) mantém integração com a API e pode ser servido junto dela por `npm start`. No build de prévia, as métricas de todas as combinações dos oito exemplos são pré-calculadas; arquivar no navegador apenas seleciona a combinação correspondente, sem recalcular notas, índices ou faixas. Não use o build de prévia como interface de produção com dados reais.

- [Arquitetura em 11 entregáveis, ADRs e pendências](docs/ARQUITETURA.md)
- [Contrato OpenAPI inicial (parcial)](docs/openapi.json)
- [API implementada e exemplos](docs/API.md)

Publicação privada: https://adtis-analise-empresa.lauansilvamoreira.chatgpt.site

## Novidades da versão 2

Favoritos, filtros avançados, visualizações salvas, central de pendências, comparação com seleção visível e preferências de leitura. Consulte [como usar e limites da v2](docs/ATUALIZACAO-V2.md).

[Proposta visual editável no Figma](https://www.figma.com/design/y7cahpNqp0XK0PRGyMFmUc?node-id=4-130).

## Configurações → Banco e isolamento

O diagnóstico foi implementado e o isolamento do PostgreSQL de desenvolvimento foi reforçado. A API verifica TLS, privilégios, propriedade do schema, RLS, auditoria, triggers e limites antes de iniciar.

```sh
npm run db:check
```

O site distingue conexão de produção de evidência histórica do desenvolvimento. **A produção ainda não está conectada**; é necessário adicionar e autorizar o Supabase para concluir a integração. Consulte [estado e próximos passos do banco](docs/BANCO-E-ISOLAMENTO.md).

## Instalar o banco em um servidor PostgreSQL próprio

O instalador independente não exige Supabase nem Node.js no servidor do banco. Com PostgreSQL 16+ e `psql`, execute como administrador:

```sh
psql -X -U postgres -d postgres -f db/instalar-postgres.sql
```

Consulte [o guia completo do servidor próprio](db/self-hosted/README.md) para definir a senha da API com `\password`, configurar TLS/firewall e verificar permissões. A instalação é vazia, sem startups ou senhas de exemplo, e pode ser repetida sem apagar dados. O script opcional de administrador é separado e não substitui autenticação real do site.

Para gerar o pacote ZIP (Node.js e Python 3 no computador de preparação) ou testar a instalação em um contêiner descartável (Docker):

```sh
npm run db:package
npm run test:postgres-installer
```

## Ponto de controle da integração local

O usuário confirmou a aplicação local conectada ao PostgreSQL próprio no Debian. O estado verificado e os limites antes de produção estão registrados em [ESTADO-ATUAL.md](docs/ESTADO-ATUAL.md). As credenciais locais continuam fora do Git.

## CPF/CNPJ no cadastro e pré-triagem

O cadastro de startups agora exige **CNPJ da empresa ou CPF do responsável legal**. Formato e dígitos verificadores são conferidos pela interface, API e banco. O documento é único por cadastro e o CPF não aparece completo nas respostas, ranking ou auditoria. A consulta cadastral externa ainda não foi integrada; validade de formato não equivale a aprovação legal.

A atualização usa a migração **005_legal_identity** e preserva os registros anteriores. Veja [como atualizar o Debian e como funciona a pré-triagem](docs/TRIAGEM-IDENTIDADE.md).

Gestão de critérios: acesse **Gestão → Critérios e versões**. Adição, edição, mudança de dimensão, remoção e restauração como rascunho são explicadas em [docs/CRITERIOS.md](docs/CRITERIOS.md).

Cadastro enriquecido e consulta automática de CNPJ: [docs/CADASTRO-E-AUTOMACAO.md](docs/CADASTRO-E-AUTOMACAO.md). Requer migração 007 no PostgreSQL e acesso da API à BrasilAPI. A pré-triagem gera pendências, preservando a decisão humana.

## Avaliação DISEC configurável

A metodologia DISEC agora possui editor administrativo de pesos, critérios, escalas, médias, cortes e ordenação; simulador no servidor; avaliações com pendências explícitas; resultados e reavaliações preservados por versão. Requer migração **009_disec_evaluation**. Consulte [como configurar, avaliar e atualizar o PostgreSQL](docs/AVALIACAO-DISEC.md). O catálogo e as avaliações anteriores continuam preservados.

### Lixeira e Baú inerte

Requer migração **010_startup_retention**. Exclusões ficam 15 dias na lixeira; arquivamentos ficam 30 dias em Arquivadas. Após o prazo, os dados ficam no Baú administrativo, fora da operação e sem bloquear recadastro pelo mesmo documento. O Baú disponibiliza uma versão por CPF/CNPJ; excluídas permitem somente consulta, e arquivadas podem ser recuperadas se não houver outro cadastro em uso. Consulte [as regras de retenção e atualização](docs/ARQUIVAMENTO-E-BAU.md).

### Entender e manter o código

Comece pelo [guia de leitura do código](docs/GUIA-DO-CODIGO.md): responsabilidades de cada arquivo, efeitos das operações, locais de ajuste e limites atuais. O [guia do banco](docs/GUIA-DO-BANCO.md) explica tabelas, migrações, permissões e retenção sem reescrever o SQL publicado. Os módulos também possuem comentários em português no próprio código.

### Análise e legibilidade

O fluxo DISEC inclui progresso, pendências navegáveis, pilares expansíveis, consulta de respostas concluídas e continuação de rascunho. Sessões demonstrativas expiradas são renovadas sem recarregar o preenchimento, preservando a chave da gravação. Consulte [o comportamento e os limites da melhoria](docs/ANALISE-E-LEGIBILIDADE.md). Não requer nova migração de banco.

### Exclusão definitiva e recadastro na lixeira

A melhoria 1 requer a migração **011_retention_purge**: administrador pode apagar uma cópia da Lixeira ou do Baú com confirmação; o mesmo documento pode ser recadastrado sem esperar 15 dias; uma nova exclusão substitui a cópia retida anterior. O cadastro em uso permanece protegido. Consulte [as regras atualizadas](docs/ARQUIVAMENTO-E-BAU.md).

## Acompanhamento Empresarial 360° — comunicação e oportunidades (ADTIS 2.0)

Na branch `feat/adtis-v2-layout-integrado`, o perfil da empresa contém mensagens persistidas, engajamento com indicadores derivados do PostgreSQL e oportunidades com etapas e histórico de alterações. O portal empresarial também pode enviar e consultar mensagens da própria empresa, quando autorizado. O chat consulta novas mensagens a cada 8 segundos, **sem WebSocket** nesta versão.

Requer a migração cumulativa **040_company_relationships**. Em uma instalação existente, revise as migrações e faça **backup restaurável antes** de executar `npm run db:migrate`. Os testes isolados em PostgreSQL descartável não modificam o banco que você já utiliza:

```sh
npm run test:portfolio
docker pull postgres:18-bookworm
node scripts/test-v2-disposable.mjs --company-only
```

Consulte [funcionalidades, autorização, endpoints e implantação segura](docs/RELACIONAMENTO-360.md). O PR continua em revisão; **sem merge na main nem publicação em produção**.
