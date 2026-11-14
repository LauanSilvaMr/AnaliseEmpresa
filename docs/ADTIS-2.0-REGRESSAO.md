# ADTIS 2.0 — plano de regressão e proteção

> Revisão local de implementação autorizada em 11/11/2026: declarações de “somente documentação”, “não iniciar automaticamente” e “APTA” abaixo registram a etapa anterior, não o estado atual. Os bloqueios A/B/C da auditoria prevalecem até validação. Catálogo normativo: [CONTRATOS](ADTIS-2.0-CONTRATOS.md); política referencial: [RETENCAO](ADTIS-2.0-REFERENCIAS-RETENCAO.md); evidências atuais: [PROGRESSO](ADTIS-2.0-PROGRESSO.md). Não há autorização para ambiente real.

Revisão Fase 0.6, 11/11/2026. Baseline `a5c2074`. Este documento planeja testes futuros; não relata execução contra banco ou serviço nesta preparação.

## 1. Ambientes e regras de execução

| Nível | Permitido nesta preparação | Uso futuro |
| --- | --- | --- |
| Leitura/análise estática | Sim | Contratos, links, diferenças Git e invariantes |
| Unitário puro/in-memory | Permitido, mas não necessário para documentos | Inspecionar imports/efeitos antes de executar; sem rede/banco/arquivos reais |
| PostgreSQL/integrado/browser | Não executado | Somente destino descartável explicitamente identificado e isolado |
| Bancos/contas reais | Não | Nenhum login/logout, reset, provisionamento, revogação, seed ou teste destrutivo |

Não executar `npm run db:check` como simples leitura: o script escreve diagnóstico em `.local`. `npm run build` escreve dist; testes de integração criam/removem bancos; testes browser podem criar artefatos/serviços. Examinar comando e transitivos, não confiar no nome.

Antes do primeiro teste PostgreSQL: fixar identificador do ambiente, banco, host/porta/versão, isolamento, volumes/mounts, origem das credenciais sintéticas e procedimento de descarte. Recusar destinos ambíguos, bancos existentes e defaults da origem. Não montar `.env`, backups ou dados reais. Validar destino antes de qualquer mutação; não recriar Docker ou banco real para satisfazer teste. A criação desse ambiente não foi realizada na Fase 0.

## 2. Matriz de regressão

