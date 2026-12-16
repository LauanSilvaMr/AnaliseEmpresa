# Prompt — Implementar as Fases 0 e 1 do Plano de Melhorias do AnaliseEmpresa

Você vai trabalhar no repositório `AnaliseEmpresa`, na branch `feat/adtis-v2-functional-completion-superpowers`. Implemente **somente** as Fases 0 e 1 abaixo, um item por vez. Faça um commit pequeno por item, sempre depois que os testes do item passarem. Responda e escreva commits em português.

## Regras que valem para todos os itens

- **Arquivos protegidos.** Não altere nenhum arquivo listado em `protected-baseline.json` (138 arquivos).
  - Se um item exigir mexer em um deles, pare e peça autorização.
  - Com autorização, registre a exceção em `docs/architecture/dashboard-modularization/protected-exceptions.md` e atualize o hash só daquele arquivo.
- **Alterações locais.** Preserve as alterações locais que já existem.
  - Antes de começar, rode `git status`.
  - Não inclua em seus commits arquivos que você não alterou, por exemplo `web-analytics/src/modules/usuarios/*` e `comunicados/*`.
- **Proibido:**
  - fazer push;
  - fazer deploy (um push nesta branch publica automaticamente no Railway e aplica migrações em produção);
  - enviar e-mails reais;
  - executar jobs ou webhooks reais;
  - executar seed;
  - criar migrações destrutivas;
  - apagar dados.
- **Banco descartável.** Qualquer teste com banco usa o ambiente descartável: `node scripts/test-v2-disposable.mjs --<flag>`.
  - Nunca use o banco operacional.
  - Nunca rode `source .env.local`.
  - Nunca exiba, peça ou grave senhas.
- **Não reconstrua nada do zero.** Também não crie módulos, tabelas ou serviços paralelos quando o existente resolve.
- **Testes com API interceptada não são homologação.** Diga isso explicitamente no relatório.
- **Arquivos gerados.** `server/analytics/bundle.mjs` é gerado por `scripts/build.mjs` e `npm run analytics:bundle`. Edite o `.ts` de origem e depois regenere.
- **Verificação mínima antes de cada commit:**
  - `npm test`;
  - `npx tsc --noEmit` em `web-analytics/`;
  - o typecheck do `frontend/`;
  - o teste específico do item.
- **Relatório final:** o que foi feito, os commits criados, os testes executados com o resultado e **o que não foi executado**.

---

## FASE 0 — Base segura

### 0.1 MFA obrigatório também para `lsnADMIN`

**Situação atual.** A migração `db/100_superadmin_mfa_only.sql` exige MFA de todo superadmin, **exceto** `lsnADMIN`. Há três pontos com a condição `user_id<>'lsnADMIN'`: o trigger e os dois INSERTs. `mfa_needed` é verdadeiro quando existe `auth_requirement.mfa_required` ou um dispositivo TOTP confirmado.

**O que fazer:**
- Crie uma migração **aditiva** nova, `db/102_lsnadmin_mfa.sql`. Não edite a 100, que já pode estar aplicada.
- A nova migração deve:
  - inserir ou atualizar `identity.auth_requirement(user_id='lsnADMIN', mfa_required=true)`;
  - substituir a função do trigger, no padrão `ALTER FUNCTION ... RENAME TO x_100` + nova função, ou com `CREATE OR REPLACE` se for equivalente, retirando a exceção;
  - gravar `INSERT INTO adtis.schema_migration ('102_lsnadmin_mfa')`.
- Registre a migração em `scripts/migration-catalog.mjs`.
- Confira em `db/runtime-grants.sql` se algum grant precisa ser refeito.
- **Risco de bloqueio.** Antes de aplicar em produção, `lsnADMIN` precisa ter um TOTP cadastrado. Documente isso no PR e **não aplique a migração em produção**.

**Testes:**
- Rode um cenário no banco descartável, por exemplo uma flag nova `--mfa-only` em `scripts/test-v2-disposable.mjs` ou uma extensão de um teste de MFA que já exista.
- Verifique que o login de `lsnADMIN` sem TOTP é desviado para o cadastro de MFA.
- Verifique que, com TOTP, o login exige o código.

**Pronto quando:**
- a migração passa no banco descartável;
- o teste cobre os dois casos;
- `npm test` está verde.

### 0.2 CI nas branches de trabalho e job de navegador

**Situação atual.** `.github/workflows/ci.yml` só dispara em `push` e `pull_request` para `main`. Os jobs existentes são `verify-and-test` e `verify-go-engine`.

