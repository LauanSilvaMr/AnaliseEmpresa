# Fase 2 — Superadmin completo e unificado

Data da validação: 12 de novembro de 2026.

## Resultado

O Superadmin passa a entrar diretamente no workspace ADTIS 2.0 quando o contexto ativo é `INTERNAL`. A navegação administrativa fica em uma barra lateral única e reutiliza os módulos existentes de identidade e acessos, captação, operações, DISEC, ranking, acompanhamento e governança.

O workspace legado permanece disponível como visão histórica durante a transição, mas não é necessário para executar as operações administrativas essenciais descritas nesta fase. Nenhuma operação depende de acesso direto ao PostgreSQL.

## Navegação e módulos reutilizados

| Grupo | Entradas | Módulo reutilizado |
| --- | --- | --- |
| Visão geral | Painel executivo, Indicadores, Pendências, Notificações | `ExecutiveDashboard`, `StaffOperations` e central de notificações |
| Gestão de pessoas | Administradores, Analistas, Gestores empresariais, Colaboradores, Contas, Equipes, Convites, Permissões, Sessões e segurança | `AccessManager` |
| Captação | Campanhas, Questionários, Inscrições, Triagem, Entrevistas, Decisões | `CampaignManager`, construtor existente e `StaffOperations` |
| Empresas | Todas as empresas, Cadastros, Documentos, Responsáveis, Carteiras | `StaffOperations` |
| DISEC | Avaliações, Revisões e aprovações, Resultados oficiais, Ranking, Histórico | `StaffOperations` e `RankingPanel` |
| Acompanhamento | Planos, Tarefas, Prazos, Mentorias, Evolução | `StaffOperations` |
| Governança | Relatórios, Auditoria, Metodologias, Configurações | `RankingPanel`, auditoria, `DisecSettings` e `EnvironmentSettings` |

As entradas são filtradas pelas capacidades efetivas da sessão. A barra lateral organiza responsabilidades sem criar cópias das telas operacionais ou regras paralelas.

## Capacidades administrativas

| Responsabilidade do Superadmin | Interface integrada | Controle aplicado |
| --- | --- | --- |
| Criar, convidar, suspender e reativar contas | Gestão de pessoas | Capacidades de conta e convite; reautenticação nas ações sensíveis |
| Definir perfis, permissões e escopos | Permissões e Contas | Concessões versionadas, escopo e contexto; elevação indevida rejeitada no servidor e no banco |
| Revogar sessões | Sessões e segurança | Revogação de sessão com revalidação da autorização |
| Gerenciar equipes e atribuir analistas | Equipes, Responsáveis e Carteiras | Escopo da equipe e RLS por empresa |
| Transferir empresas | Carteiras | Transferência preserva avaliações e remove o acesso antigo |
| Publicar questionários e configurar campanhas | Questionários e Campanhas | Revisão e publicação versionadas; versão publicada imutável |
| Acompanhar triagens, entrevistas e decisões | Captação | Fluxo operacional já existente e auditado |
| Consultar avaliações e gerenciar revisões | DISEC | Revisão independente e histórico preservado |
| Autorizar resultados oficiais | Resultados oficiais | Publicação condicionada ao fluxo válido e às capacidades efetivas |
| Administrar planos, tarefas, prazos e mentorias | Acompanhamento | Fluxos, responsáveis e prazos existentes |
| Visualizar empresas e indicadores administrativos | Empresas e Visão geral | Leitura condicionada ao contexto e à capacidade |
| Revisar auditorias | Governança / Auditoria | Eventos persistidos e somente leitura na interface |

## Proteções preservadas

- `lsnADMIN` continua identificado como Superadmin protegido e sujeito às proteções concorrentes existentes.
- Uma concessão subordinada não produz automaticamente uma atribuição `SUPERADMIN`.
- Autenticação, autorização por capacidade, contexto, RLS, reautenticação e auditoria continuam ativas.
- Avaliações, versões publicadas, resultados oficiais e históricos não são excluídos ou reescritos pela navegação.
- Fórmulas e pesos DISEC não foram alterados.

## Verificação

A execução descartável final `run-2026-11-12T23-18-54.217Z-886abd46` usou PostgreSQL em contêiner sem rede, volumes ou portas publicados, banco `adtis_v2_test` e `tmpfs`. Foram aprovados:

- 11 testes unitários de domínio;
- build de produção;
- migrações 001–028 e controles de grants/RLS;
- HTTP, identidade unificada e construtor de questionários pelo novo menu;
- regressões de segurança e proteção de `lsnADMIN`;
- jornadas integradas dos cinco perfis;
- jornada completa de captação, empresa, DISEC, publicação, acompanhamento e transferência;
- cenários pendentes de aceite, incluindo matriz completa de capacidades;
- navegador em desktop e mobile;
- paridade dos instaladores, com 1.819 objetos verificados.

O build mantém o aviso já conhecido de bundle JavaScript acima de 500 kB. Ele não impede a operação e pode ser tratado posteriormente com divisão de carregamento, sem alterar os fluxos desta fase.
