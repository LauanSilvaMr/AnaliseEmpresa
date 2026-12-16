# Exceções autorizadas ao manifesto protegido

## 2026-12-13 · Organização e publicação da branch completa

Autorização: usuário solicitou organizar as alterações, criar commits, fazer push da branch com mais de 400 commits e recarregar o servidor local.

- `CentralAnalises.tsx`: abre a N1 pelo questionário próprio e reduz o trabalho das dicas durante o movimento do ponteiro.
- `api.ts`, `types.ts`, `lib.ts`, `store.ts`, `components/Comum.tsx`, `components/ModalRegistro.tsx` e `panels/analises/styles/central.css`: integram os protocolos por fase, sua linha do tempo e as ações do questionário N1.
- `components/ModalN2.tsx` e `components/ModalRevisao.tsx`: integram as condições de avanço e o parecer; `features/methodology/dashboard-app.js` e `panels/analises/analises-app.js`: artefatos regenerados das fontes aprovadas.
- O manifesto é atualizado apenas para arquivos presentes nas alterações desta entrega. Divergências preexistentes em arquivos sem alteração nesta entrega não são incorporadas.

## 2026-12-13 · N1 como pesquisa e perguntas da startup na N2

Autorização: usuário pediu reorganizar as perguntas porque não dispõe das respostas da startup ou de reunião na N1.

- `shared/disec-method.mjs`: aceita lacunas documentadas por critério para concluir somente a pesquisa N1. Mantém B1, enquadramento e verificações finais N2; não atribui nota às lacunas nem publica trilha com encaminhamentos pendentes.
- `frontend/src/panels/analises/analises-app.js`: regenerado com guia de fontes públicas, anotações opcionais, registro de informação não localizada e pauta da N2. Os componentes da N1 alterados estão fora do manifesto.
- Os demais hashes e as alterações anteriores do workspace são preservados.

## 2026-12-13 · Metodologia com evidências e condições de avanço

Autorização: usuário solicitou “aplique” após a revisão da metodologia e as melhorias propostas.

- `frontend/src/admin/methodology-model.js`: diferenças de cobertura, revisão, validade, política, calibração, âncoras e pergunta-chave.
- `frontend/src/features/methodology/main.tsx`: monta a proposta calibrável na Governança real e ativa somente pela API autenticada. `dashboard-app.js` é regenerado pelo build.
- `frontend/src/features/analyses/components/ModalN2.tsx`: preserva e edita finalidade, verificações e TRL nas duas fases; `ModalRevisao.tsx`: mostra os requisitos reais no parecer curto. As mudanças anteriores desses arquivos são preservadas.
- Novos componentes `MethodologyProposal.tsx` e `VerificacaoDecisao.tsx` concentram a coleta e a proposta, fora do manifesto original.
- A nova versão não é ativada sem calibração real registrada. Avaliações anteriores mantêm sua régua.

O `protected-baseline.json` congela 140 arquivos. Cada linha abaixo registra uma alteração autorizada
explicitamente pelo responsável, com o hash atualizado no manifesto.

## 2026-12-07 · Gestão de Pessoas: "convite" passa a ser "Adicionar pessoa"

