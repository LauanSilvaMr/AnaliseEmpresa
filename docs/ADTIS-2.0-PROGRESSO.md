> Atualização de 12/11/2026: este documento preserva o histórico anterior. Implementação, evidências e pendências atuais estão em [RECONSTRUCAO-ADTIS-2026-11-12.md](RECONSTRUCAO-ADTIS-2026-11-12.md). Não interpretar resultados antigos como a execução final desta conversa.

# ADTIS 2.0 — progresso local

Autorização: pedido anexado de correção arquitetural e implementação completa. Worktree exclusivo feat/adtis-v2, base a5c2074. Sem commits, push, deploy ou conexão a bancos existentes.

## Estado verificável

- Leitura dos seis documentos e inventário do código concluídos.
- Bloqueios A/B/C: em correção documental antes da implementação.
- Nenhum módulo novo considerado concluído. Testes dinâmicos ainda não executados nesta revisão.
- Banco real, credenciais, lsnADMIN real, Docker existente e worktree original intocados.
- Ativação ENFORCED_V2 depende de evidências completas; nunca automática.

## Sequência

Catálogo/contratos → identidade e RLS → autenticação → gestão → captação/construtor → submissões/triagem → documentos/revisões → ranking → acompanhamento/portal → métricas → regressão.

## Preservação

Hashes iniciais das migrações e CSS em `ADTIS-2.0-PRESERVACAO.json`; verificar ao encerrar. Nenhuma execução de migrador existente sem guarda de destino descartável.

## Incremento 1

- Catálogo compartilhado permissions.json/mjs e contratos escritos; cadastro integrado tem três capacidades obrigatórias.
- Matrizes referencial e de aceite preparadas; casos ainda rotulados PLANNED não são provas executadas.
- Migrações 014 identity, 015 unified_auth, 016 capture_workflow, 017 retention_links preparadas e aplicadas somente no cluster descartável identificado em TESTES.json.
- Primeiro lote de oito verificações de migração, preservação sintética, grants e cadastro negado aprovado. Erro inicial de variável PL/pgSQL corrigido.
- Backend v2 em desenvolvimento, protegido por ADTIS_V2_ENABLED e gate SQL operacional; ativação real não realizada.
- npm test encontrou as três fixtures antigas de ranking já inventariadas; correção de fixtures em andamento, sem mudar metodologia.
- Código de armazenamento privado exige scanner; nenhuma inspeção real de arquivo nem SMTP configurados. Estes módulos não estão operacionais por declaração.
- Ainda pendentes: convites/recuperação completos, gestão de equipes/vínculos, matriz integral de rotas, frontend/caches, regressão do Superadmin por rota, expurgo com todos os vínculos e E2E.

## Incremento 2

- Suíte unitária original e quatro testes de auth aprovados após corrigir fixtures de aprovação; build integrado aprovado, CSS compilado com hash Dt_6LDef inalterado.
- Seis testes novos de questionários/condições, delegação, ranking, métricas, cifra e armazenamento privado aprovados.
- Testes descartáveis T01, T03, T04, T06, T07 e proteção concorrente do root aprovados; T05 ainda prova o guard de replay, não o fluxo HTTP completo após revogação. T02 preserva hash/sessões e consulta real de credencial, sem certificar ainda todas as rotas administrativas.
- Erros encontrados e corrigidos pelos testes: seleção recursiva do pai em vez do filho; consumo duplicado de body/dispatch antes dos controles comuns; lookup de login ambíguo; RLS de RETURNING para nova submissão. Evidência final exige nova aplicação limpa das migrações.
- HTTP: origem estrangeira negada antes de mutação; criação idempotente e publicação imutável já passaram; jornada convite/login/rascunho/envio e browser em validação.
- SQL/credenciais reais não utilizados. SMTP externo, scanner real e ativação operacional não configurados.

## Resultado consolidado

