# Revisão fiel do layout oficial (ZIP do usuário)

Esta branch prepara o **frontend aprovado** com visual estático, independente das funcionalidades e dados reais. A fonte é o arquivo `ADTIS2_codigo_fonte_corrigido(1).zip` enviado em 23/11/2026 (SHA-256: `600a41ef680c89497f05753fb1b05ec247e39160b144cce55f5634c4665a5629`).

## Primeira instalação (Debian/VS Code)

Se o repositório foi clonado com `--single-branch`, habilite a busca da nova branch:

```bash
git remote set-branches --add origin feat/adtis-v2-layout-zip-review
git fetch origin
git switch --track origin/feat/adtis-v2-layout-zip-review
```

Se a branch já existir localmente, use `git switch feat/adtis-v2-layout-zip-review` e `git pull --ff-only`. Não executar `git reset --hard` se houver alterações locais.

Com o ZIP do usuário disponível no computador:

```bash
npm ci
npm run frontend:import -- "$HOME/Downloads/ADTIS2_codigo_fonte_corrigido(1).zip"
npm run frontend:verify
npm run frontend:review
```

Abrir **http://127.0.0.1:4173/**. A visualização não exige PostgreSQL, não modifica banco, não envia e-mails e utiliza os **dados demonstrativos do ZIP**. Para empacotar a versão estática: `npm run frontend:build` (saída em `frontend/dist/`). O comando geral `npm run build` também verifica o backend e o frontend importado.

O importador valida estrutura e referências, descarta a cópia duplicada `dist/` do ZIP, e preserva a versão anterior de `frontend/` em `.local/` antes de substituir. A pasta `frontend/` contém `index.html`, `pages/`, `src/`, `vendor/`, `tools/` e `package.json`. **Não edite HTML ou CSS para reproduzir o layout; a renderização é feita pelos mesmos arquivos enviados.**

## Para adicionar o frontend à sua branch remota

Após conferir o layout e a integridade dos arquivos no seu computador:

```bash
git add frontend
git commit -m "feat(frontend): add approved ADTIS 2.0 layout from source ZIP"
git push -u origin feat/adtis-v2-layout-zip-review
```

Confirme com `git status` que não existem segredos/arquivos locais indevidos preparados para commit; o comando acima inclui apenas `frontend/`. Os diretórios `dist/` são ignorados pelo Git.

## Limites reais nesta etapa

- A aparência, a navegação visual, os iframes e os dados do pacote foram mantidos para **homologação do layout**.
- As operações de cadastro/gestão dentro dessa visualização ainda **não** persistem dados no backend ADTIS. Não use como produção, mesmo que botões respondam.
- O backend PostgreSQL e Resend da branch anterior permanecem separados; o backend ainda inicia com `npm start`, mas o preview visual de revisão usa `npm run frontend:review`.
- A nova interface precisa de revisão de autorização, autenticação, isolamento de dados e integração por endpoint antes de servir na **mesma origem** que a API real. Atribuir permissões somente pelo JavaScript dos painéis seria inseguro.
- Não mesclar à `main` nem implantar antes de homologar visual e funcionalmente cada painel.

O script de importação não depende de GitHub nem de serviços externos; requer `unzip` e Node.js 22 para acompanhar o backend.
