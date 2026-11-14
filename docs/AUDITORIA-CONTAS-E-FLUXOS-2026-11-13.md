# ADTIS 2.0 — auditoria de contas e fluxos de 13/11/2026

Worktree exclusivo: `/home/lsnredhat/Documentos/AnaliseEmpresa-ADTIS-v2`; branch `feat/adtis-v2`; HEAD preservado `a5c207408f81b458c50fe3e4c41fb83fd162c06c`.

**Resultado: correções funcionais implementadas e verificadas, incluindo os cinco cenários finais de contas no navegador. A reconstrução integral e o gate F06 não estão declarados concluídos, pelas lacunas de homologação descritas abaixo.**

## Diagnóstico da caixa sintética

A reprodução não confirmou falha de binding ou encerramento prematuro: o endereço completo da sessão anterior respondeu HTTP 200 e abriu no navegador. A raiz da mesma porta respondeu 404, pois o caminho aleatório fazia parte obrigatória do endereço. A interface não apresentava esse link, e um endereço incompleto ou de uma sessão encerrada não abria a caixa.

Foi confirmado um defeito que impedia concluir a ativação: o worker entregava o código de verificação, mas o HTML da caixa não o exibia. A caixa agora apresenta o código e o link de ativação, mantendo os dados apenas em memória. Gestão de Pessoas oferece ao Superadmin sintético o endereço completo da sessão atual e explica sua duração. O endereço mostrado é o mesmo emitido pelo inicializador.

O servidor continua em `127.0.0.1`, porta dinâmica e caminho aleatório. Valida Host, método e origem do link; retorna 404 para raiz e Host indevido; inclui no-store, no-referrer, CSP e bloqueio de frames. Não foi aberto para rede externa. Códigos, tokens, senhas, conteúdo de mensagens e endereço privado da caixa não foram copiados para os relatórios ou logs de homologação. O endereço continua disponível no terminal interativo conforme solicitado.

## Contas e permissões

- Mantidos formulário, APIs e controles existentes. Etapas, campos obrigatórios, validade, permissões e reautenticação foram esclarecidos no mesmo formulário.
- Mensagens específicas distinguem convite criado/e-mail na fila, entrega, ativação concluída, aprovação administrativa pendente, acesso futuro, suspensão, reativação, reenvio, cancelamento e substituição/revogação da frase.
- A listagem acompanha a entrega enquanto estiver em fila e apresenta o estado real da ativação. Convite consumido não equivale automaticamente a conta ativa.
- A migração 036 acrescenta metadados aos leitores autorizados, preservando os gates e mantendo os leitores intermediários sem EXECUTE para os papéis técnicos.
- Corrigido carregamento do workspace após a primeira escolha de contexto. O perfil exibido corresponde à identidade real, inclusive Analista.
- Corrigido reconhecimento de convite aberto por mudança de hash no navegador já autenticado. Ao concluir e escolher Entrar, a sessão aberta é encerrada explicitamente antes do login da conta ativada; nenhuma credencial existente é substituída.

A jornada automatizada usa a interface real, o inicializador local real, o worker de entrega e PostgreSQL descartável. Verifica criação sem principal prematuro, entrega e código, frase quando configurada, senha própria/confirmada, aprovação adicional, login e escolha de contexto. Verifica também reenvio com invalidação do token antigo, revogação/substituição de frase e cancelamento sem criar conta.

Os testes negativos verificam três capacidades exatas, ausência dos módulos não concedidos, HTTP 403 em contas/auditoria, SQL/RLS em empresa própria e alheia, revogação de relatórios com 403 e manutenção da leitura concedida com 200. O Analista não recebe o endereço da caixa de testes. O teste no mesmo navegador compara o hash da credencial protegida sintética antes/depois, sem expô-lo.

## DISEC, ranking, cadastro e relatórios

