# ADTIS Hub — leitura do banco e das migrações

Este guia explica o SQL publicado sem editar os arquivos já aplicados. Uma mudança de comentário em uma migração também muda seu arquivo distribuído; por isso, a explicação foi mantida separadamente.

## 1. Arquivos de instalação

Alvo atual: 001–065 (`065_child_opportunities.sql`), conforme `scripts/migration-catalog.mjs`, `db/self-hosted/alvo-migracoes.sql` e `db/self-hosted/10-aplicar-schema.sql`. A seção histórica abaixo explica as primeiras migrações, não representa o catálogo integral. Use o instalador correspondente e o [guia de operação](HOSPEDAGEM-INTEGRADA.md) para atualizar um banco existente.

| Arquivo | O que faz | Como manter |
|---|---|---|
| `db/instalar-postgres.sql` | Coordena criação, conexão e instalação com psql | É um ponto de entrada operacional; não contém senha nem carrega empresas fictícias |
| `db/self-hosted/00-criar-banco.sql` | Prepara banco e papéis de acesso | Não confundir papel PostgreSQL com perfil da aplicação |
| `db/self-hosted/10-aplicar-schema.sql` | Aplica apenas migrações ainda não registradas e distribui permissões | Novas migrações devem ser acrescentadas ao fluxo |
| `db/self-hosted/20-verificar.sql` | Confere versões, isolamento, propriedade e permissões | Atualizar expectativas quando a estrutura mudar |
| `db/self-hosted/30-admin-opcional.sql` | Cria registro administrativo quando ainda não há administrador ativo | Não implementa senha/login real de aplicação e não substitui autenticação de produção |
| `db/self-hosted/config/` | Exemplos operacionais de configuração PostgreSQL | Adaptar ao servidor real; não aplicar endereços de rede indiscriminadamente |
| `scripts/migrate.mjs` | Alternativa de aplicação pelo ambiente de desenvolvimento | Deve executar a mesma sequência de versões do instalador SQL |

## 2. O que cada migração introduz

| Versão | Responsabilidade | Efeito que precisa ser preservado |
|---|---|---|
| 001 — core | Usuários, empresas, análises, pontuações, alertas, comentários, auditoria, outbox e idempotência | Transações, estados válidos, isolamento inicial e auditoria sem edição |
| 002 — comment policy | Ajuste da política de comentários | Comentários devem respeitar ator e permissões |
| 003 — admin archive | Perfil ativo e arquivamento por administrador | Empresas arquivadas saem da operação e não podem receber edição de análise/comentários |
| 004 — database isolation | Isolamento da outbox e restrição de privilégios públicos | API não ganha propriedade do schema nem permissão de migração |
| 005 — legal identity | Identidade CPF/CNPJ, dígitos verificadores e obrigação de documento | Cadastros reais da API precisam de identidade válida, na mesma transação |
| 006 — criteria catalog | Catálogos legados versionados | Estrutura de critérios e histórico devem permanecer consistentes com cada análise |
| 007 — startup onboarding | Perfil privado em JSON na identidade | Dados de contato e entrada ficam no espaço previsto para o perfil |
| 008 — triage automation | Proteção da passagem da triagem diante de impedimentos cadastrais | Validação não depende apenas da tela ou da API |
| 009 — disec evaluation | Metodologias e avaliações DISEC | Versões e conclusões preservadas, com acesso e edição restritos |
| 010 — startup retention | Lixeira, classificação do Baú e reserva de documentos | Recadastro liberado após o prazo, uma versão disponível no produto e proibição de reativar excluída que chegou ao Baú |

As migrações não são um formulário de configuração. Para mudar uma instalação existente, criar nova migração e testar a transição de dados, além da instalação do zero.

| 011 — retention purge | Exclusão definitiva, recadastro na lixeira e substituição de cópia retida | Expurgo restrito por identificador, cache sem dados antigos e cadastro ativo preservado |

## 3. Tabelas e responsabilidade

| Tabela | Conteúdo | Atenção ao alterar |
|---|---|---|
| `app_user` | Identidade interna, nome, papel e situação ativa | API não pode promover/excluir usuários livremente; não é um sistema completo de autenticação |
| `startup` | Empresa, resumo público e datas de arquivamento/exclusão | `archived_at` também mantém inativas as excluídas; não confundir com estado da análise |
| `startup_legal_identity` | Documento validado, perfil privado e reserva de identidade | Documento não deve vazar em logs; `reserved` controla unicidade de cadastros em uso |
| `analysis` | Alocação, etapa, revisão, triagem e resultado legado | Há transições, revisão independente e congelamento de resultados |
| `score` | Notas e evidências por critério legado | Precisa respeitar catálogo, etapa e permissão de edição |
| `red_flag` | Alertas e suas resoluções | Resolver exige justificativa; não apagar alerta para mascarar impedimento |
| `analysis_comment` | Conversas da análise | Autor e acesso são controlados; registros inativos não recebem comentários |
| `criteria_catalog` | Versões do catálogo legado | Não atualizar uma versão antiga para alterar o passado |
| `disec_method` | Configuração versionada DISEC | Imutável após inserção |
| `disec_evaluation` | Respostas, resultado, método, autor e revisão DISEC | Concluídas são imutáveis; reavaliação cria outro registro |
| `audit_event` | Autor, ação, alvo, resumos e requisição | Append-only; não usar como depósito de informações pessoais desnecessárias |
| `outbox_event` | Intenções de eventos operacionais | A existência de evento não comprova que houve envio ou processamento |
| `idempotency_record` | Hash da requisição e resposta para repetição segura | Não pode contornar acesso atual ao reproduzir conteúdo de análise |
| `schema_migration` | Versões aplicadas | É controle de instalação, não a configuração de negócio |

