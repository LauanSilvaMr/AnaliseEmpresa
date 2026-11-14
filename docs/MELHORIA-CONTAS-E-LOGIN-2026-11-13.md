# ADTIS 2.0 — melhoria de contas, login e funções por cargo

Data local: 13/11/2026, America/Fortaleza. Diretório exclusivo `/home/lsnredhat/Documentos/AnaliseEmpresa-ADTIS-v2`, branch `feat/adtis-v2`, HEAD preservado `a5c207408f81b458c50fe3e4c41fb83fd162c06c`.

**Melhorias implementadas e verificadas: 71 unitários, cinco testes de autenticação/hospedagem, sete cenários de contas e a suíte integral de onze grupos aprovados. Não se promete ausência de falhas nem se declara encerrado o gate integral F06.**

## Fluxo de contas e login

- Entrada sem usuário protegido preenchido por padrão; ativação e recuperação encaminham o e-mail confirmado à tela de login.
- Orientações distinguem e-mail, senha própria, código de verificação e frase temporária. Erros de credencial permanecem genéricos para não revelar se a conta existe ou sua situação privada.
- Login, ativação, verificação e recuperação usam guarda síncrona contra cliques repetidos e estado de processamento. Senha digitada é limpa após falha de login.
- Convite inválido, expirado ou consumido oferece uma saída explícita para entrar, em vez de manter uma tela de validação sem saída.
- Recuperação exige definir e confirmar uma nova senha. Foi corrigido um defeito real: o frontend interpretava uma recuperação como convite para conta existente e ocultava a confirmação. O backend agora informa a finalidade autorizada do token para distinguir os fluxos.
- Ao sair, dados e formulários privados são limpos. Respostas de identidade atrasadas não restauram a sessão anterior; o cliente descarta respostas da geração anterior e não repete mutações antigas sob outra conta.
- A gestão de contas interrompe atualizações quando sua tela é fechada, evitando pedidos posteriores ao logout que abriam indevidamente Entre novamente. Essa corrida foi reproduzida e recebeu teste explícito.

## Gestão de Pessoas

As consultas iniciais seguem as permissões de cada operador. Um administrador com `invitation.create` e sem `account.read` pode abrir o módulo de convites sem tentar ler contas, grupos privados ou equipes não concedidas.

Os controles sem permissão não são oferecidos como ações disponíveis. O formulário valida autoridade, seleção de permissões, início/vencimento e validade da frase antes do envio. A autorização efetiva continua no backend e no banco.

Convites pendentes são atualizados a cada dez segundos enquanto válidos, inclusive após a entrega, para acompanhar a ativação. O carregamento da lista falhar após uma ação bem-sucedida não é mais apresentado como se a ação tivesse falhado: a confirmação da operação é preservada e a falha da atualização é informada separadamente.

Não foram habilitados cadastro público irrestrito, senha definida pelo administrador ou concessão automática além da autoridade existente. A conta protegida real não foi acessada ou alterada.

## Funções e layout conforme o cargo

O CSS, a identidade visual e a navegação existente foram preservados. As alterações são de seleção de funções, rótulos, campos e orientação dentro das telas atuais.

| Perfil | Comportamento |
| --- | --- |
| Superadmin | Identificação correta e ferramentas concedidas; conta protegida continua sem controles de alteração indevidos. |
| Administrador | Gestão de acessos e operações somente quando concedidas, sem receber o rótulo Super Admin apenas por administrar convites. |
| Analista | Página inicial disponível conforme suas capacidades; avaliações, documentos, relatórios e administração são separados por permissão. |
| Gestor empresarial | Portal e ações no escopo da empresa, com identificação de gestor. |
| Colaborador | Identificação de colaborador e controles empresariais/delegações já limitados ao acesso concedido. |

Após entrar, a área de trabalho é selecionada explicitamente entre os contextos autorizados. Enquanto nenhuma área está selecionada, não são montados painéis privados sem permissão. Para contas com várias áreas, a navegação interna permite trocar o contexto de forma explícita. A revogação remove a tela de administração aberta quando a capacidade deixa de existir.

Auditoria e retenção usam a permissão concedida em vez de depender apenas do rótulo legado ADMIN. A navegação verifica as mesmas capacidades de apresentação tanto ao exibir o menu quanto ao abrir a função; isso complementa, sem substituir, a autorização da API e a RLS.

## Espaços para as duas APIs futuras

[server/integrations/future-apis.mjs](../server/integrations/future-apis.mjs) contém dois espaços deliberadamente desativados:

```js
export const futureEmailApiTransport = null;
export const futureAuthenticationApi = null;
```

O primeiro permite implementar posteriormente um transporte de e-mail mantendo fila, lease e retry. Enquanto for null, o worker configurado continua usando SMTP e o ambiente sintético continua com sua caixa local.

