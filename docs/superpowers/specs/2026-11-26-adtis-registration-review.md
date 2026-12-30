# Dados para análise administrativa de cadastro

Lacuna: registrations067 já devolve perfil declarado, protocolo e consentimento, mas projectRegistrations descarta esses campos. O diálogo de decisão apresenta somente nome. A fila também trata toda solicitação incompleta como e-mail pendente, mesmo quando o OTP já foi verificado.

Evoluir o contrato/lista existentes, sem novo subsistema, perfil ou permissão. Migração073 envolve identity.registrations e agrega somente status/datas de prova e entrega, versões de termos/privacidade; nunca digest, token, código, ciphertext ou verificador. Preserva checagens account.read + superadmin.manage, limite100, filtro e ordenação. Auxiliar renomeada privada.

Gestão de Pessoas conserva componentes/estilos. Projetar metadados autorizados na solicitação. Distinguir e-mail pendente, segurança pendente e análise pendente sem mudar máquina de estados persistida. Detalhes acessíveis em qualquer fase e antes da decisão: identidade, protocolo, fonte, telefone/organização/finalidade declarados, verificação/entrega, datas/consentimento/versões, decisão/responsável/justificativa. Valores ausentes devem ser explicitamente não registrados. Dados declarados não equivalem a comprovação; aprovação e atribuição de permissões continuam separadas.

Não permitir decisão enquanto sem credencial/consentimento. Não altera aprovação existente nem cria acesso automático. Escapar todo conteúdo não confiável. Fechar detalhe ao navegar/trocar autorização conforme mecanismo atual. Filtros e leiaute móvel preservados.

Aceite: cadastro via HTTP real prova evolução PENDING→VERIFIED→CONSUMED e consentimento/versões; leitor sem permissão continua negado; lista não contém segredos. Chromium abre dados antes do OTP, diferencia segurança pendente, confirma perfil no diálogo real, aprova com senha e consulta histórico preservado em desktop/celular. Testes de cadastro e segurança anteriores continuam passando.


Refinamento validado em revisão: abertura usa geração cancelada por clique de navegação/ação e confere sessão, slot, página ativa e registro real após consulta. Reconstrução do cartão na mesma aba não cancela por si só a consulta autorizada; descartes por troca de aba/conta continuam obrigatórios. Testes de negativa usam resposta real da API via route.fetch/fulfill, porque Cookie não pode ser substituído por route.continue. Referências oficiais consultadas por Context7: https://playwright.dev/docs/api/class-route e https://www.postgresql.org/docs/current/functions-aggregate.html. A073 preserva a sequência recebida da função anterior com ordinality/ORDER BY; não cria nova paginação.
