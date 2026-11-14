# Fase 3 — Criação e gestão real de contas

Data da validação: 12 de novembro de 2026.

## Resultado

O workspace do Superadmin agora oferece a ação **Criar usuário / Conceder acesso** e executa o ciclo completo por convite individual: provisionamento, entrega segura, definição de senha pelo titular, ativação, eventual aprovação administrativa e criação das concessões efetivas.

O fluxo reutiliza `identity.access_token`, atribuições, catálogo de capacidades, equipes, vínculos empresariais, sessões e auditoria existentes. A migração aditiva `029_account_lifecycle` acrescenta somente os metadados de vigência e governança que faltavam.

## Cadastro administrativo

O formulário registra:

- nome completo e e-mail;
- perfil operacional;
- equipe;
- empresa e contexto aplicáveis;
- administrador responsável e autoridade concedente;
- capacidades individuais e recursos agrupados;
- início e expiração do acesso;
- ativação pelo link ou após aprovação administrativa;
- exigência de verificação adicional;
- observações administrativas.

Convites antigos sem os novos metadados continuam aceitos. Convites de prospectos da captação permanecem separados e preservam o vínculo com a publicação pública.

## Ativação e vigência

- O administrador nunca define ou recebe a senha do usuário.
- O titular define a própria senha por um token individual, cifrado no armazenamento e entregue fora da resposta da API.
- A política `SELF_SERVICE` libera a conta após a aceitação válida.
- `ADMIN_APPROVAL` ou verificação adicional cria a conta suspensa. A tentativa de login responde como credencial inválida para não revelar a existência da identidade.
- O início e o vencimento são considerados por `identity.is_active`, bloqueando autenticação e capacidades fora da janela.
- A expiração concedida não pode ultrapassar a expiração da autoridade concedente.
- Encerrar acesso temporário antecipa a expiração e revoga as sessões abertas.

## Gestão de contas

A tela permite consultar e alterar nome, equipe, empresa, escopo, capacidades, início, vencimento, política de ativação, verificação adicional e observações. Também permite suspender, reativar, revogar sessões, revogar concessões, consultar convites, verificar o último acesso e consultar a auditoria individual.

O vínculo com empresa e as permissões por campo continuam usando os mecanismos existentes de `identity.membership` e `identity.field_delegation`. Assim, operações, recursos, empresa, equipe, campo e prazo permanecem no mesmo modelo de autorização.

## Limites de delegação

- Ações desconhecidas ou fora do catálogo são rejeitadas.
- O concedente só delega ações contidas em sua atribuição efetiva.
- O escopo não pode exceder o escopo do concedente.
- A validade não pode exceder a validade da atribuição pai.
- Gestores empresariais só delegam o perfil Colaborador dentro da própria empresa.
- Colaboradores não delegam autoridade.
- A condição de Superadmin não é oferecida pelo convite comum nem pelo formulário.
- `lsnADMIN` continua protegido contra edição, suspensão, revogação e troca de identidade.

## Verificação

A execução descartável final `run-2026-11-12T23-59-38.951Z-1564bbbd` usou o banco `adtis_v2_test` em contêiner com rede desativada, sem volumes e sem portas publicadas. Foram aprovados:

- migrações 001–029;
- build e testes unitários;
- identidade, HTTP e regressões de segurança;
- jornadas completas dos cinco perfis;
- cenário `ACCOUNT_PROVISIONING_ACTIVATION_EXPIRY_TEAM_AND_AUDIT`;
- bloqueio anterior à aprovação e login posterior à reativação;
- equipe, capacidades específicas, vigência, alteração administrativa e auditoria;
- captação pública e conversão de prospecto sem regressão;
- navegador em desktop e mobile;
- paridade dos instaladores com 1.851 objetos.

A captura `superadmin-provisionamento-conta.png` registra o formulário administrativo renderizado com dados exclusivamente sintéticos. O aviso conhecido de bundle JavaScript acima de 500 kB permanece sem impedir o funcionamento.
