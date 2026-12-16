# Auditoria do servidor — 11/12/2026

Verificação realizada em 11/12/2026, aproximadamente 22h43–22h48 (America/Fortaleza). Abrange código local, diagnóstico funcional e consultas de leitura aos projetos Railway ADTIS-TESTES e ADTIS-Captacao. É um retrato desse momento; não constitui homologação integral de produção.

## Resultado

**Ambiente não homologado para operação.** A Railway informa todos os cinco serviços como Offline, sem deployments ativos. Localmente, falta uma migração obrigatória e os três testes de navegador do diagnóstico falharam. O build e a tipagem passaram.

## Pendências confirmadas e adaptações necessárias

| Prioridade | Item | Evidência | Próxima ação |
| --- | --- | --- | --- |
| P0 | Serviços hospedados Offline | environment-status: ADTIS-Core, ADTIS-Filho, Postgres, Postgres-0upU e ADTIS-Formulario sem deploy ativo | Confirmar se a desativação foi intencional e qual topologia deverá voltar a operar; conferir recuperação antes de reativar |
| P0 | Migração local pendente | db:check: `102_child_form_2026_11_2` ausente | Validar backup e destino; homologar em banco descartável e aplicar em uma etapa operacional separada |
| P0 | MFA de lsnADMIN ainda tem exceção | `db/100_superadmin_mfa_only.sql`: trigger e INSERT excluem lsnADMIN; nenhuma migração posterior elimina a exceção | Criar migração aditiva com número livre, após 102, com testes de enrollment/login e plano para evitar bloqueio de acesso |
| P1 | Três regressões de navegador | acompanhamento e empresas: timeout em seletores; ranking: expectativa antiga difere do fluxo atual de oito etapas | Investigar os dois timeouts; alinhar contratos/testes do ranking ao comportamento aprovado e repetir os testes |
| P1 | Dockerfile padrão omite dependências de runtime | `server/frontend.mjs` importa `frontend/src/shell/dashboard-registry.js`, que depende de access/profiles; Dockerfile padrão não copia esses arquivos | Aplicar a inclusão já presente no Dockerfile.railway e validar a imagem final |
| P1 | CI não bloqueia publicação Railway | Configuração do Core: `source.checkSuites=false` | Fazer a publicação aguardar os checks; não tratar push como simples sincronização |
| P1 | Webhook Resend incompleto | Local: `RESEND_WEBHOOK_SECRET` ausente; nome também ausente entre as variáveis diretas do Core | Configurar segredo e endpoint e validar assinatura/recibos; valores das variáveis hospedadas não foram consultados |
| P1 | Motor Go sem serviço Railway identificado | Inventário dos dois projetos não contém analytics-go; Core não lista ANALYTICS_GO_URL/SECRET entre variáveis diretas | Definir se Go será usado nessa topologia; se sim, configurar serviço privado, banco TLS, HMAC e readiness |
| P1 | Dois serviços Filho e dois PostgreSQL cadastrados | Filho em ADTIS-TESTES; Formulario em ADTIS-Captacao; dois volumes PostgreSQL distintos | Identificar instância canônica, origem dos dados e destino de PAI_BASE_URL; não apagar/consolidar sem conferência |
| P1 | Formulários hospedados fixados em commit antigo | Ambos os serviços Python têm `source.commitSha=3a28078...`; atualização local inclui formulário 2026.11.2 | Conferir pinagem e publicar versões compatíveis de Pai/Filho junto com a migração, após homologação |
| P1 | Backup/restauração e armazenamento não homologados | Cinco volumes cadastrados, 500 MB cada; existência de volume não comprova conteúdo ou backup | Verificar capacidade, permissões, backup e restauração de PostgreSQL, SQLite do Filho, documentos e chave MFA |
| P1 | Scanner real ainda não comprovado | Imagens instalam clamav; não há atualização de assinaturas explícita nos Dockerfiles | Verificar banco de assinaturas, atualização e upload real em homologação; instalação do pacote não basta |
| P2 | Documentação operacional desatualizada | README refere catálogo 085; hospedagem refere 078/065; catálogo atual termina em 102 | Atualizar catálogo, comandos e topologia; guia Railway antigo afirma que start não migra, mas Core usa railway-predeploy |
| P2 | Homologação de entrega externa pendente | Preflight local CONFIGURED/CONTRACT_READY, mas connectivity/delivery NOT_CHECKED | Validar entrega e recibos para destinatário de teste autorizado quando os serviços estiverem operacionais |

O item 0.1 do prompt de melhorias pede `102_lsnadmin_mfa.sql`, mas o número 102 já está ocupado por `102_child_form_2026_11_2`. Não reutilizar o número nem alterar migração já aplicada.

## Railway: estado e causa histórica

