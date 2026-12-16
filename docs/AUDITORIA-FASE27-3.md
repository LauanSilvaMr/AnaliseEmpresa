# ADTIS 2.0 — fase 27.3: auditoria de ações (primeira entrega)

Referência auditada: `dec631a8deae498ce4c6fc002299a5fa8a4db0f1`, CI [45313605724](https://github.com/LauanSilvaMr/AnaliseEmpresa/actions/runs/45313605724): 5/5 jobs, 133/133 testes Node, zero falhas e zero ignorados. O log de navegador registra PASS_ONBOARDING_DECLARATIONS (adaptador, API, PostgreSQL e releitura). A fase 27.2 tem evidência de persistência dos 15 campos declarados. A ampliação restante das suítes não está concluída.

## Inventário dirigido por superfície

Classificação: R = operação real localizada no código; V = visualização/filtro local; B = operação legada bloqueada; P = integração/validação pendente. A existência do handler não comprova autorização ou persistência de todas as variantes. A tabela agrupa famílias de controles, não é uma lista exaustiva de cada botão renderizado.

| Superfície | Ações / evidência | Estado |
| --- | --- | --- |
| Visão Geral | Cadastro `startupPayload` → POST /api/startups; busca real; links centrais; filtros/indicadores | R/V; persistência confirmada pelo CI anterior |
| Central de Análises | `analysisRecordActions`, comentários, flags, transições e avaliação DISEC; `blockSyntheticWrites` intercepta [data-act], #sv, #cc, #bperm, #bacc, #bout | R/B; revisar controles legados individualmente |
| Ranking Geral | `applyRanking` a partir de /api/v2/ranking, filtros e leitura | R/V; conferir cada exportação e ação de detalhe |
| Gestão de Pessoas | `preparePeopleLive`, `peopleLiveAction`, `identityDialog`, `grantManager`, `inviteManager`, `teamDialog`: contas, solicitação, convite, concessões e equipes reais | R; validação por perfil ainda necessária |
| Gestão de Pessoas | #downloadPeople, #downloadAudit, #requestNew, #pgSave eram interceptados sem operação real específica; agora explicitamente indisponíveis | B/P; exportação autorizada e editor visual de permissões ainda pendentes |
| Gestão de Pessoas | #dialogConfirm, #inviteSend, #sendInvite, #actGrant e outros controles legados protegidos por blockSyntheticWrites | B/P; não retirar a interceptação |
| Acompanhamento 360° | `portfolioWorkflowAction`: plano, meta, tarefa, documento, reunião, atendimento, transferência e evidência | R; falta validar variantes por permissão e estado |
| Acompanhamento 360° | `onPortfolioAction`: mensagem, criação e avanço de oportunidade | R; CI confirmou chat bidirecional |
| Acompanhamento 360° | scripts/acompanhamento.js: export-general, export-history, export-company-json, print-report, portal, export-portfolio, calendar-export, open-record, snooze, dismiss, export-audit, export-agenda, print-general, download-evidence, export-company-csv, change-state, data-resolve-issue e data-report | B/P ou não demonstrado; verificar rota equivalente antes de liberar |
| Central de Trabalho | filtros, atualização e encaminhamento | V/R leitura; tarefas individuais pendentes |
| Comunicação | seleção de empresa, envio, atualização e fechamento | R; canal empresarial, não chat privado |
| Agenda e Documentos | seleção de empresa, filtros e atualização | R/V; edição no 360°, não nesta central |
| Captação | filtros e consulta; criação/distribuição/importação não integradas na central | R/V/P |
| Inteligência | filtros, alertas e links de acompanhamento | R/V; sem gestão completa de oportunidades no radar |
| Administração Avançada | diagnóstico, simulação, versões, relatórios; CI anterior confirma exportação CSV/XLSX e reautenticação | R; revisar escopo de cada operação |
| Portal Empresa | perfil, mensagens, documentos, tarefas, delegação e notificações; cenários no CI | R; revisão completa de campos e estados pendente |
| Acesso | cadastro, verificação, login e pendência; CI anterior | R; suíte integral de contas ainda deve ser executada |

## Correção publicada nesta entrega

Em modo autenticado, Gestão de Pessoas não apresenta exportações, simulação de solicitação ou aplicação do editor fictício como ações disponíveis. O texto indica indisponibilidade; os bloqueios existentes permanecem. O rodapé identifica modo autenticado e o histórico diferencia consulta indisponível de ausência de registros. A concessão efetiva continua pelo gerenciador de permissões da conta. Nenhum dado adicional é exposto. Preview independente mantém o código original; não há alteração de CSS ou layout.

A validação isolada reproduziu ausência de bloqueio visual e confirmou estados explícitos, preservação das ações reais e diferenciação do histórico. Novos testes Node e navegador foram acrescentados; execução integral deste SHA depende do CI.

## Continuação obrigatória

- Inventariar controles dinâmicos por perfil e estado, incluindo links, atalhos e formulários; validar foco e teclado.
- Mapear exports/relatórios e download de evidência à API existente, com autorização e prevenção de exportação não autorizada; não usar dados de demonstração.
- Verificar cada formulário de criação, alteração e cancelamento com persistência e releitura, conflito de revisão, erro e negativa de acesso.
- Validar editor de permissões real antes de retirar o bloqueio do editor legado. Não declarar toda a fase 27.3 concluída.
- Revisar os demais arquivos de testes e as suítes de homologação que ainda não integram o CI.

Impeccable: revisão estática de estados, sem carregador local ou renderização atual. Context7: Playwright v1.64.1, estado nativo disabled e aria-disabled. Superpowers: regressão e verificação. Nenhum deploy, migração ou alteração em main.
