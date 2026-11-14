# Integrações futuras de acesso

`future-apis.mjs` reserva dois pontos, ambos `null`: `futureEmailApiTransport` e `futureAuthenticationApi`.

O transporte de e-mail poderá implementar `async transport(message)`, seguindo `server/smtp.mjs`. O worker continuará responsável por fila, lease, retry e confirmação. Hoje, `null` mantém SMTP; o ambiente sintético continua com sua caixa local explícita. Não preencher credenciais neste arquivo nem no frontend.

A autenticação externa está reservada e NÃO é chamada pelo login atual. Sua implementação futura deverá validar a identidade no servidor e vinculá-la ao principal existente. Permissões, aprovação, vigência, contexto e conta protegida continuam sob os controles locais. Não há bypass, login externo de exemplo ou chamada remota implícita.

Este módulo não é uma nova API pública nem uma configuração de produção. Não define provedor, URL ou segredo. Ambos os espaços podem ser implementados posteriormente sem substituir o fluxo atual.
