# E-mail transacional do ADTIS 2.0

O ADTIS envia convites, códigos de verificação e links de recuperação com o nome **SICE_WORKSPACE** no remetente, no assunto e no corpo. O endereço do remetente é o autorizado no provedor. O worker processa os pedidos automaticamente a partir da fila no PostgreSQL. A confirmação da aplicação indica entrada na fila. O aceite do transporte e o recebimento em uma caixa real são etapas distintas.

## Configurar o ambiente

Aplique o catálogo integral de migrações pelo procedimento de instalação ou atualização (até 078 nesta revisão). A migração 062 introduziu os recibos de entrega Resend. Uma instalação local nova criada com `npm run db:up` e `npm run db:bootstrap:local` prepara o papel `app_worker` e gera os segredos locais. Em uma instalação existente, o responsável pelo banco habilita o login de `app_worker` com uma senha dedicada. Em um terminal `psql` administrativo na instância de homologação, use `\password app_worker` se o papel ainda não tiver senha e habilite o login com `ALTER ROLE app_worker LOGIN`. Preserve as credenciais de instalações que já enviam e-mails.

| Configuração | Uso |
| --- | --- |
| `APP_ORIGIN` | Origem HTTPS exata e acessível aos destinatários, sem barra final. Para execução exclusivamente local, use o endereço da instância local. |
| `EMAIL_LOCAL_RECIPIENTS` | Com uma origem local (`localhost`, `127.0.0.1` ou `::1`), informe as caixas autorizadas, separadas por vírgula. Sem essa lista, o worker bloqueia o envio antes de chamar o provedor, salvo quando `EMAIL_LOCAL_ALLOW_ALL=1`. |
| `EMAIL_LOCAL_ALLOW_ALL` | Use `1` para permitir envio a todos os destinatários cadastrados na instalação local. Links com localhost abrem apenas no computador do servidor; para acesso remoto, configure uma origem pública HTTPS. Em produção, a origem local continua sendo recusada. |
| `ADTIS_DELIVERY_KEY` | Segredo de 64 caracteres hexadecimais. Use a mesma chave na API e no worker. Preserve-a enquanto houver mensagens na fila. |
| `DB_HOST`, `DB_PORT`, `DB_NAME` | Endereço, porta e nome do PostgreSQL de homologação ou da implantação autorizada. |
| `DB_WORKER_PASSWORD` | Senha do papel de entrega `app_worker`. A hospedagem com worker separado mantém esta senha no ambiente do worker. |
| `DB_CA_PATH` ou `DB_CA_CERT`, `DB_TLS_SERVERNAME` | CA do PostgreSQL e nome TLS, quando exigido pelo certificado. |

Escolha um provedor para cada ambiente. Cadastre a credencial e o remetente no gerenciador de segredos do serviço ou no arquivo privado `.env.local`.

| Provedor | Variáveis |
| --- | --- |
| Resend | `EMAIL_PROVIDER=resend`, `RESEND_API_KEY` e `RESEND_FROM` com um remetente autorizado. |
| Brevo | `EMAIL_PROVIDER=brevo`, `BREVO_API_KEY` e `BREVO_FROM_EMAIL` com um remetente autorizado. |
| SMTP | `EMAIL_PROVIDER=smtp`, `SMTP_HOST`, `SMTP_PORT` e `SMTP_FROM`. Configure `SMTP_USER` e `SMTP_PASSWORD` para servidores autenticados. Para STARTTLS, use `SMTP_SECURE=false` e `SMTP_STARTTLS=true`. Use `SMTP_CA_CERT` se necessário. |

## Diagnóstico local antes de enviar

Execute `npm run email:preflight` no ambiente do worker para conferir presença e formato dos parâmetros. A saída JSON contém somente nomes de parâmetros e estados; não mostra credenciais nem dispara mensagens. O comando também confere a dependência PostgreSQL e a configuração de certificados fornecida. Se houver um banco de homologação autorizado, `npm run email:preflight -- --database` verifica conexão TLS, papel app_worker e permissões das funções de entrega por consulta somente leitura. Não processa a fila. A disponibilidade do worker é observada separadamente pelo painel.

`CONFIGURED` significa apenas configuração sintaticamente válida; `CONTRACT_READY` significa que os contratos consultados estão disponíveis, não que o worker esteja ativo. A confirmação de entrega continua dependendo dos recibos do provedor e do teste externo autorizado. Um webhook Resend ausente é registrado separadamente porque a API HTTP e o worker podem usar ambientes distintos. Não copie os segredos do worker para o HTTP apenas para satisfazer o diagnóstico.

Execute `npm run test:email:preflight` para a suíte unitária local.

## Iniciar e acompanhar