O diagnóstico atual confere 12 tabelas protegidas com RLS forçado. `app_user` e `schema_migration` têm tratamento próprio de privilégios; não interpretar o número como inventário completo das tabelas do schema.

## 4. Campos e funções da retenção

| Elemento | Para que serve | Consequência de alteração |
|---|---|---|
| `archived_at` | Início do arquivamento e marcador de inatividade | Afeta listas, edição e prazo de 30 dias |
| `deleted_at` | Início da lixeira | Tem prioridade no cálculo do prazo de 15 dias |
| `archived_by`, `deleted_by`, `archive_reason` | Responsabilidade e motivo da ação | Não substituem os eventos de auditoria |
| `archive_revision` | Controle de concorrência da ação administrativa | Uma revisão antiga é rejeitada |
| `last_vault_at` | Memória da entrada anterior no Baú | Impede que uma cópia substituída reapareça após recuperação da mais recente |
| `startup_in_vault` | Determina se o prazo terminou pelo relógio do banco | É compartilhada pela liberação de identidade e pelas consultas |
| `startup_storage_state` | Classifica ACTIVE, ARCHIVED, TRASH ou VAULT | Não muda o estado de maturidade nem a etapa da análise |
| `startup_vault_date` | Determina a data de referência para a versão disponível | Define a comparação de gerações do mesmo documento |
| `protect_startup_retention` | Impede estender prazos pela API ou reativar excluídas do Baú | A restrição permanece mesmo se a interface estiver incorreta |
| `reserve_legal_identity` | Serializa por documento e libera reservas vencidas antes de nova identidade | Não depende de um worker periódico para permitir recadastro |
| `sync_legal_reservation` | Ajusta reserva ao arquivar, excluir ou restaurar | O índice impede duas reservas simultâneas do mesmo CPF/CNPJ |
| `legal_document_reserved_unique` | Garante unicidade apenas para identidades reservadas | Permite que cópia inerte e cadastro novo coexistam |
| `currentVaultSQL` em `server/repository.mjs` | Seleciona a versão disponível na consulta do produto | Gerações antigas ficam preservadas no banco, mas fora do fluxo de consulta/recuperação |

Prazos não geram, por si só, apagamento físico. O Baú implementa retenção e consulta administrativa, conforme a definição do produto.

## 5. Papéis, políticas e gatilhos

- **`app_api`:** conexão da aplicação, sem DDL, sem superusuário e sem bypass de RLS.
- **`app_migrator`:** proprietário dos objetos, usado pelo bootstrap controlado; não é a conexão diária da API.
- **`app_worker`:** papel preparado para operação específica; a existência do papel não significa que exista um worker funcional completo.
- **`app_leitor`:** papel de leitura com restrições próprias.

RLS controla quais linhas uma conexão pode acessar. Privilégios controlam operações e colunas. Restrições e gatilhos controlam a validade das mudanças. As três camadas têm funções diferentes e precisam ser mantidas juntas.

Funções com `SECURITY DEFINER`, como as que mantêm as reservas, têm escopo limitado e `search_path` fixo. Não expandir essas funções para aceitar SQL arbitrário ou conceder acesso irrestrito ao papel da API.

## 6. Checklist de uma futura migração

1. Descrever o problema, o efeito nos dados existentes e o comportamento esperado.
2. Criar novo arquivo numerado, sem reescrever 001–010.
3. Definir colunas, índices, permissões, RLS e gatilhos necessários.
4. Atualizar ambos os aplicadores e verificações.
5. Verificar instalação limpa e reaplicação sem perda de dados.
6. Testar concorrência, acesso negado e falhas transacionais quando afetados.
7. Regenerar o pacote SQL e revisar o conteúdo distribuído.
8. Publicar instruções de atualização e recuperação operacional.

Este documento orienta manutenção; não executa nenhuma dessas ações.


A partir da migração 011, `startup_identity_reserved` reserva documento somente para cadastro ativo ou arquivado no prazo. `permanently_delete_startup` é a entrada administrativa limitada; `purge_retained_copy` é um helper interno que recusa chamadas diretas da API. A exceção de expurgo dos gatilhos só funciona como proprietário e para os identificadores autorizados na transação.