| ID | Cenário | Evidência/resultado esperado | Nível |
| --- | --- | --- | --- |
| AUTH-01 | Senha correta/incorreta, conta ausente e hash malformado sintéticos | Login válido; rejeição genérica, sem vazamento de senha/hash | Unitário/in-memory |
| AUTH-02 | Sessão administrativa antes/depois da futura migração | Mesmo ID/hash/token válido até expiração normal; sem provisionamento/revogação automática | PostgreSQL descartável |
| AUTH-03 | Reinício lógico da instância, expiração, logout explícito, conta suspensa | Persistência entre conexões; invalidação correta só nos casos autorizados | In-memory + PostgreSQL descartável |
| AUTH-04 | Cookie, Origin, demo em hospedagem e TLS inválido | Flags corretas; origem rejeitada; demo bloqueada; hostname/CA inválidos recusados | In-memory + TLS descartável |
| AUTH-05 | Limite de tentativas e fronteira de minuto | Contagem determinística com relógio controlado; não depender de teste atravessar minuto real | Unitário/in-memory |
| SA-01 | Superadmin navega e opera todos os módulos existentes | Mesmos acessos, contratos e restrições de estado/atribuição | Browser/API descartáveis |
| SA-02 | Subordinado tenta alterar lsnADMIN ou promover a si/terceiro | 403/404 conforme contrato, zero efeito, evento de negação sem segredos | API + banco descartáveis |
| SA-03 | Duas desativações/rebaixamentos concorrentes de Superadmins sintéticos | Pelo menos um ativo; conta crítica preservada; invariantes atômicas | PostgreSQL concorrente descartável |
| RBAC-01 | Cinco perfis × ações × escopos × estados | Permitir apenas matriz aprovada; negar por padrão | Unitário + API |
| RBAC-02 | Convite/delegação excede direitos atuais do concedente | Rejeitar no envio e no aceite se direitos mudaram | API/banco descartáveis |
| RBAC-03 | Duas startups, usuário sem vínculo e multivínculo autorizado | Negar leitura/escrita indireta por IDs, anexos, exportações e caches | API/RLS/browser descartáveis |
| INV-01 | Convite expirado, revogado, repetido e aceitações simultâneas | Uso único e transação; uma aceitação; nenhum token em logs/listagens | In-memory + banco descartável |
| INV-02 | Primeiro acesso e recuperação com entrega capturada | Sem enumeração; token de propósito correto; política de sessões documentada | E2E descartável |
| DB-01 | Migrar schema vazio e schema 013 com dados sintéticos | Mesmos IDs, FKs, autoria, hashes, avaliações e sessões; estruturas aditivas | PostgreSQL descartável |
| DB-02 | Reexecutar runner e comparar aplicadores | Não reaplicar migrações; mesmos grants/RLS/objetos essenciais; diagnosticar auth ausente | PostgreSQL descartável |
| DB-03 | app_api/app_auth tentam DDL, SET ROLE e tabelas/funções proibidas | Negação; app_auth executa só funções aprovadas; sem EXECUTE herdado de PUBLIC | PostgreSQL descartável |
| CONC-01 | Dupla gravação, revisão antiga e repetição de Idempotency-Key | 409 quando incompatível; replay idêntico não duplica eventos/dados | API/banco descartáveis |
| DATA-01 | Cadastro com CPF/CNPJ válido/inválido, duplicado e concorrente | Validação cliente/servidor/banco coerente; constraints preservadas | Unitário + PostgreSQL |
| TRI-01 | Consulta indisponível, registro vencido, impedimento, documento CPF | Não inventar regularidade; token vinculado ao ator/documento; decisão humana | Unitário + API simulada |
| EVAL-01 | Notas/flags/evidências e revisão legada | Cálculos atuais; zero por falta de evidência no legado; revisor independente; publicação bloqueada | Unitário + PostgreSQL |
| EVAL-02 | DISEC 40/40/20, limites, zero confirmado, opcionais/obrigatórios | Pendência distinta de zero; quatro trilhas; sem arredondar para cruzar corte | Unitário |
| EVAL-03 | Método novo, avaliação concluída e sucessão | Histórico e versão preservados; nenhuma edição retroativa | API/banco descartáveis |
| EVAL-04 | Aprovação DISEC repetida/antiga/inativa | Preservar ADMIN_SINGLE; justificativa/revisão; rejeitar versão ultrapassada | API/banco descartáveis |
| RANK-01 | DISEC aprovado com estado legado EM_AUDITORIA | Evidenciar bug atual de filtro; futuro contrato inclui corretamente conforme visão autorizada | Unitário/browser |
| RANK-02 | Preliminar, incompleto, publicado e metodologias diferentes | Estado explícito; só nota válida recebe posição; não divulgar externamente | API/browser futuros |
| RANK-03 | Filtros, desempate, data, CSV e relatório | Mesma nota/versão/fonte da tabela; não usar índice legado no CSV DISEC | Unitário/API/browser |
| REP-01 | Relatório DISEC e ausência de dados | Filtros usam campos reais; versões/data corretas; PDF via navegador; sem séries inventadas | Unitário/browser |
| RET-01 | Arquivar, lixeira, restaurar, Baú e recadastro concorrente | Prazos pelo banco, reserva correta, sem sobrescrever cadastro ativo | PostgreSQL descartável |
| RET-02 | Expurgo limitado autorizado sintético | Só dados previstos; evento mínimo; novos dados não cascatiam sem política | PostgreSQL descartável |
| AUD-01 | Mutações, negações, permissões, convites e exportações futuras | Autor/ação/alvo/request_id; atomicidade; sem tokens/senhas/conteúdo excessivo | Unitário + PostgreSQL |
| UI-01 | Navegação administrativa, sessão expirada e formulário não salvo | Telas preservadas; login real não renova via demo; proteger alterações em edição | Browser descartável |
| OPS-01 | Build/start, deploy/rollback e restauração | Não migram; artefatos isolados; restauração de backup sintético demonstrada antes de produção | Integração descartável futura |

