# ADTIS 2.0 — execução local de 12/11/2026

Diretório exclusivo: `/home/lsnredhat/Documentos/AnaliseEmpresa-ADTIS-v2`, branch `feat/adtis-v2`, base `a5c2074`. O pedido desta conversa autoriza implementação sequencial de todas as fases locais e supera as antigas restrições documentais de aguardar aprovação entre fases. Nenhuma autorização foi interpretada como acesso a dados reais ou implantação.

**Situação:** núcleo da jornada integrado e executado em PostgreSQL descartável e Chromium. A validação dos cenários exercitados não certifica todos os contratos F06 nem todos os requisitos do pedido como concluídos. As limitações funcionais e de verificação estão explicitadas ao final.

## Preservação

- As alterações que já estavam presentes foram inventariadas antes de editar. Cópia de recuperação em `.local/reconstrucao-backup-2026-11-12/`; inventário e hashes em `reconstrucao-2026-11-12/preservacao-inicial.json`.
- Os 159 arquivos inventariados do checkout original permaneceram iguais. Migrações 001–013 e os três CSS originais também mantiveram seus hashes. A comparação está em `reconstrucao-2026-11-12/preservacao-final.json`.
- As migrações 014–020 já existiam no worktree. Esta execução acrescentou 021–024 e atualizou a allowlist final de funções. Nenhum SQL foi executado contra instância existente.
- Nenhum `.env`, credencial real ou registro real de `lsnADMIN` foi alterado ou consultado. A preservação de credenciais e sessões é comprovada em fixtures sintéticas, além das proteções de código.
- Sem commit, push, PR, deploy ou alteração na Railway. Os relatórios de execuções anteriores foram preservados. O runner agora grava evidências em diretórios exclusivos por execução.

## Arquitetura funcional resultante

React/Vite mantém a identidade visual, os estilos, o shell e a bancada de avaliação existentes. `V2Workspace` compõe contas, campanhas, construtor, operação, portal e relatórios com os mesmos componentes visuais. A bancada original continua acessível por capacidades.

O servidor HTTP continua em `server/app.mjs`. Autenticação real, origem, limites, erros e auditoria de negações antecedem as rotas. `server/journey-api.mjs` concentra a jornada nova; os módulos de operações, arquivos, captação e ranking permanecem separados e compartilham transações e idempotência.

PostgreSQL aplica a autoridade: permissões efetivas, contexto, vínculo empresarial, carteira atual, RLS/FORCE, autorização recente, trava de autorização, revisão otimista e histórico. `app_api` não recebe acesso direto a credenciais ou a tabelas de identidade. `app_auth` mantém exatamente os sete entrypoints autorizados. Funções internas anteriores renomeadas não são entrypoints públicos.

As credenciais/sessões continuam na fonte legada `adtis.admin_credential/admin_session`. Um prospect verificado pode ter identidade sem empresa e sem capacidades; a admissão cria o vínculo empresarial explicitamente, sem gerar uma segunda empresa para o mesmo documento reservado.

A inscrição fixa versão, autor e respostas. Complementações e anexos posteriores são registros separados, sem desbloquear as respostas originais. Entrevista, levantamento DISEC, parecer e decisão possuem histórico próprio ligado à inscrição. A conversão preserva esse vínculo e cria plano inicial, gestor e responsabilidade pela avaliação.

A responsabilidade pela carteira é separada da autoria das avaliações. A transferência não reescreve avaliador, payload, nota ou conclusão históricos. O antigo analista perde leitura da empresa quando deixa a carteira; a reavaliação autorizada passa a utilizar o responsável atual.

A reavaliação cria outra análise e avaliação. `superseded_by` identifica substituição sem mudar notas anteriores. Apenas uma análise corrente permanece por empresa; revisões abertas do mesmo resultado são únicas. A publicação empresarial exige aprovação e a avaliação mais recente. Plano inicial fica sem trilha até classificação ou encaminhamento explícito.

Notificações derivam de eventos persistidos e são novamente autorizadas na leitura. O prazo vencido é uma condição calculada, independente do estado da atividade. O portal do colaborador restringe tarefas ao próprio responsável; metas, reuniões e conteúdo gerencial permanecem fora desse perfil.

## Inventário de implementação e integração

