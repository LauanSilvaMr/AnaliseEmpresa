# PLANO MESTRE ADTIS 2.0

> Revisão local de implementação autorizada em 11/11/2026: declarações de “somente documentação”, “não iniciar automaticamente” e “APTA” abaixo registram a etapa anterior, não o estado atual. Os bloqueios A/B/C da auditoria prevalecem até validação. Catálogo normativo: [CONTRATOS](ADTIS-2.0-CONTRATOS.md); política referencial: [RETENCAO](ADTIS-2.0-REFERENCIAS-RETENCAO.md); evidências atuais: [PROGRESSO](ADTIS-2.0-PROGRESSO.md). Não há autorização para ambiente real.

**Status:** Especificação de referência para planejamento e implementação em fases.  
**Escopo:** Evolução aditiva da plataforma existente.  
**Referência técnica esperada:** branch `feat/railway-test-auth`, commit de baseline `a5c2074`, sujeito à reconciliação com o deploy efetivo.  
**Ambiente existente:** React/Vite, Node.js, PostgreSQL 18 na Railway, autenticação administrativa `lsnADMIN`, migrações 001–013.  
**IMPORTANTE:** Esta especificação não é prova de que os recursos propostos já estejam implementados. O código é a fonte da verdade para o estado atual.

## 1. Missão e princípios

Transformar a ADTIS em uma plataforma integrada de **captação → triagem → cadastro → avaliação → classificação → revisão → acompanhamento → evolução → relatórios**, preservando integralmente o funcionamento já existente.

### Regras inegociáveis

1. Não excluir, substituir indevidamente ou reduzir funcionalidades e permissões atuais do Superadministrador; preservar a conta `lsnADMIN`.
2. Não apagar empresas, avaliações, notas, documentos, respostas, comentários, histórico ou referências de autoria.
3. Não alterar o banco local, volumes, backups ou banco da Railway durante diagnóstico e desenvolvimento sem autorização operacional específica.
4. Não executar seed de demonstração no ambiente real nem migrações destrutivas sem validação, backup e plano de recuperação.
5. Novos módulos devem ser aditivos, com compatibilidade retroativa durante a transição.
6. Autorizações devem ser verificadas no backend e, quando aplicável, no PostgreSQL; não confiar apenas em elementos ocultos na interface.
7. Manter resultados preliminares diferenciados de avaliações oficialmente publicadas.
8. Preservar versões de questionários, submissões originais, critérios, avaliações e revisões.
9. Separar funções de administração, avaliação e acesso empresarial por princípio de menor privilégio.
10. Aplicar proteção de dados, auditoria, mecanismos de retenção e procedimentos legais de correção/exclusão quando cabíveis.

## 2. Perfis e governança

### 2.1 Superadministrador

Controle integral das funcionalidades existentes e novas: contas, perfis, permissões, equipes, empresas, questionários, captação, avaliações, publicações, rankings, acompanhamentos, auditoria, relatórios e configurações. Nenhum subordinado pode alterar ou desativar o Superadmin. Impedir exclusão/desativação do último Superadmin e testar operações concorrentes. Operações críticas exigem confirmação reforçada e auditoria.

### 2.2 Administrador subordinado

Administração delegada, com escopos e permissões específicos. Pode gerenciar somente os usuários, questionários, equipes, avaliações ou relatórios que lhe forem concedidos. Não pode atribuir privilégios superiores aos próprios, alterar o Superadmin ou publicar resultados sem permissão.

### 2.3 Analista

Triagem, avaliação atribuída, notas e justificativas, evidências, pendências documentais, comentários, solicitações e acompanhamento. Pode reabrir avaliações somente mediante autorização. Não possui poderes de administração global.

### 2.4 Gestor da startup

Acessa e administra o próprio cadastro empresarial, documentos, colaboradores autorizados, respostas a questionários, solicitações, etapas de acompanhamento e informações de resultado liberadas.

### 2.5 Colaborador da startup

Acesso delegado dentro da própria empresa, restrito aos recursos permitidos.

**Decisão arquitetural:** modelo RBAC com verificação contextual (ação + recurso + vínculo empresarial + atribuição + estado), incluindo isolamento de dados entre startups e rastreabilidade de delegações.

## 3. Núcleos novos de administração

### 3.1 Gestão de contas e perfis

- Listar, pesquisar, convidar, ativar, suspender e desativar contas.
- Gerenciar papéis, permissões granulares, equipes, organizações vinculadas e responsáveis.
- Convites por e-mail com token seguro, prazo de validade e uso único.
- Fluxos de primeiro acesso, redefinição de senha, recuperação, revogação de sessões e auditoria.
- MFA recomendada para perfis administrativos; segurança de sessões, controle de tentativas e confirmação reforçada em ações críticas.
- Contas de empresa podem vincular-se a uma ou mais organizações somente com autorização explícita.
- Preservar identidades, IDs, autoria e as credenciais existentes durante as migrações.

