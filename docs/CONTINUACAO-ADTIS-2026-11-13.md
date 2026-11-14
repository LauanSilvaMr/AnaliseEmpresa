# ADTIS 2.0 — continuidade e homologação de 13/11/2026

Worktree: `/home/lsnredhat/Documentos/AnaliseEmpresa-ADTIS-v2`  
Branch: `feat/adtis-v2`  
HEAD preservado: `a5c207408f81b458c50fe3e4c41fb83fd162c06c`

**Resultado: funcionalidades complementares implementadas e suíte local aprovada. A reconstrução integral NÃO está declarada concluída: o gate normativo F06 ainda tem lacunas essenciais de cobertura.** Aprovação funcional dos relatórios anteriores não substitui a matriz integral F06-01–25.

## Problemas resolvidos e funcionalidades

| Área | Entrega e verificação |
| --- | --- |
| Cadastro empresarial | Catálogo de 32 campos; consulta, edição parcial, validação, revisão otimista, histórico e evento ao analista. Dados de responsável, contato, endereço, tecnologia, negócio e mercado. Identidade legal/consulta cadastral anterior preservada; documentos continuam no armazenamento privado autorizado. |
| Permissões granulares | Delegação por empresa, recurso, campo e leitura/escrita; vigência e ancestral efetivos; DTO somente com campos autorizados; colaborador sem acesso amplo implícito. Revogação revalidada também no replay e nos arquivos privados. |
| Prazos | Processo independente `worker:deadlines`, identidade técnica limitada, trava e chave única por alvo/prazo/fase; gera eventos e notificações sem consulta de usuário e sem duplicar alertas concorrentes. |
| Desenvolvimento | Planos não podem concluir com tarefas aguardando evidência ou revisão. Janelas semanais de mentoria com fuso e conflito. Transferência de rascunho DISEC mantém autor, conteúdo e linha original imutáveis. |
| Segurança | Reautenticação 299/301s, bloqueio concorrente por alias, contexto/estado canônico, RLS de contas, limite de profundidade, campos privados e cache reautorizado. MFA exigido sem suporte continua falhando de forma fechada. |
| Antivírus | Motor ClamAV real 1.4.3 em diretório local, assinatura sintética controlada, arquivo limpo/infectado, MIME inválido e scanner indisponível. Rejeição remove bytes e não registra arquivo limpo. |
| E-mail | SMTP sintético local com TLS e autenticação, CA controlada, certificado inválido negado, falha temporária/retry, lease e deduplicação. Nenhuma mensagem externa real. |
| Instalação | Catálogo único 001–035; aplicação/reaplicação Node e psql, inicializadores self-hosted diretos, sete funções para auth e três para worker. Nenhuma senha técnica existente é rotacionada. |

As migrações 029–033 e mudanças de interface já estavam presentes quando esta retomada começou. Foram preservadas e incluídas na regressão, sem reimplementá-las.

Nesta retomada foram descobertos e corrigidos dois problemas adicionais por testes reais:

1. **Bloqueio de análise arquivada pelo código original:** o `SELECT FOR UPDATE` era filtrado pela política de escrita, trocando a resposta 409 por 404. A migração 034 permite o bloqueio de leitura apenas no gate legado protegido e continua negando UPDATE em análise arquivada. O teste SQL comprova a linha intacta.
2. **Erro 500 de administrador com leitura de avaliação:** a consulta dependia de uma versão de critérios ocultada sem `criteria.read` global. A migração 035 permite somente versões vinculadas a análises efetivamente autorizadas. O teste comprova que catálogo geral e versão alheia permanecem inacessíveis.

Foi corrigido também o padrão 028 do inicializador self-hosted direto. O diagnóstico agora usa o catálogo completo em vez de uma segunda lista desatualizada.

## Migrações