| Módulo | Implementado nesta execução | Evidência e limite |
| --- | --- | --- |
| Identidade e governança | Administrador subordinado na interface; contas por convite; edição de nome; suspensão/reativação; revogação de sessões; grupos e concessões individuais; equipes; convites pendentes, reenvio e cancelamento | Convites e logins reais via API, árvore administrativa e proteção de `lsnADMIN`; não equivale à matriz F06 inteira |
| Captação | Interface de campanhas, versões publicadas, períodos, critérios, responsáveis, público e links; convite para campanha restrita | Campanha pública → e-mail verificado → identidade sem empresa → rascunho e envio |
| Questionários | Editor existente reutilizado; limites numéricos e simulação validada; biblioteca com linhagem e versões preservadas | Versão publicada imutável; condições declarativas e validações no servidor |
| Triagem/admissão | Responsável, etapas, complementação textual e documental, entrevista, 14 campos DISEC, ata, parecer, decisão e conversão autorizada | Conversão anterior à admissão é negada; respostas originais permanecem iguais |
| Empresa | Admissão cria vínculo de gestor e plano inicial; nome, cidade e setor editáveis; documentos, tarefas e resultados liberados no portal | O cadastro detalhado de contatos e outros campos legados não recebeu editor completo nesta execução |
| Colaboradores | Convite, ativação, tarefa atribuída, evidência privada, revisão e mudança de estado autorizada | Default concede somente acompanhamento/tarefas; delegação granular de campos de questionário continua pendente |
| DISEC | Avaliação e aprovação existentes conectadas à operação; publicação empresarial; reavaliação com análise substituta; ranking, filtros e CSV com a classificação correta | Pesos 40/40/20 protegidos em API e banco para v2; snapshots históricos não são recalculados |
| Desenvolvimento | Objetivos, riscos, próxima avaliação, tarefas, entregáveis, evidências obrigatórias opcionais, metas mensuráveis e evolução | Atividades com evidência obrigatória exigem revisão técnica para conclusão empresarial |
| Reuniões/mentoria | Cadastro de mentor, especialidades, disponibilidade, agenda, conflito de mentor, registro, recomendações e entregáveis; reunião empresarial autorizada | Disponibilidade do mentor é textual; conflito de horários cadastrados é verificado transacionalmente |
| Carteiras | Transferência administrativa independente da autoria das avaliações; seleção de responsáveis por diretório autorizado | Transferência com rascunho DISEC aberto é bloqueada; ver limitações |
| Inteligência | Indicadores autorizados, funil, setores, trilhas, carga, decisões administrativas, médias DISEC por método e histórico aprovado | Comparações entre métodos permanecem separadas; exportação DISEC usa a mesma origem do ranking |
| Notificações | Eventos reais de inscrição, atribuição, complementação, documento, decisão, ativação, resultado, tarefa, meta, reunião e alteração empresarial; prazos próximos/vencidos; leitura persistente | Lembretes de prazo são materializados quando o usuário consulta notificações; sem scheduler independente de prazos |

## Problemas encontrados e correções

| ID / gravidade | Causa e arquivos principais | Correção | Verificação / resultado |
| --- | --- | --- | --- |
| R12-01 / alta | `identity.account_page`, estado e sessões tratavam capacidades administrativas como acesso a todas as identidades | 021: árvore de contas gerenciadas e negação de operações sobre contas externas; mesmo limite no replay | Administrador lista somente a própria equipe; alvo protegido negado |
| R12-02 / alta | Contas, grupos, equipes e convites existentes na API sem fluxo visual suficiente | `AccessManager`, `V2Workspace`, `journey-api` | Convite criado pelo navegador e confirmado no banco; criação/gestão HTTP |
| R12-03 / alta | Conversão possível apenas pela validação da triagem, sem decisão institucional | 022, `capture-api`, `AdmissionPanel` | Tentativa antecipada 409; parecer de analista não concede autoridade decisória |
| R12-04 / alta | Não havia fluxo integrado de complementação, entrevista e levantamento | Tabelas/processos 022, anexos 023, `CaptureEntry` e `AdmissionPanel` | Resposta original preservada; complementação e documento consultáveis com autorização |
| R12-05 / alta | Reavaliação inseria nova análise e colidia com `analysis_current_startup` | 023: vínculo de substituição e índice da análise corrente; guarda de alteração desse vínculo | Ciclo de reavaliação concluído sem mudar o snapshot original |
| R12-06 / alta | Autorização da empresa podia continuar baseada em análise antiga | 023–024: análise corrente e carteira explícita na decisão de acesso | Antigo analista perde acesso após transferência; autoria histórica permanece igual |
| R12-07 / alta | Colaborador recebia visibilidade de tarefas e conteúdo gerencial da empresa | Políticas de tarefas, metas, reuniões e interações em 023; DTO do portal | Portal do colaborador contém somente a tarefa atribuída, sem perfil ou avaliações internas |
| R12-08 / média | Novas políticas de leitura consultavam linha ainda não visível no `INSERT ... RETURNING` | Política de tarefa usa dados da própria linha e autorização do plano | Criação de tarefa e retorno 201 passam com RLS ativa |
| R12-09 / alta | Leitura de plano com mentoria era bloqueada por função interna referenciada diretamente na política do mentor | Helper limitado de leitura do diretório em 023 | GET de planos com metas e mentorias passa para Superadmin, administrador e analista |
| R12-10 / média | Ranking priorizava o texto de recomendação em `result.route` em lugar da trilha de `result.status` | `shared/ranking.mjs`; publicação grava trilha e recomendação separadamente | Teste unitário e filtro HTTP `route=Converter` aprovados |
| R12-11 / média | Sino mostrava exemplos; eventos SQL e eventos de negócio tinham produtores diferentes | Triggers dos dois fluxos, leitura reautorizada, `NotificationBell` | Evidência e transição de tarefa produzem notificações reais |
| R12-12 / média | Estados de tarefa insuficientes e ausência de evidência operacional | 023, arquivos privados e `DevelopmentPlan` | Evidência → revisão → conclusão; vencimento não conclui a tarefa |
| R12-13 / média | Transferência de carteira dependia de editar o responsável da avaliação | 024, API e controle administrativo | Transferência testada com avaliações concluídas preservadas |
| R12-14 / média | Runner sobrescrevia relatórios anteriores | `tests/artifacts.mjs` e runner | Cada execução tem pasta própria; artefatos históricos iniciais restaurados da cópia |

