# Aplicação local e tentativa Railway — 11/12/2026

Solicitação: aplicar nos ambientes local e Railway.

## Local: atualização carregada

- Destino conferido: localhost:55434, banco adtis_email_homologacao; aplicação http://localhost:3000.
- O catálogo já estava aplicado até 104_child_company_projection no início desta etapa. Nenhuma migração foi reaplicada.
- Backup lógico privado criado em `.local/backups/apply-performance-2026-12-12T02-07-20.330Z/database.dump` (2.122.253 bytes), com listagem do arquivo validada por pg_restore. A configuração local e a chave MFA existente também foram preservadas em arquivos privados. Não foi feita nova restauração desse backup; o ensaio anterior de banco descartável está documentado no relatório de implementação.
- Build integrado e tipagem dos dois projetos aprovados no diagnóstico completo anterior ao reinício.
- `npm run reload` concluído: Go, Node e worker reiniciados e prontos; PostgreSQL com TLS e catálogo conferidos.
- HTTP: página inicial 200; readiness 200/ready=true; health status=ok e tlsVerified=true; sessão sem autenticação retorna 401.
- Regressões de desempenho repetidas: dois testes aprovados, zero falhas, incluindo seis chamadas na abertura de Empresas com 35 encaminhadas e compartilhamento SSE.
- Diagnóstico rápido após aplicação: 3 OK, 1 AVISO, zero falhas. O aviso de e-mail permanece; não há homologação de entrega externa.

Evidências: `.local/application-update/backup.json`, `reload.log`, `diagnostic-before.log`, `diagnostic-after.log`, `performance-check.log`. Diagnóstico final: `.local/diagnostics/2026-12-12T02-09-16-285Z-2eb98d4d/report.json`.

## Railway: aplicação bloqueada pela conta

Os cinco serviços continuam Offline e sem deploy ativo nos projetos ADTIS-TESTES e ADTIS-Captacao.

A solicitação de backup manual foi recusada: o plano atual não oferece backup manual/agendado; o recurso exige Pro. Nenhum backup novo foi criado na Railway. Há um backup anterior listado para o serviço Postgres, de 09/12, mas o Core está configurado para postgres-0upu.railway.internal; esse backup não deve ser tratado como comprovação de recuperação do banco usado pelo Core.

A tentativa de reativação por redeploy foi recusada: **o período de testes da conta expirou e a Railway exige selecionar um plano para continuar**. A resposta informa que outras tentativas de deployment também serão recusadas enquanto isso não for resolvido. Não houve deploy, mudança de plano, alteração de variáveis, exclusão ou migração na nuvem. Os outros serviços não foram reativados após a recusa.

Próxima etapa necessária: regularizar o plano da conta Railway; depois confirmar o backup do banco correto, recuperar os serviços e publicar o código validado com o catálogo correspondente. Não foi comprado plano nem ativado recurso pago.

## Pendências que continuam abertas

- As três regressões anteriores de navegador continuam falhando no diagnóstico completo: expectativa antiga de Empresas, fluxo antigo de Ranking e tentativa de abrir Acompanhamento, atualmente bloqueado no próprio produto como Em desenvolvimento. Não foram mascaradas nem declaradas corrigidas.
- lsnADMIN ainda não tem TOTP confirmado e mantém a exceção de MFA. Não houve alteração de credencial ou requisito de login nesta aplicação.
- Configuração de webhook/entrega externa de e-mail, verificação do scanner e rotinas completas de backup ainda precisam de homologação operacional.
- Os 18 alertas de CSS existente continuam sem alteração ou supressão.
- A otimização da consulta geral de empresas e dos assets permanece uma etapa futura de desempenho.

A aplicação das duas otimizações locais foi concluída; isso não equivale ao encerramento de todas as pendências da auditoria.
