# Cadastros, supervisão e sessões — 14/11/2026

Implementação em `/home/lsnredhat/Documentos/AnaliseEmpresa-ADTIS-v2`, branch `feat/adtis-v2`, HEAD `a5c2074`, sem commit, push ou deploy. Este relatório cobre a melhoria solicitada de cadastros, contas simultâneas, dados de login e recuperação assistida.

## Comportamento entregue

| Área | Comportamento validado | Implementação |
| --- | --- | --- |
| Solicitação de cadastro | Nome/e-mail → link de confirmação → senha própria → análise do Superadmin. O pedido aparece na fila antes da confirmação. Autocadastro confirmado começa suspenso, sem perfil e sem vínculo empresarial. | `src/RegistrationRequest.jsx`; `server/access-api.mjs`; `db/039_registration_supervision.sql` |
| Supervisão | Filtros, confirmação do e-mail, aprovação/rejeição com justificativa e revisão otimista. Aprovar ativa o autocadastro sem conceder permissões. Rejeitar impede o login. A ativação genérica não contorna uma análise pendente de autocadastro. | `src/RegistrationReview.jsx`; `identity.review_registration`; `identity.set_state` |
| Contas convidadas e captação | Aprovações administrativas de convites continuam disponíveis e sincronizam a fila. Na captação, admissão e vínculos continuam no fluxo empresarial; a revisão cadastral não revoga globalmente direitos já concedidos. | `identity.sync_registration_activation`; `identity.track_registration` |
| Notificações | Superadmins recebem aviso de novos pedidos e confirmação. A consulta e a marcação desses avisos revalidam a autoridade; um antigo Superadmin deixa de acessá-los após revogação. | Política `registration_notification_scope`; `workflow.mark_notification`; `src/GovernancePanels.jsx` |
| Dados de login | Usuário/e-mail, último login, quantidade de sessões válidas e lista de início, expiração, situação e contexto. Sem senha, hash, cookie ou token nas respostas administrativas. | `src/AccessManager.jsx`; `identity.account_page`; `identity.account_sessions` |
| Contas simultâneas | Cada novo login da interface usa um cookie HttpOnly próprio. A aba guarda somente um seletor sem valor de autenticação. O seletor permite voltar a uma conta já aberta ou adicionar outra. Sair encerra a sessão selecionada; outra aba permanece conectada. Até oito sessões no navegador, com a expiração original de 15 minutos. | `server/auth.mjs:33`; `src/api.js:27`; `src/BrowserAccounts.jsx` |
| Download e exportação | Links transportam somente o seletor da conta. O cookie continua obrigatório, e um seletor ausente/inválido para a conta escolhida não utiliza outra sessão como fallback. O protocolo legado sem seletor permanece compatível. | `accountURL`; `accountSlot`; componentes de arquivos e ranking |
| Redução de autoridade | Ao receber nova versão/contexto de autorização, o painel administrativo é remontado e limpa dados de contas/sessões anteriormente carregados, inclusive quando alguma permissão de leitura continua válida. | Chave do `AccessManager` em `src/main.jsx`; jornada de navegador de redução de autoridade |
| Recuperação assistida | Superadmin ou administrador explicitamente autorizado solicita um link para o e-mail do titular, com justificativa, confirmação recente, auditoria e idempotência. O titular define nova senha; a senha antiga e suas sessões são invalidadas. O link é de uso único e mantém o prazo de recuperação existente de 15 minutos. | `identity.assist_recovery`; `server/operations-api.mjs`; `server/access-api.mjs` |
| Proteção do `lsnADMIN` | Autenticação/cookie legados preservados; a recuperação administrativa genérica continua bloqueada para essa conta. Hash e data da credencial sintética permaneceram iguais nos testes. Nenhuma credencial real foi acessada ou modificada. | Testes de auth, jornada específica e regressão administrativa existente |

As senhas atuais permanecem protegidas por hash scrypt. O administrador ajuda o titular a recuperar o acesso; a interface não revela a senha atual.

Os cinco perfis existentes permanecem definidos. A fila global de pedidos ainda sem empresa pertence aos Superadmins. Administradores subordinados continuam limitados à sua cadeia de autoridade na gestão de contas e recuperação; não recebem acesso global implícito. As permissões adicionais são `account.review` (reservada ao Superadmin) e `account.recovery.request` (global, crítica e delegável explicitamente).

A fila acompanha pedidos criados a partir da migração 039. Contas e convites anteriores continuam nas listas existentes; nenhum histórico foi reclassificado automaticamente.

