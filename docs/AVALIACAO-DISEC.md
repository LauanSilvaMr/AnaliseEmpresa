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

### Impacto sobre a carteira publicada

Na Administração Avançada, abra **Metodologia e versões**. Edite uma proposta, escolha a versão de referência e delimite a carteira por texto, setor e datas de publicação em UTC. A simulação usa a publicação oficial mais recente de cada empresa acessível. Informe a justificativa e selecione **Simular carteira**.

Alterar ponderação ou agregação permite o recálculo quando as escalas e os critérios conservam o significado e os registros originais reproduzem os pilares publicados. O cálculo usa somente valores acompanhados de evidência e justificativa. A ausência de critérios opcionais segue a renormalização da avaliação oficial. O relatório quantifica e identifica as exclusões, incluindo versões diferentes, evidência insuficiente e notas históricas que não puderam ser reproduzidas. A opção **Comparar somente os cortes** usa as notas publicadas mesmo quando a proposta muda o cálculo e sinaliza a comparação parcial.

O relatório inclui matriz de transição, impactos por vertical, setor e faixa de maturidade, variações das empresas e sensibilidade teórica dos critérios. A amplitude de sensibilidade expressa a variação máxima em pontos para um critério, considerando todos os critérios preenchidos na metodologia proposta. O CSV inclui transições, agrupamentos, variações, motivos de exclusão e sensibilidade. A justificativa e o resultado agregado ficam vinculados ao identificador da requisição na auditoria. As notas oficiais, o ranking e a metodologia ativa são preservados.

O relatório detalhado aceita até 500 empresas por execução e requer `methodology.simulate`, `methodology.read` e `reports.read`. O acesso às respostas originais depende também de `evaluation.read` na empresa. Node consulta o banco e passa ao Python os valores estritamente necessários ao cálculo. Controles por processo limitam a entrada a 2 MiB, a memória virtual a 512 MiB, o tempo de CPU a 3 s, o prazo total a 5 s e a concorrência a duas execuções.

## Avaliação

Abra uma startup em **Análises** e selecione **Avaliação DISEC**. A triagem deve estar aprovada e a análise em auditoria, alocada ao avaliador. Administradores e analistas com conta ativa e acesso autorizado podem avaliar; só administrador altera a metodologia. Esta mudança não ativa contas desabilitadas nem substitui a autenticação demonstrativa existente.

Registre vertical principal, secundárias e justificativa, data e participantes da entrevista, pontuações, justificativas e evidências. Os critérios começam como **Pendente**, com valor nulo. Nota zero é uma avaliação explícita e também exige justificativa e evidência.

**Salvar rascunho** preserva a condição Em avaliação, sem nota final ou classificação definitiva. O servidor impede concluir com critérios obrigatórios pendentes ou entrevista/enquadramento incompletos. Pontos fortes e limitações ficam associados à avaliação.

Se o administrador tornar um critério opcional, sua ausência não recebe zero: ele é excluído da média, e os pesos dos respondidos são normalizados proporcionalmente. Essa regra é informada na configuração e na avaliação. Um pilar sem qualquer critério completo permanece pendente e impede a conclusão. A metodologia inicial usa todos os 13 critérios obrigatórios.

Ao concluir, o servidor calcula pilares, contribuições, nota final, trilha, encaminhamento e explicação dos cortes. Valores completos determinam a trilha, antes da apresentação. Os cinco exemplos fornecidos pelo usuário são cobertos por testes, inclusive 60/60/0 → nota final 48 → Converter.

A conclusão DISEC não aprova contratos, não publica análises e não contorna a revisão independente do fluxo legado. O estado operacional da análise permanece separado da trilha DISEC.

## Entrevista da captação

No menu **Captação e Questionários**, abra **Respostas** e consulte a jornada da inscrição. Perfis autorizados podem agendar, confirmar, reagendar, cancelar e registrar ausência. O reagendamento conserva o horário anterior no histórico. Cancelamento e ausência devolvem a jornada à etapa de agendamento. A ausência só pode ser registrada depois do horário previsto, e a entrevista só é marcada como realizada ao salvar o levantamento completo. A tela usa o horário de Fortaleza (UTC−3). As alterações ficam no histórico da inscrição e não enviam convites externos.