## 3. Suítes existentes e cobertura a ampliar

| Grupo | Arquivos atuais |
| --- | --- |
| Identidade/sessão | `tests/auth.test.mjs`, `tests/session-client.test.mjs` |
| Domínio/método | `domain.test.mjs`, `criteria.test.mjs`, `disec.test.mjs`, `evaluation-metrics.test.mjs` |
| Cadastro/triagem | `legal-identity.test.mjs`, `input-preflight.test.mjs`, `startup-onboarding.test.mjs`, `sectors.test.mjs`, `triage.test.mjs`, `triage-evidence.test.mjs` |
| Apresentação | `data.test.js`, `workspace.test.mjs`, `workbench.test.mjs`, `preview.test.mjs` |
| Banco/integridade | `integration.test.mjs`, `admin-archive.test.mjs`, `criteria-integration.test.mjs`, `disec-integration.test.mjs`, `retention-purge.test.mjs`, `retention-upgrade.test.mjs`, `database-status.test.mjs` |
| Hosting/browser | `hosting.test.mjs`, `browser-flow.mjs`, `analysis-browser.mjs`, `retention-browser.mjs` |

Listagem é inventário, não autorização de execução. Alguns arquivos usam IDs demonstrativos como marina e habilitam perfis de teste; precisam de fixture compatível com lsnADMIN sintético antes de servir como prova de preservação. Nunca adaptar banco real para ajustar fixture.

Novos testes propostos da Fase 1: `permissions.test.mjs`, `identity-integration.test.mjs`, `identity-browser.mjs`, cobrindo os requisitos ID-01–12 preservados e a matriz F06-01–25 da especificação definitiva. Complementar testes de migração e autorização RLS; não duplicar apenas a implementação ou confiar em snapshot visual.

## 4. Lacunas conhecidas e classificação de falhas

Na etapa anterior da conversa, dez arquivos produziram 38 verificações: 34 aprovações e quatro falhas iniciais. Três fixtures antigas de ranking não continham aprovação DISEC; um teste de rate limit falhou e passou na execução isolada (quatro testes auth aprovados). Não foi comprovada causa da intermitência. Esses resultados não são uma execução nesta preparação nem certificado de homologação.

Manter distinção entre falha já conhecida, regressão nova e teste inadequado. A correção de fixture precisa também testar que avaliações não aprovadas não se tornam oficiais; não basta mudar a expectativa para zero. Controle do relógio deve esclarecer limites por janela sem mascarar falha de proteção real.

## 5. Evidência exigida por fase

Registrar commit, versão do runtime, destino descartável, comandos, resultados, falhas conhecidas e contratos exercitados. Logs sanitizados e artefatos ficam na área de teste autorizada, sem dados reais. Para migração, comparar antes/depois de IDs/autoria/versões/credenciais sintéticas/sessões válidas; não registrar tokens ou hashes de produção.

Aceite requer fluxo completo e casos negativos, não apenas interface visível ou unitários verdes. Caso autorização operacional não exista, registrar teste como planejado/não executado. Preservação por ausência de alterações nesta Fase 0 não equivale a comprovação dinâmica de todas as funcionalidades.

## 6. Matriz objetiva da Fase 0.6 — testes futuros obrigatórios

