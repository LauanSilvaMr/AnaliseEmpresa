> **Integração do novo frontend (23/11/2026):** o ZIP aprovado está em `frontend/` e a aplicação compilada é servida em `npm start` na mesma origem da API PostgreSQL, após `npm run build`. Login, leitura de empresas, DISEC/ranking, cadastro e algumas operações de gestão estão conectados; outras ações da prévia ainda aguardam backend e ficam bloqueadas no modo autenticado. Consulte [docs/FRONTEND-INTEGRACAO-REAL.md](docs/FRONTEND-INTEGRACAO-REAL.md). O preview `npm run frontend:review` continua demonstrativo. `main` preservada.

# ADTIS 2.0 — revisão do frontend oficial

> **Branch de homologação visual.** O frontend anterior em React foi removido e substituído pelos **arquivos-fonte exatos** enviados no ZIP `ADTIS2_codigo_fonte_corrigido(1).zip`. A `main` permanece inalterada. O backend, PostgreSQL, DISEC e o provedor de e-mail Resend continuam preservados. As cinco telas são uma demonstração visual até a integração completa às APIs reais.

## Executar e analisar o layout agora (sem banco)

No Linux/Debian:

```bash
git remote set-branches --add origin feat/adtis-v2-layout-zip-review
git fetch origin
git switch --track origin/feat/adtis-v2-layout-zip-review
npm ci
npm run frontend:verify
npm run frontend:review
```

Se você já estiver na branch local, use `git pull --ff-only` em vez de `git switch --track`.

Abrir **http://localhost:4173**. O servidor de prévia mostra exatamente os cinco painéis do ZIP, preservando HTML, CSS, JS, fontes, dimensões, navegação e os `iframes` originais. Não exige PostgreSQL e **não envia e-mail**.

Para verificar o backend e compilar o layout:

```bash
npm run build
npm test
```

`npm run build` valida o backend e executa a compilação estática do frontend para `frontend/dist/`. Para compilar somente o layout: `npm run frontend:build`. A prévia pode ser encerrada com `Ctrl+C`.

## Arquivos importados

- `frontend/index.html`: Visão Geral
- `frontend/pages/analises.html`: Central de Análises
- `frontend/pages/ranking-geral.html`: Ranking Geral
- `frontend/pages/gestao-pessoas.html`: Gestão de Pessoas
- `frontend/pages/acompanhamento-360.html`: Acompanhamento Empresarial 360°
- `frontend/src/`, `frontend/vendor/`, `frontend/tools/`: estilos, scripts, renderização local e verificações

O importador `npm run frontend:import -- "/caminho/ADTIS2_codigo_fonte_corrigido(1).zip"` continua disponível para reinstalar o mesmo pacote original, verificando a identidade SHA-256 antes de copiar. Não é necessário executá-lo para usar esta branch: **o frontend já está no GitHub**.

## API real, banco e e-mail

A API permanece disponível separadamente com `npm start` **após configurar** `APP_ORIGIN` e uma conexão PostgreSQL segura. O trabalhador `npm run worker:delivery` integra o envio Resend/SMTP de códigos reais, mediante chave válida, domínio remetente verificado e credenciais privadas.

Consulte [docs/BACKEND-EMAIL.md](docs/BACKEND-EMAIL.md) para configurar o backend e [docs/FRONTEND-ZIP-REVIEW.md](docs/FRONTEND-ZIP-REVIEW.md) para limites e homologação do layout.

## Limites desta entrega

**O visual é fiel ao ZIP, mas ainda não está funcionalmente conectado ao banco.** Alguns números, botões e registros são demonstrativos e a tela de Gestão de Pessoas guarda dados no navegador. Essa interface não implementa o controle real de permissões do backend; jamais tratá-la como produção ou servir na mesma origem autenticada sem auditoria e integração.

A revisão visual será aprovada antes da etapa de conexão de cada painel aos endpoints reais, preservando a aparência. Não mesclar esta PR em `main` ou implantar.