**O que fazer:**
- Inclua `feat/**` e `fix/**` nos gatilhos de `push`.
- Adicione um job `browser`:
  - serviço Postgres descartável;
  - `npx playwright install --with-deps chromium`;
  - execução de `node scripts/test-v2-disposable.mjs` com as flags que já existem, por exemplo `--superadmin-areas-only`, `--communications-only` e `--analista-perfil-only`;
  - artefatos (screenshots) enviados quando houver falha.
- O job não pode usar secrets de produção nem um transporte real de e-mail. Use apenas o transporte falso dos testes.

**Testes.** Valide o YAML com `actionlint`, se estiver disponível, ou leia-o com atenção. Você não consegue disparar o CI sem push, então registre isso como "não executado".

**Pronto quando:** o workflow está sintaticamente válido, os gatilhos estão corretos e o job de navegador está documentado.

### 0.3 `npm test` descobrindo os testes automaticamente

**Situação atual.** O script `test` do `package.json` é uma lista manual de arquivos, então testes novos ficam de fora.

**O que fazer:**
- Troque a lista por `node --test tests/*.test.mjs`.
- Antes, confira quais arquivos `tests/*.test.mjs` hoje estão **fora** da lista e quais dependem de banco ou navegador.
- Os que dependem de banco ou navegador devem:
  - ou se auto-pular (`skip`) quando a variável de ambiente estiver ausente, como já fazem os 8 *skipped* atuais;
  - ou ser renomeados para um padrão excluído, como `*.browser.mjs`.

**Pronto quando:**
- `npm test` roda todos os `.test.mjs` com 0 falhas;
- o total de testes é igual ou maior que o de antes (hoje: 539 pass, 8 skipped).

### 0.4 Corrigir os testes quebrados

Hoje, `node --test` nestes arquivos dá 4 falhas.

- **`tests/access-profiles.test.mjs`**, teste "superadmin keeps full access to all 8 active dashboards":
  - O Superadmin agora tem 10 painéis, porque foram incluídos `usuarios` (Controle de Usuários) e `comunicados` (E-mail Global).
  - Atualize a contagem e a lista conforme `frontend/src/shell/dashboard-registry.js` e `frontend/src/access/profiles.js`.
  - Mantenha a garantia de que Analista **não** tem `usuarios` nem `comunicados`.
- **`tests/session-client.test.mjs` e `tests/preview.test.mjs`** leem `src/api.js`, que não existe mais.
- **`tests/workspace.test.mjs`** importa `src/data.js`, que também não existe mais.
- Para esses três:
  - procure no código atual o equivalente (`frontend/src/...` ou `web-analytics/src/...`);
  - se existir, aponte o teste para lá e mantenha as asserções que ainda fazem sentido;
  - se a funcionalidade foi removida, apague o teste e justifique a remoção na mensagem do commit.

**Pronto quando:** os 4 arquivos passam ou foram removidos com justificativa, e não sobra nenhum `ENOENT` nem `ERR_MODULE_NOT_FOUND`.

### 0.5 Limpeza do repositório

**Situação atual.**

- **Binários e caches versionados:**
  - `downloads/AnaliseEmpresa-PostgreSQL.zip`;
  - `integrations/adtis-child/__pycache__/*.pyc`;
  - `scripts/__pycache__/*.pyc`;
  - `tests/__pycache__/*.pyc`.
- **Arquivos vazios na raiz:** `node` e `adtis-maturidade@0.1.0`. Os dois são lixo de comandos digitados errado. Existe ainda um `adtis-v4@4.0.0` não versionado.
- **Bundles gerados e versionados:**
  - `server/analytics/bundle.mjs`;
  - `frontend/src/features/methodology/dashboard-app.js`;
  - `frontend/src/panels/analises/analises-app.js`;
  - `frontend/src/shell/cadastro-startup-app.js`.
- **`package.json`:** `@google/genai` aparece nas dependências, e `esbuild`, `vite` e `@tailwindcss/vite` estão misturados entre dependências e devDependencies.

**O que fazer:**

1. **Remova do índice** (`git rm --cached`) o zip, os `__pycache__` e os arquivos vazios da raiz.
   - Inclua `__pycache__/`, `*.pyc` e `*.zip` em `downloads/` no `.gitignore`.
   - Antes de remover o zip, confirme que nenhum código e nenhuma documentação aponta para ele (`grep -rn "AnaliseEmpresa-PostgreSQL.zip"`).
   - Não apague o arquivo local; só tire do git.
2. **Bundles.** Só tire do git os bundles que o deploy **gera durante o build**.
   - Confira o `Dockerfile` ou a configuração do Railway e o script `build`.
   - Se o deploy depende do arquivo versionado, **não remova** e registre no relatório.
   - Se algum bundle está no manifesto protegido, pare e pergunte.
