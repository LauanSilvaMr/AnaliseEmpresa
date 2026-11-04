# Gráficos e identidade visual

Os gráficos usam `GET /api/metrics?months=6` (ou `12`), com resultados calculados e salvos de análises com 33 critérios. A API respeita o isolamento por usuário e exclui startups arquivadas. Avaliações em auditoria ou revisão aparecem como provisórias. A média, distribuição de maturidade e dimensões vêm dessa mesma base; salvar notas atualiza o painel. Não há uma série histórica simulada. Sem resultados elegíveis, o painel mostra um estado vazio.

A prévia estática não se conecta ao PostgreSQL e não possui avaliações calculadas: seus gráficos ficam vazios. Para avaliar e visualizar resultados reais, utilize a API local conectada ao banco. Esta alteração não exige uma nova migração SQL.

A marca oficial é preservada em `public/brand/adtis-logo.png`, com origem documentada no mesmo diretório. A identidade usa `#0b2329` e `#69a4a0`, cartões brancos e degradês em verde-petróleo. A logo foi reduzida, o rodapé fica na base do conteúdo e uma faixa de 16px percorre a base da tela, com espaço reservado para não cobrir os controles.
