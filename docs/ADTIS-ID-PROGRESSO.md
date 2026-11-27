# ADTIS ID — progresso da missão de 26/11/2026

Base: `a0afd4edfb606d93e0817035be6ab33d2878c3a6`, branch `feat/adtis-v2-functional-completion-superpowers`. Checkout e GitHub confirmados iguais; sem alterações locais iniciais. Continuidade da matriz oficial de 35 fases, sem renumeração.

| ID | Fase | Problema | Causa | Solução | Teste | Estado | Commit |
|---|---|---|---|---|---|---|---|
| ID-01 | Auditoria / 01,33 | Evidências históricas não certificam HEAD | Revisão atual a0afd4e | Reexecutar instalação e suítes | npm ci: 0 vulnerabilidades; npm test: 304/304; preflight: 16/16; DB: TLS 1.3, cinco contratos worker aprovados | Aprovado no escopo descrito | Este commit |
| ID-02 | Identidade / 05,28 | Cadastro e convites aceitam domínios arbitrários | Validação genérica em access-api e funções SQL | Módulo compartilhado e migração 066; guardas para novos principals e convites; legado intacto | 4 testes de política; suíte principal 308/308; integração de domínio/concorrência/SQL; cadastro/sessões 13 cenários com Chromium | Aprovado no escopo descrito | Este commit |
| ID-03 | Cadastro / 05,29 | Formulário termina antes da verificação | Continuação somente por link | Migração 067, API pública com segredo em memória, OTP no formulário, reenvio, consentimento, protocolo e perfil declarado | 13 cenários prévios + 2 de jornada integrada + 3 de segurança; Chromium 1440/390 e regressão em três larguras; suíte 308/308 | Aprovado no escopo local | Este commit |
| ID-04 | Resend / 03 | Remetente institucional não autorizado | Domínio adtis.com.br com status not_started | Administrador deve validar DNS informados pelo Resend | Plugin Resend: leitura do domínio e registros | Bloqueado | — |
| ID-05 | Webhook / 03,25 | Segredo HTTP ausente localmente | RESEND_WEBHOOK_SECRET não configurado | Teste isolado; endpoint HTTPS institucional depende de infraestrutura | Preflight: NOT_CONFIGURED | Bloqueado operacionalmente | — |
| ID-06 | Fila / 03,27 | Categoria do worker não persiste no banco | settle_delivery grava DELIVERY_FAILED | Migração 068; categorias sanitizadas, janela de idempotência, falhas permanentes e monitoramento | 313 testes principais; integração com 403/429, Retry-After, quarentena SMTP após crash e novo horizonte por reenvio | Aprovado no escopo local | Este commit |
| ID-09 | Login / 05,29 | Identificação genérica sem sufixo institucional | Formulário anterior | Identidade local/completa, sufixo fixo e acesso legado explícito; recuperação usa a mesma normalização | 315/315 testes; sete cenários de acesso com PostgreSQL e Chromium | Implementado no escopo de login/recuperação; primeiro acesso/MFA pendentes | Este commit |
| ID-07 | MFA / 05,28 | TOTP ausente | Subsistema anterior somente por senha | Migração 069, inscrição, TOTP, backups, reset auditado e reautenticação | 319/319; HTTP/Chromium; política por ação crítica; instaladores PG16/18 | Implementado no escopo local; adesão real pendente | fa12755 |
| ID-08 | Homologação / 33,35 | Demais jornadas precisam nova execução | Evidência histórica | Regressão descartável e navegador | Em execução incremental | Em teste | — |
| ID-10 | Webhooks / 03,25 | Evento antecipado e duplicação sem histórico | Recibo anterior ao worker retornava 503; svix-id descartado | Migração 070, histórico mínimo, reconciliação e monitor agregado | HTTP assinado; concorrência em duas ordens; Chromium; instaladores PG16/18 | Aprovado no escopo local; homologação pública bloqueada | 73da1ca |
| ID-11 | Captação / 05,29 | Nova conta criada ativa antes de OTP/análise | Caminho histórico register_prospect e guarda de status exclusiva de SELF | Migração 071 reutiliza cadastro institucional, fecha aceite antigo e exige revisão explícita | RED/GREEN SQL/HTTP/Chromium; reinício legado; instaladores PG16/18; suíte principal | Aprovado no escopo local | ce94191 |
| ID-12 | Homologação / 33,35 | Fixtures antigas e limite compartilhado entre cenários | Avanço do wizard, novo domínio/OTP/revisão/MFA e excesso de chamadas loopback na mesma janela | Ajustar jornada real e separar cenários no relógio injetado | Cadastro, UI integral com backup/restore e jornada com reinício aprovados na migração071 | Aprovado nas suítes executadas | fff0cff |
| ID-13 | Login / 05,28 | Dez tentativas bloqueiam outras origens | Contador global no HTTP | Limitador existente por peer TCP, capacidade limitada | RED429vs401; GREEN HTTP, 319/319 e sete cenários de acesso | Aprovado por processo/origem TCP; proxy compartilhado pendente | 8377a04 |
| ID-14 | Administração / 05,27 | Funil e tempo de aprovação ausentes | Monitor anterior cobre entrega, não coorte de identidade | Migração072 e seção na área Integrações existente, com períodos e autorização tripla | SQL/HTTP/Chromium, coorte, legado, nulos, respostas atrasadas, instaladores PG16/18 e319principais | Aprovado no escopo local | Este avanço |