3. **`@google/genai`.**
   - Rode `grep -rn "@google/genai\|GoogleGenAI" --include=*.{js,mjs,ts,tsx} .` (ignorando `node_modules`).
   - Se não houver uso, remova com `npm uninstall`.
   - Se houver, mantenha e registre onde é usado.
4. **Dependências de build.** Mova para `devDependencies` as ferramentas usadas só no build, **somente se** o build de produção rodar com `npm ci` incluindo dev. Caso contrário, não mexa e registre.

**Pronto quando:**
- `git ls-files | grep -E "\.zip$|__pycache__|\.pyc$"` não retorna nada;
- `npm ci && npm run build && npm test` passam do zero;
- o relatório lista o que foi mantido e por quê.

---

## FASE 1 — Correções de regra de negócio (DISEC e leads)

Arquivo central: `server/analytics/evaluationInnovationService.ts`. Depois de cada mudança nele, rode `npm run analytics:bundle` e commite o `bundle.mjs` regenerado, enquanto ele continuar versionado.

Testes existentes que precisam continuar verdes, e ser ampliados:
- `tests/evaluation-innovation-lab.test.mjs`, que inclui "infere vertical DISEC V1..V6";
- `tests/diagnostico-maturidade.test.mjs`.

Consumidor na interface: `web-analytics/src/modules/empresas/v4/OrigemDiagnostico.tsx`.

### 1.1 Vertical desconhecida não pode virar V4

**Situação atual.** `inferDisecVertical` (por volta da linha 116) termina com `return 'V4'`. Por isso, qualquer segmento que não é reconhecido cai em V4.

**O que fazer:**
- Troque o retorno padrão por `'OUT'`, que significa fora das verticais.
- Ajuste o tipo de retorno.
- Para "Outro segmento da saúde", retorne um estado que leve a interface a mostrar **"verificar"**, ou seja, revisão manual. Isso pode ser `'OUT'` com uma flag `verificar: true`, ou um valor próprio: escolha a forma mais simples e consistente com os tipos atuais.
- Encontre todos os consumidores com `grep -rn "inferDisecVertical\|disecVertical" server web-analytics/src frontend/src shared`.
- Faça a interface tratar `OUT` e "verificar" com o rótulo correto, sem quebrar o mapeamento para V1..V6.

**Testes:**
- Segmento desconhecido → `OUT`.
- "Outro segmento da saúde" → verificar.
- Os casos V1..V6 que já existem continuam iguais.

**Pronto quando:** nenhum lead com segmento não mapeado aparece como V4, e os testes cobrem os três casos.

### 1.2 A trilha só vem das notas DISEC

**Situação atual.** `scoreChildLead` (por volta da linha 138) calcula `projectedTrack` com `trackFromPillars(percentual, n1Alignment)`. Ou seja, usa o **percentual do formulário** como maturidade, misturando autodiagnóstico com avaliação.

**O que fazer:**
- A **trilha oficial** só existe quando houver notas DISEC reais da avaliação.
  - Use a fonte que o código já usa para a nota DISEC na Central de Análise. Não crie uma nova.
- Antes do N1, o lead mostra apenas uma **"trilha provável"** (preliminar).
  - Ela vem de um campo separado, por exemplo `probableTrack`, com um rótulo explícito na interface.
  - Ela nunca é gravada nem exibida como trilha oficial.
- Mantenha a compatibilidade do formato de retorno. Se `projectedTrack` for consumido em outro lugar, mantenha a chave com o novo significado documentado, ou migre os consumidores no mesmo commit.

**Testes:**
- Lead sem N1 → `projectedTrack` nulo e `probableTrack` preenchido.
- Lead com notas DISEC → trilha calculada a partir das notas, sem depender do percentual do formulário.

**Pronto quando:** nenhum caminho calcula a trilha oficial a partir do percentual do formulário, e a interface diferencia "provável" de "oficial".

### 1.3 Aceitar o formulário 2026.11.2

**Situação atual.** A versão `"2026.11.1"` está fixa no código, e 16 perguntas são obrigatórias:
- `server/child-payload.mjs:9`: `childScoredFormVersion = "2026.11.1"`;
- `server/child-analytics-api.mjs:50`: usa a versão acima;
- `server/app.mjs:630-632`: `isDefaultForm = body.form_versao === "2026.11.1" && activeQuestions.length === 16`;
- `shared/diagnostico-plano.mjs:10`: `FORM_VERSAO_PLANO = "2026.11.1"`.

O catálogo da nova versão já existe:
- `integrations/adtis-child/catalogo-2026.11.2.json`;
- `integrations/adtis-child/catalog.py`;
- `frontend/src/features/analyses/config.ts`.

