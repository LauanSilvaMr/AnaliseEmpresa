# Integração do diagnóstico externo ao ADTIS 2.0

O formulário de diagnóstico permanece em uma aplicação independente. O serviço Python envia pacotes ao ADTIS 2.0, que persiste o catálogo, os diagnósticos, as revisões e as séries de telemetria no PostgreSQL. O receptor está disponível a partir da migração 063. O resultado do formulário usa o seu catálogo e sua escala próprios. Avaliações oficiais e publicações DISEC seguem o fluxo institucional existente.

O contrato HTTP está no [OpenAPI do Sistema Filho](openapi-child.json). O pacote Python [pai_client.py](../integrations/adtis-child/pai_client.py) implementa o protocolo de transporte. O teste descartável exerce a comunicação do formulário com as rotas de ingestão e exportação do receptor. O [guia do serviço externo](../integrations/adtis-child/README.md) descreve a execução e a atualização do Filho.

## Configurar o receptor e migrar o emissor

1. Aplique o catálogo completo de migrações com o instalador Node ou psql (até 079 nesta revisão) e use o endpoint HTTPS do ADTIS para o origin do Pai. A migração 063 introduziu o receptor, a 064 a analítica e a 065 as oportunidades; a 079 acrescenta a exportação individual dos dados retidos; não interrompa a instalação atual na 063.
2. Gere uma chave de API e um segredo HMAC independentes para cada instância. Configure no processo HTTP `ADTIS_CHILD_CREDENTIALS`, um array JSON. Cada item tem `instance` e `keyId` de até 40 caracteres minúsculos alfanuméricos, hífen ou sublinhado, `apiKey` de 43 a 128 caracteres alfanuméricos, hífen ou sublinhado, e `secret` com 64 caracteres hexadecimais minúsculos.
3. Configure o cliente Python com a mesma origem, instância, identificador e par de credenciais. O cliente mantém a validação do certificado, aceita HTTP apenas em loopback e recusa redirecionamentos.
4. Publique o catálogo antes dos diagnósticos. Salve cada pacote normalizado e sua chave de idempotência na fila e mantenha os mesmos bytes lógicos em cada tentativa. A cada tentativa o cliente gera um identificador de requisição e uma assinatura novos.
5. Na rotação, adicione o novo par com outro `keyId` para a mesma instância, atualize o emissor e remova o par antigo após validar a operação. O banco mantém o mesmo namespace da instância e as deduplicações após a rotação.

A assinatura anterior que cobria apenas timestamp e corpo foi substituída. O receptor exige `X-ADTIS-Protocol: 2`. O HMAC-SHA256 usa o segredo decodificado de hexadecimal. O conteúdo assinado concatena as linhas abaixo com LF, incluindo o LF final, e em seguida os bytes UTF-8 do corpo JSON.

```text
ADTIS-CHILD-V2
<X-Child-Instance>
<X-Key-Id>
<Método HTTP>
<Caminho HTTP exato>
<X-Timestamp em segundos Unix>
<X-Request-Id UUID>
<Idempotency-Key>
```

Envie o HMAC em hexadecimal minúsculo no cabeçalho `X-Signature`, a chave em `X-Api-Key` e use `Content-Type: application/json`. A API aceita até 128 KiB por corpo, até 500 itens por lote e até 120 requisições por instância por minuto e por processo, além do limite HTTP geral. A janela é de cinco minutos no passado e 30 segundos no futuro.

## Respostas, versões e novas tentativas

- `200` com `applied: true` indica gravação. `applied: false` indica um pacote conhecido ou ignorado. `duplicate: true` identifica repetição de uma entrega lógica com mesmos bytes.
- `409` informa tentativa repetida ou conteúdo conflitante. Se houve timeout, envie uma nova tentativa com outro `X-Request-Id` e a mesma `Idempotency-Key` e corpo. Se o conteúdo mudou, use uma nova chave para nova revisão.
- `410` informa exclusão do diagnóstico. Encerre o envio daquele identificador.
- `422` indica catálogo ausente ou pacote inválido. Publique o catálogo correspondente ou corrija o registro antes de reenviar.
- `429`, falhas de transporte e `5xx` permitem novas tentativas com atraso progressivo. `401` exige conferência de relógio, credenciais, método, rota e bytes assinados.