## Evidências iniciais do Sistema Filho

A Central de Análises exibe as respostas originais de diagnósticos concluídos e convertidos para a empresa em análise. A consulta exige acesso à captação e à avaliação daquela empresa. A tela identifica instância, diagnóstico, versão do questionário e revisão das respostas. Durante o preenchimento, o analista pode consultar as declarações e registrar a validação da entrevista e a origem da evidência na justificativa.

| Perguntas do formulário 2026.11.1 | Dimensão de origem | Critérios DISEC a investigar na entrevista |
| --- | --- | --- |
| 1–3 | Estratégia e gestão | Equipe e execução. Confirme responsabilidades, rotina e resultados da gestão. |
| 4–6 e 10 | Solução e tecnologia | Tecnologia e produto, equipe e execução, regulatório e propriedade intelectual. Verifique uso real, capacidade técnica e documentação pertinente. |
| 7–9 | Processos e operação | Equipe e execução. Confirme controles, continuidade e práticas operacionais. |
| 11–13 | Público e relacionamento | Tração e mercado e adequação à persona. Valide demanda, público atendido e aderência ao público prioritário do DISEC. |
| 14–16 | Recursos e finanças | Capital e sustentabilidade financeira. Verifique documentos e disponibilidade de recursos. |

As declarações orientam a entrevista e permanecem como evidências preliminares. Enquadramento nas verticais, sinergia com a âncora, impacto no SUS, contribuição territorial e os critérios de prontidão exigem evidência complementar. A nota oficial mantém os pesos de 40%, 40% e 20% e usa os critérios consolidados.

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
- `POST /api/disec/simulate-portfolio`: comparação com `baseVersion`, `config`, `reason`, `filters` opcionais (`q`, `sector`, `since`, `until`) e seleção opcional `cutoffsOnly`. Clientes anteriores podem omitir `reason` para obter a comparação agregada de cortes.
- `GET/POST /api/disec/analyses/{id}`: histórico e ações `create`, `save`, `complete`.
- `GET /api/disec/approach`: carteira agrupada por trilha e metodologia.

Sessão e permissões são verificadas no servidor; POST exige Origin permitido. Mutações persistentes também exigem Idempotency-Key. Saves/conclusões exigem revisão atual. Auditoria e outbox são gravadas na mesma transação; eventos não copiam o texto privado das evidências.

Testes de regras: `node tests/disec.test.mjs`. Integração HTTP/PostgreSQL com banco descartável: `node tests/disec-integration.test.mjs`. Ambos estão nas suítes padrão. O instalador independente também verifica a instalação limpa e repetição sem perda de dados.

Para verificar o simulador integrado, use `npm run test:disec:python`, `npm run test:disec:portfolio` e `npm run test:journey:isolated`.

## Perguntas manuais versionadas (primeira entrega)

Na Governança DISEC, abra a proposta e use **Adicionar sugestões de perguntas DISEC**. As sugestões são instrumentos de investigação derivados dos 13 critérios, não um questionário oficial aprovado. Edite, adicione, remova e marque perguntas obrigatórias. A revisão de diferenças registra mudanças nas perguntas. A ativação existente, mediante justificativa e senha, persiste a configuração na nova versão; versões anteriores não são alteradas. A Central de Análise apresenta as perguntas da versão vinculada à avaliação e salva as respostas textuais no payload do critério. Perguntas obrigatórias sem resposta impedem a conclusão do critério obrigatório. Respostas não produzem notas automáticas; cálculo, justificativa e evidência permanecem manuais. A comparação de carteira sinaliza mudança semântica. Não há aprovação independente, vigência programada ou banco separado de perguntas nesta entrega. Testes de integração e navegador ainda precisam ser executados na aplicação completa.
