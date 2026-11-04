# Gerenciar critérios

Abra **Gestão → Critérios e versões**, disponível ao administrador.

1. Use **Novo critério** para informar nome, dimensão e orientação de evidências.
2. Use o lápis para editar, inclusive a dimensão, ou a lixeira para remover com confirmação.
3. As mudanças ficam no rascunho. Informe uma justificativa e clique em **Salvar e ativar versão**.
4. A versão ativa será usada nas novas startups/análises. Avaliações já criadas mantêm seu catálogo e seus resultados.
5. O histórico permite carregar uma versão anterior como rascunho e salvá-la como nova versão. **Descartar alterações** recupera o catálogo ativo.

O catálogo inicial possui 33 critérios. Cada versão pode ter de 4 a 200, mantendo ao menos um em cada uma das quatro dimensões. Notas continuam de 0 a 5, positivas exigem evidência, e todos os critérios têm o mesmo peso. Alterar o catálogo não aprova as regras de publicação nem permite autoaprovação de avaliações.

Na prévia publicada, a gestão funciona apenas neste navegador e não modifica seu PostgreSQL. No ambiente conectado à API, os dados e a auditoria são persistidos no banco. As versões antigas são imutáveis; a remoção afeta somente novas análises. Resultados de versões diferentes devem ser interpretados considerando seus critérios.

## Atualizar o Debian

Atualize os arquivos do projeto preservando `.env.local`. Com o backend parado, execute da raiz do projeto:

```sh
psql -X -h localhost -U postgres -d adtis -f db/self-hosted/10-aplicar-schema.sql
npm run db:check
npm run dev
```

O instalador aplica somente migrações pendentes, incluindo `006_criteria_catalog.sql`. Não recria o banco nem apaga avaliações. O diagnóstico passa a verificar 10 tabelas com RLS. Não use `npm run db:migrate` no servidor próprio: ele é destinado ao banco de desenvolvimento do projeto.
