> Atualização de 12/11/2026: este documento preserva o histórico anterior. Implementação, evidências e pendências atuais estão em [RECONSTRUCAO-ADTIS-2026-11-12.md](RECONSTRUCAO-ADTIS-2026-11-12.md). Não interpretar resultados antigos como a execução final desta conversa.

# ADTIS 2.0 — relatório do incremento local

**Resultado: implementação parcial. A evolução completa solicitada não está concluída e NÃO ESTÁ APTA para ativação ENFORCED_V2, homologação ou implantação.**

Trabalho exclusivo em `/home/lsnredhat/Documentos/AnaliseEmpresa-ADTIS-v2`, branch `feat/adtis-v2`, HEAD `a5c207408f81b458c50fe3e4c41fb83fd162c06c`. Alterações locais sem commits, pushes ou PRs. O pedido anexado passou a autorizar implementação local; as proibições antigas de implementar registradas nos seis documentos são histórico da fase anterior.

## 1. Entrega concreta

Foi preparado um incremento aditivo com migrações 014–017, catálogo compartilhado, autenticação expandida na fonte 013, autorização contextual, APIs de identidade/captação/workflow, editor visual de questionários e um portal empresarial inicial. Há testes executados em PostgreSQL 18 descartável e navegador real. Esses resultados não equivalem a concluir as Fases 1–12.

A aplicação mantém o modo anterior por padrão. As rotas v2 dependem de `ADTIS_V2_ENABLED=true`; a migração grava `LEGACY_ADMIN_ONLY`, sem ativação automática. Apenas os clusters descartáveis foram colocados em ENFORCED_V2 para testar. Nenhum arquivo `.env`, senha real, usuário real, serviço existente ou implantação foi alterado.

## 2. Três bloqueios arquiteturais

| Bloqueio | Tratamento | Situação e ressalva |
| --- | --- | --- |
| A — catálogo | `shared/permissions.json`, consumidor JS, tabela SQL e `ADTIS-2.0-CONTRATOS.md`; nomes DISEC distintos; cadastro integrado exige startup.analysis.create + startup.create + evaluation.create | APROVADO COM RESSALVAS no incremento: consistência de nomes e negação de cadastro testadas; integração de todas as rotas/perfis ainda não concluída |
| B — expurgo | Matriz referencial, SET NULL controlado, revogação de vínculos, preservação de originais, hold explícito com rollback integral, wrapper de 011 sem editá-la | APROVADO COM RESSALVAS: T03/T04 cobrem submissão/plano/solicitação/análise; faltam todas as outras relações, arquivos e gerações anteriores |
| C — aceite | Casos estruturados em acceptance-cases.json e cobertura por contrato em COBERTURA.md | PENDENTE: não existe ainda matriz exaustiva de todas as células rota×papel×empresa×estado; não considerar os 25 F06 aprovados |

Portanto não há declaração de encerramento dos três bloqueios nem de conclusão da Fase 0 sem ressalvas. A implementação local começou com contratos adicionais registrados; o gate completo continua aberto. As aprovações documentais antigas devem ser lidas à luz deste resultado.

## 3. Funcionalidades com evidência

- Catálogo fechado, cinco nomes de perfil/projeções, escopos e contextos explícitos; papéis legados não criam SUPERADMIN. Concessões dependem de ancestral vigente, usuário ativo e escopo. Analista sem atribuição não recebe linhas empresariais; teste com atribuição libera somente a empresa correspondente.
- Reuso de `adtis.admin_credential/admin_session`, sem segunda tabela de senhas. Cookies/15 minutos/scrypt e formato de tokens preservados. Login por e-mail, contexto NONE inicial, capacidades no snapshot, estado canônico active com detalhe, reauth e throttle SQL preparados. Nem todo fluxo foi homologado.
- Proteção explícita de lsnADMIN e transação comum de autorização; vinte pares concorrentes de revogação do root negados. Reaplicar runner não rotaciona senhas técnicas.
- Convite com hash/cifra, primeiro aceite cria conta canônica `u_UUID`, consumo único e necessidade de login novo. Jornada HTTP de gestor real sintético passou; recuperação/conta existente/SMTP ainda precisam de provas completas.
- Construtor visual: seções/perguntas, tipos, condições declarativas sem eval, opções, biblioteca por cópia, prévia, rascunho, revisão, publicação e nova versão. Publicado imutável; alteração de conteúdo em revisão exige voltar a rascunho. Publicação e duplicação são testadas por API. Ainda faltam recursos de editor/template/lifecycle para chamá-lo de construtor completo.
- Captação autenticada para representante de startup já existente: rascunho, revisão otimista, validação no servidor, envio final congelado, histórico de triagem e vínculo explícito. Original/versionamento preservados. Não há ainda captação aberta de uma empresa sem cadastro.
- Portal inicial devolve somente id/name/sector/city no DTO empresarial, publicações, respostas próprias, solicitações e planos. Troca de empresa é explícita e acesso a outra startup retorna 404 no teste HTTP.
- Replay autorizado retorna a resposta original. Retirar permissão de escrita e repetir a mesma chave retorna 403, sem header/payload de replay e sem nova revisão da submissão. Auditoria de negação persiste em transação separada.
- Ranking interno v2 usa snapshots existentes por metodologia; mostra preliminar/incompleta, só atribui posição à nota calculável, mantém referência ao aprovado anterior e não publica automaticamente. Motor DISEC e quatro trilhas não foram recalculados.
- Planos, tarefas atribuídas ao próprio operador, interações, solicitações documentais e pedidos de reabertura têm estrutura/API inicial. Mudanças de estado de workflow sem endpoint validado permanecem sem UPDATE para app_api.
- Indicadores acumulados com fórmula e denominador em INDICADORES.md; não se apresentam como visitas, empresas únicas ou séries mensais.