Problema → a primeira matriz não fixava todos os contratos de transição, estado e replay. Alternativas → aceitar só testes por módulo ou acrescentar cenários de preservação cruzados. Decisão → todos os 25 casos abaixo são obrigatórios para concluir a implementação da Fase 1 e ativar ENFORCED_V2. Justificativa → contratos D01–D09 tornam-se verificáveis. Impacto → ampliar fixtures/harness antes de execução. Testes de aceite → esta matriz; nenhum foi executado na Fase 0.6.

| ID | Decisão | Arranjo e operação | Resultado mensurável |
| --- | --- | --- | --- |
| F06-01 | D01,D06,D09 | lsnADMIN sintético com hash e duas sessões válidas na 013; aplicar futura 014, iniciar código antigo em LEGACY_ADMIN_ONLY e novo em ambos os modos | ID/nome/role/active/hash/digests/expires_at/revoked_at exatamente iguais; sessões antigas válidas até expiração; todas as rotas do baseline mantêm resultados/restrições; zero provisionamento/seed/rotacionamento |
| F06-02 | D01 | Criar cinco perfis novos; repetir com role legado ADMIN adulterado por fixture privilegiada, sem concessão SUPERADMIN | Projeções conforme tabela; conta adulterada não ganha poder global; zero acesso autorizado só por ADMIN; usuários históricos não ativados |
| F06-03 | D01,D05 | Delegado de A concede direito de B, direito superior e SUPERADMIN; gestor convida gestor; revogar ancestral após convite emitido | Todas as elevações negadas; gestor só concede colaborador de A; convite antigo não reintroduz direito revogado; zero nova concessão em negação |
| F06-04 | D01,D02 | Matriz de cinco perfis × todas as rotas implementadas do catálogo × duas startups × operação direta e SQL | Cem por cento das células com resultado esperado explícito; negações 403/404/API e zero linhas/erro SQL; zero linhas/colunas de startup alheia |
| F06-05 | D01 | Usuário analista de A e gestor de B seleciona cada contexto; duas cadeias de concessão independentes; tentativa de ciclo/profundidade nove | Direitos não se combinam entre contextos/empresas; revogar uma cadeia não amplia nem apaga concessão independente; ciclo e profundidade excessiva rejeitados |
| F06-06 | D02 | Inspecionar pg_policies/pg_proc após 014 e consultar sem contexto, com actor_id falso e digest de outro usuário | Nenhuma política antiga permissiva de runtime sobrevive como abertura por role; contexto inválido retorna zero acesso; helpers sem recursão e sem SQL arbitrário |
| F06-07 | D02 | Executar edição não atribuída, autorrevisão, mudança de versão, edição concluída, startup arquivada, aprovação DISEC pelo avaliador autorizado | Primeiras cinco negadas sem mutação; ADMIN_SINGLE continua permitido com justificativa/revisão e avaliação válida; publicação legada continua bloqueada |
| F06-08 | D02,D09 | 013→014 LEGACY_ADMIN_ONLY com servidor antigo; logar lsnADMIN e outro ADMIN; ativar ENFORCED_V2 somente com servidor novo; rollback para gate legado | Apenas lsnADMIN tem fallback; modo v2 exige digest/contexto; rollback não apaga dados ou sessões e não libera contas v2 no servidor antigo |
| F06-09 | D03 | Login de lsnADMIN por ID exato e de novo usuário por e-mail; acessar por nova instância sem session_security para sessão antiga | Uma fonte de credencial/sessão; cookie e formato anteriores intactos; token bruto não aparece em tabela/log; sessao 013 reconhecida |
| F06-10 | D03 | Senha errada, alias ausente, principal histórico não habilitado, sessão expirada/revogada, cookie duplicado e rota demo hospedada | Erros genéricos sem enumeração; sessões inválidas dão 401; demo bloqueada; nenhuma concessão por autenticação apenas |
| F06-11 | D03 | Relógio controlado: cinco falhas/15min, nova tentativa no bloqueio, avanço de 15min e usuário com sessão anterior válida | Novo login negado durante bloqueio; após janela volta a verificar senha; active e sessão anterior intactos; limite global atual de dez/minuto ainda funciona |
| F06-12 | D03 | Conta ativa/principal com credencial, sem concessões | /api/session 200 com actor/mode e capabilities vazias; ações de negócio negadas; nenhum botão admin |
| F06-13 | D04 | Suspender/desativar conta e repetir sessão em rotas legadas/v2; provocar active=false/detail=ACTIVE e active=true/detail=SUSPENDED em fixture owner | Zero acesso em ambos os caminhos; inconsistência nega e registra erro; mudança normal é atômica e audita motivo/revisão; nenhuma ativação automática |
| F06-14 | D04 | Reativar conta suspensa com sessão/recovery token emitidos antes; concorrer criação de sessão com suspensão/recuperação | Hash de senha preservado; tokens antigos continuam inválidos, login novo necessário; concessões/memberships revogados não renascem; nenhuma sessão tardia contorna a revogação |
| F06-15 | D04,D08 | Criar operação em A com chave K; revogar só a permissão de escrita, depois só leitura, depois membership, e repetir K | 403 para perda de ação/leitura, 404 para perda de objeto/vínculo, sem response/counts/header de replay; operação original ocorreu uma vez; evento mínimo de negação persistido |
| F06-16 | D05 | Dois aceites simultâneos, token de convite 48h/recuperação 15min expirado, reenvio; convite para conta já existente e principal histórico ligado explicitamente por Superadmin | Um consumo e uma alteração; demais 409 TOKEN_USED ou token inválido uniforme; reenvio invalida anterior; usuário existente não tem senha alterada nem conta duplicada; primeiro acesso histórico preserva ID e não ativa conta por efeito do convite; nenhum cache com senha/token |
| F06-17 | D05 | Capturador SMTP, falha de entrega seguida de retry, confirmação de recuperação normal | Destinatário/propósito corretos e entrega deduplicada; 202 enquanto pendente; só hash/ciphertext no armazenamento, zero token em logs; recuperação muda senha autorizada, revoga todas as sessões/tokens, exige login novo |
| F06-18 | D06 | Subordinado, outro Superadmin e próprio lsnADMIN tentam excluir/desativar/rebaixar identidade crítica e usar recuperação/reset genérico | Todas essas operações críticas proibidas são negadas sem mudar ID/nome/hash/active/concessão; logout explícito da própria sessão continua funcional |
| F06-19 | D06 | Mesma ação crítica com recent_auth_at aos 299s e 301s; senha errada; MFA habilitada sem fator/suporte | 299s permitido se demais requisitos; 301s gera 403 REAUTH_REQUIRED; senha errada 403 REAUTH_FAILED sem logout; fator habilitado nunca é ignorado; token/expiração não mudam na reconfirmação |
| F06-20 | D04,D06,D08 | Em 20 execuções concorrentes, tentar reduzir conjunto Superadmin a zero e repetir mutação enquanto outra transação revoga acesso | Sempre pelo menos um Superadmin ativo e lsnADMIN protegido; nenhuma operação nova autorizada após commit da revogação; sem deadlock por inversão da ordem de locks |
| F06-21 | D07 | Login de delegado sem audit/retention; 403 num módulo, 401 na sessão e 5xx em outro | Recursos não permitidos não são requisitados; 403 não impede outros módulos nem faz logout; 401 pede login real; 5xx não ativa demo; zero chamadas de renovação demo |
| F06-22 | D07 | lsnADMIN navega todos os módulos originais; outro usuário entra no mesmo navegador e troca contexto | Todas as telas de lsnADMIN preservadas; caches privados limpos; nenhum dado privado/local de outra identidade reaparece; formulário em andamento só em memória |
| F06-23 | D08 | Replay legítimo, body/contexto distinto, perda de acesso, response com vários alvos/campos e registro legado sem metadados | Replay autorizado idêntico sem duplicar; 409 por conflito somente após autorizar; qualquer alvo/campo proibido nega todo response; legado determinável de lsnADMIN funciona; indeterminado 409 REPLAY_REVALIDATION_REQUIRED, sem reexecutar |
| F06-24 | D02,D03,D09 | Inspeção de grants/defaults/ownership e SQL negativo; reaplicar runner no descartável com senhas técnicas e dados sintéticos conhecidos | app_auth EXECUTE somente nos sete entrypoints auth futuros, zero acesso de tabela/negócio/cleanup; app_api sem hashes/auth functions; nenhuma senha técnica trocada por reaplicação; ZERO PUBLIC EXECUTE implícito, sem SET ROLE/DDL de runtime; nenhum efeito fora do cluster guardado |
| F06-25 | D01,D07 | E2E navegador→API→banco descartável dos cinco perfis, duas startups, múltiplos vínculos, concessão/revogação e consulta de contas | Todos os fluxos e negações correspondem ao catálogo; DTO empresarial sem notas internas; delegado A não suspende usuário global nem revoga sessões de B; listas paginadas máximo 100 e sem dados alheios |

