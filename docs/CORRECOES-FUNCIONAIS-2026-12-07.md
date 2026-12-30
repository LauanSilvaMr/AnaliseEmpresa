# Correções funcionais — 7 de dezembro de 2026

## Problemas corrigidos

1. **Convite Superadmin recusado pelo banco.** A API só oferecia esse perfil, mas a função SQL ainda o rejeitava como `INVALID_CAPABILITY`. A migração 096 alinha a emissão e a aceitação ao contrato atual, exige aprovação administrativa, mantém o vínculo com a concessão do emissor e projeta o papel administrativo após a aceitação. Confirmação de e-mail, consentimento, senha, MFA e consumo único continuam na cadeia existente. A API fixa `ADMIN_APPROVAL`, inclusive quando o cliente solicita ativação direta.
2. **Detalhes do cadastro descartados durante atualização automática.** A consulta comparava a referência do objeto da sessão. Uma nova leitura da mesma identidade cancelava a abertura do diálogo. Agora a consulta confere a identidade e as permissões atuais, além da aba, do contexto e da geração da consulta. Troca de identidade, perda de permissão e navegação continuam impedindo a abertura de respostas antigas.
3. **Diagnóstico do banco incompleto.** O comando `db:check` podia conferir apenas as 13 migrações iniciais quando seu processo não habilitava V2. Agora exige o catálogo integrado e lista as migrações pendentes. O modo completo também confere a tipagem dos dois projetos frontend.

## Atualização dos testes

Os testes passaram a usar os nove painéis atuais, o fluxo de oito etapas e o cadastro por publicação válida. Foram atualizados os seletores, as pré-condições de aprovação independente e a espera pelo fechamento de diálogos. A compatibilidade preserva usuários, credenciais e identidade das sessões, verificando explicitamente a persistência introduzida pela migração 092 e o campo adicional de MFA.

`test:journey:isolated` cobre convite, aprovação, MFA, análise e publicação com dados do Sistema Filho. `test:ui:isolated` usa os painéis e formulários atuais. Cenários da administração e do protótipo antigos permanecem identificados em comandos `test:legacy:*`; não representam homologação da interface atual.

A regressão `test:registration:details:isolated` segura uma resposta HTTP, atualiza a sessão e só então libera a resposta, comprovando o defeito e sua correção no navegador real.

## Resultados

| Verificação | Resultado |
| --- | --- |
| Suíte unitária final | 491 aprovados, 8 ignorados, 0 falhas |
| Integrações em PostgreSQL descartável | 16 grupos aprovados; descarte confirmado |
| Componentes TSX e montagem atual (`test:v3`) | 5 aprovados |
| Tipagem dos dois frontends e build integrado | Aprovados |
| `server:check:full` | 11 OK, 3 AVISO, 0 FALHOU |
| Banco local | 96 migrações verificadas, TLS validado |

As integrações incluem acesso, cadastro/sessões, MFA, convites, navegação, empresas, comunicações, aprovação independente, catálogo de migrações, compatibilidade, Sistema Filho, publicação e consulta concorrente de detalhes.

As regressões de convite e de atualização concorrente foram observadas falhando antes da correção e aprovadas depois. O relatório local, com comandos, logs e evidência de descarte dos bancos, está em `.local/functional-fixes/2026-12-07/report.json`.

## Aplicação local e limites

A instalação local possui a migração 096 e as funções corrigidas. O backup anterior está em `.local/backups/reload-before-096-20261207T231802Z/database.dump`, com permissão 0600. Os testes usaram identidades sintéticas e transporte de e-mail capturado; não comprovam entrega em uma caixa externa.

Os avisos do diagnóstico correspondem à entrega externa não verificada e aos testes condicionais que precisam de ambiente próprio. O resultado completo permanece marcado como incompleto nesses pontos. Os cenários históricos separados não foram declarados aprovados para o sistema atual.
