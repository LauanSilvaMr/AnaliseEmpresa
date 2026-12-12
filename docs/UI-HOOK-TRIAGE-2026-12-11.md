# Triagem restrita dos 18 alertas de CSS — 2026-12-11

Escopo: `web-analytics/src/modules/diagnosis/painel/diagnostico.css` e `web-analytics/src/modules/empresas/dash-geral.css`. Revisão do detector UIAudit/Impeccable, não auditoria integral das páginas. Os números de linha abaixo são os originais e permanecem estáveis.

Resultado: **6 corrigidos, 0 suprimidos, 12 mantidos em aberto**. Nenhuma configuração compartilhada ou exceção foi alterada. O detector pós-alteração retorna 12 avisos, com código 2 esperado por avisos remanescentes.

| Arquivo | Linha | Regra / seletor | Resultado e fundamento |
|---|---:|---|---|
| diagnostico.css | 93 | layout-transition / `.fill` | Corrigido: removida interpolação de largura; dimensão proporcional preservada. |
| diagnostico.css | 101 | layout-transition / `.vbar i` | Corrigido: removida interpolação de altura; dimensão proporcional preservada. |
| diagnostico.css | 104 | layout-transition / `.fn .bar div` | Corrigido: removida interpolação de largura; texto e medida preservados. |
| diagnostico.css | 161 | layout-transition / `.wf-browser` | Corrigido: removida interpolação de max-width; alternância de dispositivo preservada. |
| diagnostico.css | 195 | layout-transition / `.wf-prog i` | Corrigido: removida interpolação de largura; progresso preservado. |
| diagnostico.css | 498 | layout-transition / `.fnx-bar` | Corrigido: removida interpolação de largura; conteúdo interno e proporção preservados. |
| diagnostico.css | 275 | side-tab / `.ck` | Em aberto: acento vinculado à variável de categoria `--k`; não há evidência suficiente para remover desenho aprovado. |
| diagnostico.css | 293 | side-tab / `.crow` | Em aberto: acento vinculado ao grupo `--g`; verificar página completa antes de alterar. |
| diagnostico.css | 355 | side-tab / `.ck` | Em aberto: reforço posterior do mesmo acento da linha 275; não é um novo componente. |
| diagnostico.css | 795 | side-tab / `.hist div` | Em aberto: histórico temporal; o aviso mecânico não demonstra defeito. Preservado sem declarar falso positivo confirmado. |
| diagnostico.css | 84 | border-accent-on-rounded / `.kpi` | Em aberto: categoria `--k`; revisão visual completa necessária. |
| diagnostico.css | 187 | border-accent-on-rounded / `.wf-gain` | Em aberto: composição de formulário aprovado, acento laranja; não redesenhado. |
| diagnostico.css | 269 | border-accent-on-rounded / `.gcell` | Em aberto: categoria/grupo `--g`; revisão visual completa necessária. |
| diagnostico.css | 433 | border-accent-on-rounded / `.lcard` | Em aberto: classificação `--c`; revisão visual completa necessária. |
| diagnostico.css | 726 | border-accent-on-rounded / `.lk` | Em aberto: classificação `--c`; revisão visual completa necessária. |
| diagnostico.css | 685 | side-tab / `.lcard2.g-in` | Em aberto: estado de preenchimento, acompanhado de chip `.gtsc.in`; sem evidência para suprimir. |
| diagnostico.css | 686 | side-tab / `.lcard2.g-rdy` | Em aberto: estado pronto, acompanhado de chip `.gtsc.rdy`; sem evidência para suprimir. |
| dash-geral.css | 9 | side-tab / `.dx-todo-i` | Em aberto: prioridade/categoria `--k`, também expressa no número; alteração visual exige evidência adicional. |

## Verificação executada

Fixture HTML sintética, sem conta, dados reais, chamadas de API ou serviço de produção. Playwright Chromium headless renderizou os seis seletores alterados em 1440×900 e 390×900, antes e depois. Larguras e alturas computadas foram idênticas; não houve overflow horizontal do documento. As capturas finais de cada viewport são idênticas byte a byte às originais. A remoção das transições mantém os valores finais de gráficos e progresso, eliminando a interpolação de propriedades de layout. Não foi medido ganho de frames em produção.

Evidências locais: `/tmp/adtis-ui-audit/check.mjs`, `results.json`, `detector-after.json`, `before-1440.png`, `after-1440.png`, `before-390.png`, `after-390.png`. As duas capturas finais foram inspecionadas visualmente. A fixture móvel expõe texto comprimido no funil legado `.fn`, idêntico antes/depois; isso não comprova o estado da página completa e está fora dos 18 alertas.

Limites: as capturas demonstram preservação dos seis elementos alterados, não validam os 12 acentos mantidos nem estados completos autenticados. Não se atribui nota global de acessibilidade/performance/theming sem examinar páginas completas. O cabeçalho de diagnostico.css registra origem em modelo HTML aprovado; portanto avisos estéticos isolados não autorizam presumir que o desenho é um defeito.

## Regressão adicional confirmada durante o teste de Empresas

O teste de navegador real, com APIs locais interceptadas, revelou desalinhamento de 19,56 px entre protocolos dos cartões vizinhos a 1500 px. Medição anterior: Delta `.stg` 177,09 px e protocolo a 322,22 px do topo; Alfa `.stg` 157,53 px e protocolo a 302,66 px. O parágrafo de orientação variava entre uma e duas linhas.

Correção autorizada em `web-analytics/src/modules/empresas/v4/empresas-v4.css`: `.stg p` reserva `min-height:2.9em`, equivalente às duas linhas da tipografia herdada (1,45). Conteúdo maior continua expandindo; nenhuma altura máxima ou truncamento foi acrescentado. Isso preserva as descrições semânticas e alinha o bloco seguinte para as variações verificadas.

`node --test tests/dash-geral-browser.test.mjs` passou pelas verificações originais de alinhamento, duas colunas e ausência de cortes em 1500 e 2400 px, gerando `docs/testes-isolados/manual-1797042894816/empresas-v4-{1500,2400}.png`. Captura de 1500 px inspecionada. A execução então encontrou expectativa textual antiga independente na linha 186 (`Cadastrada` versus `Aguardando liberação`), encaminhada ao responsável pelos testes. Portanto esta execução não é declarada integralmente aprovada. `git diff --check` passou.
