# Fase 28.9 — consolidação do núcleo empresarial (primeiro incremento)

Base: 3bc676c. Branch autorizada: feat/adtis-v2-functional-completion-superpowers.

## Escopo e proteção visual
Os cinco layouts HTML e todos os CSS permanecem inalterados neste incremento.
Não remover tabelas, dados, nem funcionalidades do sistema-filho. A navegação normal não monta Central de Trabalho, Comunicação, Captação e Questionários, ou Inteligência Empresarial. Agenda e Documentos e Administração permanecem condicionados às permissões existentes. As rotas e controles legados permanecem para regressão isolada, não constituindo novos privilégios. O sinal testLegacyNavigation somente é emitido em NODE_ENV=test com opção explícita do ambiente de teste.

## Correções
- npm start passa a selecionar autenticação real v2 (AUTH_MODE=admin, ADTIS_V2_ENABLED=true, DEMO_MODE=false), após ler a configuração local. O serviço estático frontend:review continua separado. O comando api legado não foi alterado.
- A conta antiga em modo real sem ADTIS_V2_ENABLED recebe a sessão legada sem capabilities; isso pode explicar a diferença de navegação e APIs. Não conceder permissões fora das políticas existentes.
- Falhas em leituras autorizadas essenciais de empresas, métricas e ranking não são convertidas silenciosamente em uma coleção vazia.
- Ranking oficial: uma empresa por registro, último resultado efetivamente publicado, posição por versão metodológica somente para publicados; reavaliação em rascunho não substitui o resultado publicado. Relatórios administrativos e históricos mantêm o contrato anterior. Empresas não avaliadas têm status explícito.
- Testes unitários específicos incorporados a npm test. Suites antigas de módulos retirados são exercitadas somente sob configuração de teste explícita; teste de navegador verifica também a navegação normal.

## Execução local
Em checkout atualizado e com credenciais já configuradas: npm ci, npm run build, npm run db:check com ADTIS_V2_ENABLED=true, npm start. Antes de iniciar, liberar a porta escolhida e configurar APP_ORIGIN corretamente. O modo integrado exige o esquema v2 completo; não reexecutar migrações às cegas em banco persistente. Não publicar credenciais.

## Homologação
Não confundir a homologação de 3bc676c com validação desta alteração. Foram executados quatro testes unitários em cópia isolada dos módulos de inicialização e ranking. Executar npm run test:homologacao em PostgreSQL descartável e verificar visualmente as cinco telas com usuário autorizado. Teste de persistência, registro de empresa até publicação/reavaliação, comparação visual e implantação em nuvem ainda exigem validação no ambiente completo. Nenhuma alteração de infraestrutura externa ou do banco persistente foi efetuada neste incremento.

## Incrementos de continuidade
- Cadastro: a projeção agora distingue `createdAt` (cadastro persistido) de `date` (movimentação/valor legado); ranking e carteira usam a data de criação.
- Acompanhamento: calendário móvel de seis meses, filtro por ano/mês, nomes dos analistas derivados da carteira, seleção de avaliações por identificador e última publicação por timestamp; comparação entre versões metodológicas identificada. Dados de perfil consultados pelo endpoint existente com permissões por campo, sem exibir CPF como CNPJ.
- O ambiente autenticado não apresenta o controle de restauração da demonstração no acompanhamento; atualização da carteira consulta o servidor. O controle de redefinição da demonstração da Visão Geral é ocultado na projeção real.
- Verificação parcial: cenários isolados em JavaScript de calendário, publicação, analistas e projeção de perfil. A suite completa Node/PostgreSQL/Playwright não foi executada neste ambiente. As execuções Actions anteriores concluíram com falha e não forneceram etapas/logs acessíveis. Não declarar aprovação remota ou homologação integral.
- Sem alterações em HTML/CSS, migrações, sistema-filho ou infraestrutura de produção. A confirmação visual em navegador, cadastro até reavaliação com banco real e configuração da hospedagem continuam obrigatórias.

- Visão Geral: o ranking resumido não recalcula posições nem compara versões por conta própria; utiliza registros publicados retornados pela API de ranking, conferindo o identificador da avaliação com o último resultado publicado da empresa. A posição exibida corresponde à versão metodológica.
