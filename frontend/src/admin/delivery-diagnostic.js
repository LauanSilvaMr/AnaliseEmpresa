// Only category codes are accepted; never render raw provider responses.
export function deliveryDiagnosticCopy(category) {
 const cases={
  HTTP_400:['Parâmetros rejeitados','Revise o contrato e o template da mensagem.'],
  HTTP_401:['Credencial rejeitada','Revise a chave privada configurada no worker.'],
  HTTP_403:['Envio não autorizado','Verifique domínio, remetente e permissões no provedor.'],
  HTTP_409:['Conflito de idempotência','Consulte o registro no provedor antes de reprocessar.'],
  HTTP_422:['Conteúdo rejeitado','Revise destinatário e conteúdo do template.'],
  HTTP_429:['Limite de envio atingido','Confira a cota e aguarde o intervalo indicado pelo provedor.'],
  DNS:['Falha de resolução DNS','Verifique o resolvedor e a conectividade do worker.'],
  CONNECTION:['Falha de conexão','Verifique rede e disponibilidade do provedor.'],
  TLS:['Falha na validação TLS','Verifique certificados e cadeia de confiança.'],
  TIMEOUT:['Tempo limite excedido','O aceite pode ser incerto. Consulte o provedor antes de reprocessar.'],
  NETWORK:['Falha de rede','Verifique conectividade e eventual aceite no provedor.'],
  INVALID_RESPONSE:['Resposta inválida do provedor','Consulte o registro no provedor antes de reprocessar.'],
  SMTP_REJECTED:['Rejeição SMTP','Revise o relay e sua política de envio.'],
  SMTP_AUTHENTICATION:['Autenticação SMTP rejeitada','Revise as credenciais privadas do relay.'],
  ACCEPTANCE_UNCERTAIN:['Aceite incerto sem reenvio automático','Consulte o provedor antes de autorizar novo envio.'],
  IDEMPOTENCY_EXPIRED:['Janela segura de reenvio encerrada','Consulte o provedor e solicite um novo envio autorizado.'],
  DECRYPTION:['Falha ao preparar a mensagem','Verifique a chave de entrega sem expor códigos ou segredos.'],
  PERSISTENCE:['Falha ao registrar o aceite','Consulte a fila e o provedor antes de reprocessar.'],
  LEASE_RELEASE:['Falha ao liberar o lease','Verifique a disponibilidade do banco e a recuperação do worker.'],
 };
 const value=cases[category]||(/^HTTP_5[0-9]{2}$/.test(category)?['Indisponibilidade do provedor','Acompanhe a nova tentativa e a disponibilidade do serviço.']:['Falha sem categoria conhecida','Consulte os registros sanitizados e o estado da fila.']);
 return {cause:value[0],resolution:value[1]};
}
