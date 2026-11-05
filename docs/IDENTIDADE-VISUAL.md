# Identidade visual ADTIS

O layout anterior foi restaurado a partir do commit `393c4b9`, conforme a referência do usuário: lateral branca, logo oficial vertical, painel de acompanhamento e cartões originais. O rodapé único continua ao final do layout.

Os estilos gerais vêm de `src/styles.css`. `src/onboarding.css` contém os estilos funcionais de cadastro, pré-triagem, pesquisa de setores e ferramentas da avaliação. `src/workspace-design.css`, importado por último, define a apresentação das áreas internas solicitadas: cadastro, triagem, startups, pendências, ranking, relatórios e análise. O painel de visão geral, a navegação e o rodapé mantêm a organização anterior.

A apresentação interna usa branco e superfícies claras, títulos em `#0b2329`, ações em verde-petróleo e detalhes em `#69a4a0`. Indicadores, estados e barras de conferência compartilham os componentes de `src/WorkspaceDesign.jsx`. Âmbar identifica atenção; não representa aprovação ou reprovação automática.

As telas ganham cabeçalhos com hierarquia, resumos em cartões, filtros com rótulos acessíveis, tabelas com seleção visível, fichas de startups e quadro de análises com estados vazios. Na análise, as três áreas têm descrição, resumo no topo, referências por dimensão e destaque para notas positivas sem evidência. No cadastro, as seções ficam numeradas visualmente e as ações permanecem acessíveis ao rolar o formulário. As seções opcionais mantêm seu caráter complementar.

Foram preservados os 101 setores, a opção de setor personalizado, o catálogo de critérios versionado e as funções de cadastro e avaliação. As mudanças de apresentação não exigem migração do banco. Build e testes automatizados verificam a compatibilidade; a inspeção visual no navegador não estava disponível neste ambiente. Não houve publicação no Sites nesta etapa.

Os frames de alternativas no Figma continuam como referências históricas e não representam a versão atual da interface.
