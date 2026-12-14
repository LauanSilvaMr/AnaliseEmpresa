# Avaliação DISEC — metodologia Meta 4

**Melhorias 2026.12.3:** a [proposta com evidências e condições de avanço](METODOLOGIA-DISEC-2026-12-3.md) foi implementada para calibração na Governança. Inclui regulação/PI separadas, sustentabilidade da entrega, requisitos por finalidade e TRL complementar. Não é ativada sem calibração real registrada; avaliações anteriores mantêm sua versão.

A avaliação usa somente a metodologia **DISEC — metodologia Meta 4** (`model: "meta4"`). Configurações anteriores (escala de 0 a 5, média simples/ponderada por pilar, pesos travados em 40/40/20) não são mais aceitas pelo motor (`shared/disec-method.mjs`), pelo editor nem pelo banco (migração `098_disec_meta4_weights`). Versões antigas continuam gravadas e imutáveis, mas não servem de base para avaliações novas. Não há IA nesta implementação.

## Processo

**Organização da N1/N2 (13/12/2026):** a Central abre a N1 em questionário próprio de pesquisa, sem reunião: maturidade com TRL adaptado e sinais públicos, alinhamento público e prontidão observada. Cada pergunta separa a resposta das orientações de pesquisa. Quando disponível, a opção **Não encontrei** registra a ausência de informação; o TRL pode ficar não identificado. As informações técnicas não localizadas geram pontos para a entrevista. A N1 não preenche o DISEC nem publica trilha. O enquadramento em verticais, o SUS e os 13 critérios DISEC são avaliados na N2, junto à demonstração, execução, recursos e compromissos. A nota própria da N1 e a nota DISEC da N2 compõem o indicador geral em 40%/60%, sem alterar o cálculo da nota DISEC descrito abaixo.

**Compatibilidade com a N1 anterior:** avaliações de mesa já existentes continuam legíveis e a API anterior permanece disponível. Nela, o aprofundamento é opcional; **Não localizado na pesquisa**, **Confirmar na N2** e **Levar critérios sem informação para a N2** encaminham lacunas com motivo, sem nota. B1 e enquadramento continuam exigidos nesse fluxo. A cobertura insuficiente só permite concluir a pesquisa quando suas lacunas estão documentadas; não gera trilha nem dispensa os requisitos finais.

Filtros de entrada → Dados → N1 (triagem de mesa) → Agenda → N2 (entrevista) → Revisão → Validação → Confirmação → Publicação → trilha.

- **Filtros de entrada** (Dash Empresas, antes de **Liberar para a triagem**): saúde, CNPJ, decisor e integridade. Cada um é *passa*, *não passa* ou *descrição pendente*; os dois últimos exigem motivo e bloqueiam a liberação. Os filtros ficam no retrato do protocolo de triagem.
- **Dados**: conferência do cadastro, incluindo porte, natureza jurídica, município/UF e a confirmação LGPD.
- **N1 — pesquisa de mesa**: questionário versionado em `shared/n1-questionario.mjs`, com nota própria e pauta para a N2. Pode salvar rascunho; a conclusão exige responder às perguntas, usando as opções de informação não localizada quando necessário, e ter a triagem aprovada.
- **N2 — entrevista**: avaliação DISEC completa (A1–C3), incluindo verticais e SUS, marcando quem preencheu (analista ou startup). A conclusão exige os critérios obrigatórios, os três pilares e as verificações aplicáveis da versão do método.
- O lead (Diagnóstico Empresarial) **não recebe trilha** antes da N1.

## Cálculo

- Escala de **1 a 5**, normalizada por `(nota − 1) / 4`.
- Critério em branco fica **fora da conta** (numerador e denominador do pilar).
- **Evidência** é exigida só quando a nota passa do limite (`evidenceAboveScore`, 3 por padrão).
- Cada resposta registra **quem preencheu** (`filledBy`: analista ou startup).
- Pilar = soma(normalizada × peso do critério) / soma dos pesos preenchidos × 100.
- Nota final = 0,4 × Maturidade + 0,4 × Alinhamento + 0,2 × Prontidão, só com os três pilares presentes.
- **Trilha** pelo quadrante, com corte 60 em Maturidade e Alinhamento: Converter, Desenvolver, Conectar e Nutrir. **Prontidão só ordena** dentro da trilha (Prontidão, depois Alinhamento, depois data).
- **Prioridade A/B/C** é um campo editável do analista; não é derivada da nota.

Pesos em pontos (participação no pilar entre parênteses):

| Pilar | Critérios |
|---|---|
| Maturidade (40%) | A1 10 (25), A2 10 (25), A3 7 (17,5), A4 8 (20), A5 5 (12,5) |
| Alinhamento (40%) | B1 12 (30), B2 10 (25), B3 8 (20), B4 5 (12,5), B5 5 (12,5) |
| Prontidão (20%) | C1 10 (50), C2 5 (25), C3 5 (25) |

