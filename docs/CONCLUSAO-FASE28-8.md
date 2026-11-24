# ADTIS 2.0 — Fase 28.8: integração operacional

**Estado: implementação incremental; homologação pendente.** A autorização excepcional de continuidade está em [CONCLUSAO-FASE28-7.md](CONCLUSAO-FASE28-7.md). A fase 28.7 não está homologada. Nenhuma autorização para produção, merge ou supressão de testes.

## Entregas e evidências

| Requisito | Implementação | Evidência | Estado |
| --- | --- | --- | --- |
| Sincronização dos painéis autenticados | `frontend/src/shell/scripts/sincronizar-paineis.js`: reconsulta API; não repassa registros demonstrativos; verifica origem de mensagens | `865e1600`, `b7852e10`; teste isolado vermelho/verde | Implementado, validação integrada pendente |
| Navegação e atualização | `frontend/src/shell/scripts/navegacao.js`: atualiza painéis ao entrar | `3e6fc880` | Implementado, validação integrada pendente |
| Contexto empresarial | `frontend/src/integrations/live.js`: resolve links somente contra a projeção autorizada atual; aceita identificadores legados CAD; rejeita links inválidos; Central de Trabalho aponta para empresa específica | `b3ebfb87`, `d3eb9932`; testes isolados de resolução e rota passaram | Implementado parcialmente; navegação real a validar |
| Acompanhamento 360 | Preserva empresa e aba selecionadas durante atualização; retorna à carteira se a empresa não estiver mais autorizada | `b3ebfb87`, `d3eb9932`; testes isolados de preservação e remoção do escopo passaram | Implementado, validação integrada pendente |
| Robustez da inicialização | `frontend/src/panels/acompanhamento-360/scripts/acompanhamento.js`: captura URIError de links malformados | `b1f230de`, `43fd5c4d`; quatro cenários isolados passaram | Implementado, validação integrada pendente |

Os testes de regressão foram registrados em `tests/adtis-live-adapter.test.mjs`. Foram exercitados trechos reais do código em ambiente JavaScript isolado, sem afirmar que a suíte Node completa ou os testes Playwright foram executados localmente.

## Pendências de escopo

- Contexto unificado além das rotas de análise e acompanhamento, incluindo navegação por registro específico.
- Integração integral da jornada, sincronização de indicadores após todas as mutações e cobertura de concorrência.
- Central de Trabalho, responsabilidades, agenda, documentos, comunicação, busca global, notificações, histórico e portal: auditoria e consolidação incremental; não afirmar que recursos existentes estão ausentes sem verificar.
- Segurança ponta a ponta, revisão de acessibilidade, screenshots nos oito viewports e testes completos.
- Homologação acumulada das fases 28.7 e 28.8.

## Limitações de verificação

