# Integrações do backend ADTIS

Em **Administração Avançada → APIs e integrações**, contas com a permissão global `environment.read` podem consultar a configuração e o diagnóstico. Apenas o Super Administrador pode pausar ou reativar BrasilAPI, ViaCEP e Data Stone. A alteração exige autenticação recente e é registrada na auditoria. Os três serviços começam habilitados na migração 061.

O diagnóstico em `GET /api/environment/integrations` informa os resultados desta instância HTTP, incluindo respostas do cache. Os limites exibidos correspondem às requisições locais. O estado do worker vem do PostgreSQL, e os totais de entrega abrangem entradas vigentes da fila. O diagnóstico é passivo e omite valores de configuração, destinatários, consultas e erros brutos.

O worker usa o papel dedicado `app_worker` e o provedor configurado no serviço. O registro de aceite indica que Resend, Brevo ou SMTP aceitou a mensagem. A confirmação de recebimento é feita na caixa de homologação ou pelo acompanhamento do provedor. [Configuração do e-mail](../../docs/BACKEND-EMAIL.md)