## Migrações novas

| Migração | Conteúdo |
| --- | --- |
| 021_delegated_administration.sql | Árvore de autoridade de contas, edição, equipes com responsável e grupos de permissões |
| 022_admission_journey.sql | Campanhas, processo de inscrição, eventos, entrevistas, levantamento, complementações, decisão e admissão obrigatória |
| 023_continuous_development.sql | Reavaliação sem sobrescrita, proteção dos pesos, publicação, tarefas/evidências, metas, encontros, mentores, notificações e prazos |
| 024_portfolio_responsibility.sql | Carteira atual independente da autoria histórica, transferência, diretório autorizado e continuidade de acesso à inscrição vinculada |

Todas são aplicadas pelo runner transacional até a versão 024. O modo de autorização permanece fechado por padrão; ENFORCED_V2 foi ativado somente nos clusters criados para os testes ou para a sessão sintética local.

## APIs e telas

Novas rotas principais: `/api/journey/submissions/:id` e operações de atribuição, avanço, entrevista, decisão e complementação; `/api/journey/interviews/:id/complete`; `/api/v2/campaigns`; `/api/development/*` para metas, mentores, reuniões e detalhes do plano; `/api/identity/permission-groups`; `/api/identity/accounts/:id/edit`; `/api/identity/startups/:id/portfolio`; `/api/workflow/startups/:id/people`; `/api/portal/startups/:id/reevaluation`; `/api/v2/dashboard`.

Rotas existentes de identidade, arquivos, portal, captação, ranking, DISEC, operações e notificações foram integradas ou tiveram autorização ajustada. Arquivos aceitam um único vínculo: inscrição, solicitação documental, tarefa ou complementação. O destino de download é sempre autorizado novamente.

Telas adicionadas: `AccessManager`, `AdmissionPanel`, `DevelopmentPlan` e os painéis de campanhas, indicadores e notificações de `GovernancePanels`. Telas reutilizadas/integradas: `V2Workspace`, `StaffOperations`, `EnterprisePortal`, `CaptureEntry`, `QuestionnaireFields`, `SecurityDialogs`, `main` e bancada DISEC original.

## Matriz de autoridade resumida

| Perfil | Autoridade efetiva |
| --- | --- |
| Superadmin | Governo global conforme catálogo; confirmação recente nas ações críticas; `lsnADMIN` protegido |
| Administrador subordinado | Subconjunto concedido, empresas do escopo e contas da própria árvore; não controla contas externas ou superiores |
| Analista | Empresas da carteira/atribuição atual e ações concedidas; parecer técnico não permite decidir admissão ou aprovar DISEC sem autoridade própria |
| Gestor | Contexto empresarial ativo, vínculo vigente e permissões daquela empresa; somente resultados publicados; pode conceder tarefas a colaboradores e agendar reunião se autorizado |
| Colaborador | Tarefas atribuídas e respectivas evidências/estados; sem notas internas, metas gerenciais, reuniões gerais ou outras empresas |

Perfis não substituem capacidades. Concessões, escopo, ancestralidade, contexto, estado do recurso e vínculos são verificados no servidor e nas funções/políticas SQL. A interface oculta operações indisponíveis, mas não é a barreira de segurança.