Não executar uma matriz abstrata sem resultados por célula: a Fase 1 deve materializar a tabela de ações/casos do catálogo e registrar resultado esperado/obtido de cada rota. Nenhum endpoint novo se habilita antes de sua célula positiva/negativa e sua política SQL estarem cobertas.

## 7. Rastreabilidade dos dez critérios de aptidão

| Critério Fase 0.6 | Contrato normativo | Testes futuros |
| --- | --- | --- |
| 1 — Cinco perfis definidos | D01 e catálogo | F06-02,04,25 |
| 2 — Relação com legado | D01 e D09 | F06-01,02,08 |
| 3 — RLS especificada | D02, substituição explícita de políticas | F06-04,06,07,24 |
| 4 — Auth unificada | D03, fonte única 013 | F06-09–12 |
| 5 — Compatibilidade lsnADMIN | D03,D06,D09 | F06-01,08,09,18,22 |
| 6 — Estados definidos | D04 e throttle D03 | F06-11,13,14 |
| 7 — Último Superadmin | D06 e locks D04 | F06-18–20 |
| 8 — Frontend por capacidades | D07 | F06-12,21,22,25 |
| 9 — Idempotência após revogação | D08 | F06-15,20,23 |
| 10 — Aceites objetivos | Matriz acima, zero execução em dados reais | F06-01–25 |