Estado: incremento parcial; **não apto para ativação/homologação**. Relatório completo em ADTIS-2.0-RELATORIO-LOCAL.md; cobertura real dos 25 contratos em COBERTURA.md. Permanecem pendências técnicas locais, não falta de autorização entre fases.

Execução limpa mais recente: runner cria cluster com ID guardado, network none, tmpfs, zero mounts/portas; todos os testes do incremento passaram e o runner removeu apenas o próprio cluster. Instâncias intermediárias desta tarefa foram também removidas por IDs explicitamente guardados. Containers/volumes anteriores não foram alterados.

Passaram: unitários originais/novos, auth+hosting (5), 17 verificações SQL e 10 HTTP/navegador. Não equiparar isso ao aceite integral dos 25 F06. CSS/migrações 001–013 e seis arquivos protegidos da origem têm hashes preservados. Branch e HEAD originais do worktree mantidos; sem commits/push.

Pendências prioritárias: matriz completa e guardas legadas por capacidades; replay SQL; equipes/vínculos/bindings/projeções; scanner/SMTP/worker e arquivos integrados; captação sem startup prévia; documentos/reabertura versionada; ranking/CSV/relatórios; acompanhamento/portal completos; instalação, segurança/carga/restauração. Nenhum desses módulos está declarado concluído.

## Finalização autorizada — execução em andamento

O pedido posterior à auditoria autoriza correções e finalização no worktree feat/adtis-v2, sem operar ambiente real, credenciais existentes, origem, CSS, commits ou deploy. Snapshot de recuperação local anterior às correções: `/tmp/adtis-finalizacao-1afbsw6x` (208 arquivos). Auditoria histórica e suas evidências permanecem preservadas.

- Novas migrações candidatas 018–020: reconciliação de autorização/cache/projeções/compatibilidade; administração e workflow; captação verificada antes de existir startup, arquivos e publicação de resultados. Somente aplicadas em clusters descartáveis criados pela execução.
- Primeiras evidências novas: oito provas de regressão de segurança passaram, incluindo ranking com Date, cache SQL sem leitura após revogação, projeções, analista HTTP, GET de acompanhamento e modo legado de lsnADMIN. Evidência: `ADTIS-2.0-CORRECOES-SEGURANCA.json`.
- Jornadas HTTP novas passaram: leitura dos cinco perfis; documento com arquivo privado e REQUESTED→SENT→REVIEWING→APPROVED; tarefa/plano até conclusão e mudança de trilha; SMTP real capturado em memória, verificação de e-mail, conta sem concessões, rascunho/envio e conversão em startup com gestor explícito. Evidência: `ADTIS-2.0-JORNADAS.json`.
- Foram corrigidos problemas encontrados por esses testes: recursão RLS de publicação/versão; RETURNING de submissão; search_path de triggers legados; privilégio de lock em plano; ambiguidade de alias no worker SQL.
- Conexão de todas as telas, matriz completa F06-01–25, reabertura completa/independência, recuperação/concorrência, exportações/indicadores, instaladores e regressão visual ainda estão em execução. As evidências incrementais não certificam o estado final de todos os arquivos em edição. Não há parecer final de aptidão nesta seção.

## 14/11/2026 — cadastros, supervisão e sessões independentes

Melhoria solicitada implementada no worktree v2: fila de cadastros/ativação, dados administrativos de login sem segredos, recuperação ao titular e contas simultâneas por aba. Migração aditiva 039 preparada e aplicada apenas em clusters descartáveis. Resultado final: 72 casos unitários TAP, 6 de autenticação, 12 jornadas específicas e os 11 comandos da regressão ampla aprovados. O teste específico foi repetido após limpar dados do painel na redução de autoridade. Nenhuma ativação real, credencial existente, CSS, commit, push ou deploy nesta intervenção. Relatório e limites: [ADTIS-2.0-CADASTROS-SESSOES.md](ADTIS-2.0-CADASTROS-SESSOES.md).