### Régua do B1 (sugestão; o analista confirma)

| Vertical | Encaixe | Nota sugerida |
|---|---|---|
| OUT (fora das verticais) | qualquer | 1 |
| ADJ (saúde adjacente) | qualquer | 2 |
| V1–V6 | adjacente | 2 |
| V2, V6 | direto | 5 |
| V3 | direto ou complementar | 4 |
| V4 | direto | 4 |
| V4 | complementar | 3 |
| V5 | direto ou complementar | 3 |

Casos sem regra (por exemplo V1, V2 complementar): o analista dá a nota sem sugestão.

## Administrador

Em **Metodologia DISEC** é possível configurar, sempre com validação no servidor:

- Pesos dos três pilares (editáveis; somam 100%) e cortes de Maturidade e Alinhamento (0 a 100).
- Critérios: código, nome, pergunta guia, âncoras 1/3/5, orientação, peso no pilar (soma 100% por pilar), obrigatoriedade e fase (mesa ou entrevista; B1 sempre na mesa).
- Limite de evidência, textos dos encaminhamentos, casas decimais e ordem de abordagem (começando por Prontidão).

Cada versão é imutável no PostgreSQL; a ativação passa por `POST /api/disec/methods` com justificativa, controle de concorrência e idempotência. Avaliações já iniciadas conservam a versão fixada na criação. Alterações não recalculam resultados concluídos.

### Impacto sobre a carteira publicada

Na Administração Avançada, **Metodologia e versões** simula uma proposta sobre a carteira publicada. Mudança de pesos ou do limite de evidência permite recálculo pelos critérios (escala 1 a 5, em branco fora da conta, evidência só acima do limite) quando os registros reproduzem os pilares publicados; **Comparar somente os cortes** usa as notas publicadas. O relatório traz matriz de transição, impactos por vertical, setor e faixa, variações, exclusões e sensibilidade (amplitude = peso do pilar × participação do critério). O relatório aceita até 500 empresas por execução, com os mesmos limites de processo do Python (2 MiB, 512 MiB, 3 s de CPU, 5 s de prazo, duas execuções).

## Avaliação

Abra a empresa na **Central de Análises**. A N1 (**Triagem de mesa →**) abre a avaliação DISEC em rascunho, na versão Meta 4 ativa, e mostra o painel **PRELIMINAR**. A N2 completa a mesma avaliação. **Salvar rascunho** mantém "Em avaliação", sem nota final. O servidor impede concluir com critério obrigatório em branco, evidência faltando acima do limite, `filledBy` ausente ou entrevista/enquadramento incompletos.

A conclusão DISEC não aprova contratos nem publica: a revisão, a validação por outro analista e a confirmação seguem o fluxo da Central.

### Formulário (Sistema Filho)

O catálogo `integrations/adtis-child/catalogo-2026.11.2.json` acrescenta a pergunta de vertical (tipo `vt`), declaratória: não pontua no formulário e **não define o B1**. Fica atrás da flag `ADTIS_CHILD_FORM_VERSION=2026.11.2`; sem ela, o formulário segue no 2026.11.1. A pergunta Q12 não está vinculada ao B1.

## Entrevista da captação

No menu **Captação e Questionários**, abra **Respostas** e consulte a jornada da inscrição. Perfis autorizados podem agendar, confirmar, reagendar, cancelar e registrar ausência. O reagendamento conserva o horário anterior no histórico. Cancelamento e ausência devolvem a jornada à etapa de agendamento. A ausência só pode ser registrada depois do horário previsto, e a entrevista só é marcada como realizada ao salvar o levantamento completo. A tela usa o horário de Fortaleza (UTC−3). As alterações ficam no histórico da inscrição e não enviam convites externos.

## Evidências iniciais do Sistema Filho

A Central de Análises exibe as respostas originais de diagnósticos concluídos e convertidos para a empresa em análise. A consulta exige acesso à captação e à avaliação daquela empresa. A tela identifica instância, diagnóstico, versão do questionário e revisão das respostas. Durante o preenchimento, o analista pode consultar as declarações e registrar a validação da entrevista e a origem da evidência na justificativa.

| Perguntas do formulário 2026.11.1 | Dimensão de origem | Critérios DISEC a investigar na entrevista |
| --- | --- | --- |
| 1–3 | Estratégia e gestão | Equipe e execução. Confirme responsabilidades, rotina e resultados da gestão. |
| 4–6 e 10 | Solução e tecnologia | Tecnologia e produto, equipe e execução, regulatório e propriedade intelectual. Verifique uso real, capacidade técnica e documentação pertinente. |
| 7–9 | Processos e operação | Equipe e execução. Confirme controles, continuidade e práticas operacionais. |
| 11–13 | Público e relacionamento | Tração e mercado e adequação à persona. Valide demanda, público atendido e aderência ao público prioritário do DISEC. |
| 14–16 | Recursos e finanças | Capital e sustentabilidade financeira. Verifique documentos e disponibilidade de recursos. |

