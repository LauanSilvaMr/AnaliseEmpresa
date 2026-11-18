# Homologação local ADTIS 2.0 — plano de execução

**Objetivo:** reproduzir falhas, corrigir integrações existentes de forma aditiva e registrar a cobertura real da versão disponível.

**Arquitetura:** preservar React/Vite, API Node e migrações existentes; testar em cluster PostgreSQL temporário com TLS, credenciais aleatórias e dados sintéticos. Não acessar o banco configurado em `.env.local`.

**Referência:** solicitação de homologação de 14/11/2026 e `docs/PLANO-MESTRE-ADTIS-2.0.md`. O plano mestre distingue funcionalidades propostas das implementadas.

**Restrições:** não executar commit, push, merge, rebase, deploy, troca de branch, alteração de dados/contas reais ou descarte de alterações locais.

## Etapas

- [x] Capturar baseline: branch `feat/railway-test-auth`, HEAD `c20e568`, checkout limpo.
- [x] Executar testes existentes e reproduzir erros em PostgreSQL temporário 17.11, sem reutilizar Docker, volumes ou credenciais reais.
- [x] Corrigir divergência entre identidade administrativa demonstrativa e seed, preservando autenticação real `lsnADMIN`. Verificar integração, DISEC, retenção e permissões.
- [x] Corrigir filtros/ordenação do ranking aprovado DISEC, usando a nota aprovada sem recalcular notas históricas. Cobrir zero, ausência de aprovação e índices legados divergentes.
- [x] Preservar acesso às métricas legadas separadamente das oficiais DISEC, com regressão HTTP.
- [x] Atualizar infraestrutura de testes de upgrade e navegador para as migrações e navegador disponíveis, sem relaxar proteções.
- [x] Executar suites unitárias, integração, autenticação, hospedagem e navegador; registrar falhas e módulos ausentes.
- [x] Documentar resultados, arquivos, pendências e `git status --short --branch`.

## Registro de decisões

- Executar no diretório autorizado, mantendo a branch existente; não criar worktree ou branch.
- Corrigir defeitos reproduzidos. Não declarar como homologados MFA, entrega de e-mail, construtor versionado ou portal empresarial quando não há implementação correspondente no checkout.
- A execução inicial usou `/tmp/adtis-homolog-20261114`; após a interrupção, o ambiente temporário foi recriado pelo executor reproduzível `npm run test:isolated`.
- Rodada final em `/tmp/adtis-homolog-YkzscI`, porta loopback 34815, PostgreSQL 17.11. Não equivale à validação de PostgreSQL 18/Railway.
- Resultado: 70 testes TAP aprovados, duas jornadas Chromium aprovadas e build aprovado; roteiro de navegador legado reprovado por seletor incompatível com o cadastro atual. Runner encerrou o cluster e retornou código 1, preservando a falha visível.
- Relatório completo: `docs/HOMOLOGACAO-LOCAL-2026-11-14.md`. Os módulos ausentes continuam pendentes; esta etapa não encerra a homologação completa da ADTIS 2.0.