## Auditoria operacional

`npm ci` instalou 36 pacotes e auditou 37, sem vulnerabilidades informadas. Suíte principal: 304 testes, sem falhas. Preflight: 16 testes aprovados. Os comandos de preflight apenas consultam contratos; `db:check` é leitura e salva diagnóstico sanitizado em `.local`. Banco selecionado: perfil email-homologacao, porta 55434; contêiner existente preservado. Não executado bootstrap nem migração nele.

`db:check` verifica o núcleo inicial (13 migrações obrigatórias), não comprova as 65 migrações funcionais nem segurança integral; não ampliar essa conclusão.

GitHub Actions tem apenas gatilho `workflow_dispatch`, portanto o push da branch não solicita execução do workflow. Sem PR/merge/deploy.

## Dependências externas verificadas

Consulta somente leitura ao Resend: `adtis.com.br`, região sa-east-1, status `not_started`, envio configurado mas domínio não verificado, recebimento desabilitado. DKIM TXT em `resend._domainkey` e CNAMEs SPF em `rsend` e `send`, todos `not_started`. Valores exatos devem ser obtidos no domínio cadastrado; nenhum DNS foi alterado. O cadastro no provedor não comprova propriedade nem entrega.

Não há evidência de caixas `adtis.org.br` provisionadas. Provisionamento é dependência administrativa; Resend de envio não equivale a caixa postal. Nenhum envio externo novo realizado nesta auditoria.

Documentação atual de Resend consultada por Context7: assinatura exige corpo bruto; entregas webhook podem duplicar e devem usar svix-id; idempotency key de envio expira após 24 horas. Referências: https://resend.com/docs/webhooks/verify-webhooks-requests e https://resend.com/docs/webhooks/create-webhook.

## Próximos passos

Executar tarefas do plano `docs/superpowers/plans/2026-11-26-adtis-id.md`. Preservar lsnADMIN, identidades existentes, dados comerciais e dashboards aprovados. Domínio, MFA e homologação integral permanecem pendentes até evidências específicas.

## Avanço 02 — política institucional

Migração nova `066_institutional_identity.sql`, catálogo Node e instalador psql alinhados em 66. Nenhuma migração aplicada foi editada e nenhum DDL foi executado no banco existente. Cadastro aceita local ou endereço completo, normaliza ASCII e rejeita domínio diferente, subdomínio, homógrafos, pontuação irregular e nomes de serviço. Novas identidades em qualquer canal são protegidas por triggers no PostgreSQL; convites para principals legados existentes permanecem possíveis. Contatos comerciais continuam livres.

Testes: RED por módulo ausente; RED de integração por ausência de rejeição SQL; GREEN com banco PostgreSQL 18 recém-criado e descartado pelo runner; 308/308 na suíte principal. `test:registration:isolated`: 13 cenários, incluindo revisão, rejeição, recuperação, sessões e cadastro no Chromium em três larguras. Fixtures de novas identidades foram adaptadas à política; contatos comerciais não foram substituídos.

Transição legada: inventariar login atual e titular, obter caixa institucional provisionada, comprovar posse por OTP, executar alteração autorizada com auditoria/reautenticação, revogar sessões antigas e homologar novo acesso. Até esse fluxo completo ser implementado e homologado, preservar login legado; nenhuma renomeação em massa é autorizada. A conta lsnADMIN conserva credencial e acesso originais.

