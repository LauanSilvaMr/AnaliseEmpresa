# Fortalecimento da metodologia DISEC

Autorização: usuário pediu “aplique” após a revisão e as seis melhorias propostas nesta conversa.

## Decisões

- Manter 13 critérios, pesos 40/40/20, escala 1–5 e corte 60. Não recalcular avaliações existentes.
- Criar uma proposta 2026.12.3, incorporando âncoras completas, cobertura 70%, revisão 55–65 e validade 12 meses.
- Separar, dentro de A4, situação regulatória aplicável e propriedade intelectual; PI não libera requisito regulatório.
- A5 passa a avaliar recursos disponíveis/comprometidos para a entrega, em vez de premiar captação passada.
- Finalidade obrigatória na nova versão. Desenvolvimento não exige os requisitos de um piloto. Piloto e parceria exigem tecnologia demonstrada, conformidade aplicável, responsável e recursos para o compromisso. Dados pessoais exigem tratamento e responsabilidade descritos.
- Cada requisito registra situação, evidência, responsável pela verificação, data e pendência/próxima ação. Demonstração/teste documentado deve sustentar tecnologia; uma declaração não libera requisito crítico.
- Notas 4–5 em A1/A4/A5 exigem documento ou fonte oficial, além do texto de evidência. O TRL, opcional, registra solução, versão, uso, nível declarado e sustentado, ambiente, evidências, data e próximo avanço; não pontua automaticamente.
- Requisitos pendentes impedem concluir uma recomendação para piloto/parceria, mas permitem salvar rascunho. A interface mostra o motivo e como resolver.
- Calibração: proposta só pode ser ativada mediante registro administrativo de 10–15 casos reais, dois avaliadores independentes, tempo adicional médio até 30 minutos, relatório e data. Testes sintéticos não contam como calibração.

## Abordagem

Reutilizar JSON versionado do método e payload das avaliações, com módulo puro de política e componente compartilhado N1/N2. Evita migração de notas antigas e mantém uma única regra no navegador e servidor. A alternativa de ampliar para mais critérios foi descartada pelo escopo aprovado. A ativação automática sem calibração contrariaria a recomendação aceita; entregar a proposta na governança e manter esse bloqueio explícito.

## Validação

Testar compensação de A1/A4, lacunas, evidência declarada, não aplicabilidade, independência da PI, sustentabilidade sem captação, TRL fora de contexto/sem prova, calibração ausente e compatibilidade das versões antigas. Executar regressões do método, API em ambiente descartável, tipos e build. Não alterar dados reais para fabricar calibração.