Em homologação local, inicie a API e o worker juntos após configurar o provedor.

```bash
npm ci
npm run build
HOST=127.0.0.1 PORT=3000 APP_ORIGIN=http://localhost:3000 npm run start:with-email
```

Em hospedagem, inicie a API com `npm start` e a entrega como serviço independente com `npm run worker:delivery`. A configuração de origem e a chave de entrega devem coincidir entre os processos. Execute a entrega com a conta dedicada do banco. [Guia de hospedagem](HOSPEDAGEM-INTEGRADA.md)

Na interface, abra **Administração Avançada → APIs e integrações → E-mail transacional**. Use **Atualizar** para ver o último sinal do worker, a fila, as tentativas esgotadas e os últimos aceites e falhas. O sinal é atualizado durante o processamento e a cada 15 segundos em espera. Se o último sinal tiver mais de um minuto, a aba mostra **Sem sinal recente**.

Para homologar o recebimento externo, solicite acesso com uma caixa real que você controla. Registre o aceite do transporte, o recebimento e o nome **SICE_WORKSPACE** exibido na mensagem. Abra o link usando a origem de homologação e confirme o código de oito dígitos. Depois da verificação, a conta segue para aprovação administrativa. Repita com um convite e com recuperação. [Caso M34 do roteiro manual](HOMOLOGACAO-MANUAL.md#casos-que-dependem-de-infraestrutura)

Use o painel do provedor para acompanhar rejeições, devoluções e entregas. Guarde códigos, links completos e credenciais fora das evidências. As três consultas públicas podem ser ativadas ou pausadas na mesma aba pelo Super Administrador, com confirmação de senha e trilha de auditoria.


## Confirmações de entrega do Resend

Cadastre um webhook HTTPS no Resend apontando para `/api/webhooks/resend` na origem do ADTIS. Configure `RESEND_WEBHOOK_SECRET` exclusivamente no processo HTTP com a chave de assinatura fornecida pelo Resend. Selecione os eventos `email.sent`, `email.delivery_delayed`, `email.delivered`, `email.bounced`, `email.complained`, `email.failed` e `email.suppressed`. Use o relógio do host sincronizado. As mensagens do worker incluem a tag `adtis_transactional=1`.

O endpoint verifica a assinatura Svix no corpo bruto e aceita assinaturas emitidas há até cinco minutos, com a mesma tolerância para diferença futura. Vincula o evento ao ID retornado pelo Resend e atualiza o recibo somente quando o evento representa uma progressão válida. Na fila de comunicações078, recibos anteriores ao aceite são retidos e reconciliados no settlement; o contrato legado mantém503 quando ainda não consegue associar a mensagem, permitindo reenvio. Mensagens de outras aplicações e eventos de abertura são ignorados. O banco guarda o ID, o vínculo interno, o estado e as datas. O worker remove os recibos com mais de 30 dias. Não guarda o corpo do webhook, o e-mail do destinatário ou os motivos enviados pelo provedor na tabela de recibos.

O monitor distingue aceite, entrega adiada, entrega ao servidor do destinatário, devolução, reclamação, supressão e falha. Para Brevo e SMTP, a confirmação disponível é o aceite do transporte. A leitura na caixa de homologação continua dependendo do acesso autorizado ao destinatário. A migração converte o antigo estado de entrega em aceite porque os envios anteriores não tinham recibos.

Em banco descartável, execute `npm run test:email:isolated` para conferir os estados do worker, o webhook assinado e a jornada de verificação. O teste usa um transporte sintético em memória.

### Validação da CA no preflight

O comando `npm run email:preflight` verifica a estrutura de todos os certificados PEM configurados para o PostgreSQL e, quando SMTP estiver selecionado, `SMTP_CA_CERT`. A precedência é `DB_CA_CERT`, `DB_CA_PATH` e, na ausência de ambos, `.local/certs/server.crt` quando existente. A ausência de CA personalizada não impede a cadeia de confiança padrão. Certificados vazios, incompletos ou malformados são sinalizados por nome de parâmetro, sem valores. Essa verificação não comprova vigência, cadeia de confiança do servidor, conectividade ou entrega; use `-- --database` para testar a sessão TLS do worker em homologação autorizada.

### Aceite SMTP e encerramento

A resposta 250 após DATA confirma o aceite pelo relay SMTP, não a entrega na caixa postal. Uma falha posterior de QUIT não é motivo para reenviar a mensagem. Na fila de comunicações078, uma tentativa com aceite incerto fica em quarentena para evitar repetição automática; o contrato legado mantém sua política própria. O Message-ID estável não garante deduplicação pelo servidor destinatário. Teste local: `node --test tests/smtp-acceptance.test.mjs`.