Publicação: HTTPS do terminal sem autenticação e SSH sem acesso ao repositório. Auditoria publicada via plugin GitHub como `05929bb`, árvore idêntica ao commit local inicial a85ed17. Objeto remoto importado e refs locais sincronizadas após comparação de árvore; nenhuma alteração do usuário descartada e nenhum force push. Demais avanços usam o plugin com atualização fast-forward e expected_sha.

## Avanço 03 — cadastro integrado

Nova migração `067_inline_registration.sql`, catálogo e instalador psql em 67. Campos declarados (telefone, organização e finalidade) persistem na solicitação e são disponibilizados à função administrativa existente; não concedem permissões. O endereço possui sufixo fixo no formulário, aceita colagem completa do domínio autorizado e pode ser corrigido durante a jornada. OTP agrupado de oito dígitos, autocomplete, colagem, contagem regressiva, três reenvios e cooldown de 60 segundos. Os termos e o aviso de privacidade apresentados têm versão e aceite registrados; sua aprovação institucional jurídica permanece requisito de governança antes da produção.

`registration/start` retorna somente o segredo aleatório da própria continuação, prazo e aceite de fila. Não retorna código, existência da conta ou aprovação. Solicitações duplicadas/limitadas recebem continuação opaca sem principal, sem fila e sem promessa de envio. Falhas de OTP públicas têm status/mensagem uniformes mesmo após esgotamento de tentativas; o limite no PostgreSQL permanece ativo. A URL anterior `register` passa pelo mesmo contrato obrigatório de perfil. Completar pelo SQL sem perfil e consentimento não ativa a conta.

Aceite de termos, criação de credencial com scrypt, consumo do segredo e entrada na análise são atômicos. Protocolo ADTIS associado ao UUID imutável da solicitação. Conta nova continua suspensa até análise e não recebe permissões automaticamente. Material de continuação não usa localStorage.

Revisão independente Superpowers identificou enumeração por diferenças no limite, prova verificada expirada sem possibilidade de substituição e disputa de locks com worker. Todos receberam testes de regressão e correções: resposta pública uniforme, substituição de prova expirada, lock delivery antes de verification e preservação do lease ativo. Durante envio em andamento, reenvio público mantém o contrato genérico e a mensagem em curso, sem retirar o lease; o cooldown público continua registrado. Não significa que um segundo envio já ocorreu.

Evidências desta revisão: `npm test` 308/308; `test:email` 29/29; `test:email:isolated` aprovado em banco descartável; `test:registration:isolated` agora inclui os 13 cenários prévios, a jornada integrada HTTP/PostgreSQL e Chromium em 1440/390, além de três grupos de segurança (privacidade com seis palpites, expiração após verificação e leases). Falha de persistência injetada por CHECK no banco descartável comprovou rollback sem solicitação ou segredo retornado. Capturas sintéticas e EXECUCAO.json locais em docs/testes-isolados/run-2026-11-26T21-41-31.185Z-ffefcc30/. Não contêm credenciais reais.

Impeccable aplicado à superfície existente; inspeção de desktop/mobile. Detector sinalizou Plus Jakarta Sans (escolha expressamente exigida), padding e sombra: padding real usa clamp(24px,5vw,36px) e a sombra tem deslocamento vertical 12px, portanto esses dois alertas não descrevem o CSS efetivo. Ajuste de largura mínima e quebra do endereço no cartão móvel preserva os espaçamentos.

DNS somente leitura: adtis.org.br possui MX smtp.google.com, prioridade 1. Isso não confirma propriedade, caixas individuais, autorização de provisionamento ou recebimento. Consulta _dmarc.adtis.com.br retornou ENOTFOUND nesta rodada. Remetente configurado localmente ainda tem domínio resend.dev; .env.local foi preservado. Resend informa limites 100 mensagens/dia, 3000/mês e 10 requisições/segundo; uso observado 1 mensagem, anterior a esta missão. Nenhum envio externo novo realizado.

Pendências de revisão fora deste avanço: recebimento e domínio externos; governança final dos termos; política MFA; transição automática de legados; provisionamento autorizado; demais tarefas do plano. Não há certificação de produção.

## Avanço 05 — diagnóstico e confiabilidade de envio

Migração nova `068_delivery_diagnostics.sql`; catálogos em 68. Tabela de falhas com RLS forçado registra somente categoria, instante, tentativa e flags operacionais vinculados ao identificador interno. O painel existente de integrações exibe causas e orientações fixas e distingue ausência de falhas de banco sem monitoramento. Retenção de 30 dias, limpeza limitada pelo heartbeat.

