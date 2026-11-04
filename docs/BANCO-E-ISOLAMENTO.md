# Banco e isolamento — estado da implantação

## Objetivo confirmado

Conectar um PostgreSQL hospedado ao site publicado. **A conexão de produção ainda não foi estabelecida**: o Supabase está disponível como integração, mas ainda precisa ser adicionado e autorizado nesta conversa. Nenhum projeto hospedado foi criado, nenhuma região foi escolhida e nenhum custo externo foi contratado.

O PostgreSQL local continua sendo um ambiente de desenvolvimento com dados fictícios. Seus resultados não certificam a configuração de produção.

## Implementado e verificado no desenvolvimento

- PostgreSQL 16 em contêiner com volume persistente, porta 55432 publicada somente em 127.0.0.1.
- Cliente com CA explícita, verificação do certificado e TLS 1.3 observado na conexão.
- API autenticada como app_api, sem superusuário, bypass de RLS, criação de bancos/papéis, replicação ou participação em outros papéis.
- Estruturas e funções do schema adtis pertencem a app_migrator, sem login. O bootstrap prepara os papéis e executa o DDL via SET LOCAL ROLE app_migrator; a permissão temporária para criar schema é revogada ao final.
- O papel de migração continua privilegiado sobre seus objetos e só deve ser ativado no fluxo de implantação. NOLOGIN impede uso como credencial de uma aplicação.
- app_worker e app_leitor ficam reservados, sem login ou privilégios operacionais nesta fase. A existência deles não representa fila ou réplica de relatórios implantada.
- RLS habilitado e forçado em oito tabelas: startup, analysis, score, red_flag, analysis_comment, audit_event, idempotency_record e outbox_event.
- Outbox valida o autor da transação e nega inserções sem contexto autorizado.
- API sem permissão para criar estruturas, promover usuários ou alterar/apagar auditoria.
- Timeouts de 5s por consulta e 10s para transação ociosa; papel de API limitado a 20 conexões, pool a 8.
- Funções sem EXECUTE para PUBLIC; defaults das funções de migração também restritos.
- Regressões de API/RLS e de arquivamento passaram após a transferência de propriedade.

A aplicação não implementa isolamento entre múltiplas organizações; este é um workspace ADTIS único. RLS protege os papéis, atribuições e registros previstos no domínio, e não substitui autenticação da API.

## Como verificar

```sh
npm run db:migrate
npm run db:check
npm run test:integration
```

`db:check` usa a mesma credencial da API e inspeciona o catálogo de permissões, a conexão TLS atual, RLS, triggers, limites e versões. Salva um relatório sem credenciais em `.local/database-verification.json`. A API recusa iniciar se os controles obrigatórios falharem; falta de verificação não é considerada sucesso.

O endpoint administrativo `GET /api/environment/database` devolve o diagnóstico do banco conectado à API. Não expõe host, string de conexão, senha, certificados privados ou mensagens SQL. Falha de conexão produz estado `unavailable` com mensagem sanitizada.

No site estático, **Configurações → Banco e isolamento** apresenta o estado de produção como pendente e, separadamente, a última evidência do desenvolvimento. O botão atualiza as informações dessa publicação; não consulta um PostgreSQL de produção inexistente. O relatório pode ser baixado sem segredos.

## Etapas dependentes da conexão ao Supabase

1. Adicionar e autorizar a integração Supabase na conta do usuário.
2. Inspecionar os projetos acessíveis e escolher um projeto dedicado. Confirmar região, residência dos dados e limites do plano antes de contratar infraestrutura nova.
3. Verificar a versão do PostgreSQL, privilégios disponíveis e estratégia de migração. Não executar o bootstrap de desenvolvimento contra um serviço gerenciado sem adaptar e validar os privilégios permitidos pelo provedor.
4. Preparar uma API de produção com autenticação real do administrador e comunicação HTTPS pelo servidor. O site atual é estático; o servidor Node local usa TCP e não pode ser publicado diretamente no runtime Sites.
5. Guardar credenciais em segredos do runtime; nunca no bundle do navegador, no Git ou em campos de configuração da interface. Não pedir para colar senhas nesta conversa.
6. Aplicar migrações revisadas no projeto de destino, sem importar dados fictícios automaticamente. Separar ambientes e credenciais; nenhum dado real é copiado para homologação/desenvolvimento.
7. Testar acesso autorizado/negado, persistência após recarga, isolamento e TLS no destino; só então liberar as gravações reais e marcar a conexão como verificada.

Backups, restauração, réplica/failover, MFA e observabilidade de produção continuam pendentes. A verificação do banco local não atesta esses serviços.
