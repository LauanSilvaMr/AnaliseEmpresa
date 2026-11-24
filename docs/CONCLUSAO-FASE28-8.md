# ADTIS 2.0 — Fase 28.8: integração operacional

**Estado: implementação incremental; homologação pendente.** A autorização excepcional de continuidade está em [CONCLUSAO-FASE28-7.md](CONCLUSAO-FASE28-7.md). A fase 28.7 não está homologada. Nenhuma autorização para produção, merge ou supressão de testes.

## Entregas e evidências

| Requisito | Implementação | Evidência | Estado |
| --- | --- | --- | --- |
| Sincronização dos painéis autenticados | `frontend/src/shell/scripts/sincronizar-paineis.js`: reconsulta API; não repassa registros demonstrativos; verifica origem de mensagens | `865e1600`, `b7852e10`; teste isolado vermelho/verde | Implementado, validação integrada pendente |
| Navegação e atualização | `frontend/src/shell/scripts/navegacao.js`: atualiza painéis ao entrar | `3e6fc880` | Implementado, validação integrada pendente |
| Contexto empresarial | `frontend/src/integrations/live.js`: resolve links somente contra a projeção autorizada atual; aceita identificadores legados CAD; rejeita links inválidos; Central de Trabalho aponta para empresa específica | `b3ebfb87`, `d3eb9932`; testes isolados de resolução e rota passaram | Implementado parcialmente; navegação real a validar |
| Acompanhamento 360 | Preserva empresa e aba selecionadas durante atualização; retorna à carteira se a empresa não estiver mais autorizada | `b3ebfb87`, `d3eb9932`; testes isolados de preservação e remoção do escopo passaram | Implementado, validação integrada pendente |
| Robustez da inicialização | `frontend/src/panels/acompanhamento-360/scripts/acompanhamento.js`: captura URIError de links malformados | `b1f230de`, `43fd5c4d`; quatro cenários isolados passaram | Implementado, validação integrada pendente |

Os testes de regressão foram registrados em `tests/adtis-live-adapter.test.mjs`. Foram exercitados trechos reais do código em ambiente JavaScript isolado, sem afirmar que a suíte Node completa ou os testes Playwright foram executados localmente.

## Pendências de escopo

- Contexto unificado além das rotas de análise e acompanhamento, incluindo navegação por registro específico.
- Integração integral da jornada, sincronização de indicadores após todas as mutações e cobertura de concorrência.
- Central de Trabalho, responsabilidades, agenda, documentos, comunicação, busca global, notificações, histórico e portal: auditoria e consolidação incremental; não afirmar que recursos existentes estão ausentes sem verificar.
- Segurança ponta a ponta, revisão de acessibilidade, screenshots nos oito viewports e testes completos.
- Homologação acumulada das fases 28.7 e 28.8.

## Limitações de verificação

O ambiente de execução não dispõe de Docker nem PostgreSQL local. Execuções recentes do GitHub Actions, incluindo [45473194906](https://github.com/LauanSilvaMr/AnaliseEmpresa/actions/runs/45473194906), retornaram seis jobs reprovados, sem etapas de falha identificáveis no retorno consultado; tentativa de obter logs de execução anterior recebeu BlobNotFound. Não é possível atribuir as falhas a código ou infraestrutura sem evidência adicional. Não considerar os testes gerais aprovados.

Nenhuma alteração de layout aprovado, migrações aplicadas, banco operacional, main ou metodologia DISEC. Nenhuma fase posterior iniciada.