## 4. Preservação do Superadmin e layout

No cluster sintético, o hash e os dois registros de sessões originais foram comparados antes/depois das migrações sem alteração. Houve login real de lsnADMIN pela fonte SQL expandida e jornada original: criar startup+análise+identidade, consultar startups/análises/critério/métricas/auditoria/métodos, arquivar, restaurar, excluir para lixeira, recuperar e expurgar. As negações de domínio existentes continuam; publicação legada não foi desbloqueada.

Isso ainda não certifica todas as operações administrativas, aprovações DISEC e revisão independente em todas as combinações. A conta real não foi consultada nem modificada.

As 13 migrações publicadas e os três CSS têm hashes iguais aos iniciais. Os cinco arquivos locais protegidos e o Plano Mestre do checkout original também mantêm seus hashes. HEAD/branch não mudaram. Fontes de estilo, paleta e regras existentes não foram editadas. Há nova entrada funcional na página Administrador somente quando v2 está habilitada; o shell original permanece no modo padrão.

Navegador Chromium abriu o workspace e o construtor, com verificação de largura em desktop e sem overflow horizontal em 390px. Screenshot em `ADTIS-2.0-CONSTRUTOR.png`. Não foi feita comparação pixel a pixel de todas as telas originais ou de todas as resoluções; preservação visual integral permanece parte da regressão.

## 5. Migrações preparadas

| Arquivo | Conteúdo |
| --- | --- |
| db/014_identity.sql | Catálogo, estado, concessões, vínculos/equipes, contexto de sessão, bootstrap protegido, substituição de políticas permissivas, RLS/FORCE em app_user, guardas por ação/atribuição |
| db/015_unified_auth.sql | Sete entrypoints auth, snapshots, reauth, throttle, estado, concessão/revogação, convite/recuperação com token e segredo cifrado |
| db/016_capture_workflow.sql | Schemas captacao/workflow, versões/publicações, respostas JSONB, submissões, quarentena e tabelas operacionais; RLS e imutabilidade |
| db/017_retention_links.sql | Hold e desvinculação antes de expurgo; wrapper da função administrativa original |
| db/runtime-grants.sql | Allowlist final de funções; exatamente sete entrypoints de app_auth; sem leitura direta de credenciais |

001–013 não foram editadas. O runner tem caminho explícito `--through-013` para bootstrap prévio de instalação vazia; 014 exige lsnADMIN válido e não provisiona/rotaciona credenciais. Build/start não executam migrações. Instalador self-hosted/empacotamento ainda precisam ser reconciliados com toda a sequência antes de distribuição; não usá-los como se a implantação v2 estivesse concluída.

## 6. Resultados dos testes

A prova reproduzível é `node scripts/test-v2-disposable.mjs`: cria nome único, exige imagem local PostgreSQL 18, network none, tmpfs, zero mounts e zero portas; verifica ID antes de operações; migra e cria somente fixtures sintéticas; destrói somente esse ID ao finalizar. Não carrega URL ou .env de banco real. O transporte PostgreSQL é pelo Docker ID, sem fallback para socket TCP do host. Não é prova de TLS operacional de produção.

