# Cadastro e pré-triagem automatizada

O formulário “Nova startup” agora organiza identificação, empresa/solução e contato. Acrescenta razão social, estágio, UF, abertura, descrição do problema resolvido, site, responsável, e-mail e telefone. O formulário exige estágio, descrição de ao menos 30 caracteres e contato; campos legados de clientes anteriores continuam aceitos sem o novo objeto `profile`.

## Pesquisa de setores

O campo de setor oferece mais de 100 opções em ordem alfabética pt-BR, com pesquisa sem diferenciar maiúsculas ou acentos. Também encontra termos comuns como healthtech, fintech, agtech e IoT. Use as setas e Enter para selecionar pelo teclado, ou clique na opção desejada. “Outro setor” permite informar uma atividade que não está no catálogo, com até 80 caracteres. Não é uma classificação oficial de CNAE. O servidor aceita o mesmo catálogo e os setores personalizados; os filtros de startups e ranking incluem as novas atividades cadastradas. Nenhuma migração SQL adicional é necessária para esta mudança.

## Consulta e preenchimento

Com consulta automática ativada, um CNPJ numérico válido dispara uma consulta após 650ms. O navegador envia o documento à API do projeto; somente o servidor consulta `https://brasilapi.com.br/api/cnpj/v1/{cnpj}`. CPF não é enviado ao provedor. CNPJ alfanumérico permanece aceito para cadastro, mas a integração atual o direciona à verificação manual.

A resposta é reduzida a razão social, fantasia, situação cadastral, CNAE, município, UF, abertura e endereço. Quadro societário e contatos recebidos do provedor não são importados. A fonte e o horário da consulta são registrados. BrasilAPI é uma fonte intermediária: consulta não equivale a certificação de regularidade nem aprovação jurídica.

