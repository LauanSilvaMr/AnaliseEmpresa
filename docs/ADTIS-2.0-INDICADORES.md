# Contrato dos indicadores v2

Endpoint `/api/v2/metrics`, exclusivo `captacao.metrics` GLOBAL INTERNAL. Requer identidade v2 válida. Todos os dados usam o mesmo snapshot transacional. Não altera notas, trilhas, avaliação ou publicação. O endpoint existente `/api/metrics` conserva seu contrato.

| Campo | Fórmula/população | Unidade | Fixture/esperado |
| --- | --- | --- | --- |
| started | count(captacao.submission) | inscrições | 4 linhas = 4 |
| completed | count(state=SUBMITTED) | inscrições | 2 de 4 = 2 |
| converted | count(startup_id IS NOT NULL AND triage_state=LINKED) | inscrições vinculadas | 1 de 2 = 1 |
| completionRate | completed / started; null se started=0 | proporção [0,1] | 2/4 = 0,5 |
| conversionRate | converted / completed; null se completed=0 | proporção [0,1] | 1/2 = 0,5 |
| pending | solicitações documentais fora APPROVED/UNLINKED | solicitações | REQUESTED+SENT+CORRECTION = 3 |
| overdue | tarefas OPEN/DOING com due_at < relógio PostgreSQL | tarefas | tarefa DONE vencida não conta |

O contrato não chama `started` de startups únicas: uma empresa pode responder mais de um formulário. Vínculo a startup preexistente não é criação de nova startup. Datas de envio estão fixadas no servidor, sem enviar timestamp do navegador. Ainda não há filtro de período em v2/metrics: contagem é acumulada; não apresentar como indicador mensal. Distribuição por vertical, carga por analista, visitas/abandono e evolução estão pendentes, não simulados nem calculados por aproximação.

Ranking v2 agrupa por método, retorna uma entrada mais recente por empresa/método e posição apenas para complete=true com nota finita [0,100]. Preliminar e incompleta permanecem visíveis; snapshot aprovado anterior acompanha o novo rascunho até substituição aprovada. Aprovação não preenche publicationAt: não há publicação oficial automática. Ordem: versão ascendente, nota desc, criação ascendente e evaluationId ascendente. Esse desempate específico do ranking interno não altera approachOrder DISEC. Comparações/exportações futuras devem usar esse DTO, sem misturar método ou recalcular histórico.