**O que fazer:**
- Crie **uma única** lista de versões aceitas, por exemplo `SCORED_FORM_VERSIONS = ["2026.11.1", "2026.11.2"]`, em um módulo `shared/` que já seja importado pelo servidor. Pode ser o próprio `shared/diagnostico-plano.mjs`.
- Substitua as comparações fixas pela lista.
- Em `app.mjs`, troque a exigência de `length === 16` pela validação de que as perguntas ativas correspondem ao catálogo **da versão recebida**.
- Gere o plano de ação também para 2026.11.2, mapeando as perguntas novas para os pilares ou ações. Use o catálogo como fonte e não duplique as perguntas no código.
- Leia `integrations/adtis-child/catalogo-2026.11.2.json` para saber o número e os IDs das perguntas.

**Testes:**
- Payload 2026.11.1 continua aceito, com a mesma pontuação de antes.
- Payload 2026.11.2 é aceito e gera plano de ação.
- Versão desconhecida é rejeitada com o erro atual.
- Para os testes de `child-payload` e `app` que já existem, procure com `grep -rln "2026.11.1" tests`.

**Pronto quando:** as duas versões são processadas de ponta a ponta nos testes unitários, e o "16" fixo não existe mais.

### 1.4 Corrigir o texto da próxima ação

**Situação atual.** `evaluationInnovationService.ts` (por volta da linha 181) diz: "Converter em startup na Central de Análise, validar CNPJ/CPF e agendar banca DISEC."

**O que fazer:**
- Troque por: "Converter em startup e enviar para a triagem (Dados e N1)."
- Procure o texto antigo em outros pontos, incluindo testes e interface (`grep -rn "agendar banca" .`), e atualize todos.

**Pronto quando:** nenhuma ocorrência de "agendar banca DISEC" sobra como próxima ação de lead, e os testes que comparam o texto foram atualizados.

### 1.5 Estado "Aguardando liberação" quando não há protocolo de triagem

**Situação atual.**
- `web-analytics/src/modules/empresas/jornada.ts` já tem o rótulo `PENDING_REVIEW: 'Aguardando liberação'` (linhas 83 e 154) para cadastros com e-mail confirmado que esperam decisão da equipe.
- A triagem fica em `shared/triage.mjs`: `evaluateTriage`, `TRIAGE_FILTERS` e `checkTriageFilters`.

**O que fazer:**
- Quando a empresa ou startup ainda **não tem protocolo de triagem**, ou seja, não passou pela liberação, a tela da empresa deve mostrar "Aguardando liberação". Isso vale para `EmpresaDetalhe.tsx`, `EmpresasPage.tsx` e `empresa.ts`.
- Nesse estado, não pode mostrar etapas posteriores (Dados, N1, DISEC) como disponíveis nem como "pendentes de ação".
- Reaproveite o rótulo e a cor de `jornada.ts`. Não crie um estado paralelo.
- Primeiro descubra **qual campo representa o protocolo de triagem** no payload da empresa: procure por `protocol`, `triage` e `liberacao` em `server/` e em `web-analytics/src/modules/empresas/`.
- Se esse campo não chegar hoje ao frontend, exponha-o na API que já existe. Não crie uma rota nova.

**Testes:**
- Teste unitário da função que decide o estado: sem protocolo → "Aguardando liberação"; com protocolo → segue o fluxo normal.
- Se houver um teste de navegador de empresas no runner descartável, inclua uma verificação. Caso contrário, registre como "não executado".

**Pronto quando:** uma empresa sem protocolo aparece como "Aguardando liberação" na lista e no detalhe, e nenhuma etapa posterior fica acionável.

---

## Ordem sugerida de commits

1. `test: corrigir testes quebrados de perfis e remover referências a src/` (0.4)
2. `chore(test): npm test descobre tests/*.test.mjs` (0.3)
3. `chore(repo): remover binários, caches e arquivos vazios do índice` (0.5, parte 1)
4. `chore(deps): remover @google/genai não utilizado` (0.5, parte 2, se aplicável)
5. `ci: rodar em feat/** e adicionar job de navegador` (0.2)
6. `feat(auth): exigir MFA de lsnADMIN (migração 102)` (0.1)
7. `fix(disec): vertical desconhecida vira OUT, não V4` (1.1)
8. `fix(leads): trilha oficial só a partir das notas DISEC` (1.2)
9. `feat(diagnostico): aceitar formulário 2026.11.2` (1.3)
10. `fix(leads): próxima ação aponta para a triagem` (1.4)
11. `feat(empresas): estado Aguardando liberação sem protocolo` (1.5)

Termine cada mensagem de commit com:

```
Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>
```

**Não faça push.** Ao terminar, entregue o relatório e pergunte se pode fazer o push, lembrando que o push publica no Railway e aplica a migração 102.