O segundo reserva a integração de autenticação externa. Não é executado pelo login atual, não envia credenciais e não concede perfis. A implementação futura deverá vincular uma identidade verificada ao principal existente e preservar aprovação, vigência, contexto e permissões locais. [Contrato e orientações](../server/integrations/README.md).

Não foi escolhido provedor, URL ou credencial externa e nenhuma API real foi chamada.

## Validação

- `rtk npm test`: 71 testes PASS, zero falhas, incluindo navegação por capacidades, rótulos de cinco perfis, contratos desativados das APIs, resposta tardia e replay após troca de conta.
- `rtk npm run test:auth`: quatro testes PASS; `rtk npm run test:hosting`: um PASS.
- `rtk npm run test:access:isolated`: seis cenários de navegador PASS — login/recuperação sem usuário protegido, clique repetido, administrador somente de convites, logout com resposta tardia, revogação ao vivo e Analista com acesso somente a empresas.
- `rtk node tests/v2-account-activation-browser.mjs` após build: sete cenários PASS — convite inválido, Analista sem frase, com frase, frase com aprovação administrativa, reenvio/substituição/revogação/cancelamento, ativação no mesmo navegador e recuperação completa com senha antiga negada.
- `rtk npm run test:isolated`: onze grupos PASS, incluindo integração 17, HTTP/navegador 10, segurança 8, jornadas 4, jornada completa 13 com cinco perfis, auditoria funcional 4, experiência de acesso 6, aceites complementares 26 e paridade de instaladores 1.932. Os testes v2 de domínio já estão incluídos nos 71 unitários; não somá-los novamente.

Uma rodada registrou uma mensagem isolada de erro no encerramento do teste novo. A verificação foi endurecida para aguardar as consultas antes de fechar o navegador e exigir zero erros inesperados do servidor. A rodada específica final passou com seis cenários e `unexpectedServerErrors: []`; essa evidência é separada do manifesto integral.

As primeiras execuções encontraram falhas e foram preservadas. Elas não são tratadas como aprovação; os resultados finais estão no [resumo estruturado](melhoria-acesso-2026-11-13/RESULTADOS.json). Logs de caixa, códigos, tokens, senhas e mensagens não são incluídos no relatório.

Evidências finais:

- [Suíte integral](testes-isolados/run-2026-11-14T02-57-11.575Z-09d9708c/EXECUCAO.json).
- [Acesso e encerramento final](testes-isolados/run-2026-11-14T03-03-39.178Z-e9586b41/EXECUCAO.json), [seis cenários sem erros inesperados](testes-isolados/run-2026-11-14T03-03-39.178Z-e9586b41/acesso-experiencia.json).
- [Sete cenários de contas](auditoria-contas-2026-11-14T02-52-16.638Z-6df6106e/contas-ativacao-browser.json).
- Logs: [unitários](melhoria-acesso-2026-11-13/unitarios-final.log), [autenticação](melhoria-acesso-2026-11-13/autenticacao-final.log), [hospedagem](melhoria-acesso-2026-11-13/hospedagem-final.log), [contas](melhoria-acesso-2026-11-13/contas-final.log), [integral](melhoria-acesso-2026-11-13/integral-final.log), [acesso final](melhoria-acesso-2026-11-13/acesso-final.log).
- [Preservação do original, CSS e migrações](melhoria-acesso-2026-11-13/preservacao.json).

## Arquivos, migrações e preservação

O [inventário desta rodada](melhoria-acesso-2026-11-13/arquivos-modificados.json) relaciona os arquivos alterados e novos com hashes. O [baseline](melhoria-acesso-2026-11-13/baseline.json) registra os arquivos capturados antes das mudanças. Não há nova migração: o catálogo continua 001–038.

Somente instâncias PostgreSQL novas e descartáveis, com rede none, sem portas publicadas ou mounts e armazenamento tmpfs. Aplicação e serviços sintéticos somente em loopback. Sem commit, push, deploy, Railway ou alteração do projeto original, contas, credenciais e bancos reais.

## Limites ainda abertos

- O caso particular do usuário em outra instância não pôde ser inspecionado porque o endereço/ambiente não foi informado. As correções aqui são demonstradas no worktree e no ambiente sintético; não foram publicadas.
- O [gate F06 integral](continuacao-2026-11-13/F06-RASTREABILIDADE.md) ainda depende da cobertura exaustiva de rotas, estados, mutações legadas e paginação indicada na rastreabilidade anterior.
- As duas APIs futuras permanecem vazias/desativadas. SMTP externo, autenticação externa, enrollment MFA e atualização oficial das assinaturas ClamAV não foram homologados. A regressão utiliza serviços locais controlados.
- Build aprovado com aviso de tamanho do chunk principal; não houve alteração visual geral nem otimização global de bundle nesta rodada.

Reprodução local: `rtk npm run local:isolated`. O link da caixa de teste aparece em Gestão de Pessoas para o Superadmin sintético e no terminal da sessão. A caixa e seus dados só existem enquanto essa instância descartável estiver aberta.