| Migração | Finalidade / origem |
| --- | --- |
| 025 | Cadastro empresarial e delegação por campo — continuidade anterior |
| 026 | Automação independente e idempotente de prazos — continuidade anterior |
| 027 | Transferência de rascunho, mentoria e fechamento de planos — continuidade anterior |
| 028 | Endurecimento de identidade, hierarquia, autenticação e RLS — continuidade anterior |
| 029–033 | Ciclo de contas, verificação de e-mail, frase/gestão de convite e auditoria — já presentes na retomada |
| **034_legacy_analysis_lock** | Nova nesta retomada: compatibilidade de leitura bloqueada e proibição de edição arquivada |
| **035_evaluation_catalog_read** | Nova nesta retomada: critérios limitados à avaliação autorizada |

001–024 foram preservadas. Migrações executadas somente em novos clusters sintéticos descartáveis.

## Arquivos modificados

O [inventário acumulado](continuacao-2026-11-13/arquivos-modificados.json) registra 76 arquivos de código/configuração/guias diferentes do baseline de 12/11, com hashes. Inclui alterações preexistentes; não atribui todas a esta retomada. Logs, relatórios e capturas têm seus próprios diretórios de evidência.

Arquivos alterados especificamente nesta retomada:

- `db/034_legacy_analysis_lock.sql`, `db/035_evaluation_catalog_read.sql`;
- `db/instalar-postgres.sql`, `db/self-hosted/10-aplicar-schema.sql`, `20-verificar.sql`, `README.md`;
- `scripts/migration-catalog.mjs`, `scripts/test-v2-disposable.mjs`;
- `server/database-status.mjs`;
- `tests/v2-legacy-compatibility.mjs`, `v2-pending-acceptance.mjs`, `v2-installer-parity.mjs`;
- este relatório e `docs/continuacao-2026-11-13/`.

O runner agora registra também o comando que falhou no manifesto, mantendo o descarte no `finally`. Tentativas anteriores que encontraram falhas não foram apresentadas como aprovação.

## Testes e resultados

| Verificação | Resultado |
| --- | --- |
| `npm test` | 59 testes, zero falhas |
| `npm run test:auth` | 4 testes, zero falhas |
| `npm run test:hosting` | 1 teste, zero falhas |
| Build | PASS; aviso de chunk principal acima de 500 kB |
| Integração de banco/identidade | 17 cenários PASS |
| HTTP e navegador do construtor | 10 cenários PASS |
| Regressões de segurança | 8 cenários PASS |
| Jornadas funcionais | 4 grupos PASS |
| Jornada completa | 13 cenários e 197 requisições HTTP verificadas; cinco perfis em desktop/mobile |
| Aceites complementares | 26 cenários e 211 requisições HTTP verificadas |
| Matriz de capacidades | 730 células SQL esperado/obtido |
| Matriz concreta adicional | 70 células HTTP em sete GETs e dez SELECTs SQL; cinco perfis e duas empresas |
| Instaladores | 1.929 objetos/verificações comparados; Node/psql, instalação até 013, atualização a 035, reaplicação e entradas diretas PASS |
| Código original | 11 rotas de leitura comparadas; 12 operações de escrita/retenção por rodada antes/depois, reinício, duas sessões antigas, gate e rollback PASS |
| Preservação | 159 arquivos comparados do projeto original intactos; migrações anteriores intactas; mesmo HEAD |

Os 11 testes v2 de domínio fazem parte dos 59 unitários e também da suíte descartável; não devem ser somados novamente como testes distintos. As contagens HTTP acima são de duas jornadas específicas, não uma alegação de cobertura de todas as rotas.

Suíte integral final: [manifesto](testes-isolados/run-2026-11-13T22-10-58.668Z-1e21a573/EXECUCAO.json), [jornada completa](testes-isolados/run-2026-11-13T22-10-58.668Z-1e21a573/jornada-completa.json), [aceites complementares](testes-isolados/run-2026-11-13T22-10-58.668Z-1e21a573/pendencias-aceite.json), [instaladores](testes-isolados/run-2026-11-13T22-10-58.668Z-1e21a573/instaladores-paridade.json).

