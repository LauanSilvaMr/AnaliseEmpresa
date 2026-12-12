# Cadastro CNPJ: CNAEs secundários e município IBGE (item 3.3)

Versão das regras: `2026.12.1` (`shared/cnae-saude.mjs`).

## O que é gravado

A consulta de CNPJ (BrasilAPI, dados públicos da Receita Federal) passou a gravar no cadastro da startup
(`startup_legal_identity.profile.registry`) apenas mais dois campos:

| Campo | Conteúdo | Validação |
|---|---|---|
| `cnaesSecundarios` | lista de `{ codigo, descricao }` (até 50) | código CNAE de 7 dígitos; descrição até 250 caracteres |
| `municipioIbge` | código IBGE do município da sede | exatamente 7 dígitos; senão fica vazio |

Os dois campos são dados da pessoa jurídica. Continuam **fora** do cadastro: o quadro de sócios (QSA),
e-mail, telefone e qualquer dado de pessoa natural. O teste `tests/cnae-saude.test.mjs` usa a fixture
`tests/fixtures/brasilapi-cnpj-saude.json`, que traz sócios e contatos, e prova que eles não são gravados.
Não houve migração: os campos vivem no JSON do cadastro que já existia.

## Para que servem

1. **Pista de vertical pelo CNAE.** Uma tabela versionada liga subclasses CNAE às verticais V1 a V6. Na N1
   (etapa F3) aparece a dica "Pista do CNAE" com as candidatas e os códigos de origem. CNAEs de software e
   dados (6201-5, 6202-3, 6203-1, 6311-9) só contam como V4 com contexto de saúde (outro CNAE de saúde no
   cadastro ou setor declarado de saúde). O CNAE é o que a
   empresa declarou à Receita, não prova o que ela faz: a dica não marca a vertical, quem escolhe é o analista.
2. **Nota sugerida de B5 (território).** Pelo município da sede: Fortaleza (2304400) → 4; outro município
   do Ceará (código começando com 23) → 3; fora do Ceará → sem sugestão. A Zona de Interesse do Distrito fica
   dentro de Fortaleza e não tem lista própria de municípios no sistema, por isso a regra usa só o código de
   Fortaleza.

## Revisão humana (LGPD, art. 20)

A nota de B5 sugerida segue o mesmo fluxo das notas sugeridas pelo formulário (`shared/disec-suggestion.mjs`):

- fica marcada como `filledBy: "startup"` com o registro `suggested` (`rule: "b5-municipio-ibge"`, versão,
  fonte e data da consulta ao cadastro);
- a N1 só conclui depois que o analista confirma ou troca a nota (servidor devolve `UNCONFIRMED_SUGGESTION`);
- trocar a nota em mais de 1 ponto exige justificativa própria (`SUGGESTION_DIVERGENCE`); o texto automático
  "Sugerida pelo cadastro…" não conta como justificativa nem como vínculo territorial no alerta de coerência.

A sugestão só é aplicada na primeira N1 (sem avaliação gravada). Avaliações antigas não mudam.
