# Gráficos e identidade visual

Os gráficos usam `GET /api/metrics?months=6` (ou `12`), com resultados calculados e salvos de análises com todos os critérios da sua versão. A API respeita o isolamento por usuário e exclui startups arquivadas. Avaliações em auditoria ou revisão aparecem como provisórias. A média, distribuição de maturidade e dimensões vêm dessa mesma base; salvar notas atualiza o painel. Não há uma série histórica simulada. Sem resultados elegíveis, o painel mostra um estado vazio.

A prévia estática não se conecta ao PostgreSQL e não possui avaliações calculadas: seus gráficos ficam vazios. Para avaliar e visualizar resultados reais, utilize a API local conectada ao banco. A gestão dinâmica de critérios requer a migração `006_criteria_catalog.sql`; veja `CRITERIOS.md`.

A marca oficial é preservada em `public/brand/adtis-logo.png`, com origem documentada no mesmo diretório. A identidade usa fundo claro, cartões brancos e detalhes em `#0b2329` e `#69a4a0`. A logo foi reduzida. O rodapé é uma única área contínua abaixo da barra lateral e da página, ocupando toda a largura. Usa fundo claro e uma faixa de 22px na própria base; acompanha a rolagem. O bloco de workspace foi retirado da lateral. A mensagem de propósito é um aviso flutuante com botão X; a preferência de fechamento fica salva no navegador e o aviso pode ser reaberto em “Sobre a plataforma”.