### 3.2 Gestão de startups e representantes

- Dados institucionais, identificação legal, responsáveis, contatos, vertical/território, usuários vinculados.
- Histórico de questionários, documentos, avaliações, pendências e acompanhamentos.
- Empresa e usuário são entidades distintas; uma empresa admite múltiplos representantes.
- Na integração inicial, reutilizar `adtis.startup` se o diagnóstico validar que ela é a identidade empresarial canônica. Não duplicar entidades desnecessariamente.

### 3.3 Construtor de questionários — prioridade crítica

- Editor visual de seções, perguntas e ordenação, sem programação.
- Tipos: texto curto/longo, número, porcentagem, data, escolha única/múltipla, escala, contato, upload.
- Regras obrigatórias, validações de tipo, máscaras, instruções e perguntas condicionais.
- Biblioteca versionada de perguntas reutilizáveis.
- Estados: rascunho, revisão, publicado, suspenso, encerrado, arquivado.
- Versionamento imutável das versões publicadas; respostas sempre ligadas à versão original.
- Publicação por link de captação ou convite, com público-alvo e janela temporal.
- Segurança de formulários expostos: validação no servidor, rate limit, proteção contra abuso e duplicidade, limites de arquivos e autorização.
- Templates: captação inicial, maturidade tecnológica, maturidade empresarial, alinhamento DISEC, prontidão, acompanhamento periódico.
- Perguntas podem mapear critérios de avaliação versionados, mas respostas **não devem mudar notas automaticamente** sem regras explicitamente aprovadas.

## 4. Estrutura de dados de captação

**Decisão:** começar com **separação lógica no mesmo PostgreSQL**, não com um segundo banco físico. Acrescentar esquemas como `identity`, `captacao` e `workflow`, sujeitos à inspeção do banco existente. Isso facilita consistência transacional, custo e operação; isolamento físico poderá ser avaliado se houver necessidade comprovada.

Entidades conceituais, a reconciliar com o esquema real:

- Identidade canônica em `adtis.app_user`; `identity.principals`, `roles`, `permissions`, `role_permissions`, `user_roles`, `organization_memberships`, `invitations`, `session_audit` acrescentam atributos/vínculos sem um segundo cadastro de usuários (decisão Fase 0.6).
- `captacao.questionnaires`, `questionnaire_versions`, `question_sections`, `questions`, `question_options`, `question_rules`, `question_publications`.
- `captacao.submissions`, `submission_answers`, `submission_drafts`, `submission_events`, `submission_attachments`, `submission_organization_links`.
- `workflow.document_requirements`, `document_requests`, `document_evidence`, `evaluation_revisions`, `followup_plans`, `followup_tasks`, `followup_interactions`, `notifications`.

As tabelas são propostas e não contratos de nomes definitivos. Cada migração será aditiva e versionada, em sequência posterior à última migração efetivamente existente. Não reescrever migrações já aplicadas.

Armazenar anexos em objeto privado; banco contém identificadores, metadados, hash, autorização e vínculos. Criar índices, chaves, restrições, RLS e políticas explícitas. Auditoria não deve registrar senhas, tokens ou conteúdo sensível desnecessário.

## 5. Jornada da startup

1. Superadmin cria um questionário de captação.
2. Revisor autorizado valida; a versão é publicada.
3. Startup acessa link ou convite e preenche o formulário.
4. Respostas ficam em rascunho, com salvamento progressivo.
5. Envio final fixa versão, registro, autoria e timestamp.
6. Central de captação recebe a submissão e registra evento.
7. Equipe verifica completude, documentos, duplicidade e elegibilidade.
8. Inscrição validada é vinculada à startup existente ou origina novo cadastro, sem descartar a submissão original.
9. Empresa é atribuída a analista ou equipe.
10. Analista avalia evidências, maturidade, alinhamento DISEC e prontidão.
11. Resultado entra no ranking interno com status correto; publicação oficial exige aprovação apropriada.
12. Pendências, planos, tarefas, reuniões e encaminhamentos permitem acompanhamento contínuo.
13. Novas evidências podem produzir nova avaliação/revisão, preservando as anteriores.
14. Superadmin acompanha funil, equipes, indicadores e relatórios.

Estados de captação sugeridos: recebida, incompleta, aguardando documentos, em verificação, validada, não elegível, encaminhada, arquivada. Todas as decisões relevantes precisam de justificativa e histórico.

## 6. Avaliações, ranking, pendências e maturidade

### 6.1 Metodologia a preservar/verificar

