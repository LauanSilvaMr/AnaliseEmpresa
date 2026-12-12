# Gestão de Pessoas real — plano de implementação

> Executar com superpowers:executing-plans e test-driven-development. Base: PR #6, 5d638cba9. Especificação: docs/superpowers/specs/2026-11-23-conclusao-funcional-adtis2.md.

**Objetivo:** habilitar operações de identidade pelo servidor existente, mantendo HTML/CSS e isolando a prévia demonstrativa. Captação e Questionários não fazem parte desta entrega.

## Entregas e testes

1. Projetar solicitações com estados PENDING_REVIEW, APPROVED, REJECTED, separando EMAIL_PENDING; não oferecer decisão para estados concluídos. Preservar ID/revisão. Teste em VM da projeção.
2. Paginar contas via nextCursor; usar IDs estáveis e mostrar equipes e concessões registradas sem afirmar que concessões históricas são efetivas. Testar duas páginas e cursor repetido.
3. Convite real: diálogo de revisão a partir do botão existente; catálogo canônico delegável, ações explicitamente selecionadas, contexto/empresa, equipe real, validade, ADMIN_APPROVAL, reautenticação, palavra-chave opcional confirmada. Sem prometer MFA não suportado. Selecionar uma concessão-pai válida; validação final no servidor. Testar corpo da requisição, rejeição de permissões fora do catálogo, prazo, escopo e ausência de concessão-pai. Não enviar convites reais durante os testes.
4. Gerenciar concessões reais: listar atribuições, conceder ações selecionadas em escopo permitido e revogar por ID, com reautenticação; não editar superadministrador original nem trocar permissões implicitamente.
5. Equipes: criar, renomear, incluir/remover membros e desativar/reativar mediante confirmação. API /api/identity/teams e /api/identity/teams/:id/members. Não chamar exclusão física ou prometer campos que o contrato não persiste. Testar caminhos e payloads.
6. Verificação: npm test, build e cinco jobs do GitHub Actions. Revisar diff sem alterações nas páginas HTML, CSS, banco real, Captação/Questionários. PR permanece rascunho.

## Atenção

- O backend e PostgreSQL mantêm a decisão de autorização. Nenhuma validação local substitui RLS.
- Não usar `localStorage` ou simulação para operações reais.
- A execução do envio depende de worker e provedor configurados; HTTP 202 significa fila aceita, não entrega confirmada.
- Não usar opções de senha/segredo em logs ou armazenamento. Reautenticar antes das mutações sensíveis.
- A desativação de equipe conserva registros e não significa exclusão física.
