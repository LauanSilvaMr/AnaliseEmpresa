# ADTIS 2.0 — Mensagens, Engajamento e Oportunidades (perfil 360°)

## Entrega

A carteira de Acompanhamento Empresarial 360° passa a disponibilizar três áreas integradas ao PostgreSQL, sem dados de demonstração na aplicação integrada.

| Área | Comportamento | Quem acessa |
| --- | --- | --- |
| Mensagens | Conversa por empresa, histórico de até 100 mensagens recentes, autoria, envio persistido e atualização periódica da tela a cada 8 segundos | Equipe interna com `workflow.read` para leitura e `workflow.manage` para envio; empresa com `enterprise.workflow.read` e `enterprise.workflow.write` respectivamente, no contexto e vínculo ativos da empresa |
| Engajamento | Indicadores reais de tarefas, reuniões, interações, mensagens e oportunidades, com histórico das 25 atividades recentes | Equipe interna com `workflow.read` para a empresa |
| Oportunidades | Cadastrar oportunidade/parceiro, data prevista, etapa; alterar a etapa com motivo e histórico de transições; revisão otimista | Equipe interna com `workflow.read` para consulta e `workflow.manage` para mutações |

O acesso a uma startup específica também respeita a restrição de carteira e os vínculos das permissões no PostgreSQL. O backend não confia apenas nos botões da interface.

### Regras de acesso e dados

- A migração `db/040_company_relationships.sql` adiciona três tabelas `workflow.company_message`, `workflow.company_opportunity` e `workflow.opportunity_event`.
- Cada tabela usa RLS forçada, sem permissões diretas de consulta ou gravação pelo papel da API.
- Leituras e gravações são realizadas por funções SQL de escopo empresarial autenticado. Ações de escrita possuem chave de idempotência, eventos de segurança e confirmação transacional. Mudar permissões impede o replay de requisições anteriores.
- O chat usa consulta periódica por HTTP. **Ainda não implementa WebSocket, confirmação de leitura, anexos ou notificações push**.
- As métricas de engajamento são contagens dos registros persistidos, não um escore calculado ou classificação DISEC. Os valores dos últimos 30 dias dependem do carimbo de criação dos respectivos registros.
- Oportunidades não possuem acesso externo neste estágio. A empresa vê somente as mensagens em seu contexto.

### Endpoints da API autenticada

```text
GET  /api/workflow/startups/:id/messages
POST /api/workflow/startups/:id/messages
GET  /api/workflow/startups/:id/engagement
GET  /api/workflow/startups/:id/opportunities
POST /api/workflow/startups/:id/opportunities
POST /api/workflow/startups/:id/opportunities/:opportunityId/state
```

Criação de oportunidade: JSON `{"title":"Piloto de diagnóstico","partner":"Instituição","description":"...","dueOn":"2027-02-20"}`. Mudança de etapa: JSON `{"stage":"CONTACT","revision":1,"reason":"Contato inicial com a instituição"}`. As etapas válidas são `IDENTIFIED`, `CONTACT`, `NEGOTIATION`, `WON` e `LOST`. Mudanças de etapa exigem justificativa e versão atual. Mensagens usam `{"body":"Texto da mensagem"}`. As escritas são autenticadas e exigem `Idempotency-Key`, enviada automaticamente pela interface.

## Como verificar sem acessar seu PostgreSQL atual

No checkout da branch `feat/adtis-v2-layout-integrado`, com Node.js 22.13+, npm e Docker funcionando:

```bash
npm ci
npm run test:portfolio
docker pull postgres:18-bookworm
node scripts/test-v2-disposable.mjs --company-only
```

O comando de integração cria um PostgreSQL sem rede e sem volume persistente, aplica as migrações numa instalação sintética, testa HTTP + SQL, revogação de permissões, isolamento entre empresas, replay e histórico, e elimina o contêiner ao concluir. Não reutiliza `.env.local` nem um banco de dados existente. A automação também testa a compilação e as telas em 1366 e 390 pixels com respostas de visualização simuladas, não com produção.

## Atualizar uma instalação real já configurada

**Não execute migrações antes de fazer um backup restaurável e revisar a instalação existente.** O banco real do usuário não foi acessado nem modificado por esta entrega. Depois de validar backup e credenciais, em ambiente de homologação e preservando `.env.local` e certificados:

```bash
npm ci
npm run db:migrate
npm run db:check
npm run build
APP_ORIGIN=http://localhost:3000 npm start
```

Abra `http://localhost:3000` (ou a URL correspondente à origem configurada). A migração `040` é cumulativa, não apaga startups, análises DISEC ou dados anteriores. Não execute `db:seed` na base operacional.

## Pendências antes de publicar

- Validar fluxo com pessoas e contas reais em uma homologação segura, sem informações sigilosas e sem alterar o servidor de produção.
- Confirmar requisitos de retenção e privacidade de mensagens, eventual moderação e notificações, e operação de chat em tempo real se necessário.
- Comparar as telas com os HTMLs de referência, reconciliar a autenticação da branch mais recente e revisar deploy, observabilidade e backups.
- O PR permanece como rascunho; nenhuma alteração foi integrada à `main` ou publicada na hospedagem.
