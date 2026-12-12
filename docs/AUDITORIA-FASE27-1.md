# ADTIS 2.0 — Fase 27.1: auditoria técnica de estabilização

**Resultado: baseline de CI verde; liberação institucional ainda não autorizada.**

- Repositório: LauanSilvaMr/AnaliseEmpresa.
- Referência auditada: `ba1361c299e1be5b26dcf759c66c54acd3c53b88`, branch `feat/adtis-v2-functional-completion-superpowers`.
- PR #6 em rascunho, destino `feat/adtis-v2-layout-zip-review`, sem merge.
- Escopo: inventário da árvore Git (400 arquivos versionados), leitura dirigida dos fluxos e contratos de API, suíte de testes, relatórios históricos e logs do CI. Não é inspeção linha a linha de todos os arquivos, pentest, homologação visual manual, teste de carga ou homologação externa. Nenhum banco operacional foi acessado.

## 1. Evidência efetiva desta referência

[CI 45312538585](https://github.com/LauanSilvaMr/AnaliseEmpresa/actions/runs/45312538585): **5/5 jobs concluídos com sucesso**. [Job Node](https://github.com/LauanSilvaMr/AnaliseEmpresa/actions/runs/45312538585/job/138171547129): 124 testes, 124 aprovados, zero falhas, zero ignorados. [Job UI](https://github.com/LauanSilvaMr/AnaliseEmpresa/actions/runs/45312538585/job/138171546742):

- PASS_BROWSER_LIVE nas cinco páginas oficiais; leituras de empresas, métricas e ranking autenticadas em PostgreSQL descartável.
- PASS_BROWSER_INSTITUTIONAL_NAVIGATION: diálogo documental encerrado antes de abrir inteligência.
- PASS_BROWSER_BIDIRECTIONAL_CHAT: resposta interna persistida e exibida no portal sem recarga; isolamento de outra empresa.
- PASS_BROWSER_DOCUMENT_TASK: correção de documento, upload sintético, envio e conclusão de tarefa.
- PASS_BROWSER_FIELD_DELEGATION: concessão, leitura e revogação com escopo.
- PASS_BROWSER_ANALYSIS_OPERATIONS, PASS_BROWSER_INDIVIDUAL_REPORT, PASS_BROWSER_REPORTS, PASS_BROWSER_SEARCH: operações de análise, filtro exato, CEP, relatórios CSV e negativas de acesso.
- PASS_BROWSER_ACCESS e PASS_BROWSER_ENTERPRISE: cadastro, código, pendência, contexto empresarial e testes móveis previstos.
- PASS_BACKUP_RESTORE: 9 tabelas, migrações, RLS, políticas e metadados de funções SECURITY DEFINER; apenas banco sintético.

Esses resultados resolvem as falhas anteriores de navegação e confirmam comunicação empresarial bidirecional neste SHA. Não provam chat privado, entrega externa de e-mail, disponibilidade externa, cobertura integral dos perfis ou recuperação de arquivos.

## 2. Achados confirmados por código

| ID | Prioridade | Achado e evidência | Critério de fechamento |
|---|---|---|---|
| A27-01 | P0 | Perda silenciosa de dados no cadastro. `frontend/src/shell/scripts/cadastro-startup.js:262` coleta fundacao, modelo, publico, problema, canal, decisor, periodoContato, piloto, prazo, necessidade, entre outros. `frontend/src/integrations/live.js:179–207` envia subconjunto; `server/startup-onboarding.mjs:24–35` não aceita foundationYear. | Mapear cada campo a contrato e finalidade; persistir dados autorizados ou indicar explicitamente que não serão salvos; testes formulário → POST → PostgreSQL → releitura. Não inventar data exata a partir de ano. |
| A27-02 | P1 | Data oficial cadastrada no retorno BrasilAPI (`server/startup-onboarding.mjs:257`) fica no objeto registry; criação em `server/startup-service.mjs:22–41` não propaga data oficial válida para profile.foundationDate. | Testar triagem após cadastro com data oficial; preservar data explícita, validar data de calendário e separar ano declarado de abertura oficial. Não sobrescrever valores manuais sem regra. |
| A27-03 | P0 | Cobertura CI menor que a suíte de homologação: `package.json` usa 19 arquivos explícitos em npm test; `.github/workflows/adtis-v2-integration.yml` não chama test:homologacao, test:registration:isolated, test:access:isolated ou --company-only diretamente. `scripts/test-v2-disposable.mjs:64–86` contém suítes adicionais, inclusive security-regression e complete-journey fora do conjunto CI observado. | Executar cada suíte necessária em ambiente descartável, registrar SHA e resultados; revisar critérios F06, incorporar gates faltantes sem suprimir falhas. |
| A27-04 | P1 | Controles do protótipo ainda presentes. `frontend/src/integrations/live.js:1216–1261` intercepta ações em análises, pessoas e portfólio; algumas têm adaptação real, outras exibem alerta de que nada foi gravado. | Inventariar ação por ação, classificar real/bloqueada/não aplicável e ligar a rotas existentes ou ocultar explicitamente. Não retirar bloqueio sem persistência e autorização. |
| A27-05 | P1 | Central de Trabalho agrega pendências por tipo e empresa; `server/repository.mjs:398–473` usa contagens de tarefas/documentos e prazo agregado. `live.js:1263–1283` filtra e encaminha, não atribui tarefas individuais. | Diferenciar resumo de item operacional; reutilizar IDs e operações de tarefas reais, manter permissões, histórico e prazos. |
| A27-06 | P1 | Captação consulta campanhas, questionários e respostas, mas rodapé em `live.js:1510` explicita publicação, convite e importação indisponíveis nesta central. `server/journey-api.mjs:160,244–273` já possui rotas de transição e campanha. | Reaproveitar backend e permissões; ligar ações de triagem/campanha, idempotência e testes de perfil; integração externa em etapa própria. |
| A27-07 | P1 | Oportunidades e engajamento já têm backend em `db/040_company_relationships.sql:99–155` e `server/company-relationship-api.mjs`; Acompanhamento 360° usa leituras em `live.js:860–879` e mutações de oportunidades em 1074–1086. | Reutilizar essas operações na inteligência; conferir escopo e definição temporal das métricas antes de criar índice ou tabelas adicionais. Não afirmar ausência total. |
| A27-08 | P1 | Diagnóstico em `server/integrations/status.mjs:1–40` guarda contadores locais e presença de configuração; Forms, Drive, Calendar e IA são marcados NOT_IMPLEMENTED. | Homologar cada provedor em ambiente de teste, limites comerciais, gestão de segredos, falhas e auditoria. Não confundir cache/sucesso local com cota externa. |
| A27-09 | P1 | Recuperação de banco comprovada em 9 tabelas; recuperação do storage privado, scanner real, RPO/RTO e restauração operacional não comprovados pelo CI atual. | Ensaio separado de arquivos e DB com checksums e permissões, em destino descartável. |
| A27-10 | P2 | Concentração de responsabilidades: `frontend/src/integrations/live.js` possui 1759 linhas e 59 linhas com style.cssText; diálogos repetem criação de campo, botão, estado e estilos. | Refatorar incrementalmente componentes e tokens comuns, preservando layout, contratos, navegação e testes. Não reescrever todos os painéis. |
| A27-11 | P1 | Matriz histórica `docs/ADTIS2-MATRIZ-FUNCIONAL-PERMISSOES-FINAL.md` é de 13/11 e usa cinco perfis de produto/nomes de componentes antigos. Não representa sozinha a UI atual. | Atualizar matriz de capacidades e escopos para quatro perfis principais do produto, documentando delegação empresarial como escopo subordinado; testar sem eliminar controles existentes. |
| A27-12 | P1 | Segurança e carga: controles locais, CSP parcial e homologação institucional ainda incompletos, conforme `docs/SEGURANCA-DESEMPENHO-FASE25.md`. | Revisão de dependências, MFA se exigida, proteção distribuída, carga, LGPD, revisão de permissões e evidências operacionais. |

P0 = bloqueio de integridade/validação de release; P1 = pendência relevante antes do piloto ou decisão formal de escopo; P2 = dívida estrutural. Não são classificações CVSS.

### Inventário de testes

46 arquivos *.test.mjs/js em tests/; 19 aparecem explicitamente no comando npm test. Outros arquivos podem ser executados por scripts específicos ou importados; ausência desta lista não prova ausência absoluta de execução. Revisar compatibilidade e relevância antes de incluir indiscriminadamente.

- `tests/access-experience.test.mjs`
- `tests/admin-archive.test.mjs`
- `tests/analysis-queue.test.mjs`
- `tests/criteria-integration.test.mjs`
- `tests/criteria.test.mjs`
- `tests/dashboard-navigation.test.mjs`
- `tests/data.test.js`
- `tests/disec-integration.test.mjs`
- `tests/domain.test.mjs`
- `tests/evaluation-metrics.test.mjs`
- `tests/input-preflight.test.mjs`
- `tests/integration.test.mjs`
- `tests/legal-identity.test.mjs`
- `tests/overview-projection.test.mjs`
- `tests/portfolio-360.test.mjs`
- `tests/portfolio-access.test.mjs`
- `tests/portfolio-tabs.test.mjs`
- `tests/preview.test.mjs`
- `tests/ranking-panorama.test.mjs`
- `tests/retention-purge.test.mjs`
- `tests/retention-upgrade.test.mjs`
- `tests/sectors.test.mjs`
- `tests/session-client.test.mjs`
- `tests/triage-evidence.test.mjs`
- `tests/triage.test.mjs`
- `tests/workbench.test.mjs`
- `tests/workspace.test.mjs`

## 3. Auditoria de interface (Impeccable)

Análise estática em modo Operate, sem execução do detector local e sem captura atual de desktop/mobile. Não atribuir nota WCAG ou pontuação visual sem medir. A árvore não contém PRODUCT.md ou DESIGN.md; a referência é o ZIP aprovado e seu código. Evidência de navegador: Chromium desktop das cinco páginas e cenário móvel empresarial. As novas centrais usam dialog nativo, aria-label/aria-labelledby, mensagens de estado e campos flexíveis, mas repetem estilos inline. Precisam de verificação de contraste real, zoom 200%, teclado, foco/restauração, tamanhos de toque, scroll lateral e consistência do tema. A atualização de layout não faz parte desta rodada.

## 4. Sequência de estabilização

1. **27.2 — Integridade e regressões:** A27-01/02, contratos, cobertura A27-03. Teste primeiro, mudança mínima, CI por SHA.
2. **27.3 — Inventário de ações:** A27-04, conferir cada botão/formulário por perfil, efeito na API e persistência.
3. **27.4 — Integração:** A27-05/06/07/08, priorizar capacidades existentes; evitar novas tabelas e serviços sem necessidade.
4. **27.5 — Identidade e permissões:** A27-11, testar ciclo integral, sessões, delegação, separação de contextos e negativa de acesso.
5. **27.6 — Banco/recuperação:** A27-09 e A27-12, ensaios isolados, migrações, arquivos e integridade.
6. **27.7 — Homologação funcional:** jornada cadastro → análise → aprovação → publicação → acompanhamento → portal, além de UI desktop/mobile, persistência e regressão.

A cada mudança: conservar layouts aprovados; nenhum dado fictício no modo real; nenhuma alteração em main, produção, provedores reais ou banco operacional; atualizar evidência, SHA e critérios. Não marcar uma fase inteira como concluída por um único teste ou pela existência de um endpoint. O CI verde de referência é baseline, não autorização de release.

Context7: documentação Playwright /microsoft/playwright, isolamento de BrowserContext e asserções baseadas em comportamento visível. Superpowers: investigação de causa e verificação por evidência. 

## Atualização — fase 27.2, primeira entrega

- A27-01: mapeados 15 campos declarados adicionais do wizard para o perfil de cadastro, com validação de tipo/tamanho. Cargo, modelo e público reutilizam contactRole, businessModel e market do catálogo empresarial existente. Os demais são declarações iniciais para análise interna; não geram atribuições, prioridades operacionais, notas ou aprovação. Observações internas não foram incluídas no catálogo delegado do portal. Edição posterior dos novos campos, visualização detalhada e upload de logo continuam pendentes. Analista inicial continua sendo o ator autenticado, sem identidades demonstrativas no seletor real. Logo não suportada: opção desativada e informação explícita.
- A27-02: ano declarado separado da data oficial; data válida do token cadastral preenche somente data ausente, não sobrescreve data explícita. Data inválida ou futura não é importada. Não inferir dia/mês.
- A27-03: três arquivos de teste existentes de identidade, triagem e evidências incluídos em npm test. Demais testes e gates de homologação ainda requerem revisão; não confundir novo CI com aprovação integral.
- Evidência nesta sessão: RED reproduzido no adaptador anterior e em cleanProfile; GREEN em execução isolada das funções extraídas, validações e sintaxe do frontend. Cenário novo de integração usa adaptador real → API → PostgreSQL → releitura da análise; ainda depende do CI. Nenhuma migração, alteração de banco operacional ou provedor real.