HTTP 400/401/403/409/422 são permanentes; 429 e 5xx podem receber retry controlado. Backoff exponencial, jitter e Retry-After sanitizado de até 24h. DNS, conexão, TLS, timeout, resposta inválida, SMTP, preparação, persistência e liberação de lease permanecem categorias fechadas. Não são expostos corpos dos provedores nem destinatários nos agregados. Material criptografado desnecessário é removido após falha permanente; reenvio autorizado cria novo material.

A seleção do provedor é persistida antes do transporte. Após crash, leases expirados de SMTP/Brevo/provedor desconhecido são encerrados como aceite incerto, sem envio automático. Troca de provedor durante uma tentativa também exige revisão. Resend pode recuperar seu lease com a mesma chave, limitado a 23h (janela documentada de 24h do provedor). Expiração segura limpa segredos e impede envio; um novo OTP recebe outra chave e reinicia seu próprio horizonte, de forma atômica. Nenhum failover automático.

Revisão independente identificou o intervalo entre aceite SMTP e crash, além da herança incorreta do horizonte pelo novo OTP. Corrigidos com estado durável anterior ao transporte, quarentena e wrapper aditivo de reenvio. Integração real no PostgreSQL descartável confirmou falha 403 terminal e sem código persistido, 429 com espera >=120s, expiração de idempotência, crash SMTP sem duplicação automática, retry Resend com a mesma chave e reinício do horizonte em nova solicitação.

313/313 testes principais nesta revisão; testes de diagnóstico/SMTP focados aprovados. DISEC Python 8/8, portfólio 19/19 e Filho Python 7/7 aprovados. A suíte de UI integral continua em execução. Modelos privados de ambiente separados para worker e webhook HTTP foram adicionados, sem credenciais. Worker de produção recusa remetente fora de adtis.com.br; isso não afirma que o domínio foi verificado. .env.local não alterado.

Este avanço executa a tarefa de fila antes da reformulação de login/MFA, porque a falha de diagnóstico persistente foi comprovada e sua correção é independente desses contratos. Login/MFA continuam pendentes, sem aprovação presumida.

## Avanço 04 — login institucional e compatibilidade

Tela inicial com “Entrar no ADTIS”, identidade institucional e sufixo fixo. Nome local e endereço institucional completo são aceitos; colagem completa normaliza o campo. Contas anteriores têm opção explícita de identificação legada, e lsnADMIN continua utilizando o identificador original. E-mails legados completos também preservam o identificador. Nenhuma credencial é preenchida automaticamente. A recuperação reaproveita a mesma normalização e mantém a resposta genérica e a proteção da conta original.

A política canônica permanece em shared/institutional-identity.mjs; o build gera a cópia pública sem segredos usada pelo formulário, preservando a independência do backend e o empacotamento Docker. Nenhuma mudança nos cookies, na seleção de sessões por conta ou na autorização de módulos.

Testes RED de módulo ausente e GREEN dos dois cenários novos; 315/315 testes principais. `test:access:isolated`: sete cenários aprovados no Chromium, com login por nome local, recuperação sem dados privados, dupla submissão, carregamento tardio, permissões limitadas, logout e revogação imediata. A regressão ampla de UI encontrou seletores antigos de cadastro; as fixtures foram atualizadas para perfil obrigatório e consentimento, sem relaxar proteções. Reexecução ampla permanece pendente. Este avanço não conclui primeiro acesso com MFA nem todo o ciclo de recuperação privilegiada.

## Avanço 06 — MFA TOTP e recuperação controlada

Migração aditiva 069, catálogos Node/psql e grants específicos. Reutiliza auth_requirement e session_security. Novas concessões Superadmin/Administrador ou de qualquer ação crítica exigem segundo fator, incluindo alterações de ações em perfil Analista; senha cria somente sessão restrita até confirmação. Matrícula própria por senha recente, TOTP RFC6238 com contador consumido sob lock, segredo AES-256-GCM vinculado ao usuário e chave exclusiva do HTTP. Dez backups aleatórios de uso único, verificadores HMAC sem código persistido. Cinco falhas bloqueiam a conta por quinze minutos. Adesão revoga outras sessões; recuperação de senha preserva MFA.

Inscrição e confirmação nas duas entradas existentes de conta, confirmação de guarda dos backups, recuperação móvel e cancelamento que revoga apenas a conta pendente. Segredos não vão ao storage nem ao cache de idempotência. A área de contas permite adesão e renovação de backups; Gestão de Pessoas exibe estado de MFA e reset autorizado. Reset exige escopo, senha/MFA recentes e justificativa, mantém MFA obrigatório e revoga sessões do alvo. Conta original e auto-reset protegidos. Histórico contém ações/justificativa, nunca códigos ou segredo.