O cliente identifica a aplicação com `User-Agent: ADTIS-Maturidade/0.1.0`. Há um [relato no repositório da BrasilAPI](https://github.com/BrasilAPI/BrasilAPI/issues/826) de recusa do identificador padrão do `fetch` Node (`node`) com HTTP 403. A identificação não simula um navegador nem garante que outros bloqueios sejam resolvidos. Se o provedor ainda recusar a requisição, o sistema retorna `REGISTRY_FORBIDDEN` com HTTP 503, distinguindo a falha externa da autorização da sessão local; não repete a consulta nem tenta contornar a recusa. Alterações neste cliente exigem reiniciar `npm start`; não é necessário recompilar a interface. Nenhuma senha ou configuração de banco é alterada.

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

## Central de triagem automatizada (migração 008)

Abra **Triagem automatizada** na navegação para consultar a fila: impedimentos primeiro, depois pendências e cadastros prontos para decisão. Pesquise uma startup ou filtre a situação. Abra uma análise para consultar sua central.

A central reconsulta CNPJ automaticamente ao abrir uma análise editável quando a consulta está ausente ou passou de sete dias. Não é um monitor agendado em segundo plano. Há reconsulta manual, correção do cadastro com recálculo e download de resumo textual. CPF não é enviado à BrasilAPI. Falha do provedor preserva dados e revisão anteriores, mostra o erro e permite nova tentativa. Conflitos de revisão recarregam a análise sem sobrescrever a gravação de outro usuário.

As regras `triage-2` fazem dez conferências: existência e validade da consulta, situação ativa, responsável/e-mail, descrição, estágio, CNAE de sete dígitos, razão social, UF e abertura. Comparações de razão social toleram pontuação, acentos e caixa; não são prova de identidade. O sistema calcula pendências, prioridade, completude e próximos passos. Completude é cobertura dessas conferências, não índice de maturidade nem aprovação. Consulta desconhecida ou vencida permanece pendente; impedimento cadastral conhecido impede iniciar auditoria até atualização da fonte, também no PostgreSQL.

Corrigir cadastro salva os dados privados, incrementa a revisão e recalcula a triagem. A API mantém fonte, horário, versão de regras e resultados das conferências na auditoria sem copiar e-mail, telefone ou descrição. Perfis e consultas somente podem ser alterados pelo responsável alocado, com startup ativa em EM_TRIAGEM. Avaliações fora da triagem preservam o resumo salvo e não permitem correção por esta rota.

### O que não é manual

- Validar documento e detectar cadastro duplicado (rotinas já existentes).
- Consultar e preencher dados disponíveis do CNPJ numérico.
- Detectar consulta vencida e reconsultar ao abrir a análise editável.
- Comparar os campos cadastrais com os da fonte.
- Identificar cadastro não ativo, campos faltantes e divergências.
- Calcular pendências, prioridade e percentual conferido.
- Organizar a fila e preparar as próximas ações.
- Preparar o resumo textual; o usuário apenas solicita o download.
- Registrar as alterações e impedir gravações concorrentes indevidas.
- Bloquear início de auditoria quando existe impedimento cadastral conhecido.

### O que continua humano

Informar dados que não existem na fonte (contato, solução e estágio), corrigir divergências, comprovar CPF/vínculo e autenticidade de documentos, avaliar elegibilidade do CNAE/atividade e registrar decisão/justificativa. Leitura de PDFs/OCR e análise por IA não estão implementadas nesta etapa. Nenhuma empresa é aprovada automaticamente.

### Atualizar o banco

Com os arquivos atualizados, preservando `.env.local`, pare a API e rode da raiz:

```sh
psql -X -h localhost -U postgres -d adtis -f db/self-hosted/10-aplicar-schema.sql
npm run db:check
npm run dev
```

A migração `008_triage_automation.sql` adiciona permissão restrita de atualização de perfil, política RLS e bloqueio de impedimento. Não altera o documento legal nem apaga avaliações. A demonstração hospedada mostra a interface; reconsultas e gravações reais exigem a API conectada ao seu banco.

## Referências de documentos na triagem

A central permite registrar tipo, título, origem/localização, situação de conferência, validade e observação. São referências privadas; não há upload, leitura de conteúdo, OCR nem consulta automática dos links. “Conferido por mim” é uma declaração humana. A interface não abre nem busca URLs automaticamente.

As regras `triage-3` acrescentam conferência de referências e validade. Para CNPJ, o resumo indica se constituição e vínculo foram registrados como conferidos; para CPF, verifica vínculo. Isso organiza pendências, sem certificar autenticidade ou substituir decisão jurídica. Documentos vencidos e arquivados não atendem essa conferência. Datas de validade são avaliadas na zona America/Fortaleza.

As referências podem ser editadas, arquivadas e restauradas durante EM_TRIAGEM pelo responsável alocado. Arquivar preserva o registro. Todas as ações incrementam a revisão da análise e geram auditoria sem copiar título, localização ou observações privadas. Não há migração nova: usa o perfil privado da migração 008. Listagens e ranking continuam sem expor as referências.

`POST /analyses/{id}/triage-evidence` recebe `{revision,action,id?,evidence?}`. Ações: add, update, archive e restore. evidence contém type (CONSTITUICAO/VINCULO/SOLUCAO/REGULATORIO/OUTRO), title (3–120), reference (3–1000), status (RECEBIDO/VALIDADO), validUntil (data opcional) e note (até 1000). Exige sessão, Origin e Idempotency-Key. Limite de 200 registros incluindo arquivados; URLs com credenciais ou protocolos não HTTP/HTTPS são recusadas. Localizações textuais são permitidas.

A edição de dados da triagem e das referências participa do aviso de alterações não salvas ao navegar, voltar ou recarregar a página. Cancelar edição exige confirmação quando há rascunho alterado. A decisão de triagem fica desabilitada até salvar ou descartar esse rascunho. Nenhum rascunho privado é gravado em localStorage.

## Máscaras e arquivos complementares

CPF, CNPJ numérico/alfanumérico, telefone brasileiro e CNAE têm formatação de entrada. CPF/CNPJ são validados por dígitos verificadores antes de qualquer consulta, também na API. Telefone é normalizado com DDD/código de país e validado no servidor. Notas de critérios continuam limitadas a inteiros de 0 a 5; máscaras não mudam notas ou índices. Campos complementares ficam agrupados como opcionais.

O cadastro permite pré-conferir até cinco arquivos locais PDF/PNG/JPEG de até 10 MB cada. Verifica extensão, MIME declarado, assinatura, estrutura mínima e calcula SHA-256 antes de aceitar os metadados. Arquivos inválidos não são registrados. O conteúdo não sai do navegador, não há upload, OCR, antivírus ou prova de autenticidade. A API valida e guarda somente metadados privados, explicitamente marcados como não verificados pelo servidor. Não recebe bytes para recalcular o hash.

## Espaço de análise e acompanhamento

A análise se divide em **Triagem e cadastro**, **Critérios e evidências** e **Resultado e decisão**. A entrada em uma análise em triagem abre a primeira área; avaliações em auditoria abrem os critérios. Mudanças de área exigem salvar ou descartar rascunhos. O cadastro e as referências continuam protegidos pelo responsável alocado e pelo estado da análise.

Nos critérios, pesquise por código, nome ou orientação dentro da dimensão atual. Filtre notas positivas sem evidência, itens com evidência ou notas zero. Zero é uma nota válida e não significa automaticamente “não respondido”. Os contadores mostram referências informadas por dimensão, sem certificar seus conteúdos. A navegação anterior/próxima preserva o rascunho; “Descartar alterações” restaura as notas e evidências da última gravação. Notas positivas sem referência continuam sendo zeradas pelo servidor na gravação.

O resultado mostra os pontos sobre o máximo da versão utilizada, sem fixar o total em 33 critérios. Há exportação CSV dos critérios salvos e resumo individual para impressão/PDF. Exportações ficam desabilitadas enquanto existem alterações de notas não salvas.

Na fila de triagem, pesquise sem acentos por startup, setor ou cidade e combine situação e prioridade. Impedimentos aparecem primeiro. Os totais superiores se referem à fila completa; a lista e o CSV respeitam os filtros. Não há aprovação em lote. Startups ganha filtro por etapa; o quadro de análises ganha busca; pendências permite buscar, filtrar impedimentos e exportar a seleção sem contatos ou documentos legais.

Ranking oferece seleção rápida das primeiras duas ou três startups filtradas para comparação, limpeza da seleção e CSV detalhado por dimensão. A posição exportada é a posição original no ranking publicado, mesmo após filtros ou ordenação local. Não há recálculo das notas no navegador.

Relatórios usa resultados salvos no servidor, com filtros por startup/setor, estado e período de seis ou doze meses. A contagem e os arquivos respeitam a seleção; média e alertas são explicitamente identificados como referentes a toda a base no período. Durante troca de período, resultados anteriores não podem ser exportados sob o novo rótulo. O resumo abre uma versão de impressão; para PDF, escolha “Salvar como PDF” no diálogo do navegador. Análises em andamento aparecem como provisórias, e cada relatório informa a versão e a quantidade dos critérios.

Esta etapa não requer migração SQL adicional: utiliza o perfil privado e as permissões da migração 008. Validação: testes unitários, API/PostgreSQL e build normal/estático. Consulta externa testada com provedor simulado; não houve inspeção visual em navegador nem publicação nesta etapa.
