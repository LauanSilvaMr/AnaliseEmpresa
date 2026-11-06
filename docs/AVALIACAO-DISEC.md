# Avaliação DISEC configurável

A avaliação usa a metodologia fornecida pelo usuário: maturidade 40%, alinhamento 40% e prontidão 20%; 13 critérios iniciais; escala de 0 a 5. Não há IA nesta implementação. As cores, cartões, navegação e componentes de formulário existentes são reutilizados.

## Administrador

Em **Gestão → Critérios e versões**, use **Metodologia DISEC**. É possível configurar:

- Nome e pesos dos três pilares (total 100%).
- Média simples ou média ponderada por pilar.
- Critérios: adicionar, editar nome e orientação, mover entre pilares, remover, mudar peso e obrigatoriedade. Os pesos internos de cada pilar precisam somar 100%, mesmo se a versão estiver usando média simples.
- Escala: opções numéricas crescentes, começando em zero, com suas descrições; a maior opção normaliza o pilar para 100.
- Cortes independentes de maturidade e alinhamento e textos dos quatro encaminhamentos.
- Casas decimais da apresentação (0 a 4); a apresentação trunca valores para não mostrar um valor abaixo do corte como se o tivesse atingido.
- Ordem dos contatos e desempates: prontidão, nota final e data de conclusão, com sentido ascendente ou descendente.

A configuração é declarativa: não recebe JavaScript, SQL ou fórmulas executáveis. Os três pilares e as quatro combinações da classificação permanecem como estrutura da metodologia. A prontidão nunca muda a trilha.

Use **Simular cálculo no servidor** para conferir pesos e cortes com notas de pilares de 0 a 100. A simulação não grava nem altera avaliações. Para ativar, informe justificativa de pelo menos dez caracteres e clique em **Ativar nova versão**. O editor invalida a simulação quando a configuração muda. Sem versão ativa, não é possível iniciar avaliações DISEC. A ativação usa controle de concorrência e idempotência.

Cada versão é imutável no PostgreSQL. Avaliações já iniciadas conservam a versão fixada na criação, incluindo rascunhos. Alterações não recalculam resultados históricos. O catálogo anterior continua acessível, separado, para preservar as avaliações legadas.

## Avaliação

Abra uma startup em **Análises** e selecione **Avaliação DISEC**. A triagem deve estar aprovada e a análise em auditoria, alocada ao avaliador. Administradores e analistas com conta ativa e acesso autorizado podem avaliar; só administrador altera a metodologia. Esta mudança não ativa contas desabilitadas nem substitui a autenticação demonstrativa existente.

Registre vertical principal, secundárias e justificativa, data e participantes da entrevista, pontuações, justificativas e evidências. Os critérios começam como **Pendente**, com valor nulo. Nota zero é uma avaliação explícita e também exige justificativa e evidência.

**Salvar rascunho** preserva a condição Em avaliação, sem nota final ou classificação definitiva. O servidor impede concluir com critérios obrigatórios pendentes ou entrevista/enquadramento incompletos. Pontos fortes e limitações ficam associados à avaliação.

Se o administrador tornar um critério opcional, sua ausência não recebe zero: ele é excluído da média, e os pesos dos respondidos são normalizados proporcionalmente. Essa regra é informada na configuração e na avaliação. Um pilar sem qualquer critério completo permanece pendente e impede a conclusão. A metodologia inicial usa todos os 13 critérios obrigatórios.

Ao concluir, o servidor calcula pilares, contribuições, nota final, trilha, encaminhamento e explicação dos cortes. Valores completos determinam a trilha, antes da apresentação. Os cinco exemplos fornecidos pelo usuário são cobertos por testes, inclusive 60/60/0 → nota final 48 → Converter.

A conclusão DISEC não aprova contratos, não publica análises e não contorna a revisão independente do fluxo legado. O estado operacional da análise permanece separado da trilha DISEC.

## Histórico e abordagem

Resultados concluídos, seus documentos referenciados, justificativas, avaliador, datas e metodologia são preservados. Concluídos não podem ser alterados pelo endpoint nem por UPDATE/DELETE direto. **Iniciar reavaliação** cria um novo registro com a versão atualmente ativa e referência à avaliação anterior. Só há um rascunho por startup pelo fluxo da API; revisões concorrentes são recusadas.

Na lista de **Análises**, abra **Ordem de abordagem DISEC**. A lista considera a última avaliação concluída por startup ativa, agrupada pela trilha e pela versão da metodologia. Versões diferentes não são misturadas em um ranking único, pois escalas, pesos e cortes podem mudar. Enquanto uma reavaliação estiver em andamento, a última conclusão permanece identificada como avaliação concluída nesta lista. A tela de avaliação mostra o rascunho separadamente.

O ranking e os relatórios anteriores mantêm seus dados e metodologia legados; não são recalculados ou preenchidos com notas DISEC. Não são geradas prioridades A/B/C automaticamente.

## Atualizar o PostgreSQL próprio

Preserve `.env.local`, certificados e banco. Com a aplicação parada, execute na raiz do código atualizado:

```sh
psql -X -h localhost -U postgres -d adtis -f db/self-hosted/10-aplicar-schema.sql
npm ci
npm run db:check
npm run build
APP_ORIGIN=http://localhost:3000 npm start
```

A migração **009_disec_evaluation** cria duas tabelas com RLS forçado e proteções de imutabilidade. Não apaga ou converte avaliações anteriores. Pode ser reaplicada pelo instalador, que verifica as migrações já concluídas. O diagnóstico agora verifica 12 tabelas protegidas. Não execute o migrador de desenvolvimento contra o banco próprio.

Para desenvolvimento isolado: `npm run db:migrate`. A demonstração estática não simula novas avaliações ou versões DISEC; precisa do serviço integrado com PostgreSQL.

## API e validação

- `GET/POST /api/disec/methods`: leitura e ativação versionada, com `baseVersion`, `config` e `reason`.
- `POST /api/disec/simulate`: simulação administrativa com `config` e `notes`.
- `GET/POST /api/disec/analyses/{id}`: histórico e ações `create`, `save`, `complete`.
- `GET /api/disec/approach`: carteira agrupada por trilha e metodologia.

Sessão e permissões são verificadas no servidor; POST exige Origin permitido. Mutações persistentes também exigem Idempotency-Key. Saves/conclusões exigem revisão atual. Auditoria e outbox são gravadas na mesma transação; eventos não copiam o texto privado das evidências.

Testes de regras: `node tests/disec.test.mjs`. Integração HTTP/PostgreSQL com banco descartável: `node tests/disec-integration.test.mjs`. Ambos estão nas suítes padrão. O instalador independente também verifica a instalação limpa e repetição sem perda de dados.