Planejamento funcional desejado: **40% Maturidade** (tecnologia, tração, equipe, regulatório/PI, capital), **40% Alinhamento DISEC** (verticais, sinergia com âncora, impacto potencial no SUS, persona, território), **20% Prontidão** (intenção, agenda, decisor). O diagnóstico do código atual deverá comprovar como esses pesos são implementados; não recalcular resultados históricos silenciosamente. Versionar critérios e algoritmos.

### 6.2 Reabertura sem perda de dados

Analista com permissão pode solicitar reabertura. Exigir justificativa e registrar responsável, data, avaliação original e ciclo novo. Preservar todas as notas, comentários, evidências e decisões anteriores. A nova revisão fica editável sem destravar retroativamente a antiga. Reaprovação controla publicação do resultado.

### 6.3 Ranking interno completo

Incluir todas as startups com avaliação, mesmo não publicadas. Exibir estados publicado, preliminar, em revisão, incompleto ou com pendência. Somente notas calculáveis recebem posição numérica; sem nota válida, manter lista de não classificadas. Filtros por vertical, período, território, responsável, nível, trilha e status. Ranking interno não torna resultados públicos automaticamente.

### 6.4 Pendências documentais

Status como solicitada, enviada, em análise, aprovada, rejeitada e necessita correção; registrar autor, responsável, prazo, evidência, observação e histórico. Upload deve ser privado, autorizado, validado e auditado.

### 6.5 Maturidade e evolução

Mostrar nível atual, notas por dimensão, critérios atendidos/parciais/não atendidos, evidências ausentes, requisitos para progressão, recomendações, comparação histórica. Concluir tarefas não altera nota automaticamente; reavaliação depende de critérios e validação.

## 7. Acompanhamento e portal empresarial

### Acompanhamento

Linha do tempo da empresa, tarefas, prazos, responsáveis, reuniões, solicitações, metas e evidências. Preservar as quatro trilhas existentes: **Converter** (negociação direta), **Desenvolver** (desenvolvimento, mentoria e pitch), **Conectar** (parcerias, fornecedores e contatos) e **Nutrir** (contato leve e manutenção do relacionamento). Toda troca de trilha exige registro e justificativa.

### Portal da startup

Login empresarial seguro, cadastro, representantes autorizados, questionários, salvamento de rascunhos, envio de documentos, pendências, status, atividades, comunicações e resultados liberados. Proteger campos internos, notas ainda reservadas e dados de outras empresas. Substituir progressivamente interface de questionário legado **após inventário, mapeamento e validação**; nunca apagar respostas antigas.

## 8. Painel executivo do Superadmin

Preservar as telas atuais e acrescentar indicadores de captação (visitas, iniciadas, concluídas, abandono, distribuição por vertical/território), avaliação (em análise, preliminares, publicadas, maturidade), operação (tarefas, atrasos, carga por analista), acompanhamento (trilhas, evolução, planos), contas (ativas, suspensas, convites) e auditoria. Definir corretamente cada métrica e limites de visualização/exportação.

Adicionar busca autorizada, fila de trabalho, alertas, detecção de possíveis duplicidades sem fusão automática, comparação histórica, filtros e relatórios auditáveis. Notificações internas primeiro; e-mail transacional depois, com controle de duplicidades.

## 9. Segurança e continuidade

- Testes positivos e negativos de autorização por papel, recurso, empresa e atribuição.
- Preservar `lsnADMIN`, proteção do último Superadmin e sessões/credenciais já existentes.
- Princípio de privilégios mínimos para contas técnicas do banco.
- Auditoria de criação de contas, alterações de permissões, questionários, reaberturas, notas e publicações.
- Proteção dos anexos, limitação de requisições, cookies seguros e autenticação apropriada.
- Backup e **teste de restauração** antes de implantações estruturais.
- Migrações separadas de build/start e dos deploys comuns.
- Feature flags para ativação gradual, quando viáveis.
- Plano de rollback de código, preservando novos dados; nunca depender de reversão destrutiva automática do banco.
- Ambiente Railway ativo não é ambiente de experimentação destrutiva. Usar dados sintéticos ou anonimização apropriada em testes.
- O link HTTPS público da Railway com login não equivale a rede privada. Adicionar controle adicional de acesso antes de abrir a usuários externos, conforme objetivo do projeto.

## 10. Fases e dependências

**Fase 0 — Diagnóstico e baseline (obrigatória).** Confirmar a branch/commit corretos, comparar com Railway, inventariar rotas, tabelas, migrações, contas, painel Superadmin, metodologia, ranking, fluxo legado, testes e dependências. Capturar contratos atuais, riscos, backups e restauração. Não alterar arquivos, ambientes ou DB durante o diagnóstico.

**Fase 1 — Identidade, papéis e permissões.** Administração de usuários, convites, vínculo empresa/usuário, RBAC/contexto, proteção do Superadmin, sessão/auditoria; testar preservação de funcionalidades atuais.

