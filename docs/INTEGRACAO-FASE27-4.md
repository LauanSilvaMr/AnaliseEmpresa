# Fase 27.4 — Integração de dashboards (primeira entrega)

Baseline: 4a019bfb4220bfcf9a862dfcef2d823231ea6f57; [CI 45377993145](https://github.com/LauanSilvaMr/AnaliseEmpresa/actions/runs/45377993145), 134/134 testes Node e 5/5 jobs. A fase 27.3 foi publicada e validada, mas a auditoria exaustiva de ações permanece aberta.

Inteligência Empresarial agora consulta, sob demanda por empresa, os mesmos endpoints de oportunidades e engajamento usados pelo Acompanhamento 360°. Exige contexto interno e workflow.read no escopo; o backend PostgreSQL mantém suas verificações. Não cria tabelas, índices de engajamento, pontuações DISEC ou novas operações de edição. Distingue zero real, lista vazia e indisponibilidade; usa apenas os dados retornados. As métricas de 30 dias seguem a janela de registro definida pelo SQL. Limite de 100 oportunidades; quantidade ativa vem da agregação do servidor. Cancelamento e descarte de resultados quando filtros mudam ou diálogo fecha.

Verificação isolada: regressão da projeção, 10 condições; sintaxe do adaptador. Teste de navegador acrescentado com empresa e oportunidade sintéticas no PostgreSQL descartável; CI novo necessário. Sem alteração de layout aprovado, banco operacional, main ou produção.

Pendências 27.4: triagem de captação, atribuição individual de tarefas, sincronização de estados e dados entre módulos, integração externa, exportações e revisão integral de permissões. Próxima etapa 27.5 deve verificar identidade e escopos antes da homologação final.