## 8. Gates posteriores não bloqueantes para identidade

Fase 6 deve testar revisão nova com original inalterado; Fase 7, todas as startups avaliadas visíveis no ranking interno, nota inválida sem posição, quatro trilhas e filtros/CSV/relatório com mesma origem. Não corrigir ranking silenciosamente na Fase 0.6.

Antes da Fase 11, publicar fórmulas dos indicadores e fixtures com numeradores/denominadores/resultado exato (captação iniciada, concluída, abandono, carga/atraso e evolução); sem isso a fase não inicia. Antes da Fase 12, registrar volume/concorrência/duração de carga, limites p95/p99/erros e RPO/RTO aprovados, depois medir e restaurar backup sintético com tempo/perda observados. Não inventar metas de produção nesta preparação. São gates explícitos dessas fases, não decisões de autenticação em aberto.

Retenção/legal hold dos novos módulos precisa de política aprovada antes de habilitar seu expurgo; default conservador é não executar exclusão automática nova nem acoplar cascatas ao expurgo legado. Manter funcionalidade atual de retenção com seus próprios aceites e pedir decisão específica para novos vínculos/históricos.

Parecer documental Fase 0.6: FASE 0 APTA para solicitar autorização da Fase 1 isolada. Aprovação documental não significa 25 testes executados ou implantação autorizada. Nesta revisão foram feitas apenas leitura, comparação, edição de documentos e validação estática de escopo/links.
