# Aplicação do esboço DISEC de 14/12/2026

Autorização: usuário forneceu o esboço completo e pediu aplicar. Fonte: docs/metodologia/2026-12-14-esboco-completo.md. Não interpretar decisões em aberto como aprovações nem inventar catálogos, casos reais, assinaturas ou números do Termo que não foram fornecidos.

## Abordagem

Integrar uma nova versão de método (`workflowPolicy.version: 2026.12.4`) ao motor, à Governança e à Central existentes. Mantém versões, avaliações e fluxos antigos; novos comportamentos só para avaliações cujo método declara esta política. A alternativa de alterar o método antigo em lugar destruiria a rastreabilidade; um questionário independente com média 40/60 não satisfaz o esboço.

N1 usa os cinco critérios de Maturidade, escala 1–5 com âncoras, sem contato. Registra consultas com fonte, link e data, indícios B1/B2/B3/B5 separados da nota oficial, riscos e confiança (peso comprovado >=60% alta, >=30% média). Branco não vira zero. Cobertura >=70% habilita nota/trilha prevista; pesquisa pode terminar com lacunas documentadas e trilha pendente.

N2 usa Alinhamento e Prontidão e confirma só as dúvidas de Maturidade da N1, com justificativa de alteração. Uma reunião de 65 minutos, pendências documentais em cinco dias úteis, sem N2b para a versão nova. B2/B4 altos exigem referências a catálogos reais cadastrados; C2 alto requer aceite verificável de data, C3 alto presença do decisor em ata, C1=5 pedido/prazo/responsável. Diferença >20 no alinhamento exige justificativa; fechamento além de24h exige registro explícito do atraso, sem falsificar data. Nota final 40M+40A+20P, nunca média N1/N2. Prontidão ordena; não muda a trilha.

## Persistência e controles

Reutilizar avaliações DISEC e fluxo auditado; protocolo já existe. Adicionar catálogos autenticados e termos de fase assinados internamente com ator real e hash do retrato; assinatura gov.br permanece decisão aberta. PDF apresenta retrato/hash/ator/data e não promete certificação externa. Etapas assinadas exigem reabertura com motivo. Novas verificações são obrigatórias na API, não só na tela. Quatro olhos em todas as avaliações da versão nova. Validade12meses, contestação15dias configurável e marcos6/12meses são registros persistidos, sem envio automático a terceiros.

## Decisões abertas preservadas

Catálogos começam vazios (cadastro do Distrito); régua B1 preserva valores existentes e marca V1/complementares sem regra como avaliação manual. Âncoras são observáveis; exemplos reais aguardam fornecimento. Prazo15dias é configuração proposta e visível. Tamanho de amostra, gov.br e perguntas por vertical permanecem identificados para validação. Não afirmar reprodução de notas84,83,76,67,67,63 sem matrizes originais; manter teste dos pesos e os casos de referência que já existirem.

## Verificação

Testes puros de fórmula/cobertura/confiança/evidência/limites; testes API de adulteração, independência de atores, assinaturas e reabertura; navegador em banco descartável para N1→N2, catálogo, pendência e termo; regressão de métodos antigos; typechecks, build e reload local. Publicação em Git continua na branch atual autorizada; não criar merge nem PR.