**Fase 2 — Estrutura de captação.** Migrações aditivas, APIs de entidades, armazenamento, isolamento e testes de integridade.

**Fase 3 — Construtor de questionários.** Editor, modelos, biblioteca, condições, versionamento e publicação; sem alterar respostas antigas.

**Fase 4 — Formulários e submissões.** Links autorizados, rascunhos, envio, anexos, idempotência, auditoria, dashboards de captação.

**Fase 5 — Triagem e empresas.** Detecção de duplicidade, verificação, vínculos, criação/associação à empresa e atribuição de analistas.

**Fase 6 — Pendências e revisões.** Solicitações documentais, reabertura sem perda histórica, aprovações e regressões.

**Fase 7 — Ranking e maturidade.** Ranking interno completo com alertas, critérios, pontuação, históricos e mapa de evolução.

**Fase 8 — Acompanhamento.** Planos, tarefas, encontros, ações, trilhas e indicadores.

**Fase 9 — Portal do cliente.** Acesso empresarial isolado, questionários e pendências, próprios resultados autorizados.

**Fase 10 — Transição do legado.** Inventário real, importação/mapeamento idempotentes, validação, compatibilidade, substituição gradual de telas.

**Fase 11 — Inteligência, notificações e relatórios.** Painéis, filas, busca, indicadores, alertas e exportações controladas.

**Fase 12 — Homologação e implantação.** Testes integrados, segurança, carga, documentação, backups/restauração e rollout gradual.

## 11. Contrato de entrega para cada fase

Cada fase deverá fornecer: (1) requisitos e critérios de aceite; (2) inventário de contratos existentes afetados; (3) decisões técnicas; (4) migrações e plano de execução, quando necessárias; (5) implementação frontend/backend; (6) testes automatizados e de autorização; (7) comprovação de regressão; (8) documentação; (9) instruções de implantação e recuperação. **Interface visual funcionando, isoladamente, não significa fase concluída.**

## 12. Instruções imediatas para o Codex — Fase 0

1. O diagnóstico anterior examinou o checkout `/workspace/AnaliseEmpresa` no commit `4176eeb` e não deve ser tomado como baseline da Railway sem reconciliação.
2. O terminal local do operador confirmou a pasta `~/Documentos/AnaliseEmpresa-codex-interface-api-integradas`, branch `feat/railway-test-auth`, commit `a5c2074`, rastreando `origin/feat/railway-test-auth`.
3. Existem arquivos locais não relacionados **a preservar sem alterar**: `api/index.mjs` (modificado), `.gitignore~`, `compose.yaml.bak`, `scripts/build-preview-empty.mjs`, `tatus --short` (não rastreados).
4. Identificar acesso à branch/commit corretos e comparar com código efetivamente implantado, sem mutações automáticas.
5. Reexaminar migrações 001–013, autenticação `lsnADMIN`, Superadmin, APIs, metodologia e fluxo de ranking.
6. Explicitar quais partes deste plano já existem e quais são propostas.
7. Entregar relatório de lacunas, riscos e sequência exata de arquivos para Fase 1, **sem implementar ou modificar arquivos, GitHub, Railway, PostgreSQL, Docker ou backups**.

**Critério de saída da Fase 0:** baseline validado e plano de mudanças aditivas aprovado; só então começar Fase 1.

## 13. Resolução documental da Fase 0.6

A instrução do operador na Fase 0.6 autoriza editar somente os documentos de planejamento no worktree `AnaliseEmpresa-ADTIS-v2`, sem código, bancos, serviços, credenciais, commits ou push. Isso supera a proibição anterior de editar documentos, sem ampliar autorização operacional. O Plano Mestre original permanece intacto; as duas correções acima resolvem a duplicidade conceitual de usuários e a omissão de Desenvolver, sem retirar requisitos.

O contrato definitivo da Fase 1 está em [FASE-1-IDENTIDADE-PERMISSOES.md](FASE-1-IDENTIDADE-PERMISSOES.md), decisões D01–D09: cinco perfis, projeção legada não autorizadora, RLS por capacidade/contexto, armazenamento único de credenciais/sessões 013, active canônico, proteção de lsnADMIN e último Superadmin, autenticação recente, frontend por capacidades, replay reautorizado e gate LEGACY_ADMIN_ONLY/ENFORCED_V2. A matriz F06-01–25 define os testes futuros.

Critério documental de saída: dez itens da Fase 0.6 fechados e rastreáveis. APTA significa pronta para solicitar autorização de desenvolvimento isolado da Fase 1. A reconciliação Railway, schema real, backup/restauração e autorização operacional continuam obrigatórios antes de operar ambiente existente; não foram realizados por esta revisão. Não iniciar a Fase 1 automaticamente.