- `npm test`: aprovado no estado final, 55 casos TAP com zero falhas, além do script legado de métricas; detalhes em ADTIS-2.0-UNITARIOS.json.
- `node --test tests/auth.test.mjs tests/hosting.test.mjs`: cinco testes aprovados.
- Testes v2 puros: ver artefato final e v2-domain.test.mjs; questionários/condições, delegação, ranking, indicadores, cifra/capturador e armazenamento com scanner injetado.
- PostgreSQL descartável: 17 verificações aprovadas, incluindo preservação, grants, lookup real, revalidação, escopo, concorrência, expurgo e atribuição.
- HTTP/navegador: 10 verificações aprovadas, incluindo novo construtor, replay revogado, empresa alheia, convite/login/submissão, login lsnADMIN e ciclo administrativo original.
- Build integrado aprovado. CSS compilado conservou `index-Dt_6LDef.css`.

Falhas iniciais foram corrigidas: fixtures antigas sem aprovação DISEC; alias na consulta recursiva; ambiguidade do parâmetro login; dispatch duplicado antes dos controles comuns; SELECT FOR SHARE incompatível com publicação somente leitura; SELECT RLS de RETURNING em nova submissão; fixtures sem payload exigido pelo frontend; reuso incorreto de sessão que o login deliberadamente revogou. Nenhuma falha foi transformada em expectativa zero para mascará-la. Existem artefatos históricos de falhas iniciais; os JSONs de execução final prevalecem.

Não executados: matriz completa F06-01–25, todas as integrações legadas de negócio, E2E completo dos cinco perfis, e-mail externo, inspeção real de arquivos, carga, restauração e Railway. Scripts antigos de integração com conexão por configuração ambiental NÃO foram executados.

## 7. Situação por módulo

| Fase/módulo | Situação | Falta para concluir |
| --- | --- | --- |
| 0 — contratos | Parcial | Encerrar matriz C e revisão cruzada integral após implementação |
| 1 — identidade | Parcial | Todos os cinco perfis E2E, gestão granular completa, equipes/vínculos, bindings históricos, projeções após revogação, integração de guardas legadas e 25 F06 |
| 2 — estrutura | Parcial | Upload/download privado integrado, inspeção real e toda a matriz de FKs |
| 3 — construtor | Parcial | Templates, máscaras/limites completos, biblioteca versionada completa e UI de lifecycle/publicações |
| 4 — submissões | Parcial | Autosave, captação antes de existir startup, link/convite específico e uploads |
| 5 — triagem | Parcial | Central visual, duplicidades e conversão/criação atomicamente integrada |
| 6 — documentos/revisões | Parcial | Envio/aprovação/correção documental e ciclo autorizado novo sem destravar original |
| 7 — ranking | Parcial | Integrar lógica v2 à tela original/filtros/CSV/relatórios e evolução histórica |
| 8 — acompanhamento | Parcial | UI, atribuições validadas, transições, calendário/timeline e notificações |
| 9 — portal | Parcial | Cadastro editável, colaboradores, arquivos, atividades e resultados explicitamente liberados |
| 10 — transição legado | Pendente | Inventário/mapeamento/importação idempotente validada |
| 11 — inteligência | Parcial | Worker persistente, SMTP, notificações, busca, exportações, verticais/carga/evolução |
| 12 — homologação | Pendente | Regressão total, segurança, carga, RPO/RTO, restauração e autorização operacional |

## 8. Bloqueios restantes e ordem segura

1. **Alta — autorização incompleta do legado.** Há checks JavaScript ADMIN/ANALISTA que ainda impedem subordinados com capacidades válidas. Não resolver projetando ADMIN indevidamente. Substituir por capacidades e manter regras de domínio, com fixtures positivas/negativas por rota.
2. **Alta — matriz e privilégios de replay.** API reautoriza antes de replay e o caso HTTP passou, mas a leitura SQL de idempotency_record continua por ator. Revisar um helper limitado/política que revalide ação/recursos sem ocultar um sucesso e induzir reexecução. Completar perda de leitura/membership, respostas multi-alvo e cache legado.
3. **Alta — segurança SQL ainda não homologada integralmente.** Completar inspeção dos helpers legados com referências não qualificadas/search_path e todos os grants, campos e condições. Guardas novas são restritas, mas não equivalem à auditoria exaustiva.
4. **Alta — fluxo documental/reabertura incompleto.** Somente pedido de revisão existe; falta produzir ciclo novo/aprovar substituto mantendo o aprovado anterior. UPDATE de workflow foi mantido fechado enquanto faltam esses serviços.
5. **Alta — arquivos e entrega.** Helper privado e cifra têm testes, mas não há integração operacional de scanner, upload/download nem worker persistente/SMTP. Falta de scanner/segredo falha fechada. Provedor real e credenciais reais não foram configurados.
6. **Média — captação inicial/portal incompletos.** Atualmente depende de empresa e vínculo prévios; não anunciar funil aberto a startups novas. Acrescentar entrada própria, limites, autosave e conversão transacional sem duplicar startup.
7. **Média — ranking/relatórios e indicadores.** DTO v2 separado é inicial; não substituir telas/exportações antigas antes de validar coerência completa e fórmulas restantes.
8. **Média — distribuição e operação.** Atualizar instalador/diagnósticos, testar restore/carga e só então preparar rollout. Sem acesso real ou ativação neste trabalho.