Revisão independente corrigiu propagação de contexto MFA no modo legado sem habilitar módulos v2, renovação por backup que antes não substituía os verificadores e replay de reset com permissão específica. Confirmação de senha recente persistida permite reautenticação por backup depois de cinco minutos. Testes incluem transação de lsnADMIN em LEGACY_ADMIN_ONLY, rotação atômica, código antigo recusado, reset delegado sem membership.manage, idempotência, revogação e grants privados.

Evidências aprovadas: 319/319 testes principais, inclusive após a regra de ações críticas; HTTP/PostgreSQL e Chromium MFA em desktop/390, com matrícula, guarda de backups, cancelamento isolado, segunda conta, recuperação móvel e reautenticação na administração avançada depois de cinco minutos. Teste RED/GREEN específico confirmou Analista com criteria.manage bloqueado sem MFA e Analista comum disponível. Sete cenários de acesso, cadastro completo e jornada completa com reinício/persistência passaram na rodada anterior à extensão da regra crítica. Instaladores Node/psql finais aprovados em PostgreSQL 16 (2164 objetos) e 18 (2785), incluindo atualização 013→069, reaplicação, preservação de credenciais/sessões e grants privados.

Evidências MFA finais: `docs/testes-isolados/run-2026-11-26T22-37-21.776Z-eda00cd1`; instaladores finais: `run-2026-11-27T01-38-26.301Z-8ca927ac` (16) e `run-2026-11-27T01-38-12.537Z-eccae3bc` (18). Datas dos diretórios usam UTC; execução local de 26/11/2026. Revisão complementar das últimas mudanças de política e reautenticação foi feita pelo autor; a tentativa de nova revisão independente encontrou limite de uso da ferramenta.

A UI ampla passou por páginas, APIs, administração, agenda, inteligência e escopos, mas falhou no clique de Inteligência Empresarial interceptado pelo botão de recolher a barra lateral (`tests/v2-approved-ui-browser.mjs:618`). Esse defeito visual será investigado em avanço separado; a suíte integral não está aprovada. A aceitação ampliada passou os primeiros três grupos de escopos/delegação, mas parou no upload esperado com 201: scanner retornou 503 SCANNER_UNAVAILABLE (`tests/v2-pending-acceptance.mjs:513`). Essa dependência não foi contornada nem registrada como aprovada. Banco de homologação preservado na migração 065, sem aplicar este avanço ao ambiente existente.

A infraestrutura de testes passou a aguardar handlers HTTP assíncronos antes de fechar túneis de banco, e captura respostas necessárias antes da navegação. As fixtures de autorização podem injetar sessão sintética já autenticada; contratos de senha/MFA usam HTTP real no banco descartável. Nenhuma proteção de produção foi flexibilizada para testes.

`npm run mfa:key` criou apenas material local de criptografia em arquivo privado 0600 e preserva arquivos existentes. .env.local não foi alterado. Em produção, caminho/chave explícito e backup seguro são requisitos. Nenhum autenticador de pessoa real foi provisionado. A transição dos titulares privilegiados antigos permanece parcial até adesão real homologada; lsnADMIN conserva acesso original até essa adesão. Passkeys, múltiplos dispositivos e troca autônoma de autenticador permanecem pendentes; substituição atual usa reset administrativo controlado. Isso não conclui a missão integral nem certifica produção.

Consulta somente leitura ao Resend nesta continuação confirmou adtis.com.br com status not_started. Nenhum envio externo ou alteração de DNS foi realizado. Decisão: manter relatório de progresso como registro persistente da execução incremental, respeitando a branch única e a autorização de commits/pushes da missão.

## Avanço 07 — navegação sem controles sobrepostos

Causa reproduzida no Chromium em 1366×768: a lista longa da barra lateral ultrapassava sua área e ficava sob o botão fixo de recolher. Lista passa a ter rolagem própria, filhos preservam altura e espaço inferior fica reservado ao controle. O aviso informativo não intercepta cliques e sua largura móvel preserva a área de navegação. Identidade visual e conteúdo mantidos.

