# N1 pesquisa, N2 entrevista

Autorização: usuário pediu reorganizar as perguntas porque N1 não dispõe de respostas da startup ou reunião.

Decisão: N1 consulta site, cadastros, publicações e material já recebido; não coleta compromissos, demonstração, caixa, disponibilidade nem TRL com a startup. N2 recebe esses assuntos e as lacunas da N1. O enquadramento B1 continua exigido. Nos demais critérios, “não localizado” ou “confirmar na N2” registra uma lacuna sem nota, nunca nota baixa automática. A cobertura continua exigida para nota/trilha e conclusão final, mas lacunas explicitamente encaminhadas não impedem terminar a pesquisa.

- [x] Testar conclusão da N1 com lacunas documentadas, preservação da exigência final e encaminhamento à N2.
- [x] Implementar registro de pesquisa por critério, orientações públicas e encaminhamento em lote dos campos sem informação.
- [x] Tornar aprofundamento de pesquisa opcional, remover formulário de reunião/TRL da N1 e mostrar resumo da pauta N2.
- [x] Verificar API/navegador, regressões, tipos, build e recarregar local.

Preservar avaliações concluídas, pesos, escala e mudanças anteriores na árvore. Não ativar a proposta 2026.12.3 nem inventar respostas/calibração.

Verificação: 764 testes passaram, 8 ignorados; oito cenários específicos de pesquisa passaram (incluindo preservação de rascunhos e cobertura por pilar). Navegador desktop/mobile e integração descartável API/navegador aprovados: N1 conclui sem reunião, produz pauta N2 e não inventa notas; N2 mantém comprovações e requisitos finais. Typecheck e build aprovados. Servidor local recarregado com Go, Node, PostgreSQL e worker READY. Revisão independente identificou e teve corrigidas a perda de anotações ao trocar situação/encaminhar em lote e a dispensa indevida de cobertura de outro pilar.
