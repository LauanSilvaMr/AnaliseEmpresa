> Atualização de 12/11/2026: este documento preserva o histórico anterior. Implementação, evidências e pendências atuais estão em [RECONSTRUCAO-ADTIS-2026-11-12.md](RECONSTRUCAO-ADTIS-2026-11-12.md). Não interpretar resultados antigos como a execução final desta conversa.

# Cobertura real, sem equiparar nomes de testes a requisitos completos

Os IDs presentes nos logs exercitam partes do contrato. A aprovação de um teste com prefixo F06 não aprova automaticamente o requisito inteiro.

| Contrato | Estado | Evidência e falta |
| --- | --- | --- |
| F06-01 | PARCIAL | Hash/sessões preservados; login e ciclo administrativo HTTP; falta servidor antigo/rollback e todas as rotas |
| F06-02 | PARCIAL | Enum cinco perfis, SA/gestor E2E e analista/delegado SQL; falta colaborador E2E e projeções completas |
| F06-03 | PARCIAL | Subconjunto e elevação negados; faltam convite após revogação e gestor→colaborador E2E |
| F06-04 | PENDENTE | Matriz completa de todas as rotas/ações/papéis/empresas ainda não materializada |
| F06-05 | PARCIAL | Contexto e escopo básicos; faltam cadeias múltiplas, ciclos/profundidade no PostgreSQL |
| F06-06 | PARCIAL | Ator falsificado negado e RLS exercitada; faltam todas as inspeções negativas |
| F06-07 | PARCIAL | Guarda específica de ação e atribuição; falta revisão/aprovação/imutabilidade legadas em conjunto |
| F06-08 | PENDENTE | Coexistência com binário antigo e rollback D09 não executados |
| F06-09 | PARCIAL | Login real lsnADMIN e e-mail; snapshots originais preservados, falta prova de restart/sessão 013 sem metadata |
| F06-10 | PARCIAL | Auth regressão e lookup ausente; faltam todas as combinações reais de estado/cookie |
| F06-11 | PENDENTE | Throttle SQL preparado; falta relógio controlado e concorrência por alias |
| F06-12 | PARCIAL | Snapshot e contexto NONE testados; falta conta sem concessão alguma |
| F06-13 | PENDENTE | Suspensão e inconsistência active/detail ainda sem teste dedicado |
| F06-14 | PENDENTE | Reativação e corrida de recuperação/login ainda não testadas |
| F06-15 | PARCIAL | Replay HTTP após perda de escrita aprovado; faltam perdas isoladas de leitura e membership |
| F06-16 | PARCIAL | Aceite e reutilização 409 testados; faltam consumo concorrente, expiração e usuário existente |
| F06-17 | PARCIAL | Cifra e capturador/retry em memória aprovados; entrega persistente/SMTP pendente |
| F06-18 | PARCIAL | Revogação do root protegida; falta matriz inteira de suspensão/reset/rebaixamento |
| F06-19 | PENDENTE | Reauth implementada; faltam testes 299/301s, senha incorreta e fator habilitado |
| F06-20 | PARCIAL | 20 pares concorrentes protegem root; falta corrida revogação versus mutação |
| F06-21 | PARCIAL | Carregamento opcional e 403 empresarial; faltam falhas injetadas por módulo |
| F06-22 | PARCIAL | Navegador SA e CSS intactos; falta troca de usuário/contexto no mesmo navegador e todas as telas |
| F06-23 | PARCIAL | Replay autorizado e revogado; falta conflito de contexto/body, multi-alvos e cache legado desconhecido |
| F06-24 | PARCIAL | Sete funções auth, SELECT negado e senha técnica estável; falta toda a matriz de privilégios |
| F06-25 | PENDENTE | Não há E2E completo dos cinco perfis nem paginação/DTO de todos os módulos |

Os 25 contratos continuam sendo gate de identidade/ENFORCED_V2. A implementação local e os testes aprovados não encerram esse gate. Não há aprovação para ativação ou implantação.
