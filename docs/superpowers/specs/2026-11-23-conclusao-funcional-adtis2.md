# ADTIS 2.0 — conclusão funcional sem alteração visual

**Data:** 23/11/2026  
**Referência auditada:** `feat/adtis-v2-layout-zip-review` no commit `73490c7d7b0f8cb524e194a1f86f03c53c033f7b`.

## Intenção

Concluir fluxos operacionais reais e integrados dos cinco dashboards aprovados, Portal Empresa, Administração Avançada e notificações. O PostgreSQL permanece fonte única de verdade; a interface original é preservada integralmente.

## Restrições obrigatórias

- Proibido redesenhar HTML, cores, fontes, posições, componentes, gráficos ou sidebar; mudanças devem ser mínimas e demonstráveis por comparação visual.
- **Captação e Questionários estão fora do escopo.** Não alterar fluxos, banco ou telas exclusivos desses módulos.
- Não criar ou exibir dados fictícios em modo autenticado. Ambiente `frontend:review` pode manter fixtures visuais.
- Reutilizar rotas reais, serviços, regras DISEC, autorização, RLS, históricos e migrações; não criar APIs redundantes.
- Não executar migrações destrutivas, `db:seed`, `db:bootstrap:local` ou alterações em banco com dados reais.
- Não alterar `main`, não fazer merge, não implantar em produção. Trabalhar em branch isolada.
- Não completar funcionalidades sem testes de autorização, persistência, erros e regressão.

## Abordagem

Manter o adaptador `frontend/src/integrations/live.js` enquanto se corrige a projeção de dados e se integra, em entregas independentes, cada ação da interface à API. Onde o backend não possuir uma operação, completar contrato e persistência antes de habilitar o botão.

**Alternativas descartadas:** reescrever todo o frontend em React (regressão visual e prazo) e manter ações locais com `localStorage` (simulação de operações).

## Etapas

1. **Estabilização da camada live:** corrigir dados artificiais, erros de API ocultos, repetição de listeners, exportação e rótulos demonstrativos no modo real.
2. **Gestão de Pessoas:** solicitações, contas, equipes, convites, atribuições, revogação e autorização ponta a ponta.
3. **Central de Análises:** atribuições, rascunhos, avaliação DISEC, evidências, revisão, aprovação e publicação auditadas.
4. **Visão Geral + Ranking:** filtros, indicadores e histórico reais; mesmos dados que o restante do sistema.
5. **Acompanhamento 360°:** planos, metas, tarefas, reuniões, arquivos, eventos, mensagens e oportunidades vinculados.
6. **Portal Empresa:** experiência externa autorizada; perfil, tarefas e documentos sem vazamento entre empresas.
7. **Administração, e-mails e notificações:** versões DISEC, segurança, workers e comunicação persistente; integração em tempo real quando tecnicamente justificada.
8. **Homologação:** jornada de ponta a ponta em PostgreSQL descartável, revisão de permissão/segurança, visão responsiva e compatibilidade.

## Regra de aprovação

Cada etapa é concluída somente quando: a ação gera requisição real; o servidor aplica permissão e validação; ocorre alteração transacional; o retorno atualiza a tela e os outros dashboards relevantes; estados de falha são compreensíveis; os testes confirmam sucesso e falhas.

## Regra de entrega

Uma fase não concluída permanece explicitamente marcada como parcial. A ausência de ambiente PostgreSQL ou browser com CI impede alegações sobre testes não executados.
