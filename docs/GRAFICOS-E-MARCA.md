# Gráficos e identidade visual

Os gráficos usam `GET /api/metrics?months=6` (ou `12`), com resultados calculados e salvos de análises com 33 critérios. A API respeita o isolamento por usuário e exclui startups arquivadas. Avaliações em auditoria ou revisão aparecem como provisórias. A média, distribuição de maturidade e dimensões vêm dessa mesma base; salvar notas atualiza o painel. Não há uma série histórica simulada. Sem resultados elegíveis, o painel mostra um estado vazio.

A prévia estática não se conecta ao PostgreSQL e não possui avaliações calculadas: seus gráficos ficam vazios. Para avaliar e visualizar resultados reais, utilize a API local conectada ao banco. Esta alteração não exige uma nova migração SQL.

A marca oficial é preservada em `public/brand/adtis-logo.png`, com origem documentada no mesmo diretório. O rodapé possui uma faixa de 3px com as cores fornecidas.
