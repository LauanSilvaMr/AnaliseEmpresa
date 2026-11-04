# Identidade visual ADTIS — direção 4

Referência editável: [ADTIS v4 · direção sóbria](https://www.figma.com/design/y7cahpNqp0XK0PRGyMFmUc?node-id=12-8). As propostas anteriores foram preservadas. O frame de ranking contém dados ilustrativos e não representa uma consulta ao banco.

Esta revisão muda a composição do painel: indicadores primeiro, acompanhamento compacto depois e mais espaço para gráficos e tabelas. O banner promocional e a mensagem de publicação duplicada da visão geral foram retirados. Os atalhos de pendências, favoritos e ranking continuam funcionais.

A navegação tem fundo escuro, seleção clara e a logo oficial original em uma superfície branca compacta. O conteúdo usa superfícies claras, bordas discretas, menos sombras, números alinhados e cores reservadas a ações e estados. A tipografia continua DM Sans para leitura e Manrope nos títulos; o componente importado do Figma mantém Inter. O rodapé continua único, ocupando a largura integral ao fim da página.

A camada de apresentação está em `src/identity.css`. Preserva os modos compacto e alto contraste, foco de teclado, redução de movimento, impressão e adaptações para celular. Os cálculos e as avaliações não foram modificados.

Verificação: build Vite e testes da prévia. A referência no Figma foi inspecionada por imagem e corrigida para mostrar a logo e os filtros sem cortes. A ferramenta de navegador do ambiente não estava disponível para conferir o aplicativo renderizado. Entrega por commit e push, sem deploy.
