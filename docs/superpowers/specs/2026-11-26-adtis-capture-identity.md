# Captação com identidade institucional supervisionada

Continuação da missão: nova identidade exige domínio institucional, OTP de oito dígitos, consentimento e revisão, independentemente do canal. Contas já existentes e contatos comerciais permanecem preservados.

Causa comprovável: captacao.register_prospect cria convite somente por link e accept_access_020 cria conta ACTIVE. A fila de revisão 039 registra CAPTURE, mas seu wrapper suspende apenas selfRegistration. O novo usuário pode entrar enquanto a revisão continua pendente.

Decisão: reutilizar integralmente o cadastro inline 067. POST captacao/register passa a exigir slug e os mesmos dados de perfil do cadastro, retornando a mesma continuação opaca. Página de acesso existente aceita contexto público de campanha, conserva-o em memória e usa o mesmo OTP, consentimento e protocolo. Não criar sistema de autenticação paralelo. O vínculo de participante é registrado ao confirmar cadastro, mas a conta permanece inativa até revisão autorizada; vínculo não concede papel ou permissão.

Alternativas descartadas: remendar somente ACTIVE preserva o bypass de OTP/consentimento; duplicar o cadastro na captação cria contratos divergentes. Novos convites antigos da captação devem orientar cadastro institucional. Principal existente pode continuar recebendo convite com senha atual pelo caminho histórico autorizado. Nenhuma conta legada será suspensa ou renomeada em lote.

Plano de execução inline RED→GREEN: teste de token histórico sem OTP recusado (atual 201 deve virar 403); migração aditiva 071 fecha entradas SQL antigas para novos principals e agrega início inline por campanha pública válida; guarda de aceite impede token antigo fabricar usuário; gatilho vincula participante na confirmação. Extrair helper de início no access-api para reutilizar validação/criptografia, compartilhar limites de solicitação de identidade e integrar contexto na página de acesso. Testar HTTP+SQL e Chromium, conta inativa antes da revisão, ativação somente pela revisão explícita, papel não concedido, possibilidade de responder após aprovação e conta original preservada. Testar instalação PG16/18 e regressões afetadas, documentar e publicar incremento na branch autorizada.

Escopo da revisão: campanha privada/fechada ou inexistente; reenvio/duplicidade; token antigo; tentativa SQL direta; aprovação sem atribuição; identidades legadas; ausência de correio real. Não presume implementação da interface completa de resposta a questionários públicos.

Revisão final: duas falhas adicionais reproduzidas RED e corrigidas (ativação administrativa antes da revisão; reinício legado CAPTURE pelo cadastro SELF). Flag de ativação restrita à nova solicitação, wrappers privados e estado legado preservado. GREEN dedicado HTTP/SQL/Chromium e instalação Node/psql PG16/18; revisão independente final sem achados pendentes. Regressão ampla e publicação registradas na matriz de progresso.