As declarações orientam a entrevista e permanecem como evidências preliminares. Enquadramento nas verticais, sinergia com a âncora, impacto no SUS, contribuição territorial e os critérios de prontidão exigem evidência complementar. A nota oficial mantém os pesos de 40%, 40% e 20% e usa os critérios consolidados.

## Histórico e abordagem

Resultados concluídos, seus documentos referenciados, justificativas, avaliador, datas e metodologia são preservados. Concluídos não podem ser alterados pelo endpoint nem por UPDATE/DELETE direto. **Iniciar reavaliação** cria um novo registro com a versão atualmente ativa e referência à avaliação anterior. Só há um rascunho por startup pelo fluxo da API; revisões concorrentes são recusadas.

Na lista de **Análises**, abra **Ordem de abordagem DISEC**. A lista considera a última avaliação concluída por startup ativa, agrupada pela trilha e pela versão da metodologia. Versões diferentes não são misturadas em um ranking único, pois escalas, pesos e cortes podem mudar. Enquanto uma reavaliação estiver em andamento, a última conclusão permanece identificada como avaliação concluída nesta lista. A tela de avaliação mostra o rascunho separadamente.

O ranking e os relatórios anteriores mantêm seus dados e metodologia legados; não são recalculados ou preenchidos com notas DISEC. Não são geradas prioridades A/B/C automaticamente.

## Atualizar o PostgreSQL próprio

Preserve `.env.local`, certificados e banco. Com a aplicação parada, execute na raiz do código atualizado:

```sh
psql -X -h localhost -U postgres -d adtis -f db/self-hosted/10-aplicar-schema.sql
npm ci
npm run db:check
npm run build
APP_ORIGIN=http://localhost:3000 npm start
```

A migração **009_disec_evaluation** cria duas tabelas com RLS forçado e proteções de imutabilidade. Não apaga ou converte avaliações anteriores. Pode ser reaplicada pelo instalador, que verifica as migrações já concluídas. O diagnóstico agora verifica 12 tabelas protegidas. Não execute o migrador de desenvolvimento contra o banco próprio.

Para desenvolvimento isolado: `npm run db:migrate`. A demonstração estática não simula novas avaliações ou versões DISEC; precisa do serviço integrado com PostgreSQL.

## API e validação

- `GET/POST /api/disec/methods`: leitura e ativação versionada, com `baseVersion`, `config` e `reason`.
- `POST /api/disec/simulate`: simulação administrativa com `config` e `notes`.
- `POST /api/disec/simulate-portfolio`: comparação com `baseVersion`, `config`, `reason`, `filters` opcionais (`q`, `sector`, `since`, `until`) e seleção opcional `cutoffsOnly`. Clientes anteriores podem omitir `reason` para obter a comparação agregada de cortes.
- `GET/POST /api/disec/analyses/{id}`: histórico e ações `create`, `save`, `complete`.
- `GET /api/disec/approach`: carteira agrupada por trilha e metodologia.

Sessão e permissões são verificadas no servidor; POST exige Origin permitido. Mutações persistentes também exigem Idempotency-Key. Saves/conclusões exigem revisão atual. Auditoria e outbox são gravadas na mesma transação; eventos não copiam o texto privado das evidências.

Testes de regras: `node tests/disec.test.mjs`. Integração HTTP/PostgreSQL com banco descartável: `node tests/disec-integration.test.mjs`. Ambos estão nas suítes padrão. O instalador independente também verifica a instalação limpa e repetição sem perda de dados.

Para verificar o simulador integrado, use `npm run test:disec:python`, `npm run test:disec:portfolio` e `npm run test:journey:isolated`.

## Perguntas manuais versionadas (primeira entrega)

Na Governança DISEC, abra a proposta e use **Adicionar sugestões de perguntas DISEC**. As sugestões são instrumentos de investigação derivados dos 13 critérios, não um questionário oficial aprovado. Edite, adicione, remova e marque perguntas obrigatórias. A revisão de diferenças registra mudanças nas perguntas. A ativação existente, mediante justificativa e senha, persiste a configuração na nova versão; versões anteriores não são alteradas. A Central de Análise apresenta as perguntas da versão vinculada à avaliação e salva as respostas textuais no payload do critério. Perguntas obrigatórias sem resposta impedem a conclusão do critério obrigatório. Respostas não produzem notas automáticas; cálculo, justificativa e evidência permanecem manuais. A comparação de carteira sinaliza mudança semântica. Não há aprovação independente, vigência programada ou banco separado de perguntas nesta entrega. Testes de integração e navegador ainda precisam ser executados na aplicação completa.
