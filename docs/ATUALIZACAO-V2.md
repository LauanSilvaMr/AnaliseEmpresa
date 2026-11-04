# ADTIS v2 — acompanhamento e leitura

## Funcionalidades disponíveis

- Favoritar startups pelo ícone de estrela no ranking; abrir a lista pela visão geral ou botão Favoritos.
- Filtros avançados por dimensão, pontuação mínima, data de publicação e presença de pontos de atenção. A pontuação é recebida do servidor/fixtures, nunca recalculada no cliente.
- Ordenação por posição oficial, nome, data ou dimensão. A coluna de posição preserva o ranking original ao aplicar filtros.
- Até cinco visualizações salvas por navegador, com busca, setor, faixa e filtros avançados; permitem reabrir e excluir uma combinação.
- Comparação de duas ou três startups, com lista visível das selecionadas e remoção individual.
- Central de pendências para perfis internos: revisão, auditoria e triagem. A fila é derivada dos estados recebidos; não inventa prazos nem substitui autorização de análise.
- Preferências de leitura em **Visualização**: espaçamento confortável/compacto e contraste reforçado.
- Tipografia maior, botões de ao menos 42px, cartões com maior definição, link para pular a navegação e redução de movimento.

Favoritos, visualizações e preferências são locais ao navegador, compartilhados entre os perfis demonstrativos daquele navegador e sem sincronização com a conta. Não guardam notas, evidências, documentos ou tokens. O aplicativo continua utilizável se o navegador bloquear localStorage. A prévia hospedada permanece fictícia e somente leitura.

## Design editável

[Figma — proposta de ranking ADTIS v2](https://www.figma.com/design/y7cahpNqp0XK0PRGyMFmUc?node-id=4-130)

A proposta usa texto e hierarquia editáveis, componente de botão e tokens importados da biblioteca Simple Design System. Ela registra a direção visual do ranking; não é uma captura idêntica de todas as telas da aplicação.

## Validação

`npm test` inclui cinco testes adicionais para filtros combinados, ordenação sem mutação dos índices, risco, preferências inválidas/armazenamento bloqueado e prioridade de pendências. `npm run test:preview` compila a prévia e confirma o bloqueio de gravações. O build normal também é verificado. A ferramenta de navegador gerenciado não está disponível nesta sessão; não houve nova validação visual do site no navegador. O layout editável do Figma foi inspecionado por imagem.
