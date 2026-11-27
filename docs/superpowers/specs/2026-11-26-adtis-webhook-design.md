# ADTIS ID — histórico de entrega Resend

Continuação autônoma da tarefa 7 da missão aprovada. Implementação na arquitetura PostgreSQL/outbox existente, sem novo serviço, envio externo ou mudança de DNS.

O endpoint atual verifica assinatura sobre bytes brutos, mas descarta svix-id e só conserva o estado final da mensagem. Eventos anteriores ao aceite do worker retornam 503. A função 062 também ignora eventos mais antigos mesmo quando representam maior gravidade, perdendo um bounce recebido fora de ordem.

Decisão técnica: persistir um registro mínimo por svix-id com SHA256 do corpo assinado, UUID da mensagem, estado, horários e resultado. Não persistir destinatário, assunto ou corpo. Mesmo ID/hash é replay sem efeito; mesmo ID/outro hash é conflito. Assinatura inválida não persiste. Apenas eventos transacionais reconhecidos e recentes entram no histórico. Retenção de 30 dias com limpeza limitada pelo heartbeat existente.

Alternativas: continuar dependendo do retry do provedor mantém a corrida com o worker e não fornece histórico; uma fila externa adiciona infraestrutura desnecessária. Uma caixa de entrada durável no PostgreSQL reutiliza os papéis e transações existentes e permite confirmar 200 somente depois do commit.

Eventos sem recibo do transporte ficam pendentes. Inserção do recibo aplica pendências atomicamente; ambas as entradas serializam por mensagem, com locks antes da inserção. Estado agregado nunca regride: reclamação/supressão/bounce prevalecem sobre entrega, entrega sobre falha/atraso/aceite, independentemente da ordem de chegada. O histórico distingue aplicado/ignorado/pendente. Não altera aprovação, ativação ou validade do OTP.

Somente o endpoint assinado, através de função restrita ao app_api, registra eventos. Tabelas sem acesso direto por papéis de runtime, RLS forçada e funções auxiliares privadas. Monitor administrativo mostra apenas contagens e horários agregados com environment.read. Registro de evento não concede permissão de negócio.

Plano RED→GREEN: teste HTTP assinado de entrega antes do aceite, replay concorrente, ID conflitante, evento fora de ordem, assinatura alterada/expirada, eventos ignorados, grants privados e limpeza; migração aditiva 070 nos dois instaladores; integração no endpoint e monitor existente; regressão de e-mail e suíte principal; paridade PG16/18; commit/push na branch autorizada. Homologação pública continua bloqueada por domínio, endpoint HTTPS e segredo operacional ausentes.

Referências oficiais consultadas via Context7: https://resend.com/docs/webhooks/create-webhook e https://resend.com/docs/webhooks/verify-webhooks-requests. Prevalece a verificação dos bytes brutos; não aplicar o exemplo de reserialização JSON nem armazenar eventos brutos sugeridos genericamente pela skill de e-mail.
