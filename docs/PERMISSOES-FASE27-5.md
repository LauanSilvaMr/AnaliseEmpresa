# Fase 27.5 — Perfis e permissões (primeira entrega)

Baseline: 2b4adcc1cffcfc0859af28ebf92da7e44450480a; [CI 45379462238](https://github.com/LauanSilvaMr/AnaliseEmpresa/actions/runs/45379462238), 135/135 testes Node, 3/5 jobs. Navegador falhou em locator.filter(has) por usar uma referência ao diálogo ancestral dentro do section; corrigido para locator de heading relativo. Job PostgreSQL local falhou no bootstrap com Connection terminated unexpectedly; causa definitiva não comprovada, não alterar bootstrap nem mascarar falha nesta rodada.

## Quatro perfis de produto e contratos vigentes

| Perfil | Identidade técnica | Escopo e limites |
| --- | --- | --- |
| Superadministrador | SUPERADMIN | Autoridade efetiva depende de sessão, atribuições e contexto; conta original protegida. |
| Administrador | ADMIN_DELEGADO | Sem ações padrão; concessões expressas, escopo, validade, ancestralidade e limites do delegador. |
| Analista Geral | ANALISTA | Operações conforme catálogo e concessões; análise e acompanhamento dentro do escopo; aprovação/publicação não são presumidas. |
| Usuário Empresa | GESTOR_STARTUP | Contexto empresarial e vínculo ativo; operações autorizadas da própria empresa. COLABORADOR é delegação subordinada, não quinto perfil de produto. |

Fonte: shared/permissions.mjs e shared/permissions.json (74 ações), server/authorization.mjs, db/040_company_relationships.sql. Matriz descreve contratos, não concede permissões.

Correção: analysisCan exige contexto ativo INTERNAL, capacidade INTERNAL e escopo GLOBAL ou STARTUP correspondente a empresa explícita. Rejeita contexto ausente, outro contexto, escopo desconhecido e ações ausentes. Sem mudança no backend ou catálogo. A interface não substitui autorização SQL.

Verificação: RED/GREEN isolado em 9 condições; sintaxe do adaptador. Ajustados fixtures unitários ao formato real de sessão. Acrescentados cenários sintéticos no navegador/API: administrador delegado com account.read não acessa diagnóstico; analista scoped lê engajamento próprio, não acessa outra empresa, gestão de contas, diagnóstico ou criação de oportunidade sem workflow.manage. Mantidos testes de superadministrador, empresa, delegação e revogação existentes. A execução completa depende do CI; nenhum teste local de PostgreSQL/navegador realizado nesta sessão.

Ainda pendente: executar test:registration:isolated, test:access:isolated, --company-only e demais suítes de segurança em ambiente descartável; validar os estados de conta, revogações e expiração, matriz de todas as ações por perfil e contexto, testes negativos de edição/exclusão/publicação, revisão de todas as telas. Não declarar homologação integral. Impeccable: revisão estática (launcher local indisponível); Context7: Playwright filter has relativo; Superpowers: regressão e evidência. Sem merge, deploy ou banco operacional.
