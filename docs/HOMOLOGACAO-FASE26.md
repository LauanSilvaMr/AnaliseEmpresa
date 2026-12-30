# ADTIS 2.0 — Fase 26: homologação e liberação

**Estado: NÃO LIBERADO PARA PRODUÇÃO.** Branch `feat/adtis-v2-functional-completion-superpowers`, PR #6 em rascunho. Esta rodada não realiza deploy, merge, bootstrap, seed, acesso a provedores pagos nem alterações no banco operacional.

## Evidência anterior à rodada

- Commit de referência `15ee6e110a068d141c6b3db43cc782ef73ebc187`: execução [45312257378](https://github.com/LauanSilvaMr/AnaliseEmpresa/actions/runs/45312257378), 124/124 testes Node.js aprovados, quatro jobs aprovados e navegador ainda em execução no momento da coleta.
- Execução [45311869202](https://github.com/LauanSilvaMr/AnaliseEmpresa/actions/runs/45311869202): falha observada no navegador por diálogo Agenda e Documentos ainda aberto ao tentar clicar em Inteligência Empresarial. Não é permitido ignorar a ação real com force, remover cenários ou declarar o CI aprovado.
- A correção encerra o diálogo pelo botão visível e espera seu desaparecimento; acrescenta teste bidirecional de comunicação com duas sessões sintéticas, persistência e atualização sem recarregar o portal. A confirmação depende do novo CI.

## Matriz de liberação

| Área | Estado antes do novo CI | Evidência necessária para fechar |
| --- | --- | --- |
| Cadastro e APIs | Parcial | CNPJ/CEP/provedor de pesquisa reais, consentimento e persistência de dados complementares; falhas e edição manual |
| Gestão de Pessoas | Parcial | Ciclo solicitação, verificação, aprovação, ativação, suspensão, reativação e revogação por perfil |
| DISEC e dashboards | Parcial | Metodologia vigente, critérios obrigatórios, aprovação, publicação, revisão e coerência dos indicadores |
| Central de Trabalho | Parcial | Prazos, atribuição, regras de automação aprovadas e produtividade, se exigidas no escopo de lançamento |
| Comunicação | Parcial | Canal empresarial bidirecional, isolamento, recuperação e revogação; chat privado e WebSocket/SSE não entregues |
| Agenda/documentos | Parcial | Consulta, mutação autorizada, histórico, validade, backup de arquivos; calendário visual e integrações externas pendentes |
| Captação | Parcial | Questionários e campanhas, importação idempotente, links privados, triagem; Forms externo ainda não integrado |
| Inteligência | Parcial | Radar de publicações e alertas, dados ausentes, comparação, revisão humana; não é previsão de risco |
| Integrações/IA | Parcial | Diagnóstico local não comprova disponibilidade, cota ou entrega; IA externa não implementada |
| Segurança | Parcial | Matriz de autorização, revisão de dependências, proteção distribuída, MFA, CSP, carga, isolamento e LGPD |
| Recuperação | Pendente de homologação operacional | Restauração isolada de PostgreSQL e arquivos privados, checksums, permissões, RLS, tempo de recuperação |
| Implantação | Bloqueada | Todos os critérios obrigatórios aprovados, evidência por commit, aprovação institucional, plano de rollback |

Critérios desejáveis que não fazem parte do lançamento precisam de exclusão formal do escopo, não de marcação fictícia como concluídos. Aprovação de testes não é aprovação institucional.

## Execução controlada em clone de homologação

Use Node 22, dependências do lockfile, Docker autorizado com espaço suficiente para bancos descartáveis e Chromium do Playwright. Execute sem credenciais de produção e sem ativar envio real de e-mail. Confira que não há alterações locais antes de atualizar a branch.

```sh
git status --short
git switch feat/adtis-v2-functional-completion-superpowers
git pull --ff-only
git rev-parse HEAD
npm ci
npx playwright install chromium
npm run test:homologacao
```

O comando reúne testes unitários, build, e-mail sintético, ciclo de contas, acesso, relacionamento empresarial e integração visual/backup em ambientes descartáveis. Para auditoria complementar, revisar os contratos de segurança e a suíte integral de `scripts/test-v2-disposable.mjs` e os requisitos da matriz F06; os aliases históricos `test:integration` e `test:isolated` executam somente e-mail. Não confundir este conjunto com homologação de todos os serviços externos. Não executar seed, bootstrap ou restauração sobre a base operacional.

## Gate de operação

- Registrar SHA, jobs, artefatos, falhas, versões e aceite por função. Validar a UI desktop/mobile e teclado com usuários autorizados; sem dados fictícios em modo real.
- Verificar configuração de TLS, origem, cookies, storage privado, scanner real, roles mínimos, workers e credenciais fora do código; sem mostrar segredos.
- Medir carga com dados sintéticos; registrar p95/p99, erros, CPU, RAM e conexões. Definir capacidade, limites e alertas antes do rollout.
- Separar backup de banco e objetos, testar restauração em destino descartável e documentar RPO/RTO. Não prometer recuperação de arquivos com teste exclusivo de SQL.
- Definir janela, responsável, critérios de interrupção, versão anterior compatível, plano de migração e rollback. Não reverter banco destrutivamente.
- Somente iniciar piloto após aprovação de segurança, operação e responsáveis institucionais. Merge e deploy são decisões separadas.

Ruling: corrigir a navegação real em vez de relaxar o teste; conservar o layout aprovado. Sem evidência nova do CI, nenhum critério adicional é declarado aprovado.

## Complemento da fase 27.7

O comando de homologação inclui também `npm run test:journey:isolated` em contêiner descartável separado. Consulte [HOMOLOGACAO-FASE27-7.md](HOMOLOGACAO-FASE27-7.md) para evidências do baseline e critérios do novo gate. O resultado completo da nova suíte ainda depende de execução.
