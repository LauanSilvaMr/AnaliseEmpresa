# ADTIS 2.0 — Provedores transacionais

A fila existente suporta `EMAIL_PROVIDER=resend`, `smtp` ou `brevo`. Escolha um provedor por worker; não há failover automático. Não troque o provedor enquanto houver mensagens de aceitação incerta. Não se presume cota gratuita ilimitada.

## Brevo (alternativa HTTPS)

Configure conta e remetente/domínio verificado. Exclusivamente no ambiente privado do servidor:

```dotenv
EMAIL_PROVIDER=brevo
BREVO_API_KEY=CONFIGURAR_NO_SERVIDOR
BREVO_FROM_EMAIL=acesso@dominio-verificado.example
BREVO_FROM_NAME=ADTIS
```

Mantenha a conexão isolada `app_worker`, `APP_ORIGIN` e `ADTIS_DELIVERY_KEY` existentes. O processo `npm run worker:delivery` efetua envios reais, portanto não deve ser iniciado para a fila real antes da autorização. A fila registra aceitação, não entrega na caixa de entrada. As APIs HTTPS usam modelo visual ADTIS; Resend também mantém texto simples. A Brevo documenta janela de idempotência de 30 minutos, sem garantia de deduplicação depois dela ou entre provedores. Confirme as cotas no painel do provedor.

Referências: https://developers.brevo.com/docs/send-a-transactional-email e https://developers.brevo.com/docs/heterogenous-versions-batch-emails.

Os testes usam respostas HTTP sintéticas. Ainda não há envio de notificações de todos os módulos por e-mail: esta entrega amplia os transportes dos fluxos de acesso e verificação já existentes. O teste externo será uma ação separada e autorizada.