Autorização: pedido do responsável ("remova a parte de convite e transforme em adicionar, pois só quem
pode adicionar é o superadmin"), com liberação explícita para alterar os arquivos da Gestão de Pessoas.

Arquivos com hash atualizado (somente textos de interface):

- `frontend/pages/gestao-pessoas.html`
- `frontend/src/panels/gestao-pessoas/scripts/script-03.js`
- `frontend/src/panels/gestao-pessoas/scripts/script-06.js`
- `frontend/src/panels/gestao-pessoas/scripts/script-18.js`
- `frontend/src/panels/gestao-pessoas/scripts/script-20.js`
- `frontend/src/panels/gestao-pessoas/scripts/script-23.js`

Fora do manifesto, no mesmo pedido: `db/093_superadmin_supervised_invitation.sql` (aditiva: o Superadmin
pode indicar o admin delegado que supervisiona a pessoa adicionada), `db/runtime-grants.sql`,
`scripts/migration-catalog.mjs`, `server/app.mjs` (código INVALID_SUPERVISOR), `frontend/src/integrations/live.js` (botão e seção visíveis só ao
Superadmin) e `server/access-api.mjs` (cadastro de pessoa interna exige `superadmin.manage`; convites do
Portal Empresa seguem como antes). Cópias anteriores: `docs/testes-isolados/manual-1796645146482/gestao-pessoas-antes/`.

## 2026-12-07 · Central de Análises: nova tela em 8 etapas (Fase 1)

Autorização: pedido do responsável para converter `ADTIS-V4-Central-de-Analises.html` em React+TS com dados
reais, substituindo a Central antiga, com liberação explícita para alterar os arquivos protegidos da Central
("Sim, pode alterar"). Fórmula da nota: Opção B (o método DISEC continua oficial; nenhum peso ou corte mudou).

Arquivos com hash atualizado:

- `frontend/pages/analises.html` (uma folha de estilo nova no lugar das cinco antigas)
- `frontend/src/features/analyses/CentralAnalises.tsx`, `store.ts`, `types.ts`, `host.ts`, `panorama.ts`
- `frontend/src/features/analyses/components/Fila.tsx` e `Indicadores.tsx`
- `frontend/src/panels/analises/analises-app.js` (gerado por `npm run build`)

Arquivos removidos do manifesto, porque saíram do sistema (o layout antigo; continuam no histórico do git):
`config.ts`, `regras.ts`, `index.ts`, `PanoramaAnalitico.tsx`, `components/Dialogo.tsx`, `DistribuicaoSetor.tsx`,
`Flutuantes.tsx`, `FunilEtapas.tsx`, `Icones.tsx`, `Partes.tsx`, `RitmoSemanal.tsx` e
`frontend/src/panels/analises/styles/css-00.css` a `css-04.css`.

Arquivos novos incluídos no manifesto, para a Central continuar protegida: `frontend/src/features/analyses/fluxo.ts`,
`components/Agenda.tsx`, `components/Panorama.tsx` e `frontend/src/panels/analises/styles/central.css`.
O manifesto passa de 140 para 128 arquivos.

Fora do manifesto, no mesmo pedido: `frontend/src/integrations/live.js` (a projeção da fila passa a levar
`documentType` e `intakeOrigin`, que o servidor já devolvia), `tests/central-analises.test.mjs` e
`tests/analysis-panorama.test.mjs` (reescritos para o fluxo de 8 etapas).

## 2026-12-07 · Central de Análises: fluxo completo em 8 etapas com servidor (Fase 2)

Autorização: mesmo pedido da Fase 1 (troca da Central antiga pela nova, convertida do protótipo para
React+TS, com dados reais e "Sim, pode alterar" para os arquivos protegidos da Central). Nota: Opção B
mantida; os pesos 25/15/40/20 e o corte 60 do protótipo são só valores de exibição (`config.ts`); a nota
oficial e a regra de aprovação continuam as do método DISEC atual (`shared/disec-method.mjs`, não alterado).

Arquivos com hash atualizado:

- `frontend/src/features/analyses/CentralAnalises.tsx`, `store.ts`, `types.ts`
- `frontend/src/features/analyses/components/Agenda.tsx`, `Fila.tsx`, `Indicadores.tsx`, `Panorama.tsx`
- `frontend/src/panels/analises/styles/central.css` (CSS completo do protótipo)
- `frontend/src/panels/analises/analises-app.js` (gerado por `npm run build`)

Arquivo removido do manifesto, porque saiu do sistema: `frontend/src/features/analyses/fluxo.ts`
(substituído por `lib.ts` e `config.ts`).

Arquivos novos incluídos no manifesto, para a Central continuar protegida: `frontend/src/features/analyses/`
`lib.ts`, `config.ts`, `api.ts`, `components/Comum.tsx`, `ModalDados.tsx`, `ModalAgendar.tsx`, `ModalN2.tsx`,
`ModalRevisao.tsx`, `ModalRegistro.tsx`, `ModalConfirmacao.tsx` e `Painel.tsx`. O manifesto passa de 128
para 138 arquivos.

Fora do manifesto, no mesmo pedido: `db/095_analysis_flow.sql` (aditiva: tabela `adtis.analysis_flow` com
RLS e a função `adtis.analysis_flow_analysts()`), `db/runtime-grants.sql`, `scripts/migration-catalog.mjs`,
`server/analysis-flow-api.mjs` (novo), `server/v2.mjs`, `server/authorization.mjs`,
`shared/analysis-flow.mjs` e tipos `.d.mts` (novos), `scripts/test-v2-disposable.mjs`
(modo `--analysis-flow-only`), `package.json` e os testes `tests/analysis-flow.test.mjs`,
`tests/analysis-flow-isolated.mjs`, `tests/central-analises.test.mjs`, `tests/analysis-panorama.test.mjs`
e `tests/v2-analysis-panorama-browser.mjs`.

Divergências encontradas e NÃO registradas aqui (anteriores a esta fase, modificadas entre 19:13 e 19:31 de
2026-12-07, fora da Central): `frontend/src/features/methodology/dashboard-app.js`,
`frontend/src/features/overview/components/BottomSections.tsx`, `EcosystemAnalysis.tsx`,
`frontend/src/panels/gestao-pessoas/scripts/script-02.js`, `script-03.js`,
`frontend/src/panels/ranking-geral/styles/css-00.css` e `frontend/src/shell/overview-app.js`.

## 2026-12-07 · Central de Análises: ajustes visuais para igualar o protótipo

Pedido: usar todo o visual de `ADTIS-V4-Central-de-Analises (56).html`. Comparação por capturas, tela a tela.

- `components/Comum.tsx`: a janela recebe `id="mdl"` (e `id="cfm"` na sobreposta), para valerem as regras
  `#mdl .n2m…` do protótipo (N2, Revisão, Validação e Confirmação com 1280 px e 96 % da altura).
- `components/ModalDados.tsx`: botões Primária/Secundária das verticais voltam a usar `data-vp`/`data-vs`, como
  no protótipo; as classes `vp`/`vs` colidiam com o gráfico do funil e o subtítulo do card.
- `components/Painel.tsx`: o mapa de notas usa tantas colunas quantos critérios DISEC por pilar (5, 5, 3).
- `styles/central.css`: removida a regra `.vcard.pri .vact .vp,…` acrescentada antes.
- `analises-app.js`: regerado por `npm run build`.

## 2026-12-07 · Revisão do manifesto após ajustes de interface

- `components/Fila.tsx` e `components/Indicadores.tsx`: singular e plural de startup conforme a contagem.
- `Portfolio360App.tsx`: componente de carregamento enquanto a sessão e a carteira são consultadas.
- `analises-app.js`: bundle gerado a partir dos componentes atualizados.

Hashes conferidos com os arquivos versionados. Tipagem dos dois frontends, build integrado e suíte
unitária verificados antes do envio; as novas informações públicas de CNPJ têm nove testes específicos.

## 2026-12-08 · Central de Análises: Dados do cadastro manual como conferência

Pedido do responsável ("as 3 primeiras imagens são do sistema que o layout é errado, as imagens 4 a 6 são o
layout correto, corrija"): na janela Dados, a startup do cadastro manual deve seguir o padrão da importação.
O que veio do cadastro fica em "Conferir", com a caixa "Conferido", e não em "Preencher".

- `config.ts`: `ORIGENS.manual.recebe` passa a listar os campos que o cadastro manual traz (CNPJ, razão
  social, responsável, contato, abertura, situação, setor, segmento, CEP e endereço), e o texto da origem
  é atualizado. Campos vazios continuam em "Preencher".
- `components/ModalDados.tsx`: o CNPJ é preenchido a partir da projeção da fila. A análise só devolve o
  documento mascarado.
- `analises-app.js`: regerado por `npm run build`.

Fora do manifesto: `frontend/src/integrations/live.js`, cuja projeção da fila leva o CNPJ completo de
`GET /api/startups`.

## 2026-12-08 · Central de Análises: protocolo e reconfirmação na Receita na janela Dados

Pedido do responsável ("puxa o protocolo também de forma automática… faz uma reconfirmação com a API pelo
CNPJ na área, menos em CNPJ… destaque mais os textos em Dados na Central de Análise").

- `components/ModalDados.tsx`:
  - "Documento / protocolo" vem preenchido com o protocolo de triagem.
  - Botão "Reconfirmar na Receita" no cabeçalho de "Registro e situação cadastral". Ele reconsulta pelo
    CNPJ registrado e atualiza razão social, situação, abertura, segmento, CEP e endereço. O CNPJ não é
    alterado, e o que mudou volta para "a conferir".
- `api.ts`: `reconfirmarReceita` usa a rota oficial `POST /api/analyses/{id}/triage-refresh`.
- `config.ts`: `doc` entra no que o cadastro manual e o formulário trazem.
- `styles/central.css`: valores dos campos em destaque, estilos do botão e da mensagem.
- `analises-app.js`: regerado por `npm run build`.

Fora do manifesto:
- `frontend/src/integrations/live.js`: a projeção da fila leva o protocolo de triagem.
- `tests/v2-test-runtime.mjs`: opção de injetar uma consulta simulada da Receita.
- `tests/v2-central-dados-browser.mjs`: teste novo.

## 2026-12-08 · Central de Análises: Score removido da janela Dados; Setor e Segmento no Registro

Pedido do responsável ("remova score, e leve setor e segmento abaixo de protocolo ao lado de situação cadastral").

- `config.ts`:
  - "Registro e situação cadastral" passa a ter Data dos dados, Protocolo e Abertura na primeira linha,
    e Situação, Setor e Segmento na segunda. O Score sai da tela.
  - "Classificação" fica só com as verticais.
  - Textos que citavam o score foram ajustados.
- `lib.ts` e `components/ModalRevisao.tsx`: o score sai dos textos e da revisão.
- `analises-app.js`: regerado por `npm run build`.

Fora do manifesto:
- `shared/analysis-flow.mjs`: `score` deixa de ser obrigatório. Continua aceito para ler análises antigas.

Efeito na nota: a Nota da N1 de análises novas passa a ser o percentual de campos obrigatórios preenchidos,
regra que já existia para quando o score estava vazio.

## 2026-12-08 · Metodologia DISEC Meta 4 substitui a métrica anterior

Pedido do responsável, com autorização explícita para substituir integralmente a métrica antiga ("construa toda a
arquitetura de novas métricas… substitua totalmente por cima pela nova"), com base no documento
"Prompt-Completo-DISEC-Metricas-N1-N2-Dados-Prontidao.md".

- `shared/disec-method.mjs`: reescrito, somente o modelo Meta 4.
  - Escala de 1 a 5 com (n−1)/4; critério em branco fica fora da conta.
  - Evidência só é exigida acima do limite; `filledBy` é obrigatório.
  - Pesos A/B/C, régua do B1, fases mesa/entrevista e `calculatePreliminary`; trilha pelo quadrante.
  - Configurações anteriores (0 a 5, `aggregation`) são recusadas.
- `frontend/src/admin/methodology-model.js`: pesos dos pilares editáveis (soma 100); diff de fase, evidência, código e pergunta.
- `frontend/src/features/methodology/bridge.ts` e `main.tsx`: a trava 40/40/20 vira soma 100; só uma versão Meta 4 serve de base.
- Central de Análises (`CentralAnalises.tsx`, `store.ts`, `types.ts`, `lib.ts`, `config.ts`, `api.ts`, `components/ModalN2.tsx`,
  `components/ModalRevisao.tsx`, `components/ModalRegistro.tsx`, `components/Painel.tsx`, `components/ModalDados.tsx`):
  - A N1 passa a ser a triagem de mesa (modal novo `ModalN1.tsx`, fora do manifesto), com resultado preliminar.
  - A N2 vira entrevista mais confirmação da N1.
  - A composição passa a usar os pilares do motor, e "preenchido por" aparece em todas as telas.
  - Entram a prioridade A/B/C editável e os campos de Dados porte, natureza, município/UF e LGPD.
- `styles/central.css`: estilos `.dsc-*`.
- `analises-app.js`: regerado por `npm run build`.

Fora do manifesto:
- `shared/disec-method.d.mts`, `shared/disec-evidence-coverage.mjs`, `shared/disec-provenance.mjs`,
  `shared/analysis-flow.mjs(.d.mts)` e `shared/triage.mjs` (filtros de entrada).
- `server/disec.mjs`, `server/analysis-flow-api.mjs` (N1 exige triagem de mesa), `server/startup-stage-api.mjs`
  (filtros de entrada), `server/disec-portfolio-impact.mjs` e `scripts/impacto-disec.py`.
- `server/analytics/*` (o lead fica sem trilha antes da N1; simulador Meta 4).
- `web-analytics` (textos de trilha, simulador "E se?" e filtros no modal de liberação).
- `db/098_disec_meta4_weights.sql`: o banco aceita pesos editáveis com soma 100 e só o modelo Meta 4.
  A migração não é destrutiva.
- `integrations/adtis-child/catalogo-2026.11.2.json` e `catalog.py`: pergunta de vertical atrás da flag `ADTIS_CHILD_FORM_VERSION`.
- Testes e documentação (`docs/AVALIACAO-DISEC.md`).

Arquivos do manifesto que já estavam diferentes antes deste pedido e que esta entrega não alterou:
`gestao-pessoas`, `overview`, `Agenda.tsx`, `Comum.tsx`, `Fila.tsx`, `ranking-geral/css-00.css` e
`methodology/dashboard-app.js`. Os hashes deles **não** foram atualizados aqui.

## 2026-12-08 · Meta 4: perguntas de apoio na N1 e na N2, versão ao lado da nota

Pedido do responsável: a N1 e a N2 devem ter perguntas baseadas no documento e no formulário, com a lógica
verificada, e as pendências devem ser resolvidas.

- `shared/disec-method.mjs`: banco de perguntas `QUESTION_BANK`, com 24 perguntas na N1 (B1, B3, B5, A1–A5)
  e 20 na N2 (B2, B4, C1–C3). As respostas ficam em `scores[].answers` e não alteram a nota.
- `components/ModalN2.tsx`, `config.ts` e `api.ts`:
  - As respostas do formulário do Diagnóstico (`onboarding.childOrigin`) aparecem em cada critério.
  - O mapa `FORMULARIO_POR_CRITERIO` liga as perguntas do formulário aos critérios; a Q12 não alimenta o B1.
- `components/ModalRevisao.tsx`: perguntas respondidas e respostas por critério.
- `styles/central.css`: estilos `.dsc-perg` e `.dsc-form`.
- `analises-app.js`: regerado por `npm run build`.
- Versão da metodologia ao lado da nota (pendência 5 do documento):
  - `frontend/src/panels/ranking-geral/scripts/ranking.js`: célula da nota.
  - `frontend/src/features/portfolio/components/DisecTrlPanel.tsx`: comparação entre avaliações.

Fora do manifesto:
- `components/CriteriosDisec.tsx` e `components/ModalN1.tsx`.
- `scripts/ativar-metodologia-meta4.mjs`: ativação pela rota oficial.
- Testes `disec-meta4-parity`, `ativar-meta4` e `v2-central-n1-n2-browser`.

## 2026-12-12 · Fase "Melhoria geral": telas da Central e motor do método

Autorização: o responsável liberou, para os itens desta fase, os arquivos protegidos da Central de Análises
(ModalRevisao, ModalN2, ModalConfirmacao, Fila, Painel, CentralAnalises, store, types, config, api, lib e o
`analises-app.js` gerado) e o `shared/disec-method.mjs` (cobertura mínima, zona de revisão, validade e
pergunta-chave), mantendo pesos, escala 1–5, corte 60 e a paridade das notas do PDF. Cada item abaixo lista
os arquivos cujo hash foi atualizado no manifesto (conteúdo do commit do item).

### 1.1 · Tela da devolutiva

- `frontend/src/features/analyses/api.ts`: `lerDevolutiva`, `salvarDevolutiva`, `aprovarDevolutiva`.
- `types.ts`, `lib.ts`, `store.ts`, `CentralAnalises.tsx`: etapa 8 (Publicação) ganha a ação "Devolutiva →",
  que abre a janela nova `components/ModalDevolutiva.tsx` (fora do manifesto).
- `analises-app.js` não foi recommitado: o deploy roda `npm run build` e o regera.

### 1.2 · Painel da previsão da Meta 4 e do mapa de lacunas

- `api.ts`: `lerPrevisaoMeta4` e `salvarMetasMeta4`.
- `CentralAnalises.tsx`: o quadro novo `components/Meta4Painel.tsx` (fora do manifesto) abaixo do Panorama.

### 2.1 · Cobertura mínima por pilar (método 2026.12.2)

- `shared/disec-method.mjs`: campo opcional `minCoverage`, `pillarCoverage` e `incompletePillars`. Sem o campo (versões anteriores) o cálculo não muda; pesos, escala, corte 60 e a paridade do PDF ficam iguais.

### 2.3 · Zona de revisão no corte (método 2026.12.2)

- `shared/disec-method.mjs`: campo opcional `reviewBand`, `reviewBandHits` e `reviewBandPillars` no resultado concluído. Sem o campo, nada muda.

### 2.4 · Força da evidência

- `shared/disec-method.mjs`: lista `evidenceStrengths` e validação do campo opcional `forca` de cada nota.

### 2.5 · Validade da avaliação (método 2026.12.2)

- `shared/disec-method.mjs`: campo opcional `validityMonths`, gravado no resultado concluído.

### 2.6 · Concordância entre analistas

- `api.ts`: `lerMinhasCegas`, `salvarCega`, `lerConcordancia` e `sortearConcordancia`.
- `CentralAnalises.tsx`: o quadro novo `components/ConcordanciaPainel.tsx` (fora do manifesto) abaixo do quadro da Meta 4.

### 2.7 · Marcos pós-avaliação e painel de equidade

- `api.ts`: `lerAcompanhamento` e `registrarMarco`.
- `CentralAnalises.tsx`: o quadro novo `components/AcompanhamentoPainel.tsx` (fora do manifesto) abaixo do quadro da concordância.

### 3.1 · Pergunta-chave fechada por critério

- `shared/disec-method.mjs`: validação do campo opcional `keyQuestion` (texto, momento igual à fase do critério, fontes e motivo).

### 3.4 e 3.5 · Pontos a confirmar e roteiro da N2

- `ModalN2.tsx`: lista "Confirmar na reunião" no topo da Inicialização e da primeira parte das Perguntas (marcar confirmado ou ajustado); decisor presente marcado no início; com `meetingScript` no método (2026.12.2), as abas das Perguntas são as partes do roteiro (5.3) com o tempo sugerido. Métodos sem roteiro mantêm as duas abas.
- `types.ts`: `N1Registro.pontos`, `N2Registro.pontos` e `N2Registro.decisor`.
- `shared/disec-method.mjs` **não** foi alterado: o roteiro é validado em `server/disec.mjs` (`roteiroValido`).

### 4.1 e 4.2 · Formulário 2026.12.1

- `ModalN2.tsx`: critérios da reunião (B4, C1, C2, C3) em branco recebem a resposta fechada do formulário 2026.12.1 como sugestão autodeclarada (teto de 3). O hash registrado agora também cobre a edição feita em `1d86b56` por outra sessão de trabalho, que não atualizou o manifesto.
- `ModalN1.tsx` (fora do manifesto): sugestões dos critérios de mesa e enquadramento vindos do bloco DISEC.

### 5.1 · Coleta em paralelo

- `api.ts`: `lerPedidosDocumento` (leitura dos pedidos de documento da startup, rota existente `/api/workflow/startups/:id/documents`).
- `ModalN1.tsx` (fora do manifesto): quadro "Documentos a receber" na F2.

### 5.2 · Reunião agendada no início da N1

- `lib.ts`: `prazoDaLinha` aplica `prazoN1ComReuniao` (com a reunião marcada, a N1 vence até 2 dias antes).
- `Fila.tsx`: data da N2 marcada e alerta "N1 não concluída…" a 2 dias da reunião. O hash agora também cobre a edição de `1d86b56` (outra sessão), que não atualizou o manifesto.
- `store.ts`: `marcarReuniaoN1` (ação `agenda` já na etapa 2). O hash agora também cobre a edição de `1d86b56` (outra sessão).
- `ModalN1.tsx` (fora do manifesto): campo "Marque a N2" com a sugestão de 10 dias corridos.

### 5.4 · N2b condicional

- `ModalN2.tsx`: quadro "Segunda reunião (N2b)" na etapa Dados (motivos, roteiro só dos pontos dos motivos, dispensa e pedido com justificativa, registro da N2b realizada); recarrega o rascunho DISEC quando a N2b é marcada.
- `store.ts`: `concluirN2` calcula os gatilhos (`n2a`) antes de concluir a avaliação; `acaoN2b`.
- `types.ts`: `DadosFluxo.n2b`. O hash agora também cobre a edição de `1d86b56` (outra sessão).

### 5.5 · Revisão seletiva

- `ModalRevisao.tsx`: no último passo da Revisão, motivos do segundo olhar obrigatório ou a opção de pedi-lo. O hash agora também cobre edições anteriores de outra sessão (`1d86b56`), se houver.
- `store.ts`: `salvarRevisao` envia `segundoOlhar` ao concluir e avisa quando segue direto para a Confirmação.

### 5.6 · Prazos do fluxo enxuto

- `lib.ts`: `prazoDaLinha` e a ordenação usam o prazo com que a análise entrou (`prazosDoFluxo`) e o acréscimo de +5 dias úteis da N2b.
- `Fila.tsx`: a ordenação de "Minha fila" usa o prazo de cada análise.
- `types.ts`: `DadosFluxo.prazos`.

### 5.7 · Saúde do fluxo

- `CentralAnalises.tsx`: o quadro novo `components/SaudeFluxoPainel.tsx` (fora do manifesto) abaixo do quadro da concordância. Só essas duas linhas; o hash registrado é o desta versão (edições em andamento de outra sessão no mesmo arquivo não entram).
- `api.ts`: `lerSaudeFluxo`.

### 6.7 · Modo reunião na N2

- `ModalN2.tsx`: com roteiro no método, as Perguntas viram modo reunião (letras maiores, cronômetro discreto por parte, lista "pontos a confirmar" fixa no topo).
- `CriteriosDisec.tsx` e `ModalN1.tsx` (fora do manifesto): na N1 da 2026.12.2, pergunta-chave no topo do critério, apoio logo abaixo e fonte consultada ao lado; ajustes de layout dos quadros "Onde pesquisar" e "Marque a N2".

### Dados · base mais concreta (autorizado em 13/12/2026)

- `ModalDados.tsx`: data dos dados pelo dia local (antes vinha do UTC e virava "data no futuro", travando a conclusão); origem de cada valor (Receita, Formulário, Cadastro, Analista); conferência compacta ao lado do rótulo; motivo de cada campo inválido e atalhos "Corrija"/"Falta" no rodapé; justificativa por motivo da lista com complemento. O hash agora também cobre edições anteriores de outra sessão (`1d86b56`), se houver.

### Metodologia completa 2026.12.4 (autorizado em 14/12/2026: "refaça tudo e implemente o que o arquivo pede"; "faça" para registrar o manifesto)

- `CentralAnalises.tsx`: a N1 passa por `N1Roteador` (versão completa × anteriores).
- `ModalDados.tsx`, `ModalAgendar.tsx`, `ModalRevisao.tsx`, `ModalConfirmacao.tsx`: termo da etapa nos fluxos da versão 2026.12.4.
- `ModalN2.tsx`: reunião única (`ReuniaoCompleta`), sem decisor/N2b/aprofundamento na versão completa; termo da etapa 4.
- `store.ts`, `types.ts`: `concluirN1Completa`, `concluirN2` sem N2a com reunião única; `DadosFluxo.workflow`, `N1Registro.pesquisa`.
- `shared/disec-method.mjs`: validação das fases para o método completo.
- `methodology/main.tsx` e `dashboard-app.js`: bloco de governança (catálogos) ao lado da proposta de método.

### Metodologia completa · itens finais do documento (autorizado em 14/12/2026: "faça tudo que falta")

- `Fila.tsx`, `lib.ts`, `types.ts`: ordenação "Indício de vertical (V2 e V6 primeiro)"; só ordena, não entra em nota.
- `ModalAgendar.tsx`: provas de alinhamento (até três) e ficha da reunião de 1 página (`PosMetodoCompleto.tsx`, fora do manifesto).
- `ModalRevisao.tsx`: bloco "O que falta para Converter" e trilha prevista × oficial no parecer curto.
- `store.ts`: `registrarProvas`, `registrarOpiniao`.
