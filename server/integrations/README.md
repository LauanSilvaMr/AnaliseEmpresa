# Integrações do backend ADTIS

A entrega de e-mails transacionais está integrada em `server/integrations/resend.mjs`, selecionada por `EMAIL_PROVIDER=resend` e executada pelo worker `npm run worker:delivery`. A alternativa SMTP TLS continua disponível. O provedor confirma a aceitação da mensagem, não sua chegada à caixa do destinatário.

A configuração e os testes estão documentados em [BACKEND-EMAIL.md](../../docs/BACKEND-EMAIL.md). Nunca adicionar chaves no Git ou no navegador. O módulo `future-apis.mjs` permanece reservado exclusivamente à possível integração de identidade externa, sem permissão para conceder funções.

## Diagnóstico administrativo (fase 24)

Em Administração avançada > Diagnóstico, a rota GET /api/environment/integrations exige environment.read (escopo global interno). Os contadores são locais ao processo HTTP, reiniciam com o processo e medem somente chamadas aos três endpoints de cadastro, incluindo respostas de cache. Não são cotas comerciais nem prova de disponibilidade atual. A consulta não faz chamadas externas nem retorna valores de configuração, consultas ou erros brutos. O estado de e-mail indica somente presença de configuração neste processo; o worker pode estar em outro ambiente e deve ser homologado separadamente.

Google Forms, Microsoft Forms, Drive, Calendar e IA são explicitamente não implementados. Antes de habilitar IA externa: definir provedor e orçamento, autorização por operação, minimização de dados, política de retenção, fontes rastreáveis, confirmação humana e isolamento por empresa. O assistente não deve modificar avaliação DISEC, publicar resultados nem enviar informações externas automaticamente. Nenhuma chave deve ser armazenada no frontend ou no Git.
