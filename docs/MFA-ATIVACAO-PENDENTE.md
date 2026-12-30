# Ativação MFA da conta original — pendente

> **Situação em 16/12/2026:** por decisão do responsável, a migração `115_login_sem_mfa` desligou a
> exigência de autenticador para todas as contas. O login, a reautenticação e as ações sensíveis pedem só a senha.
> Os autenticadores já cadastrados ficam guardados, sem uso. O texto abaixo vale apenas se a exigência for religada.

A ativação operacional permanece pendente por decisão do responsável. Não executar
uma migração que obrigue MFA na conta `lsnADMIN` antes do cadastro humano e da
confirmação de acesso. Nenhuma migração 105 foi criada para isso.

A migração 100 mantém a exceção da conta original ao atribuir obrigações por perfil.
Um dispositivo TOTP confirmado já faz `identity.mfa_needed` retornar verdadeiro,
inclusive para a conta original. Portanto concluir o cadastro já protege os próximos
acessos e revoga as outras sessões dessa conta. Apenas iniciar o cadastro não equivale
a confirmar o dispositivo.

Quando o responsável decidir prosseguir:

1. Verificar a disponibilidade da chave MFA do servidor e sua cópia segura para
   restauração, sem imprimir, regenerar ou substituir uma chave existente.
2. O titular entra novamente com sua senha e, nos próximos cinco minutos, abre
   **Segurança da minha conta**, escolhendo **Cadastrar autenticador**.
3. Somente o titular transfere a chave ao próprio aplicativo e confirma o código
   de seis dígitos. Não compartilhar chave, QR, códigos ou capturas com agentes.
4. O titular guarda os dez códigos de recuperação em local privado e confirma
   um novo login com o autenticador. Não encerrar a sessão que concluiu o cadastro
   antes de confirmar esse novo acesso.
5. Executar `node scripts/mfa-activation-preflight.mjs` no ambiente administrativo
   aprovado. O comando somente consulta fatos agregados; não lê nem mostra a chave,
   os códigos de recuperação ou os hashes. Retorna 0 para cadastro confirmado com
   conta ativa e códigos disponíveis, 2 para pré-condições ausentes, 1 se a consulta
   não puder ser concluída. O comando não ativa política nem cadastra dispositivo.

Um resultado `ready: true` demonstra somente essas pré-condições no banco. Não
comprova posse atual do aplicativo, backup válido da chave do servidor ou que um
novo login foi testado. Essas verificações pertencem ao titular e ao operador.

O fluxo existente já retorna `setupRequired` no login quando a política exige MFA
sem dispositivo confirmado; a sessão restrita pode chamar `/api/auth/mfa/setup`
e `/api/auth/mfa/verify` antes de acessar `/api/session`. Não é necessário alterar
a política operacional para o titular cadastrar o próprio autenticador.

Validação sem tocar o banco operacional:

```sh
node --test tests/mfa-activation-preflight.test.mjs
node scripts/test-v2-disposable.mjs --mfa-policy-only
```

O segundo comando cria e remove um PostgreSQL descartável. O teste usa somente
contas sintéticas. A política da migração 100 exige MFA para `SUPERADMIN` ou
`superadmin.manage`, preservando acesso por senha para analistas comuns.

A migração 107 (decisão de 2026-12-12) amplia a exigência para quem tem
`evaluation.disec.edit`, sempre com a exceção da conta original. Quem precisa
cadastrar o autenticador: `SELECT * FROM identity.mfa_enrollment_pending();`
(somente identificador e login, nenhum segredo).
