# Metodologia DISEC 2026.12.3 — evidências e condições de avanço

Implementação autorizada em 13/12/2026. **Proposta para calibração; não ativada no banco local.**

## Aplicação

Na Governança DISEC, em **Metodologia e perguntas da proposta**, use **Preparar melhorias 2026.12.3 para calibração**. A proposta incorpora âncoras 1–5, cobertura de 70% por pilar, zona de revisão 55–65 e validade de 12 meses. Mantém os 13 critérios, escala, pesos e cortes atuais.

Confira **O que muda nos critérios** e use **Baixar proposta para calibração** para obter a configuração. Não há ativação automática: o botão e a API exigem o registro da calibração. A preparação não altera métodos ou avaliações gravados.

## Requisitos da nova versão

Finalidade obrigatória: desenvolvimento, piloto ou parceria. Desenvolvimento permite avaliar necessidades sem exigir condições de piloto. Para piloto e parceria, a conclusão exige:

| Condição | Comprovação |
|---|---|
| Tecnologia | A1 ≥ 4, documento ou fonte verificada e demonstração no uso pretendido |
| Regulação | A4 ≥ 4 e condição compatível; dispensa pode atender com fundamento e fonte, sem nota inventada |
| Execução | Função responsável, data da entrega e compromisso documentado |
| Sustentabilidade | A5 ≥ 4, custos/prazo e recursos disponíveis ou comprometidos documentados |
| Dados pessoais | Uso definido e proteção demonstrada; ausência de dados pessoais exige justificativa documentada |

Cada condição registra situação, evidência, origem, função de quem verificou, data e próxima ação. Pendências permitem salvar rascunho e impedem concluir recomendação. A média não compensa uma condição crítica. Notas 4–5 de A1/A4/A5 exigem documento ou fonte oficial, inclusive em avaliações para desenvolvimento. A fonte não substitui a responsabilidade humana de conferir pertinência e conteúdo da prova.

A4 passa a medir somente a condição regulatória do uso pretendido; a PI é registrada em campo separado. A5 mede sustentabilidade da entrega, aceitando recursos próprios e receita. As sugestões antigas baseadas em patente ou captação não são transportadas para esses dois critérios na versão nova. Não há conversão ou recálculo de avaliações anteriores.

## Telas e TRL

N1 oferece pesquisa com fontes disponíveis e encaminhamento de lacunas à entrevista. **Condições de avanço, regulação, recursos e TRL** ficam na **N2**, onde é possível conversar com a startup e verificar documentos e demonstrações. Registros anteriores são preservados. Em versões antigas, esses campos são complementares e não mudam suas regras. O parecer curto da versão nova mostra condições atendidas, pendências e como resolvê-las.

O TRL é opcional. Quando utilizado, registre solução, versão, uso pretendido, nível declarado e sustentado, ambiente, prova dos testes, função do avaliador, data e próximo avanço. Níveis 5–6 exigem ambiente relevante ou operacional; 7–9, operacional. Esses controles são requisitos mínimos de documentação, não certificam o atendimento de todos os descritores NASA. O avaliador deve conferir os critérios de cada nível na referência oficial. TRL não gera pontos adicionais, não é convertido automaticamente para A1 e não comprova situação regulatória ou benefício clínico.

Referência: [NASA NPR 7123.1D, Apêndice E](https://nodis3.gsfc.nasa.gov/displayDir.cfm?Internal_ID=N_PR_7123_001D_&page_name=AppendixE).

## Calibração de campo — pendente

1. Selecionar 10–15 casos reais distintos: iniciais e avançados, diferentes verticais, casos incompletos e próximos ao corte. Usar códigos de caso, sem copiar dados pessoais.
2. Dois avaliadores aplicam a proposta independentemente, incluindo os requisitos, sem ver as respostas um do outro. A coleta pode usar a proposta baixada; não exige ativá-la na carteira.
3. Registrar notas por critério, pendências, decisão, tempo adicional e motivos das divergências. Comparar com a régua anterior; identificar decisões alteradas por requisitos críticos.
4. Medir concordância por critério e tempo adicional médio. Se ultrapassar 30 minutos, reduzir o trabalho antes de ativar. Revisar os descritores que geraram divergências.
5. Na proposta da Governança, registrar quantidade de casos, avaliadores, independência, tempo médio, relatório com referências e data da revisão. O registro é uma declaração administrativa auditável; a aplicação não afirma ter realizado ou validado os casos.
6. Conferir a proposta, justificar e usar **Ativar nova versão**, com autenticação administrativa. A nova versão vale somente para avaliações novas.

Não preencher esses campos com testes sintéticos. Uma calibração inicial identifica problemas de aplicação; resultados de adoção e impacto continuam exigindo acompanhamento longitudinal.

## Verificação de software

Unidade: `node --test tests/disec-decision-policy.test.mjs`. Integração API/navegador e PostgreSQL descartável: `node scripts/test-v2-disposable.mjs --methodology-policy-only`. Os casos sintéticos da integração são destruídos com o banco e não alteram a configuração local.
