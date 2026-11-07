# Melhorias de análise e legibilidade

## Leitura

`src/readability.css`, carregado após os estilos base, reforça contraste, tamanho dos textos, campos, indicadores, navegação e estados de consulta. Campos desabilitados continuam legíveis: o bloqueio é indicado por fundo, borda e mensagem, sem apagar o texto. O fundo permanece contínuo em páginas longas.

As cores semânticas de informação, sucesso, alerta e erro permanecem distintas. A verificação por navegador inclui amostras de contraste em superfícies planas; não equivale a certificação completa de acessibilidade.

## Jornada DISEC

1. Ativar uma metodologia uma única vez. O editor informa quando a versão já está ativa e não houve mudança a publicar.
2. Iniciar avaliação. Havendo rascunho, a ação passa a ser **Continuar avaliação**.
3. Preencher enquadramento, entrevista e os três pilares. As seções de pilares são expansíveis e mostram contagem de respostas.
4. Consultar o progresso e abrir **Ver o que falta para concluir**. Os links revelam a seção e levam ao critério pendente.
5. Salvar rascunho mesmo com pendências. O resultado persistido continua identificado como o último salvo.
6. Concluir após preencher os requisitos. Há confirmação, pois a avaliação concluída será preservada sem edição.
7. Consultar o resultado em destaque. As respostas ficam disponíveis em **Consultar respostas e evidências**, separadas do resultado.
8. Iniciar reavaliação, preservando a anterior. Uma empresa inativa, outra alocação ou etapa incompatível mantém a restrição e apresenta o motivo.

A consulta de histórico legado foi identificada explicitamente como legada, sem apresentá-la como etapa obrigatória da avaliação DISEC.

O selo **Fluxo de análise** representa a revisão administrativa. A conclusão DISEC é independente e aparece junto da avaliação. Não houve mudança automática de estado nem eliminação da revisão independente.

## Sessão sem perda de preenchimento

O cliente mantém o perfil demonstrativo que já foi iniciado. Quando uma chamada recebe `SESSION_REQUIRED`, ele tenta renovar essa mesma sessão uma única vez e repete a chamada com o mesmo corpo e a mesma chave de idempotência. Requisições simultâneas compartilham a renovação.

A renovação não recarrega a página, não reabre a análise e não substitui o rascunho em memória. Contas revogadas não são renovadas automaticamente; erros de rede e falhas de renovação continuam sendo informados. A API permanece demonstrativa e não está liberada para produção.

Se necessário, o aviso de sessão oferece **Reconectar sem perder preenchimento**. Essa ação restabelece o acesso sem executar descarte ou carregamento da avaliação.

O prazo de sessão não foi ampliado, e autenticação real ainda é uma entrega separada.

## Precisão na apresentação

A função `displayScore` elimina somente ruído de representação binária perto de um centésimo exato, como a soma que deve apresentar **55,60**, mas antes aparecia como **55,59**. Continua truncando valores realmente fracionários: **59,999** é apresentado como **59,99**.

Os valores usados na classificação e os pesos configurados não foram alterados. Notas históricas salvas não são reescritas.

## Verificação e atualização

- Testes da metodologia incluem precisão de apresentação e preservação do corte de classificação.
- Testes do cliente verificam renovação concorrente, idempotência, corpo preservado, conta revogada e falha de renovação.
- `npm run test:analysis-browser` executa a jornada em banco isolado e confere amostras de contraste das principais telas. A jornada no navegador verifica preenchimento, perda de cookie de sessão, salvamento, conclusão, resultado, reavaliação e continuação sem descarte.
- Não há nova migração de banco nesta alteração. Para usar a interface atualizada, gerar novamente o build integrado e reiniciar o servidor.