## Jornadas verificadas

1. Superadmin convida administrador → ativação e login → administrador convida analista → equipe → lista limitada à própria árvore.
2. Questionário → revisão/publicação → campanha → verificação de e-mail → prospect sem empresa → inscrição e protocolo.
3. Atribuição → triagem → complementação textual/documental → entrevista e levantamento completo → parecer → decisão por administrador → admissão → gestor e plano.
4. Gestor convida colaborador → ativação → tarefa autorizada → arquivo privado → envio à revisão → conclusão técnica → sessão revogada é rejeitada.
5. Meta → valor observado → mentor → agendamento → conflito negado → registro da sessão e entregáveis → portal e indicadores.
6. Avaliação DISEC → conclusão → aprovação → publicação → pedido de revisão → autorização → nova análise/avaliação → reaprovação, com original idêntico.
7. Mutações concorrentes com revisão; replay idempotente; suspensão/reativação; recuperação concorrente de consumo único; allowlist de funções.
8. Navegador nos cinco perfis, desktop e 390 px; convite e atividade criados pela interface e confirmados no PostgreSQL; transferência posterior da carteira sem reescrever avaliações.

O relatório JSON discrimina os grupos e as respostas HTTP. A transferência tem seu próprio grupo no teste mais recente; não inferir cobertura integral de um contrato apenas pelo nome do teste.

## Execução local segura

```bash
cd /home/lsnredhat/Documentos/AnaliseEmpresa-ADTIS-v2
rtk npm run local:isolated
```

Requer Docker e a imagem local `postgres:18-bookworm`. O comando compila a interface, cria outra instância PostgreSQL com `--network none`, zero portas, zero mounts e dados em tmpfs. O acesso SQL usa exclusivamente `docker exec` no ID validado; não há fallback para banco ambiental.

A aplicação e uma caixa de e-mail sintética iniciam em endereços de loopback impressos no terminal. Login **somente dessa sessão sintética**: `lsnADMIN / Synthetic-only-password-12345`. Novos convites aparecem apenas na caixa local, sem envio à internet. A interface identifica o ambiente descartável. `Ctrl+C` encerra a instância criada. Os dados dessa sessão não são dados operacionais nem são persistidos após encerramento.

Uploads nessa execução usam o scanner configurado em `ADTIS_SCANNER_PATH` ou `clamscan`. Se o scanner estiver ausente, o envio falha de forma fechada. Os testes exercitam o contrato com armazenamento e inspeção injetados; isso não certifica a presença de antivírus real.

Regressão isolada reproduzível: `rtk npm run test:isolated`. Os scripts antigos que obtêm conexão diretamente de configuração ambiental não foram executados.

## Resultados e limitações

Os resultados finais, diretório da execução, número de requisições e arquivos modificados são registrados em `reconstrucao-2026-11-12/RESULTADOS.md` e `arquivos-modificados.json`. Os logs de iterações anteriores permanecem como histórico, incluindo falhas corrigidas; o resultado da última execução é identificado expressamente.

Não foram executados: banco real, SMTP externo, ClamAV real com base de assinaturas, carga prolongada, restauração completa, comparação visual por pixels de todas as páginas legadas, binário antigo completo/rollback e a matriz exaustiva F06-01–25. O teste de interface é Chromium/Playwright; o inspetor da skill exige Node 22 e o ambiente disponível usa Node 20.

Pendências funcionais remanescentes:

- Edição empresarial detalhada de todos os campos legados e delegação de campos individuais de questionários a colaboradores. O editor empresarial atual abrange nome/cidade/setor, e o colaborador opera tarefas próprias.
- Transferência de uma carteira que ainda tenha rascunho DISEC aberto: o servidor exige concluir ou resolver o rascunho antes, para não trocar silenciosamente a autoria. A transferência após conclusão está implementada.
- Recorrência estruturada da disponibilidade de mentores e lembretes de prazo independentes de acesso do usuário. A agenda impede sobreposição de sessões cadastradas para o mesmo mentor.
- Paridade dos instaladores SQL self-hosted antigos e dos scripts legados de integração com a sequência v2. A execução local suportada nesta entrega é o runner guardado; não tratar os instaladores antigos como pacote v2 homologado.
- Aceite exaustivo de todos os estados, escopos, rotas, paginação, recuperação, reautenticação, concorrência e retenção dos 25 contratos F06. Os casos positivos/negativos executados não encerram esse gate.

Essas pendências impedem declarar a reconstrução integral solicitada como completamente homologada. Nenhuma delas foi mascarada por dados estáticos, alteração de expectativas para aceitar falhas ou remoção de controles de autorização.