A sequência permite continuar localmente. SMTP/armazenamento reais exigem configuração operacional; as demais pendências são trabalho técnico ainda não concluído, não uma suposta falta de autorização do usuário. Nenhuma etapa pendente foi anunciada como pronta.

## 9. Evidências e arquivos

- [Progresso](ADTIS-2.0-PROGRESSO.md), [cobertura por F06](ADTIS-2.0-COBERTURA.md), [catálogo](ADTIS-2.0-CONTRATOS.md), [referências/expurgo](ADTIS-2.0-REFERENCIAS-RETENCAO.md), [fórmulas](ADTIS-2.0-INDICADORES.md).
- [Execução final/isolamento](ADTIS-2.0-EXECUCAO.json), [PostgreSQL](ADTIS-2.0-TESTES.json), [HTTP/navegador](ADTIS-2.0-HTTP-TESTES.json), [preservação](ADTIS-2.0-PRESERVACAO-RESULTADO.json), [limpeza dos descartáveis](ADTIS-2.0-LIMPEZA-TESTES.json).

Arquivos principais novos: migrações 014–017 e runtime-grants, server/access-api.mjs, authorization.mjs, delivery-secrets.mjs, private-storage.mjs, v2.mjs; shared/permissions.json/mjs, questionnaire.mjs, ranking.mjs, acceptance-cases.json; src/V2Workspace.jsx; scripts/test-v2-disposable.mjs; tests/disposable-target.mjs e v2-domain/integration/http; documentos e artefatos de evidência.

Arquivos existentes modificados: package.json, scripts/migrate.mjs, server/app.mjs, auth.mjs, database-status.mjs, repository.mjs, src/main.jsx, tests/data.test.js e os seis documentos da Fase 0. Nenhuma alteração de CSS ou migração publicada.

## 10. Estado Git final

```text
 M package.json
 M scripts/migrate.mjs
 M server/app.mjs
 M server/auth.mjs
 M server/database-status.mjs
 M server/repository.mjs
 M src/main.jsx
 M tests/data.test.js
?? db/014_identity.sql
?? db/015_unified_auth.sql
?? db/016_capture_workflow.sql
?? db/017_retention_links.sql
?? db/runtime-grants.sql
?? docs/ADTIS-2.0-ARQUITETURA.md
?? docs/ADTIS-2.0-COBERTURA.md
?? docs/ADTIS-2.0-CONSTRUTOR.png
?? docs/ADTIS-2.0-CONTRATOS.md
?? docs/ADTIS-2.0-EXECUCAO.json
?? docs/ADTIS-2.0-HTTP-TESTES.json
?? docs/ADTIS-2.0-INDICADORES.md
?? docs/ADTIS-2.0-LIMPEZA-TESTES.json
?? docs/ADTIS-2.0-NAVEGADOR-PENDENTE.png
?? docs/ADTIS-2.0-PRESERVACAO-RESULTADO.json
?? docs/ADTIS-2.0-PRESERVACAO.json
?? docs/ADTIS-2.0-PROGRESSO.md
?? docs/ADTIS-2.0-REFERENCIAS-RETENCAO.md
?? docs/ADTIS-2.0-REGRESSAO.md
?? docs/ADTIS-2.0-RELATORIO-LOCAL.md
?? docs/ADTIS-2.0-ROADMAP.md
?? docs/ADTIS-2.0-TESTES.json
?? docs/ADTIS-2.0-UNITARIOS.json
?? docs/FASE-0-BASELINE.md
?? docs/FASE-1-IDENTIDADE-PERMISSOES.md
?? docs/PLANO-MESTRE-ADTIS-2.0.md
?? scripts/test-v2-disposable.mjs
?? server/access-api.mjs
?? server/authorization.mjs
?? server/delivery-secrets.mjs
?? server/private-storage.mjs
?? server/v2.mjs
?? shared/acceptance-cases.json
?? shared/permissions.json
?? shared/permissions.mjs
?? shared/questionnaire.mjs
?? shared/ranking.mjs
?? src/V2Workspace.jsx
?? tests/disposable-target.mjs
?? tests/v2-domain.test.mjs
?? tests/v2-http.mjs
?? tests/v2-integration.mjs
```

**Conclusão: incremento local revisável e testado, ADTIS 2.0 ainda incompleta. Gate de encerramento da Fase 0/Fase 1 NÃO APTO. Sem ativação, commit, push ou implantação.**
