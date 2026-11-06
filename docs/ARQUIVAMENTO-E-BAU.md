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
- O CPF/CNPJ permanece reservado durante o período em Arquivadas ou na Lixeira.
- Quando o prazo termina e a empresa entra no Baú, o documento pode ser usado em um novo cadastro. Uma trava por documento e um índice único de reservas protegem contra cadastros concorrentes.
- O novo cadastro tem identificador, análise e preenchimento próprios. Não recebe notas, evidências, comentários ou estado do cadastro anterior automaticamente.
- Recuperar uma arquivada do Baú é bloqueado se o documento estiver em outro cadastro ativo, arquivado no prazo ou na lixeira no prazo. Não há fusão automática nem substituição de cadastro em uso.
- Excluídas que completaram 15 dias nunca são reativadas; para voltar ao programa, cria-se novo cadastro.

## Uma versão disponível por documento no Baú

O sistema oferece uma única versão utilizável no Baú por CPF/CNPJ: a que entrou mais recentemente. Enquanto o novo cadastro ainda estiver ativo, a cópia anterior pode continuar disponível no Baú, sem interferir nele.

Quando o novo ciclo também chega ao Baú, ele substitui a versão disponível anterior. A anterior deixa de aparecer, não pode ser consultada pela análise nem recuperada pela API. Ela não reaparece quando a versão mais recente é recuperada. Sem documento, cada identificador é tratado separadamente; o sistema não deduz identidade pelo nome.

A substituição é lógica: registros de gerações anteriores e auditoria permanecem preservados no banco, sem disponibilidade operacional. Não há destruição física desses dados, nem promessa de irreversibilidade contra restauração de backups ou acesso administrativo ao banco.

## Acesso e consulta

Nesta versão, todas as ações de arquivar, excluir e restaurar já são exclusivas do administrador. Isso não habilita perfis atualmente desativados.

A interface de gestão apresenta **Ativas**, **Arquivadas**, **Lixeira** e **Baú**, com datas e botões correspondentes. **Consultar dados** abre a análise existente em modo de consulta: sem edição da triagem, notas, avaliações ou comentários.

As políticas do PostgreSQL também restringem cadastros inativos e os dados relacionados a administradores. A imutabilidade de avaliações concluídas e da auditoria permanece preservada. O banco impede reativação de excluídas do Baú e alteração dos relógios de retenção pela API.

Cada ação exige nome exato, justificativa, revisão e chave de idempotência. Eventos de arquivamento, envio à lixeira, restauração e recuperação do Baú são auditados. A passagem por prazo é derivada das datas, não cria um evento periódico artificial.

## API

- `GET /api/startups`: somente ativas.
- `GET /api/startups/archived`: arquivadas antes dos 30 dias.
- `GET /api/startups/trash`: lixeira antes dos 15 dias.
- `GET /api/startups/vault`: versão disponível de cada documento no Baú.
- `POST /api/startups/:id/archive`: arquivar ativa.
- `POST /api/startups/:id/delete`: enviar ativa ou arquivada à lixeira.
- `POST /api/startups/:id/restore`: desarquivar antes do prazo.
- `POST /api/startups/:id/restore-trash`: restaurar antes do prazo da lixeira.
- `POST /api/startups/:id/restore-vault`: recuperar arquivada do Baú, respeitando conflitos.

Uma ação baseada em lista ou revisão desatualizada é rejeitada. A prévia estática simula os prazos no navegador e não substitui a aplicação PostgreSQL.

## Atualização de instalações existentes

Requer migração **010_startup_retention**. Arquivamentos anteriores usam a data original; se já completaram 30 dias, aparecem diretamente no Baú.

Na instalação local administrada pelo PostgreSQL:

```bash
sudo -u postgres psql -X -d adtis -f db/self-hosted/10-aplicar-schema.sql
npm run db:check
npm run build
npm start
```

No ambiente de desenvolvimento com credenciais de migração configuradas, utilizar `npm run db:migrate`. A API continua sem DDL, DELETE ou permissão para alterar a auditoria.