Arquivos: `frontend/src/shell/styles/02-sidebar-refino.css`, `tests/v2-sidebar-browser.mjs`, runner descartável e documentação; nenhuma migração. RED confirmou interceptor adtis-sidebar-toggle no link Inteligência Empresarial. GREEN validou todos os links, Contas e Sair, aberto/recolhido, em 1366×768, 1440×900, 1024×600 e 390×844, incluindo clique real abrindo o diálogo. Inspeção visual desktop/celular e detector de layout sem achados. Evidência final: `docs/testes-isolados/run-2026-11-27T01-44-39.583Z-7bf9c87a`; 319/319 testes principais após o ajuste final.

Regressão UI ampla reexecutada e interrompida antes do antigo ponto de falha: portal empresarial recebeu 429 na consulta de sessão durante fluxo longo (`tests/v2-approved-ui-browser.mjs:394`, evidência `run-2026-11-27T01-44-21.771Z-2dff3ee0`). A sessão estava autorizada e o contexto ENTERPRISE correto; captura de rede confirma o limite, sem erro JavaScript. A suíte integral continua sem aprovação. O teste focado comprovou o clique anteriormente bloqueado sem force click, ocultação de controles ou alteração de permissões.

Publicações confirmadas na branch autorizada: MFA `fa12755`; navegação `c619fa0`. Objetos remotos importados e árvores/parent comparados; atualização fast-forward com expected_sha, sem Actions/PR/merge/deploy.

## Avanço 08 — histórico durável de webhooks

Migração 070 e instaladores alinhados. Endpoint mantém assinatura dos bytes brutos e agora persiste svix-id, SHA256, UUID da mensagem, estado, horários e resultado, sem destinatário/corpo/segredos. Mesmo evento é reconhecido uma vez; ID igual e corpo diferente retorna 409. Evento anterior ao aceite retorna 200 após persistência PENDING; inserção do recibo aplica a pendência na mesma transação. Locks por mensagem antes das duas inserções impedem perda de eventos durante concorrência. Gravidade maior prevalece mesmo com timestamp anterior; estados menores ficam IGNORED sem regredir entrega/devolução/reclamação.

Tabela com RLS forçada e sem grants diretos. Auxiliares e função anterior privadas; app_api executa somente a nova entrada restrita. Monitor mantém environment.read e mostra contagens/horário, sem mensagens individuais. Heartbeat remove no máximo 200 eventos com mais de 30 dias. Eventos antigos ou fora do escopo não geram registros.

RED HTTP confirmou 503 anterior ao aceite. GREEN em `docs/testes-isolados/run-2026-11-27T01-53-02.216Z-519a9fb0`: evento antecipado, oito replays concorrentes, conflito 409, bounce/reclamação fora de ordem, assinaturas alteradas e expiradas 401, ignorados, duas ordens com transações abertas verificadas por espera real de lock, grants privados, limite de limpeza e painel Chromium desktop/390 sem overflow. Capturas desktop/celular inspecionadas. Suíte principal 319/319 e regressão anterior de recibos/cadastro por e-mail aprovadas. Paridade Node/psql PG16: 2190 objetos; PG18: 2818; atualização 013→070, reaplicação e preservação aprovadas.

Arquivos principais: nova migração, grants/catálogos Node/psql, `server/integrations/resend-webhook.mjs`, callback em app, `frontend/src/admin/integrations.js`, teste HTTP/PostgreSQL/Chromium e API/OpenAPI. Revisão de locks, snapshots, grants, retenção e entradas feita pelo autor; revisão independente final da missão ainda pendente. Não houve envio real, configuração do webhook público, alteração de DNS, edição de .env.local nem upgrade do banco de homologação. Não transforma homologação local em comprovação de entrega externa.

Pendências relevantes preservadas: nova identidade pela captação ainda usa caminho histórico de aceite que precisa integrar OTP/análise administrativa; provisionamento de caixas e envio externo dependem de infraestrutura institucional; migração de logins legados, catálogo completo de comunicações e consolidação dos quatro perfis visíveis ainda exigem implementação/verificação. A UI ampla segue em regressão com janelas de tempo separadas apenas no relógio injetado dos cenários independentes.


## Avanço 09 — identidade institucional também na captação

A entrada pública de captação reutiliza cadastro inline, validação do domínio, perfil obrigatório, OTP de oito dígitos, consentimento versionado e protocolo. Contexto de campanha passa pela página de acesso existente. Conta permanece inativa até decisão explícita na fila de revisão; participante não recebe atribuições. Tokens históricos sem OTP não criam novos principals e oferecem reinício institucional. Contas existentes preservam o caminho autorizado com senha atual; nenhuma conta legada foi renomeada ou suspensa em lote.