O ambiente de execução não dispõe de Docker nem PostgreSQL local. Execuções recentes do GitHub Actions, incluindo [45473194906](https://github.com/LauanSilvaMr/AnaliseEmpresa/actions/runs/45473194906), retornaram seis jobs reprovados, sem etapas de falha identificáveis no retorno consultado; tentativa de obter logs de execução anterior recebeu BlobNotFound. Não é possível atribuir as falhas a código ou infraestrutura sem evidência adicional. Não considerar os testes gerais aprovados.

Nenhuma alteração de layout aprovado, migrações aplicadas, banco operacional, main ou metodologia DISEC. Nenhuma fase posterior iniciada.

## Avanço de integração operacional — 24/11/2026

| Subfase | Entrega adicional | Evidência e situação |
| --- | --- | --- |
| 28.8.1 | Auditoria das rotas de sessão, operações, jornada, portal, comunicação e contratos de acesso existentes | Auditoria parcial; não substitui revisão completa |
| 28.8.2 / 28.8.4 | Invalidação após escritas bem-sucedidas, comunicação sem registros privados, validação de origem/remetente e agrupamento de atualizações | f918b019; testes isolados em JavaScript passaram |
| 28.8.3 | Publicação DISEC usa o mesmo mecanismo de atualização das projeções, incluindo rota real de publicação | Teste isolado da rota real; não comprova a jornada PostgreSQL/browser inteira |
| 28.8.5 | Deduplicação de demandas por empresa, tipo e ID | 65b96b9b; teste isolado passou |
| 28.8.6 | Agenda agrega prazos reais de tarefas e metas; estados concluídos e cancelados não são classificados como vencidos | 65b96b9b; teste isolado passou |
| 28.8.7 | Notificações do portal vinculadas às áreas autorizadas | 65b96b9b; busca global multientidade e paginação ainda pendentes |
| 28.8.8 | Limpeza do contexto empresarial antes de nova consulta, roteamento autorizado de notificações, downloads com seletor de conta | 65b96b9b; validação integrada pendente |
| 28.8.9 | Sinais sem dados privados; reconsulta autorizada; proteção de seleção de conta em downloads | Testes isolados; auditoria transversal e testes negativos PostgreSQL pendentes |
| 28.8.10 | Regressões registradas nas suítes adtis-live-adapter e portal-ui; rastreabilidade incremental | Suites completas não executadas localmente; homologação pendente |

O HEAD inicial desta execução foi 3ba77a3c. A execução 45473389037 apresentou seis jobs com conclusão failure, steps nulos; a consulta ao log retornou BlobNotFound. A causa não está comprovada. O terminal não consegue resolver github.com, e não há Docker/PostgreSQL local. As verificações realizadas foram execuções de trechos reais em JavaScript isolado; não equivalem a aprovação de npm test, Playwright, PostgreSQL, benchmarks ou acessibilidade. Nenhuma fase declarada homologada.

Pendências: jornada integral e sincronização entre sessões independentes, busca global autorizada no servidor, notificações completas com navegação por registro, agenda e documentos integralmente integrados, responsabilidades, portal por classificação, testes de ponta a ponta e revisão visual nos oito viewports. A fase 28.7 permanece com homologação adiada; a 28.9 não foi iniciada.

## Incremento 28.8.7 — paginação de notificações

A listagem anterior encerrava no registro 100. O endpoint agora entrega `nextCursor` e paginação de 100 itens, com desempate por UUID, mantendo notificações não resolvidas primeiro. O cursor precisa pertencer à projeção RLS autorizada; o portal filtra também a empresa do contexto ativo no servidor. O sino interno e o portal oferecem navegação por páginas e preservam o status de leitura. Caso um registro seja resolvido entre páginas, a ordenação pode mudar; atualizar desde o início reconcilia a lista. Não há alteração de migrações nem novas permissões.

Regressão do handler anterior reproduzida em JavaScript isolado (100 itens sem cursor). Sete verificações direcionadas da implementação passaram com executor SQL simulado, e os cinco scripts foram analisados sintaticamente. A suíte PostgreSQL/Playwright recebeu cenário com 105 notificações, inserção concorrente, cursor de outra empresa e navegação. Esse cenário ainda não foi executado em PostgreSQL real. GitHub Actions 45474464536, tentativa 2: seis jobs terminaram sem runner/etapas; logs retornaram BlobNotFound. Homologação integral permanece pendente, sem alegar aprovação da subfase.

## Busca interna multientidade — 28.8.2, 28.8.5, 28.8.6 e 28.8.7

A busca do shell operacional passa a usar GET /api/search: oito categorias (empresa, análise vigente, solicitação documental, plano, tarefa, meta, reunião e oportunidade), filtros e páginas de 50 itens. A consulta parametrizada exige contexto interno, respeita RLS das tabelas e visibilidade da empresa ativa, não indexa textos privados nem usa fornecedores externos. Os links direcionam à análise vigente ou à área empresarial correspondente, não a todos os registros individuais. O limite de offset é 10.000; a ordenação é determinística, mas alterações concorrentes podem mudar páginas. Busca de pessoas, anexos individuais, parceiros e navegação por registro ainda pendentes. O contexto do portal externo não recebeu acesso à busca interna. Oito verificações isoladas passaram com consultas simuladas; quatro scripts foram analisados sintaticamente. Testes PostgreSQL e browser incluídos, não executados localmente. Não declarar a subfase homologada até verificação real.

## Portal empresarial — classificação publicada e encaminhamentos (28.8.3 / 28.8.8 / 28.8.9)

A visão inicial exibe a classificação oficial mais recente somente quando há autorização de resultados e uma publicação válida. O plano de desenvolvimento não substitui a classificação publicada. Os próximos passos utilizam tarefas abertas de planos ativos e solicitações documentais que exigem ação; as contagens são explicitamente limitadas aos registros recebidos. A orientação por trilha é genérica, não cria oportunidades nem formaliza decisões. Foram adicionados testes de autorização, contexto divergente, resultados inexistentes e estados provisórios. Cinco verificações isoladas passaram, quatro scripts analisados sintaticamente. O teste de busca agora usa também o analista com escopo empresarial para validar ausência de empresa alheia por ID. Não houve execução real do PostgreSQL nem auditoria visual.

## Validação das correções da homologação local

A rodada de 24/11/2026 tratou [ADTIS-001, ADTIS-002 e ADTIS-003](CONCLUSAO-FASE28-7.md#correções-da-homologação-local-de-acesso-e-sessões--24112026). A autenticação resolve o cookie da aba na API. O PostgreSQL determina o contexto e as permissões efetivas. O frontend aguarda a montagem do shell, aplica as permissões à navegação e recarrega o documento quando a autorização da conta muda. A reprodução registrou a página de login ativa com sessão HTTP 401 e Gestão de Pessoas em erro com sessão HTTP 200 no contexto empresarial.

### Busca descoberta na reexecução de interface

Depois do redirecionamento ao portal e dos testes de comunicação, a busca global devolveu HTTP 403 para uma conta interna autorizada. A consulta incluía acesso direto a `workflow.company_opportunity` em um ramo do `UNION ALL`, o que fez falhar inclusive a categoria de empresas. A migração 058 fornece uma projeção de pesquisa com apenas ID, empresa e título, condicionada à sessão interna e às permissões `startup.read` e `workflow.read` para a empresa. A tabela mantém suas políticas e a API usa somente a função de leitura. A regressão consulta títulos iguais de duas empresas, valida o resultado limitado ao escopo do analista e verifica a ausência de descrições privadas e de acesso direto à tabela.

### Ambiente e reprodução

A rodada usou Node.js 22.23.4, Docker 29.9.2, PostgreSQL 18.7 (`postgres:18-bookworm`) e Playwright 1.64.1. O CDN do navegador respondeu HTTP 403 neste ambiente. O Playwright executou com o Chromium 155.0.8059.79 do sistema. Cada suíte isolada criou um contêiner sem rede, volumes persistentes ou portas publicadas. O artefato `EXECUCAO.json` registra a remoção do contêiner ao final.

No ambiente local, com Docker disponível e a branch indicada em checkout:

```bash
npm ci
docker pull postgres:18-bookworm
npx playwright install chromium
npm test
npm run build
npm run test:registration:isolated
npm run test:access:isolated
npm run test:ui:isolated
npm run test:journey:isolated
npm run test:email:isolated
node scripts/test-v2-disposable.mjs --company-only
```

O caminho impresso em `EVIDENCE_DIRECTORY` contém o relatório de execução. As suítes de navegador registram a rota final, o estado autorizado, métodos e status HTTP, erros JavaScript, contagem de eventos do console e capturas de tela. O relatório omite cookies, corpos de requisições e parâmetros de URL. As capturas de diagnóstico mascaram campos de senha e de código de acesso.

Capturas da rodada

- [Formulário sem sessão](evidencias-homologacao-adtis/login-sem-sessao.png)
- [Gestão de Pessoas após a redução de autoridade](evidencias-homologacao-adtis/gestao-apos-revogacao.png)
- [Portal empresarial após acesso direto a Gestão de Pessoas](evidencias-homologacao-adtis/portal-apos-rota-administrativa.png)

### Resultados das verificações

| Comando | Resultado no ambiente Codex |
| --- | --- |
| `npm test` | 176 aprovados e zero falhas |
| `npm run build` | 8 páginas, 49 scripts e referências verificadas |
| `npm run test:registration:isolated` | 13 verificações, incluindo isolamento entre abas, redução de autoridade, cadastro por e-mail, aprovação e recusa |
| `npm run test:access:isolated` | 7 cenários, incluindo recuperação, erro de login, montagem tardia, logout e revogação |
| `npm run test:ui:isolated` | 46 registros de aprovação, incluindo perfil, comunicação, persistência, documentos em oito resoluções e restauração de 14 tabelas com metadados de segurança |
| `npm run test:journey:isolated` | 15 cenários aprovados |
| `npm run test:email:isolated` | Confirmação de e-mail HTTP e SQL aprovada |
| `node scripts/test-v2-disposable.mjs --company-only` | 8 cenários aprovados |

As suítes descartáveis aplicaram as migrações 001–058. A [evidência sanitizada](evidencias-homologacao-adtis/execucao-sanitizada.json) registra os estados do navegador antes e depois, os resultados e a remoção dos contêineres.

**Homologação definitiva pendente da validação local pelo responsável.**
