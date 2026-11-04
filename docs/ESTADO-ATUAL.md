# Ponto de controle — PostgreSQL próprio

Registro de 4 de novembro de 2026, antes da próxima etapa de desenvolvimento.

## Confirmado pelo usuário no Debian

- PostgreSQL 17.11 instalado, cluster online na porta 5432.
- Banco `adtis` instalado pelo pacote SQL do repositório.
- Acesso com `app_api` e TLS 1.3; teste `sslmode=verify-full` concluído com sucesso.
- `npm ci` executado sem vulnerabilidades reportadas naquela instalação.
- Os dez checks de `npm run db:check` passaram: certificado, privilégios, propriedade dos objetos, oito tabelas com RLS forçado, auditoria, proteção de papéis, triggers e limites.
- API e interface iniciadas localmente. O endereço usado no navegador deve coincidir com `APP_ORIGIN`; a configuração orientada foi `http://localhost:5173`.
- O usuário confirmou a conexão da interface após corrigir a origem.

Essas confirmações se referem ao computador do usuário; não são uma inspeção remota desse servidor.

## Arquivos privados

A senha do banco e a configuração local permanecem no `.env.local`, ignorado pelo Git. Certificados privados e dados do PostgreSQL não fazem parte do repositório. Alterações feitas diretamente no Debian não são sincronizadas automaticamente com este checkout.

## Limite deste marco

A integração confirmada é **local**, em modo demonstrativo. O site hospedado continua separado desse banco. Autenticação real do administrador, API de produção, exposição por HTTPS, backups e implantação como serviço ainda precisam ser implementados/configurados antes da operação em produção.

O caminho escolhido é PostgreSQL em servidor próprio; Supabase não é necessário para essa opção.