Migração aditiva 071, grants e catálogos Node/psql alinhados. Flag de ativação identifica somente solicitações novas/reiniciadas. Revisão independente encontrou dois problemas adicionais, reproduzidos antes de corrigir: status administrativo comum podia contornar revisão de CAPTURE; cadastro antigo de captação reiniciado pelo formulário genérico permanecia suspenso após aprovação. Wrapper de status agora recusa ativação de solicitação marcada pendente; revisão explícita conserva suas permissões próprias. Wrapper de início normaliza somente a solicitação vinculada à nova continuação, ainda sem principal, para SELF; contexto de campanha redefine CAPTURE na mesma transação. Decoys e contas vinculadas não são alterados. Auxiliares renomeadas permanecem privadas. Revisão final independente não identificou achados pendentes.

Teste final `run-2026-11-27T02-10-38.023Z-3b08188f`: SQL/HTTP e Chromium desktop/390 aprovados; token antigo, aceite anterior a OTP, ausência de consentimento, ausência de papéis, conta inativa, participante, ativação direta recusada, revisão e login, reinício legado via formulário genérico e campanha fechada. Capturas inspecionadas. Suíte principal 319/319. Paridade Node/psql PostgreSQL16 (2200 objetos, `run-2026-11-27T02-10-53.211Z-6ae1596c`) e PostgreSQL18 (2829, `run-2026-11-27T02-10-52.050Z-3c7e5bb8`) aprovou instalação, atualização, reaplicação e preservação. Regressão ampla de cadastro/UI/jornada ainda em execução; não há aprovação presumida dessas suítes.

Arquivos principais: `db/071_capture_institutional_registration.sql`, runtime-grants, catálogos, access-api/capture-api/app, página de acesso, teste dedicado e API/OpenAPI. POST captacao/register agora exige perfil completo; clientes antigos somente com slug/email recebem 422. Runner tem opção capture-identity-only. Interface completa de resposta pública a questionário não faz parte deste incremento.

Banco existente continua na migração065; nenhum DDL nele. .env.local preservado, nenhum envio real, DNS ou webhook público configurado. Continuam pendentes provisionamento administrativo de caixas, vínculo auditado de login legado, catálogo completo de comunicações, consolidação dos perfis visíveis e homologação externa. A jornada ampla já confirmou admissão e novo login com MFA após concessão crítica, mas parou depois no painel de acompanhamento do Analista; investigação separada em andamento.


## Avanço 10 — regressão de cadastro, UI e jornada

Publicação da captação confirmada no remoto: ce94191, árvore c84376958dc0930bfa4933627b0b4e2c1e1c2b89, fast-forward com expected_sha. Regressão final de cadastro passou os 13 cenários anteriores, cadastro integrado HTTP/Chromium e três grupos de segurança na migração071 (`run-2026-11-27T02-11-28.415Z-4e94c532`).

UI integral aprovada, incluindo páginas, administração, agenda, inteligência, comunicação, portal, cadastro, backup/restore de 22 tabelas e cadastro manual (`run-2026-11-27T02-10-51.075Z-6e33b120`). A correção visual da barra lateral já estava publicada. As alterações atuais são de teste: janelas independentes usam tick do relógio injetado para evitar 240 chamadas/minuto de toda a suíte pelo mesmo loopback; wizard avança pela etapa de canais de contato antes de preencher evidências; convites novos usam identidade institucional, mantendo contato comercial em outro domínio. Sem mudar limites de produção, force click ou ocultar controles.

Jornada completa aprovada na migração071 (`run-2026-11-27T02-11-06.320Z-0a68f3c4`): captação com OTP/consentimento/revisão, admissão com novo login e MFA após concessão crítica, colaboradores, documentos, metas, DISEC, isolamento, cinco papéis técnicos nos painéis, transferência de carteira, cadastro manual e persistência depois do reinício HTTP. Os perfis institucionais exibidos continuam quatro; Representante/Colaborador são vínculos técnicos empresariais, sem criação de perfil adicional neste avanço. A consolidação do catálogo inteiro continua sujeita à revisão transversal.

Um timeout do painel do Analista na rodada anterior não se reproduziu na reexecução; não é declarado como defeito corrigido. O teste agora salva captura e detalhes HTTP/painel em nova ocorrência. A jornada não recebeu relaxamento de expectativas ou permissões. Suíte ampliada de aceitação dependente de scanner continua sem aprovação, conforme registro anterior. Evidência de entrega/recebimento externo, titulares MFA reais e upgrade do banco existente continuam pendentes.


