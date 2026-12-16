# Admissão do login por origem

Problema comprovado por leitura: createApp mantém loginAttempts/loginWindow globais. Dez tentativas de qualquer cliente impedem todos os demais de autenticar no mesmo minuto. A missão exige limite de força bruta sem indisponibilizar outras contas.

Decisão: reutilizar createRequestLimiter com maxRequests=10 e clock injetado, indexado por req.socket.remoteAddress. Manter capacidade limitada (2000 origens), fail-closed quando saturado, limite global de requisições e resposta genérica existentes. Não confiar em X-Forwarded-For ou outros cabeçalhos fornecidos pelo cliente. Proxy confiável distribuído e rate limiting entre processos continuam exigindo desenho operacional específico; não presumir resolvidos.

Alternativas: contador global atual causa negação de serviço entre origens; nome de usuário sozinho permite bloquear arbitrariamente uma conta e gera cardinalidade não confiável; cabeçalhos não autenticados permitem contornar o limite. Endereço do peer é a escolha consistente com os limitadores de identidade/requisições existentes. Não persistir endereços nem credenciais nesta alteração.

Aceite: origem A recebe401 nas primeiras dez falhas e429 depois; origem B continua401 (processa autenticação), A não escapa mudando cabeçalhos; ambas recuperam orçamento na janela seguinte. Sem migração, sem alteração de cookies, hashing, MFA, sessões ou permissões.