| Área | Correção |
| --- | --- |
| DISEC atual e histórico | A avaliação atual pertence à análise atual; a referência aprovada anterior é identificada como anterior, com método. Revisão independente, conclusão, aprovação e publicação continuam etapas distintas. |
| Pendência artificial | DISEC concluído não continua pedindo completar notas/evidências apenas porque o estado legado da análise ainda é EM_AUDITORIA. A publicação permanece pendente quando não ocorreu. |
| Referência publicada | A última avaliação publicada é consultada separadamente da última aprovada; aprovar uma nova versão sem publicá-la não oculta a referência pública anterior. |
| Ranking administrativo | Mostra todas as empresas autorizadas, inclusive sem avaliação/posição. O SQL continua filtrando por autorização da empresa. A classificação pública exige resultado completo, elegível e publicado. |
| Cadastro | Terceiro Setor e categorias relacionadas; descrição opcional somente por escolha explícita. Ausência implícita continua inválida. Documentos legais exigidos continuam distintos de anexos opcionais. |
| Edição empresarial | Modo de descrição validado em API e SQL, inclusive edição parcial. Atualização autorizada sincroniza o perfil usado pela triagem e preserva identidade legal. |
| Relatórios | Datas válidas/ausentes sem Invalid Date; data de publicação real, indicadores de aprovado/publicado separados e pendências relativas à avaliação atual. |
| Interface | Componentes, CSS e navegação única existentes preservados. Não foram criadas telas paralelas ou outra navegação. |

## Migrações e arquivos

As migrações 001–035 já estavam presentes no início desta rodada e foram preservadas byte a byte. Foram acrescentadas:

1. `036_activation_status_metadata.sql`: metadados autorizados de ativação e aprovação.
2. `037_optional_company_description.sql`: escolha explícita de omissão, validação e sincronização do perfil autorizado.
3. `038_administrative_ranking_source.sql`: empresas autorizadas sem avaliação na fonte administrativa.

Catálogo e entradas Node/psql/self-hosted foram atualizados para 001–038, sem execução em banco existente. O [inventário com hashes](auditoria-contas-2026-11-13/arquivos-modificados.json) relaciona os arquivos de código/configuração alterados ou novos nesta rodada, por comparação ao [baseline](auditoria-contas-2026-11-13/baseline.json). Não atribui a esta rodada as alterações anteriores.

Principais grupos: `scripts/local-isolated.mjs`, novo `server/synthetic-mailbox.mjs`, `server/access-api.mjs`, `server/v2.mjs`, `src/AccessManager.jsx`, `src/V2Workspace.jsx`, `src/main.jsx`; fontes de cadastro, triagem, ranking e relatório em `server/`, `shared/`, `src/`; catálogo/instaladores e testes novos de ativação e auditoria funcional. Nenhuma dependência nova.

## Testes e evidências

| Verificação | Resultado comprovado |
| --- | --- |
| Unitários | 63 PASS, zero falhas; testes v2 estão incluídos nessa contagem. |
| Autenticação e hospedagem | 4 + 1 PASS. |
| Suíte integral descartável | Dez grupos PASS: build, domínio v2, integração 17, HTTP/navegador 10, segurança 8, jornadas 4, jornada completa 13, auditoria funcional 3, aceites 26, instaladores. |
| Rodada final de DISEC | Seis grupos PASS após corrigir a pendência de notas: build/bootstrap, jornada completa, auditoria funcional, aceites e instaladores. |
| Jornada completa | 13 cenários, 198 requisições HTTP verificadas; cinco perfis e evidência de navegador desktop/mobile. |
| Auditoria funcional nova | Três cenários, dez requisições HTTP; cadastro pela interface, PostgreSQL, validações negativas API/SQL, ranking administrativo e datas. |
| Aceites complementares | 26 grupos, 211 requisições HTTP; delegação, worker independente, revogação, concorrência, ClamAV e SMTP locais. |
| Autorizações | 730 células SQL de capacidades; 70 células concretas HTTP em sete GETs e dez SELECTs adicionais. Não equivale a todas as rotas/estados do F06. |
| Migrações/instaladores | Paridade de 1.932 objetos/verificações; instalação, atualização, reaplicação e entradas diretas; auth com sete funções e worker com três, sem EXECUTE PUBLIC indevido. |
| Compatibilidade com original | Binário anterior preservado, 11 leituras e 12 operações de escrita/retenção por rodada, sessões antigas, reinício, gate e rollback PASS em banco sintético. |
| Caixa e ativação manual automatizada | Cinco grupos PASS: sem frase; com frase; frase + aprovação administrativa; reenvio/substituição/revogação/cancelamento; ativação no navegador do Superadmin seguida de logout e login do novo Analista. Inicializador terminou com código 0 e container removido. |

Manifestos e resultados:

- [Suíte integral](testes-isolados/run-2026-11-13T23-42-34.074Z-24499580/EXECUCAO.json).
- [Rodada final DISEC](testes-isolados/run-2026-11-13T23-55-23.250Z-b8462221/EXECUCAO.json), [jornada](testes-isolados/run-2026-11-13T23-55-23.250Z-b8462221/jornada-completa.json), [auditoria funcional](testes-isolados/run-2026-11-13T23-55-23.250Z-b8462221/auditoria-funcional.json), [aceites](testes-isolados/run-2026-11-13T23-55-23.250Z-b8462221/pendencias-aceite.json), [instaladores](testes-isolados/run-2026-11-13T23-55-23.250Z-b8462221/instaladores-paridade.json).
- [Compatibilidade](testes-isolados/run-2026-11-13T23-35-44.915Z-875d0581/EXECUCAO.json).
- [Contas: cinco grupos finais](auditoria-contas-2026-11-13/browser-mesma-sessao/contas-ativacao-browser.json), [log sem segredos](auditoria-contas-2026-11-13/contas-ativacao-final.log).
- [Resumo estruturado](auditoria-contas-2026-11-13/RESULTADOS.json) e [preservação](auditoria-contas-2026-11-13/preservacao.json).
- Logs: [integral](auditoria-contas-2026-11-13/suite-integral.log), [DISEC final](auditoria-contas-2026-11-13/validacao-disec-final.log), [compatibilidade](auditoria-contas-2026-11-13/compatibilidade.log), [unitários](auditoria-contas-2026-11-13/unitarios.log), [autenticação](auditoria-contas-2026-11-13/autenticacao.log), [hospedagem](auditoria-contas-2026-11-13/hospedagem.log).

Os manifestos comprovam PostgreSQL com rede none, sem portas publicadas ou mounts, armazenamento tmpfs e descarte ao final. A aplicação, caixa e serviços sintéticos usam loopback. Tentativas anteriores com falhas permanecem registradas; não são apresentadas como aprovação. O teste de contas respeita o bloqueio real entre janelas de requisições, sem desativar rate limit.

## Reprodução

Executar somente no worktree autorizado, com imagem PostgreSQL e ClamAV de teste já preparados:

```sh
rtk npm test
rtk npm run test:auth
rtk npm run test:hosting
rtk npm run test:isolated
rtk node scripts/test-v2-disposable.mjs --focused
rtk npm run test:compatibility:isolated
rtk npm run test:accounts:isolated
```

O novo comando de contas executa build e inicia/encerra seu próprio ambiente descartável. Para uso interativo: `rtk npm run local:isolated`; abrir o link Caixa de e-mail de testes em Gestão de Pessoas como Superadmin sintético. O link só vale enquanto essa sessão estiver ativa. Não reutilizar endereços de sessões encerradas nem trocar o transporte de teste por URL de banco real.

## Pendências, segurança e limites

- A [rastreabilidade F06-01–25](continuacao-2026-11-13/F06-RASTREABILIDADE.md) continua aberta para a matriz exaustiva de mutações/perfis/contextos/estados, variantes normativas, inventário completo de mutações legadas e paginação de todas as listagens. Os cenários aprovados desta rodada não encerram esse gate nem a reconstrução integral.
- SMTP externo não foi usado. O teste usa TLS, CA, autenticação e destinatários sintéticos locais. Queda depois do aceite SMTP e antes do ACK no banco ainda pode provocar reentrega com o mesmo Message-ID.
- ClamAV real foi exercitado com assinatura sintética controlada; atualização oficial de assinaturas/freshclam e eficácia da base operacional não foram homologadas.
- Integração MFA externa/enrollment, imagem e deploy de produção, firewall/TLS externo, backup/restauração e carga prolongada não foram executados.
- Não foi homologada a sincronização inversa de toda mutação legada de perfil após edição granular; esta rodada comprova criação, edição granular autorizada e leitura/retriagem do perfil atualizado.
- Build aprovado com aviso do chunk principal acima de 500 kB, sem falha funcional.
- A caixa contém segredos de teste durante a sessão. Mantê-la no loopback e no modo sintético; não publicar seu link nem registrar seu conteúdo. Não há caixa sintética habilitada para sessões normais.

Projeto original e estilos preservados conforme hashes; nenhuma conta, credencial ou base real foi alterada. Sem commit, push, deploy ou alteração Railway. Não foi emitida autorização para ativar um ambiente existente.