As revisões de diagnóstico são cumulativas e crescentes. Os identificadores de lotes e itens são estáveis na fila. Cada sessão tem uma revisão crescente e o mesmo UUID de visitante desde o aceite. O catálogo de uma versão é imutável. A versão `2026.11.1` tem 16 perguntas distribuídas nas etapas 2 a 4 e cinco dimensões. A quinta etapa usa a pontuação calculada no receptor. Ela permite calcular o resultado a partir das respostas quando omitido e valida o resultado enviado quando presente.

## Consentimento, acesso e retenção

O emissor verifica a posse do e-mail antes do envio de um diagnóstico que contém e-mail. Uma alteração posterior registra a data atualizada da verificação, preservando a conclusão original da etapa. Cada item de telemetria individual leva a versão e a data do consentimento. As visitas anteriores ao aceite usam somente um identificador aleatório por evento, sem identificador de visitante, sessão ou pessoa. O evento `consentimento_revogado` interrompe o aceite de novos sinais relativos ao termo revogado. Envie `visitantes` no pedido de exclusão quando houver visitantes associados ainda sem vínculo registrado no Pai.

O receptor mantém somente campos previstos. Eventos de validação guardam o tipo, a etapa e a hora. Eventos de clique aceitam ações enumeradas. A operação registra somente o estado e o identificador técnico de cada requisição. O app usa funções SQL de entrada específicas, com RLS forçada e acesso direto às tabelas reservado ao papel proprietário da migração.

A telemetria individual e os totais de sessão expiram em 30 dias. Identificadores de tentativa são descartados após um dia e comprovantes de idempotência após 31 dias. Marcadores de exclusão guardam apenas IDs aleatórios da instância, pessoa ou visitante e a expiração de 31 dias. O receptor rejeita entradas de diagnóstico e telemetria com atividade anterior a 30 dias. Pedidos de exclusão antigos continuam válidos em tentativas recém-assinadas. A origem deve emitir UUIDs novos para novos diagnósticos. Diagnósticos e suas revisões permanecem até exclusão autorizada. Marcadores e dados expirados são tratados diariamente para instâncias ativas e pelo comando `npm run worker:deadlines` para instâncias inativas.

## Validar localmente

Execute `npm run test:child:isolated` com Node.js, Python 3, Docker e PostgreSQL 18 disponível localmente. O roteiro usa instância descartável sem rede e credenciais sintéticas, valida o cliente Python contra o ADTIS, salva progresso parcial e resultado calculado, envia lotes e verifica revogação, exclusão e permissões.

## Analítica do Sistema Filho

A migração 064 disponibiliza **Analítica do Sistema Filho** na navegação interna e na Administração Avançada. A consulta exige `captacao.read` global no contexto interno. A lista mostra a organização, a etapa e o nível. O perfil individual exige autorização novamente e gera um evento de auditoria. A exportação CSV inclui indicadores, funil, origens, evolução e métricas por pergunta no período e nos filtros ativos.

O painel distingue sessões, visitantes e pessoas. Uma visita anônima é um evento sem identidade. Um retorno é outra sessão de entrada do mesmo visitante consentido no histórico disponível. Os diagnósticos entram no período pela data da última revisão. A taxa de conclusão divide diagnósticos concluídos por iniciados nesse conjunto. A taxa de desistência divide sessões inativas e sem resultado por sessões de entrada. O funil agrupa eventos por sessão e etapa. Tempos ativos usam apenas os sinais em que a aba estava visível e houve interação recente.