Compatibilidade final: [manifesto](testes-isolados/run-2026-11-13T22-10-44.227Z-c1c6a9b5/EXECUCAO.json), [comparação do binário original](testes-isolados/run-2026-11-13T22-10-44.227Z-c1c6a9b5/compatibilidade-binario-original.json).

[Resumo estruturado](continuacao-2026-11-13/RESULTADOS.json) · [log integral](continuacao-2026-11-13/homologacao-final.log) · [preservação](continuacao-2026-11-13/preservacao.json).

Todos os manifestos finais registram `network=none`, `mounts=[]`, `ports={}`, `tmpfs=true` e `disposed=true`. Não houve acesso a banco compartilhado/real, credenciais reais, conta real `lsnADMIN`, Railway, commit, push ou deploy.

## F06: definição e pendências essenciais

A definição exata de segurança está na tabela **F06-01–25 de `ADTIS-2.0-REGRESSAO.md`**, vinculada a D01–D09 de `FASE-1-IDENTIDADE-PERMISSOES.md`. O ciclo funcional A06/A08 também chamado F06 tem suas jornadas aprovadas, mas é um recorte menor.

A [rastreabilidade dos 25 contratos](continuacao-2026-11-13/F06-RASTREABILIDADE.md) registra evidência e limite de cada caso. Permanecem obrigatórios para declarar o gate integral:

- completar a matriz de **todas** as rotas de escrita, perfis, contextos, empresas e estados, com esperado/obtido por célula e assertivas SQL; `identity.can` e os sete GETs não substituem isso;
- concluir o inventário e a comparação de todas as mutações do binário legado, incluindo triagem, critérios e metodologia;
- materializar as variantes normativas ainda não individualizadas, especialmente contas existentes/históricas e consumo de convites, memberships, concorrência e navegação de cada módulo;
- verificar paginação/cursor em todas as listagens exigidas: a paginação de contas em 100 foi aprovada, mas não prova as demais.

Essas são lacunas de homologação e rastreabilidade que podem revelar novos defeitos. A suíte atual aprovada não é evidência suficiente para removê-las. Não foi emitida autorização de ativação de um ambiente existente.

## Limitações externas e riscos residuais

- **SMTP externo:** não executado por restrição de ambiente. Validação feita somente contra servidor local com endereço, senha e certificado sintéticos. Queda após aceite SMTP e antes do ACK no banco pode causar reentrega com o mesmo Message-ID; não há garantia de entrega exatamente uma vez.
- **ClamAV:** motor real validado, mas atualização oficial de assinaturas/freshclam e eficácia com a base de produção não foram testadas. A assinatura usada é sintética e controlada.
- **MFA externo:** fundação falha fechada quando o fator é obrigatório; provedor e enrollment não foram homologados.
- **Instalação operacional:** não foram executados deploy, imagem Docker de produção, configuração de TLS/firewall externo, backup/restauração ou carga prolongada. A paridade aprovada é a dos aplicadores e das entradas descritas acima.
- **Interface:** `src/styles.css` já estava modificado ao retomar, junto às Fases 029–033 e à navegação. Essas alterações preexistentes foram preservadas. Nenhum JSX/CSS foi editado nesta retomada; não se afirma identidade binária do CSS acumulado com o original.
- **Bundle:** chunk principal de aproximadamente 574 kB; aviso de performance, sem falha do build.
- **Segurança:** o gate F06 incompleto continua impedindo uma declaração integral. Manter separação das identidades técnicas, scanner privado, TLS SMTP e configuração dos workers conforme `db/self-hosted/README.md`.

## Reprodução segura

No worktree autorizado, com a imagem PostgreSQL de teste e ClamAV local preparados:

```sh
rtk npm test
rtk npm run test:auth
rtk npm run test:hosting
rtk npm run test:isolated
rtk npm run test:compatibility:isolated
```

Para ambiente interativo sintético descartável: `rtk npm run local:isolated`. Não substituir o transporte guardado por uma URL de banco existente. Nenhum comando de implantação foi executado ou recomendado como parte desta homologação.