## Avanço 11 — limite de login por origem

Contador global de createApp substituído pelo limitador já usado nas outras entradas: dez tentativas/minuto por endereço do peer TCP, mapa limitado a2000 origens, saturação fecha entrada de novas origens sem apagar bloqueios. Origin continua validado antes da autenticação. Cabeçalhos X-Forwarded-For não são considerados confiáveis. Não grava IP, credencial ou outro dado novo; nenhuma migração.

RED comprovou que outra origem recebia429 sem ter tentado autenticar. GREEN HTTP verifica401 nas primeiras dez tentativas,429 depois, outra origem401, cabeçalho forjado sem contornar bloqueio e recuperação na janela seguinte. Testes focados6/6 e suíte principal319/319 após revisão. Sete cenários de acesso com PostgreSQL/Chromium aprovados em `run-2026-11-27T02-17-53.323Z-24147719`. Revisão independente sem achados importantes; melhoria de teste para detectar bloqueio antecipado aplicada e revalidada.

Limitação explícita: contagem por processo; NAT ou proxy compartilhado ainda pode agrupar vários usuários no mesmo peer. Distribuição e extração de IP por proxy autenticado exigem configuração operacional específica. Não é apresentada como solução de rate limiting distribuído ou homologação de produção. Publicação da regressão anterior confirmada em fff0cff; sem Actions/PR/merge/deploy.


## Avanço 12 — indicadores de identidade na administração

Migração072, catálogos e grants específicos. GET identity/registration-metrics aceita7/30/90 dias e exige environment.read, account.read e superadmin.manage no contexto interno, inclusive pelo SQL. Sem dados individuais nem tabela paralela. Área Integrações existente recebe seção com período, contagens de cadastro/verificação/segurança/análise/decisão, taxa de conclusão e média até aprovação. Contas globais são exibidas separadamente da coorte.

Coorte usa primeira requested_at e perfil declarado inline SELF/CAPTURE; exclui convites, decoys e cadastros anteriores sem esse perfil. Snapshot atual, não série histórica reconstruída. Prova expirada ou revogada sem conta não conta como verificada. Conclusão requer credencial e consentimento, não implica aprovação ou papel. Taxa sem denominador e média sem intervalo consistente retornam null. Média usa verified_at da conclusão→reviewed_at, apenas aprovações. Estado global segue o cálculo canônico da Gestão de Pessoas: app_user com LEFT JOIN account_state e fallback pelo active legado; não representa vigência ou concessão de permissões.

RED inicial404, RED8vs7 para exclusão de solicitação legada e RED para ausência de lsnADMIN nos totais globais. Revisão independente apontou o total legado e caminho OpenAPI com prefixo duplicado; ambos corrigidos, com expectativas independentes no teste. GREEN final `run-2026-11-27T02-29-17.387Z-8957e63c`: vazio, prova expirada/revogada, segurança/análise/aprovação/rejeição, taxa42,86%, média2h, filtro7dias com6 contra30/90 com7 solicitações, registro91dias excluído, datas invertidas sem média negativa, conta original e legado inativo, dias inválidos/repetidos, SQLNULL, escopos e grants. Chromium desktop/390 comprova valores reais, períodos, ausência de chamada com permissão parcial, respostas atrasadas descartadas, erro sem valores antigos e vazio sem taxa fabricada. Layout desktop/celular inspecionado, sem overflow; estilos existentes preservados.

319/319 testes principais após revisão; build8páginas/66scripts. Instaladores finais Node/psql PG16:2201objetos (`run-2026-11-27T02-29-19.730Z-e3b0e5f0`) e PG18:2830 (`run-2026-11-27T02-29-18.547Z-7599a81f`), incluindo atualização, reaplicação e preservação. Revisão final independente sem achados pendentes. Regressão ampla de UI também aprovada em run-2026-11-27T02-30-03.630Z-80c8da76: páginas/APIs, administração, agenda, inteligência, portal, documentos, backup/restore sintético e cadastro manual.

Arquivos principais:072_registration_metrics.sql, runtime-grants e catálogos; server/v2.mjs e authorization.mjs; frontend/src/admin/registration-metrics.js e integração no painel existente; teste dedicado, API/OpenAPI, spec/plano e matrizes. Não altera aprovação, conta, permissão ou credencial. Banco existente continua em065, sem DDL. Sem envio real ou mudanças de domínio, DNS, .env.local, Actions, PR, merge ou deploy.