A presença usa 15 segundos e o abandono usa dois minutos por padrão. Configure `ADTIS_CHILD_LIVE_SECONDS` entre 5 e 60 ou `ADTIS_CHILD_IDLE_SECONDS` entre 60 e 600 no HTTP. O quadro ao vivo consulta somente as sessões recentes a cada dez segundos enquanto a página está visível. As perguntas exibem médias e medianas de tempo informado nos resumos de sessão. O percentual em branco usa as pessoas que concluíram a etapa como denominador.

A indicação de possível trava segue as regras de referência do anexo. São destacados tempos médios superiores a 1,5 vez a média da versão com pelo menos duas sessões, ou 30% de respostas em branco com pelo menos três conclusões. A comparação com o período anterior aparece quando a janela correspondente cabe na retenção. Filtros por versão, setor, porte, etapa, origem, dispositivo, campanha ou nível limitam os agregados aos dados que possuem esses atributos.

## Oportunidades e encaminhamento

Um diagnóstico concluído cria uma oportunidade. As prioridades iniciais seguem os cortes do painel de referência. Resultado abaixo de 35% recebe prioridade alta, de 35% até abaixo de 60% recebe média e a partir de 60% recebe baixa. A nota externa descreve o autodiagnóstico e permanece separada da avaliação DISEC.

No perfil do diagnóstico, a equipe autorizada pode registrar responsável, interesse, canal de contato, prazo e próxima ação. A oportunidade avança de identificada para triagem, contato, análise e conversão. O descarte exige justificativa e pode ser reaberto em triagem. Encaminhamentos registram autor, data, revisão e motivo. O painel e o CSV respeitam os filtros de estado e responsável.

A conversão vincula uma empresa existente e usa a operação de oportunidades do Acompanhamento 360. O vínculo exige permissão para gerenciar a empresa. Se a empresa ainda não existe, use o cadastro empresarial vigente e selecione o registro depois da criação autorizada. A operação registra a revisão do diagnóstico como origem. Contas empresariais e publicações DISEC seguem suas jornadas de aprovação.

## Exportação pelo titular — migração 079

O botão existente **Meus dados → Exportar meus dados** chama `POST /api/lgpd/exportar` com `{}` e a sessão HttpOnly do Filho. Campos de seleção de pessoa são rejeitados. O serviço resolve a pessoa e seus navegadores no SQLite privado e chama `POST /v1/titular/exportar` pelo protocolo V2. Cada página exige assinatura nova e request UUID novo; a chave de API/HMAC permanece exclusivamente no serviço.

O corpo assinado contém `id_pessoa` (UUID resolvido no servidor), `visitantes` (até 200 UUIDs comprovados pelo armazenamento local) e `depois` (vazio na primeira página, depois `proxima`). O Pai limita o escopo à instância autenticada. Um visitante fornecido que já pertence a outro titular não confere acesso. Visitantes ainda anônimos podem ser incluídos apenas por essa comprovação do serviço. Eventos sem qualquer identificador não são atribuídos retroativamente ao titular.

A resposta tem `itens` de até 50 registros `{secao,chave,dados}` e `proxima` (string ou null). Seções: `diagnostico`, `revisoes`, `catalogos`, `visitantes`, `sessoes`, `sinais`. A chave tem ordem ASCII estável. O cliente coleta todas as páginas; indisponibilidade, limite de volume, exclusão no Pai ou mudança/expiração da sessão interrompem a entrega. O arquivo inclui também os dados locais ainda não sincronizados, identificando as pendências separadamente, sem expor chaves de idempotência nem material de autenticação.

As janelas de retenção existentes continuam válidas. Leia os [limites de recursos e alcance](../integrations/adtis-child/README.md#limites-da-exportação). A exportação dos dados coletados pelo formulário não é uma exportação das notas internas da equipe, das credenciais ou dos dados comerciais de outras empresas.
