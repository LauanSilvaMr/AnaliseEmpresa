# Triagem N1 e N2

A Central abre a pesquisa na etapa 2 e a entrevista na etapa 4. Use **Salvar rascunho** antes de sair. A aplicação avisa sobre alterações pendentes e confere a revisão no servidor. Os dados ficam no fluxo da análise, sem armazenamento local no navegador.

## Fluxo

1. Na N1, responda às 32 perguntas. A vertical secundária é opcional. Registre fontes sem dados pessoais. As evidências da aba própria podem ser vinculadas a várias respostas. Concluir libera o resultado e o JSON.
2. Abra **Validação DISEC e termo**. Confira a ficha no resumo, complete os controles oficiais de risco e evidência e assine o termo para avançar à Agenda. A pesquisa experimental não autoriza dispensar as verificações oficiais.
3. A N2 lê a ficha concluída dessa análise. A conferência altera a cópia da entrevista e mantém a pesquisa original. Registre o aceite real, os níveis e o encaminhamento. A classificação é preliminar abaixo do limiar de cobertura. A conclusão da ficha é separada da validação DISEC, da revisão e da publicação.
4. Avaliações antigas sem a nova ficha podem continuar pelo registro anterior. Na etapa 4 também é possível vincular uma única N1 concluída. Isso exige permissão de edição, coincidência da empresa e, quando presente, do identificador da análise. O servidor recalcula os pontos.

## Arquivos e integração

- `Triagem.tsx` coordena o modal, versões, resultado e persistência. `Pesquisa.tsx` e `guia.ts` apresentam as perguntas. `Entrevista.tsx` monta os sete módulos. `Resumo.tsx` leva as respostas para validação e revisão.
- `importar.ts` lê pesquisa JSON ou lista de rascunhos. O nome da empresa deve coincidir após normalizar espaços externos, caixa e Unicode. Não cria empresas. Na etapa 2, importar só altera o formulário aberto até o analista salvar. O JSON de hipóteses não possui status de comprovação.
- `shared/triagem-catalogo.mjs` contém o catálogo fornecido. `shared/triagem-config.mjs` reúne pesos, escalas, textos de apoio e limites provisórios. Os arquivos .d.mts descrevem o contrato TypeScript. Ao homologar uma régua nova, crie uma versão e preserve o catálogo e a ordem de opções das fichas históricas.
- `shared/triagem-pontos.mjs` é o cálculo comum ao navegador e ao Node. Segue o HTML para respostas enviadas à N2 com alternativa marcada. Sem nota a pergunta fica em aberto. A régua de 65 + 35 ainda não alimenta automaticamente o ranking oficial.
- `server/triagem.mjs` valida os dados, mantém um histórico das últimas 30 gravações por ficha e recalcula os resultados. As ações do fluxo usam as permissões por etapa, a revisão otimista e o controle de termos existentes. Não há conversão de uma pontuação experimental em termo assinado.

## Verificação

Execute `npm run frontend:typecheck`, `npm test` e `npm run build`. O teste `node scripts/test-v2-disposable.mjs --metodologia-completa-browser` usa Chromium e PostgreSQL descartável em Docker. O cenário cobre a passagem da N1 pela Agenda e N2 até a revisão.
