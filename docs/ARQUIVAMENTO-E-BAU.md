# Lixeira, arquivamento e Baú inerte

## Regras operacionais

| Local | Prazo | Uso permitido |
|---|---|---|
| Ativas | Sem prazo | Operação normal, conforme permissões |
| Arquivadas | Antes de completar 30 dias | Consultar, desarquivar ou enviar à lixeira |
| Lixeira | Antes de completar 15 dias | Consultar ou restaurar |
| Baú — origem arquivada | Após 30 dias | Administrador consulta ou recupera, se não houver cadastro concorrente |
| Baú — origem excluída | Após 15 dias | Administrador somente consulta; reativação proibida |

Excluir significa enviar à lixeira. Os dados não são apagados definitivamente: depois do prazo, permanecem no Baú. Este fluxo é retenção, não eliminação de dados para fins de LGPD.

O prazo começa na data registrada pelo PostgreSQL e usa períodos de 24 horas. Enviar uma empresa arquivada à lixeira inicia o prazo de 15 dias da exclusão. Restaurar antes do prazo retorna a empresa à operação, com os dados anteriores; arquivar novamente inicia novo prazo de 30 dias.

A classificação é calculada na consulta pelo relógio do banco. Não depende de agendador, navegador aberto ou mudança de fuso. Uma tela já aberta deve usar **Atualizar listas** para refletir os prazos vencidos.

## Isolamento e recadastro

- Arquivadas, excluídas e cópias do Baú não entram nas listas operacionais, ranking, fila de análises nem indicadores de empresas ativas. Auditoria administrativa continua preservada.
- O CPF/CNPJ permanece reservado para empresas ativas ou arquivadas antes de 30 dias. Lixeira e Baú liberam o documento para recadastro.
- Desde a entrada na Lixeira, ou ao completar o prazo de arquivamento e entrar no Baú, o documento pode ser usado em um novo cadastro. Uma trava por documento e um índice único de reservas protegem contra cadastros concorrentes.
- O novo cadastro tem identificador, análise e preenchimento próprios. Não recebe notas, evidências, comentários ou estado do cadastro anterior automaticamente.
- Recuperar uma arquivada do Baú é bloqueado se o documento estiver em outro cadastro ativo ou arquivado no prazo. Não há fusão automática nem substituição de cadastro em uso.
- Excluídas que completaram 15 dias nunca são reativadas; para voltar ao programa, cria-se novo cadastro.

## Uma versão disponível por documento no Baú

O sistema oferece uma única versão utilizável no Baú por CPF/CNPJ: a que entrou mais recentemente. Enquanto o novo cadastro ainda estiver ativo, a cópia anterior pode continuar disponível no Baú, sem interferir nele.

Lixeira e Baú são considerados em conjunto: quando o novo cadastro é excluído, a nova cópia substitui imediatamente a anterior retida. O prazo de 15 dias começa na exclusão mais recente. A anterior deixa de aparecer, não pode ser consultada pela análise nem recuperada pela API. Ela não reaparece quando a versão mais recente é recuperada. Sem documento, cada identificador é tratado separadamente; o sistema não deduz identidade pelo nome.

A seleção por prazo continua garantindo uma versão disponível. Uma nova exclusão remove fisicamente a cópia retida anterior e seus dados vinculados, mantendo somente registro mínimo de substituição. A exclusão definitiva também remove gerações anteriores retidas da mesma identidade, sem tocar no cadastro em uso. Backups e dados externos seguem sua própria retenção.

## Acesso e consulta

Nesta versão, todas as ações de arquivar, excluir e restaurar já são exclusivas do administrador. Isso não habilita perfis atualmente desativados.

A interface de gestão apresenta **Ativas**, **Arquivadas**, **Lixeira** e **Baú**, com datas e botões correspondentes. **Consultar dados** abre a análise existente em modo de consulta: sem edição da triagem, notas, avaliações ou comentários.

As políticas do PostgreSQL também restringem cadastros inativos e os dados relacionados a administradores. Avaliações concluídas e auditoria continuam sem edição livre; somente o procedimento limitado de expurgo elimina o conteúdo vinculado à cópia excluída. O banco impede reativação de excluídas do Baú e alteração dos relógios de retenção pela API.

Cada ação exige nome exato, justificativa, revisão e chave de idempotência. Eventos de arquivamento, envio à lixeira, restauração e recuperação do Baú são auditados. A passagem por prazo é derivada das datas, não cria um evento periódico artificial.

## API

- `GET /api/startups`: somente ativas.
- `GET /api/startups/archived`: arquivadas antes dos 30 dias.
- `GET /api/startups/trash`: lixeira antes dos 15 dias.
- `GET /api/startups/vault`: versão disponível de cada documento no Baú.
- `POST /api/startups/:id/archive`: arquivar ativa.
- `POST /api/startups/:id/delete`: enviar ativa ou arquivada à lixeira.
- `POST /api/startups/:id/permanent-delete`: exclusão definitiva administrativa de cópia na Lixeira ou Baú, com nome, revisão e confirmação explícita.
- `POST /api/startups/:id/restore`: desarquivar antes do prazo.
- `POST /api/startups/:id/restore-trash`: restaurar antes do prazo da lixeira.
- `POST /api/startups/:id/restore-vault`: recuperar arquivada do Baú, respeitando conflitos.

Uma ação baseada em lista ou revisão desatualizada é rejeitada. A prévia estática simula os prazos no navegador e não substitui a aplicação PostgreSQL.

## Atualização de instalações existentes

Requer migrações **010_startup_retention** e **011_retention_purge**. A 011 ajusta reservas e consolida cópias inativas históricas substituídas, preservando cadastros em uso. Arquivamentos anteriores usam a data original; se já completaram 30 dias, aparecem diretamente no Baú.

Na instalação local administrada pelo PostgreSQL:

```bash
sudo -u postgres psql -X -d adtis -f db/self-hosted/10-aplicar-schema.sql
npm run db:check
npm run build
npm start
```

No ambiente de desenvolvimento com credenciais de migração configuradas, utilizar `npm run db:migrate`. A API continua sem DDL, DELETE ou permissão para alterar a auditoria.


## Exclusão definitiva — melhoria 1

O administrador encontra **Excluir definitivamente** na Lixeira e no Baú. A tela exige nome exato e aceite explícito de irreversibilidade pelo sistema. O endpoint verifica papel, estado, revisão e confirmação; a função SQL repete as validações de administrador, nome, revisão e estado.

A exclusão usa o identificador da cópia. Remove cadastro, identidade e perfil, análises, notas, alertas, comentários, avaliações DISEC, referências e metadados documentais. As respostas de idempotência relacionadas são substituídas por erro 410 sem conteúdo, para impedir recuperação por cache ou recriação por repetição antiga. Eventos operacionais e auditorias com conteúdo vinculado são removidos; fica somente evento mínimo, sem nome, CPF/CNPJ, notas ou evidências.

Não há permissão genérica de DELETE para app_api, nem função que apague um cadastro ativo pelo documento. As funções privilegiadas têm search_path fixo e alvo limitado. Tudo ocorre em uma transação: uma falha desfaz a operação completa.

O sistema atual guarda referências e metadados, não um repositório de uploads. Links externos não são apagados no provedor externo. Volumes de backup, WAL e cópias fora da aplicação também não são destruídos por esta função e devem seguir a política operacional de retenção.
