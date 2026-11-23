# ADTIS 2.0 — Backend sem frontend e e-mails reais

## Estado desta branch

A branch `feat/adtis-v2-backend-only-email-resend` substitui o frontend anterior por **nenhuma interface**: foram removidos `src/`, `public/`, `index.html`, `vite.config.js` e a compilação da prévia. O servidor continua sendo uma API Node.js, com PostgreSQL, identidade, permissões e DISEC preservados. `npm start` **não abre mais um dashboard**: apenas inicia os endpoints HTTP da API, até o novo frontend ser entregue.

A versão com frontend pode ser recuperada na branch `feat/adtis-v2-layout-integrado`. Nenhum banco já implantado foi alterado nesta operação remota.

## Envio verdadeiro pela API Resend

O backend já tinha geração criptográfica e validação de códigos de oito dígitos, validade configurável (5 a 30 minutos), limitação de tentativas e uma fila durável de envio. Agora a fila dispõe de um transporte HTTP real para a Resend, além de preservar SMTP TLS. A migração `041_verified_self_registration` também exige o código em cadastros públicos. A migração `040_company_relationships` é cumulativa e continua preservada.

**Preparação externa obrigatória:** criar conta em [Resend](https://resend.com), verificar seu domínio remetente (DNS de autenticação), gerar uma chave API com escopo de envio e configurar o ambiente seguro do servidor. A Resend não envia e-mail real arbitrário sem credenciais válidas e um endereço remetente autorizado.

Valores necessários em `.env.local` (não versionar nem enviar em chat):

```dotenv
EMAIL_PROVIDER=resend
RESEND_API_KEY=re_COLOQUE_SUA_CHAVE_AQUI
RESEND_FROM=ADTIS <acesso@SEU-DOMINIO-VERIFICADO.com.br>
APP_ORIGIN=https://seu-dominio-adtis.com.br
ADTIS_DELIVERY_KEY=COLOQUE_64_CARACTERES_HEXADECIMAIS_ALEATORIOS
ADTIS_EMAIL_CODE_TTL_MINUTES=10

# Manter sua conexão PostgreSQL já existente e segura:
DB_HOST=seu-host-postgres
DB_PORT=5432
DB_NAME=adtis
DB_APP_PASSWORD=CONFIGURAR_SOMENTE_NO_SERVIDOR
DB_AUTH_PASSWORD=CONFIGURAR_SOMENTE_NO_SERVIDOR
DB_WORKER_PASSWORD=CONFIGURAR_SOMENTE_NO_SERVIDOR
```

A chave `ADTIS_DELIVERY_KEY` **não pode ser trocada enquanto houver convites/códigos aguardando entrega**, pois protege seus segredos criptografados em repouso. O banco da fila exige o papel isolado `app_worker`, com login e senha próprios e conexão TLS. O worker não usa a conta de administrador nem a conexão `app_api`.

Para iniciar apenas a API:

```bash
npm ci
npm run build
APP_ORIGIN=http://127.0.0.1:3000 npm start
```

O comando `npm run build` agora verifica a sintaxe do backend e **não** recria o frontend. Em um segundo processo, com o banco e a configuração de envio disponíveis:

```bash
npm run worker:delivery
```

Isso inicia a leitura da fila e efetua as chamadas reais à Resend. A API retorna `{"queued":true}` quando um pedido foi aceito para processamento; isso **não equivale** à entrega da mensagem ao destinatário. O worker registra sucesso somente quando a Resend confirma que aceitou a requisição, com resposta válida. Para acompanhar bounces e entregas na caixa do destinatário, verifique o painel/eventos da Resend.

Sem `RESEND_API_KEY` válida e `RESEND_FROM` aprovado, o transporte se recusa a iniciar: nenhum código ou link deve ser exibido como enviado sem uso de um provedor real. O ambiente de testes sintético usa sua própria caixa local por design, sem enviar e-mails externos.

## Fluxos existentes

- Solicitações públicas: `POST /api/identity/register` aceita nome/e-mail, cria um código de oito dígitos cifrado para entrega, exigindo verificação antes da ativação. Resposta não enumera contas existentes.
- Convites emitidos por administradores autorizados: geram código cifrado, vinculam remetente e destinatário e aguardam a entrega real pelo worker.
- A confirmação permanece em `POST /api/identity/verify-email`: o backend compara o verificador HMAC sem armazenar o código em texto puro. A verificação não concede permissões automaticamente.
- A conta de cadastro público continua **suspensa até aprovação administrativa**. A migração exige prova no PostgreSQL mesmo que um cliente tente contornar a API HTTP.
- A recuperação existente envia link de acesso (não novo código de oito dígitos), usando o mesmo provedor externo.

**Frontend removido:** as URLs com `/#acesso/...` não podem ser usadas no navegador até que o novo frontend receba a tela de confirmação. O backend e os endpoints continuam disponíveis; não declarar o fluxo visual completo antes da reconstrução.

## Testes sem e-mail externo e sem modificar seu banco

```bash
npm ci
npm run build
npm test
docker pull postgres:18-bookworm
npm run test:email:isolated
```

O teste com banco descartável inicializa uma instalação PostgreSQL 18 sem rede, aplica as migrações e verifica criação, encriptação, confirmação obrigatória, código errado e ativação condicionada à aprovação. O teste do transporte usa uma resposta HTTP simulada para validar os dados e cabeçalhos: **isso não representa um e-mail real entregue**.

## Antes de usar em produção

É indispensável verificar o domínio na Resend, armazenar as chaves e senhas apenas em variáveis privadas de ambiente, configurar o worker com reinício automático, preservar backups e restaurabilidade, auditar logs do provedor sem expor códigos e testar envio para uma conta de e-mail de sua propriedade. Os testes desta branch não executam envio externo real porque não foram fornecidas credenciais de Resend, o que é intencional.

Sem frontend ativo, não publicar a plataforma como site para usuários finais. A branch não deve ser mesclada na `main` antes de receber e homologar o novo frontend.