Consultas: list-projects, list-services, list-deployments, describe-environment, environment-status, get-service-config e RailQL de logs.

- ADTIS-TESTES / production: quatro serviços Offline; nenhuma operação staged/applying.
- ADTIS-Captacao / production: ADTIS-Formulario Offline; nenhuma operação staged/applying.
- Os deployments recentes consultados estão REMOVED. Isso não informa a razão da remoção nem permite concluir perda de dados.
- O deployment histórico do Core `d3c7ec7f-789b-4c31-ab44-4f691bab6000`, de 06/12, falhou no healthcheck. Logs mostram `ERR_MODULE_NOT_FOUND` para `/app/frontend/src/shell/dashboard-registry.js`.
- O Dockerfile.railway atual já copia o registry e os perfis e verifica o import durante a construção. A correção existe no código; sua operação hospedada não foi comprovada nesta auditoria.
- O Core usa `node scripts/railway-start.mjs`, predeploy `node scripts/railway-predeploy.mjs`, readiness `/api/readiness` e volume `/app/.local/persistent`.
- O predeploy aplica migrações principal e Analytics, e pode inicializar a instalação de testes sob condições específicas. Portanto, publicar pode alterar o banco.
- Entre os nomes das variáveis diretas do Core ainda constam credenciais administrativas e senha inicial. Revisar seu escopo de uso entre predeploy/runtime; nenhum valor foi lido ou registrado.

## Diagnóstico local executado

Comando: `npm run server:check:full`.

Resultado: **8 OK, 3 AVISO, 3 FALHOU; saída 1**.

| Grupo | Resultado |
| --- | --- |
| Serviços | Node e Go sem resposta local; worker indisponível; verificação do catálogo bloqueada na migração 102 |
| Banco | PostgreSQL 16 acessível; TLS 1.3 verificado; privilégios mínimos, separação de papéis, auditoria e RLS conferidos; falta a migração 102 |
| E-mail | Provedor Resend configurado; contrato do worker aprovado; webhook sem segredo e entrega externa não testada |
| Frontend | Integridade e tipagem dos dois projetos aprovadas |
| Suíte padrão | 601 testes: 593 aprovados, 8 ignorados, zero falhas |
| Sessões persistentes | Aprovadas no escopo do teste |
| Navegador | Três falhas: acompanhamento, empresas e ranking |
| DISEC Python, impacto da carteira e armazenamento Python do Filho | Aprovados no escopo dos testes |
| Go | Testes executados aprovados; quatro integrações PostgreSQL ignoradas por exigirem runner descartável |
| Build integrado | Aprovado |

Relatório automatizado: `.local/diagnostics/2026-12-12T01-43-52-997Z-eb30591e/report.json`; logs individuais no mesmo diretório. O nome UTC corresponde à noite de 11/12 no fuso local.

Os três testes de navegador usam APIs interceptadas com fixtures. **Não são homologação do backend.** No ranking, o erro comprova diferença entre a expectativa antiga e o fluxo atual. Os dois timeouts não permitem concluir, sozinhos, se a causa está no componente, na sessão sintética ou no seletor.

## Melhorias já presentes no código

CI com push em feat/** e fix/** e job de navegador; descoberta de testes por runner; limpeza de dependências; verticais OUT/VERIFICAR; separação de trilha provável/oficial; suporte às versões 2026.11.1 e 2026.11.2; estado Aguardando liberação sem protocolo. Presença no código não comprova publicação ou homologação ponta a ponta.

## Sequência recomendada

1. Confirmar intenção da desativação e identificar banco e formulário canônicos; conferir backups e volumes.
2. Resolver migração pendente, MFA, imagem Docker e falhas de navegador em ambiente descartável.
3. Homologar integração Pai/Filho, worker, scanner, armazenamento e motor Go conforme a topologia escolhida.
4. Condicionar publicação ao CI e revisar configurações e documentação operacional.
5. Fazer a atualização operacional separadamente e verificar readiness, login/MFA, formulário, triagem, DISEC, publicação, upload e recibos de e-mail após reinício.

## Limites e efeitos locais

Não houve deploy, restart de serviços operacionais, migração, seed, envio de e-mail real, alteração de variáveis Railway ou exclusão de dados. Não foram executadas as suítes `server:check:complete`, integrações PostgreSQL descartáveis, restauração de backup, construção de imagem Docker nem homologação autenticada hospedada.

O diagnóstico executa build e regenera artefatos locais. Ao final havia diferença no bundle `frontend/src/panels/analises/analises-app.js`. Também houve atualização concorrente do HEAD para `7cdf9e8` durante a auditoria; o relatório não atribui esse commit ao diagnóstico e não desfaz alterações de outro trabalho. Os resultados representam o código observado durante a execução, não um checkout imutável.