## Evidências executadas

| Comando | Resultado |
| --- | --- |
| `rtk npm test` | 72 casos TAP aprovados, mais o verificador legado de gráficos/métricas; zero falhas. |
| `rtk npm run test:auth` | 6 casos aprovados, incluindo seleção exata de cookie, ausência de fallback, contas simultâneas, logout independente e limite de sessões. |
| `rtk npm run test:registration:isolated` | 12 jornadas SQL/HTTP/navegador aprovadas; inclui aprovação/rejeição, sigilo dos dados de login, link de recuperação usado duas vezes, replay sem autenticação recente, revogação, duas abas, adição de conta e limpeza de cache ao reduzir autoridade. |
| `rtk npm run test:isolated` | 11 comandos da regressão ampla aprovados: SQL, HTTP, segurança, cinco perfis, DISEC, documentos, captação, portal, permissões, SMTP de teste, inspeção de arquivos e paridade de instaladores. O teste HTTP registrou zero erros inesperados. |
| Build | Aprovado. CSS compilado permaneceu `index-DIqq4mSL.css` durante esta alteração. Nenhum arquivo CSS foi editado nesta intervenção. |
| Navegador | Chromium/Playwright; cadastros a 1440, 900 e 390 px, sem transbordamento horizontal da página. Tabelas preservam rolagem interna. Capturas inspecionadas. |

O teste específico final foi repetido após a proteção adicional do cache administrativo. Não se convertem nomes/prefixos de testes na aprovação automática dos 25 contratos F06 completos nem em homologação global do produto.

- [Resumo e comandos](testes-isolados/cadastros-2026-11-14/resumo.json), [unitários](testes-isolados/cadastros-2026-11-14/unitarios.log), [autenticação](testes-isolados/cadastros-2026-11-14/autenticacao.log).
- [Jornadas específicas](testes-isolados/run-2026-11-14T14-27-44.340Z-476b81f1/CADASTROS-SESSOES.json), [isolamento e remoção](testes-isolados/run-2026-11-14T14-27-44.340Z-476b81f1/EXECUCAO.json).
- [Regressão ampla](testes-isolados/run-2026-11-14T14-20-46.422Z-2fd30e0a/EXECUCAO.json), [HTTP](testes-isolados/run-2026-11-14T14-20-46.422Z-2fd30e0a/ADTIS-2.0-HTTP-TESTES.json), [paridade dos instaladores](testes-isolados/run-2026-11-14T14-20-46.422Z-2fd30e0a/instaladores-paridade.json).
- [Cadastro no celular](testes-isolados/run-2026-11-14T14-27-44.340Z-476b81f1/cadastros-390.png), [entrada](testes-isolados/run-2026-11-14T14-27-44.340Z-476b81f1/cadastro-entrada.png).

Instâncias PostgreSQL novas, identificadas por ID e rótulo, com `network none`, tmpfs, zero volumes/mounts e zero portas. O transporte SQL validou o ID do container. As instâncias das execuções finais foram removidas pelo próprio runner. E-mails da jornada específica foram capturados em memória; nenhum titular real recebeu mensagem.

Iterações anteriores com falhas permaneceram nos diretórios datados. Foram corrigidos a assinatura UUID do replay, o alvo antigo 38 do instalador e a ordem de encerramento do teste HTTP. Uma comparação intermediária também identificou edição da migração candidata durante a execução; a regressão final utilizou a mesma versão SQL nas duas instalações comparadas e aprovou 1.983 propriedades de estrutura/segurança.

## Ativação e preservação

A migração aditiva `039_registration_supervision.sql` está preparada e validada somente em instâncias descartáveis. Os instaladores Node, principal e self-hosted foram alinhados a 039. Nenhum banco existente foi migrado. Para experimentar com dados sintéticos, o fluxo existente `rtk npm run local:isolated` cria outro ambiente descartável; não aponta para banco operacional.

O envio operacional depende do worker e da configuração de entrega já existentes. Esta execução não configurou provedor externo, alterou credenciais, mexeu na Railway nem fez deploy. O worktree original permaneceu intocado. As migrações publicadas 001–038 não foram editadas nesta intervenção; os novos contratos estão na migração 039 e nos grants de runtime.

**Resultado deste escopo: melhorias de cadastro, supervisão, sessões e recuperação implementadas e validadas para revisão local isolada. Ativação em banco existente não realizada.**
