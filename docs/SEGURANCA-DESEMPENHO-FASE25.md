# Fase 25 — Segurança e desempenho (primeira entrega)

- Limite HTTP local: 240 requisições/minuto por endereço de conexão, até 2000 endereços por janela. A saturação recusa novas chaves sem apagar bloqueios vigentes; a janela seguinte libera capacidade. A limitação ocorre antes da resolução da sessão. Não confiar diretamente em cabeçalhos de encaminhamento do cliente. Em implantação atrás de proxy, validar topologia e configurar limitação na borda para evitar penalizar usuários que compartilham IP.
- Tempos de recepção HTTP: cabeçalhos 15 s, requisição 60 s, verificação 5 s e keep-alive 5 s. Não são limites de execução SQL ou prazo de resposta do servidor.
- HEAD entrega metadados do arquivo, sem ler seu conteúdo integral. GET mantém o comportamento anterior.
- Interface mantém frames da própria origem e bloqueia embedding de outras origens e objetos. CSP parcial; não é política completa contra XSS. Layout e comportamento das páginas aprovadas preservados por intenção; homologação de navegador necessária.
- Testes de hospedagem e limites incluídos no npm test.

## Gate antes de produção

CI completo verde, teste de carga representativo (p95/p99, CPU, memória, conexões, erros), EXPLAIN ANALYZE em base isolada, revisão de isolamento e acessos, MFA, backup e restauração de banco e documentos, gestão de segredos e monitoramento. Validar políticas de retenção, bases legais, atendimento a titulares e resposta a incidentes com responsáveis institucionais. Não declarar conformidade LGPD somente com testes técnicos.

A limitação em memória não protege globalmente múltiplas instâncias; usar controle distribuído/borda antes de escala horizontal. Nenhuma migração ou mudança no ambiente real.
