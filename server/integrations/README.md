# Integrações do backend ADTIS

A entrega de e-mails transacionais está integrada em `server/integrations/resend.mjs`, selecionada por `EMAIL_PROVIDER=resend` e executada pelo worker `npm run worker:delivery`. A alternativa SMTP TLS continua disponível. O provedor confirma a aceitação da mensagem, não sua chegada à caixa do destinatário.

A configuração e os testes estão documentados em [BACKEND-EMAIL.md](../../docs/BACKEND-EMAIL.md). Nunca adicionar chaves no Git ou no navegador. O módulo `future-apis.mjs` permanece reservado exclusivamente à possível integração de identidade externa, sem permissão para conceder funções.
