# ADTIS 2.0 — Integração do frontend oficial ao backend (23/11/2026)

**Branch:** `feat/adtis-v2-layout-zip-review` · [PR #5](https://github.com/LauanSilvaMr/AnaliseEmpresa/pull/5). A `main` não foi modificada.

## Aplicação que já está no GitHub

A pasta `frontend/` contém as cinco páginas do ZIP aprovado com aparência preservada. A compilação integrada usa `frontend/tools/build.mjs`, publica as páginas e seus arquivos em `dist/` e grava o marcador de segurança `.adtis-build.json`. **O comando `npm start` passa a servir a interface e a API no mesmo endereço**. Não há dependência dos componentes React/Vite antigos.

O script adicional `frontend/src/integrations/live.js` liga as páginas à mesma sessão autenticada (cookie HttpOnly), sem revelar segredos da Resend ou do PostgreSQL no cliente.

## Executar no Debian

Se o clone foi feito com `--single-branch`, execute:

```bash
cd ~/adtis2-teste
git remote set-branches --add origin feat/adtis-v2-layout-zip-review
git fetch origin
git switch --track origin/feat/adtis-v2-layout-zip-review
```

Se já está nessa branch: `git switch feat/adtis-v2-layout-zip-review && git pull --ff-only`.

Para a integração real com um banco PostgreSQL **já configurado, migrado e autorizado**:

```bash
npm ci
npm run build
APP_ORIGIN=http://127.0.0.1:3000 npm start
```

Abrir **http://127.0.0.1:3000/** (não trocar por `localhost` se `APP_ORIGIN` é `127.0.0.1`). Faça login com um usuário existente. A sessão usa as mesmas regras de permissões do backend. É necessário configurar `.env.local` com `DB_HOST`, `DB_PORT`, `DB_NAME`, `DB_APP_PASSWORD`, `DB_AUTH_PASSWORD` e TLS corretos. Se aparecer `Banco recusado: connection`, a conexão está faltando; o layout não substitui o banco.

**Não execute `npm run db:seed` nem migrações num banco com dados sem backup e plano aprovado.** O app não cria tabelas de produção automaticamente. A migração de e-mail `041_verified_self_registration` e a de relacionamento `040_company_relationships` foram validadas em banco descartável.

## Funcionalidades ligadas ao backend

| Módulo | Integração desta branch | Limites |
|---|---|---|
| Login | `POST /api/auth/login`, `GET /api/session`; cookie HttpOnly | Necessita conta real ativa |
| Visão Geral | `GET /api/startups`, `GET /api/metrics`, `GET /api/v2/ranking` | Sem série temporal real suficiente, não fabrica evolução |
| Cadastro no dashboard | Formulário oficial cria por `POST /api/startups`, usando CNPJ e perfil obrigatórios | Cadastro bloqueado para perfil não autorizado; dados validados no servidor |
| Central de Análises | Mostra empresas e estados reais, sem notas inventadas | Transições DISEC e edições originais do ZIP ainda bloqueadas |
| Ranking | `GET /api/v2/ranking`; usa apenas resultados oficiais classificados | Não exibe ranking sem permissão |
| Gestão de Pessoas | Contas, solicitações, equipes e auditoria via APIs autenticadas; aprovação/rejeição do cadastro e suspensão/reativação via POST com justificativa | Gestão completa de permissões e convites do ZIP ainda exige adaptação, portanto está bloqueada |
| Acompanhamento 360° | Empresas e pendências reais; mensagens e oportunidades por empresa via `GET/POST /api/workflow/startups/:id/...` | Atividades, evidências, uploads, reuniões, relatórios e demais edições do protótipo não persistem e estão bloqueados na visualização autenticada |
| E-mails | Worker separado com Resend HTTPS ou SMTP TLS, códigos seguros e verificação no PostgreSQL | Só envia de verdade com `RESEND_API_KEY`, remetente verificado, credenciais do worker; não foi testado envio para caixa externa |

**Importante:** esta integração é funcional para os fluxos listados, não é uma afirmação de que todos os botões das cinco páginas foram implementados. Qualquer operação demonstrativa restante não pode ser considerada gravação real. A autorização e a verificação de código são feitas no backend, não confiadas apenas ao HTML.

## Testes

```bash
npm run build
npm test
docker pull postgres:18-bookworm
npm run test:ui:isolated
npm run test:email:isolated
```

Esses testes usam PostgreSQL **descartável isolado**, sem interferir no seu banco. O teste `test:ui:isolated` verifica a entrega das cinco rotas HTML, da ponte de integração, a recusa a leitura sem sessão e a leitura autorizada de empresas/métricas/ranking com PostgreSQL.

Para ver **somente a prévia original do ZIP** sem PostgreSQL, continue usando `npm run frontend:review` e http://127.0.0.1:4173/. Essa prévia mantém dados fictícios e não deve ser confundida com o app real na porta 3000.

## GitHub

Todas as alterações foram commitadas e enviadas à branch de reconstrução. A PR #5 é rascunho para revisão; não mescle nem faça deploy em produção antes de homologar dados, acessos, operações pendentes e entrega externa de e-mail.
