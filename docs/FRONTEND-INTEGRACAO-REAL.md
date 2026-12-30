# Homologação local — branch de conclusão funcional

Branch: `feat/adtis-v2-functional-completion-superpowers`. Não usar seed ou bootstrap em banco existente.

## Instalações anteriores e erro TLS/28P01

O ambiente local usa o nome de contêiner `adtis-postgres`, volume `adtis_pgdata` e porta de loopback 55432. O comando `npm run db:up` recusa reutilização automática se o contêiner pertence a outra pasta, se faltam as credenciais/certificados originais ou se o volume existe sem seu contêiner. Não remove nem altera esses recursos.

Inspecione sem exibir segredos:

```bash
docker ps -a
docker inspect adtis-postgres --format '{{range .Mounts}}{{println .Source "->" .Destination}}{{end}}'
docker exec adtis-postgres psql -U adtis_bootstrap -d adtis -c 'SELECT version FROM adtis.schema_migration ORDER BY version DESC LIMIT 5;'
```

Se o banco anterior já estiver inicializado, reutilize somente a configuração original autorizada, incluindo o CA TLS correto, e execute `npm run db:check` antes de iniciar a aplicação. Não gere novas senhas para esse banco. Não copie arquivos de credenciais para o Git; não exponha seu conteúdo em logs ou chats. A utilização de um banco operacional existente não é isolamento de homologação.

Para uma instalação realmente nova, sem esses recursos Docker preexistentes, use `npm ci`, `npm run db:up` e o bootstrap abaixo. Para testes automatizados isolados, utilize `npm test` e `npm run test:ui:isolated` (PostgreSQL descartável; não usa o banco local).

## Atualizar e executar a interface

```bash
git switch feat/adtis-v2-functional-completion-superpowers
git pull --ff-only
npm ci
npm run db:check
npm run build
AUTH_MODE=admin ADTIS_V2_ENABLED=true DEMO_MODE=false APP_ORIGIN=http://127.0.0.1:3000 HOST=127.0.0.1 npm start
```

A consulta BrasilAPI é automática ao completar um CNPJ numérico válido; revise os campos antes de salvar. O cadastro manual permanece disponível. A consulta por CEP continua assistida. A disponibilidade externa não é demonstrada por fixtures sintéticas.

---

## Correção do primeiro banco local (erro LSN_BASELINE_PRECONDITION)

Se o `npm run db:up` acabou de criar um PostgreSQL 16 local vazio e `npm run db:migrate` falhou em `LSN_BASELINE_PRECONDITION: active original lsnADMIN required`, **não execute seed e não edite a migração 014**. O motivo é a pré-condição de segurança: o superadministrador original precisa ser criado entre as migrações 013 e 014.

Existe um inicializador separado, **apenas para banco local novo sem nenhum usuário ou empresa**, que verifica contêiner, volume, porta de loopback, TLS e ausência de dados antes de modificar o banco. Ele recusa bancos já migrados, de produção, externos ou não vazios.

```bash
cd ~/adtis2-teste
git switch feat/adtis-v2-layout-zip-review
git pull --ff-only origin feat/adtis-v2-layout-zip-review
read -rsp 'Escolha uma senha forte para lsnADMIN (não aparece): ' ADTIS_ADMIN_PW
echo
printf '%s' "$ADTIS_ADMIN_PW" | npm run db:bootstrap:local
unset ADTIS_ADMIN_PW
npm run db:check
npm run build
AUTH_MODE=admin ADTIS_V2_ENABLED=true APP_ORIGIN=http://127.0.0.1:3000 npm start
```

Defina senha inédita com ao menos 16 caracteres, letras e números. **Não envie a senha ao chat ou ao GitHub.** A senha será armazenada no PostgreSQL somente como hash `scrypt`. O `lsnADMIN` é o nome de usuário para entrar na plataforma na porta 3000.

Este inicializador aplica migrações 001–013, insere o administrador original, executa as 014–041, ativa a identidade V2 e cria **metodologia DISEC inicial sem nenhuma empresa fictícia**. Ele não é reexecutável após o sucesso e não substitui o mecanismo de migração normal de bancos existentes.

Para bancos operacionais já em uso, **não** use esse comando: faça backup, inspecione o schema e aplique somente as migrações apropriadas ao histórico existente.

---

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
