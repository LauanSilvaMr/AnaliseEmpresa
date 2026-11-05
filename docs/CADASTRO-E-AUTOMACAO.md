# Cadastro e pré-triagem automatizada

O formulário “Nova startup” agora organiza identificação, empresa/solução e contato. Acrescenta razão social, estágio, UF, abertura, descrição do problema resolvido, site, responsável, e-mail e telefone. O formulário exige estágio, descrição de ao menos 30 caracteres e contato; campos legados de clientes anteriores continuam aceitos sem o novo objeto `profile`.

## Pesquisa de setores

O campo de setor oferece mais de 100 opções em ordem alfabética pt-BR, com pesquisa sem diferenciar maiúsculas ou acentos. Também encontra termos comuns como healthtech, fintech, agtech e IoT. Use as setas e Enter para selecionar pelo teclado, ou clique na opção desejada. “Outro setor” permite informar uma atividade que não está no catálogo, com até 80 caracteres. Não é uma classificação oficial de CNAE. O servidor aceita o mesmo catálogo e os setores personalizados; os filtros de startups e ranking incluem as novas atividades cadastradas. Nenhuma migração SQL adicional é necessária para esta mudança.

## Consulta e preenchimento

Com consulta automática ativada, um CNPJ numérico válido dispara uma consulta após 650ms. O navegador envia o documento à API do projeto; somente o servidor consulta `https://brasilapi.com.br/api/cnpj/v1/{cnpj}`. CPF não é enviado ao provedor. CNPJ alfanumérico permanece aceito para cadastro, mas a integração atual o direciona à verificação manual.

A resposta é reduzida a razão social, fantasia, situação cadastral, CNAE, município, UF, abertura e endereço. Quadro societário e contatos recebidos do provedor não são importados. A fonte e o horário da consulta são registrados. BrasilAPI é uma fonte intermediária: consulta não equivale a certificação de regularidade nem aprovação jurídica.

O preenchimento pode ser revisado. A API guarda uma referência temporária de 20 minutos vinculada ao autor e documento, impedindo que o navegador invente uma consulta concluída. Depois desse prazo, use “Consultar novamente” ou prossiga manualmente sem consulta. O provedor precisa estar acessível pelo servidor; falha externa não bloqueia cadastro manual. Há timeout de 6 segundos, limite de dez consultas por minuto/ator e redirects desativados.

## Pré-triagem

No cadastro, o servidor verifica consulta, situação ativa, contato, descrição, estágio e disponibilidade do CNAE. Gera uma lista persistida de conferências e pendências. Situação não ativa produz impedimento cadastral; ausência de consulta continua pendente. CNAE disponível significa apenas que há informação para revisão, sem classificar automaticamente o enquadramento em saúde.

A análise permanece em EM_TRIAGEM. O avaliador visualiza o resumo, os dados de contato e a fonte cadastral. Os dados consultados preenchem a tela de decisão, mas situação, CNAE, vínculo e documentos exigem revisão. Nenhuma consulta aprova automaticamente a startup nem gera notas de critérios. Campos desconhecidos não são pré-selecionados como situação ativa.

Dados completos ficam em `startup_legal_identity.profile`, com o isolamento existente. Listagens, ranking, CSV e auditoria não recebem contatos; a análise interna recebe `onboarding`. A consulta não envia e-mail, telefone, CPF, descrição ou credenciais ao provedor.

## Instalação no Debian

Atualize o código preservando `.env.local`. Com a API parada, na raiz do projeto execute:

```sh
psql -X -h localhost -U postgres -d adtis -f db/self-hosted/10-aplicar-schema.sql
npm run db:check
npm run dev
```

A migração `007_startup_onboarding.sql` acrescenta uma coluna privada e preserva registros antigos. O pacote SQL em `downloads/AnaliseEmpresa-PostgreSQL.zip` foi atualizado. Não use o migrador de desenvolvimento contra o servidor próprio.

## Limites desta etapa

Na prévia estática, consultas e criação de startups dependem da API e não são simuladas como consultas reais. Leitura de PDF/OCR, sugestões de notas por IA, relatórios narrativos gerados por IA e monitoramento agendado ainda não foram implementados; requerem o fluxo de documentos e a escolha/configuração do serviço correspondente. Notas continuam humanas e os cálculos existentes são automáticos.

Verificação: testes de regras e provedor simulado; integração HTTP/PostgreSQL com consulta simulada e privacidade; instalador SQL repetível, diagnóstico TLS/RLS e build. Não houve validação ao vivo do provedor nesta sessão nem deploy.
