# Operação dos alertas internos e preparação de produção

Escopo atual: sem comunicação, novos e-mails, Captação ou Questionários. Não iniciar worker:delivery.

## Alertas internos
O PostgreSQL tem a função workflow.process_deadlines() (migração 026). O processo `npm run worker:deadlines` chama a função com a conta app_worker, conexão TLS e intervalos serializados. Ele materializa alertas de tarefas, documentos, metas, reuniões e reavaliações próximas/vencidas. A chave única por tipo/alvo/prazo/fase impede duplicação; a RLS decide a leitura. Não envia e-mails. Ativar apenas em ambiente autorizado, com DB_HOST, DB_NAME, DB_WORKER_PASSWORD e configuração TLS existente. Não utilizar superusuário para o processo.

## Checklist antes da implantação
- Fixar commit e revisar a PR em rascunho; não implantar automaticamente.
- Validar configuração de APP_ORIGIN, AUTH_MODE=admin, ADTIS_V2_ENABLED e TLS. Segredos fora do repositório.
- Fazer backup consistente do PostgreSQL e dos objetos privados em janela operacional controlada; registrar versão do schema e checksums. Proteger backup e chave de entrega separadamente, com acesso restrito.
- Restaurar somente em destino descartável e isolado, nunca sobrescrever a base operacional. Conferir contagens, integridade referencial, autenticação, permissões, RLS, arquivos e avaliações publicadas. Não declarar recuperação verificada antes do exercício.
- Testar scanner ClamAV real e permissões dos diretórios privados. Os testes de navegador com scanner sintético não comprovam inspeção real.
- Executar npm test, npm run build e npm run test:ui:isolated; conferir toda a matriz de perfis. Registrar latência e teste de carga em ambiente de homologação antes de definir capacidade.
- Em caso de regressão, interromper rollout e reverter código conforme compatibilidade do schema; não apagar registros ou reexecutar bootstrap no banco existente.
