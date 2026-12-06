# MISSÃO DEFINITIVA — REESTRUTURAÇÃO ARQUITETURAL, MODULARIZAÇÃO E DESACOPLAMENTO DOS DASHBOARDS DO ADTIS

## 1. Contextualização da missão

Atue como uma equipe multidisciplinar composta por:

- Arquiteto de software sênior;
- Engenheiro full-stack;
- Especialista em React, JavaScript e TypeScript;
- Engenheiro de backend e microsserviços;
- Especialista em PostgreSQL;
- Especialista em segurança e governança;
- Engenheiro de observabilidade;
- Especialista em UI/UX e arquitetura da informação;
- Engenheiro de qualidade e testes automatizados.

Sua missão é realizar uma reestruturação completa, segura e funcional da arquitetura de navegação e da organização dos módulos do ADTIS.

Atualmente, diversas funcionalidades estão concentradas em um ambiente denominado Diagnóstico de Oportunidades, que contém quatro grandes áreas:

1. Web Analytics Global;
2. Diagnóstico Empresarial (Sistema Filho);
3. Gestão de Pessoas e Convites;
4. Administração & DISEC.

Dentro de Administração & DISEC existe uma concentração adicional de funcionalidades administrativas, técnicas, operacionais e institucionais.

Essa organização deverá ser substituída por uma arquitetura modular, na qual cada área definida neste documento possuirá seu próprio dashboard, sua própria rota e acesso independente pela barra lateral.

Não realizar apenas uma alteração superficial de layout. A reorganização deverá ser arquitetural, funcional, visual e estrutural, respeitando integralmente as funcionalidades e os dados existentes.

---

# 2. Regras inegociáveis

## 2.1. Dashboards absolutamente protegidos

Os seguintes dashboards já estão aprovados e não poderão sofrer alterações:

1. Visão Geral;
2. Central de Análise;
3. Gestão de Pessoas;
4. Ranking Geral;
5. Acompanhamento 360°;
6. Metodologia DISEC.

Essas páginas deverão permanecer integralmente preservadas.

É expressamente proibido:

- Alterar seus layouts;
- Alterar seus componentes visuais;
- Alterar seus gráficos;
- Alterar seus indicadores;
- Alterar suas funcionalidades;
- Alterar suas regras de negócio;
- Alterar seus cálculos;
- Alterar seus filtros;
- Alterar suas permissões;
- Alterar seus fluxos operacionais;
- Alterar suas rotas atuais;
- Alterar sua comunicação com o backend;
- Alterar a metodologia DISEC;
- Alterar os pesos, critérios e classificações da metodologia;
- Substituir componentes aprovados por novos componentes;
- Modificar estilos compartilhados de maneira que provoquem regressões nessas páginas.

Caso seja necessário alterar componentes compartilhados da aplicação para permitir a nova navegação, garantir que essas alterações não produzam qualquer impacto visual ou funcional nas páginas protegidas.

A única mudança admitida no ambiente dessas páginas é a atualização da estrutura global da barra lateral necessária para disponibilizar os novos módulos, preservando seus conteúdos internos.

Registrar evidências antes e depois da implementação para comprovar sua integridade.

---

# 3. Auditoria obrigatória do repositório

Antes de implementar qualquer alteração, realizar uma análise profunda do repositório atual do ADTIS.

Não trabalhar com suposições.

Identificar os componentes, serviços, arquivos, rotas, tabelas e dependências realmente existentes.

Analisar:

- Histórico de commits relevantes;
- Estrutura do frontend;
- Arquitetura do backend;
- Componentes React;
- Arquivos JavaScript e TypeScript;
- Serviços Go;
- APIs internas e externas;
- PostgreSQL;
- Migrações;
- Autenticação;
- Autorização;
- Controle de acesso;
- Navegação;
- Barra lateral;
- Gerenciamento de estado;
- Componentes compartilhados;
- Sistema Filho;
- Web Analytics;
- Auditoria;
- Segurança;
- Webhooks;
- Integrações de e-mail;
- Workers;
- Automações;
- WebSocket;
- Server-Sent Events;
- OpenTelemetry;
- Serviços de observabilidade;
- Testes automatizados;
- Dependências entre funcionalidades.

Construir um inventário técnico contendo:

- Nome da funcionalidade;
- Localização atual;
- Componentes responsáveis;
- Endpoints utilizados;
- Dependências;
- Dados consumidos;
- Permissões necessárias;
- Eventos em tempo real;
- Nova localização proposta;
- Riscos de regressão.

Nenhuma funcionalidade deverá ser removida ou transferida sem que suas dependências sejam previamente compreendidas.

---

# 4. Remoção de funcionalidades desnecessárias

## 4.1. Remover Captação e Questionários

Remover o módulo legado denominado Captação e Questionários.

A remoção não deverá limitar-se a ocultar o botão da barra lateral.

Remover, quando forem exclusivos desse módulo:

- Item de navegação;
- Dashboard;
- Componentes;
- Telas;
- Formulários;
- Submenus;
- Rotas;
- Endpoints;
- Handlers;
- Serviços;
- Estados;
- Permissões específicas;
- Dependências;
- Eventos;
- Testes obsoletos;
- Referências;
- Configurações;
- Documentação desatualizada;
- Código morto.

Eliminar integralmente a funcionalidade descontinuada da experiência operacional do ADTIS.

### Restrição crítica

Não confundir Captação e Questionários com o Sistema Filho.

O Sistema Filho continuará existindo e funcionando normalmente.

Preservar:

- Recepção dos diagnósticos empresariais;
- Processamento dos formulários externos;
- Comunicação entre sistemas;
- APIs de integração;
- Recebimento gradual de informações, quando implementado;
- Validação de dados;
- Histórico de diagnósticos;
- Qualificação;
- Revisão;
- Publicação;
- Integração com o ADTIS;
- Dados históricos.

Não remover tabelas, registros ou serviços compartilhados que sejam necessários ao Diagnóstico Empresarial.

Não executar exclusões destrutivas de dados históricos sem autorização expressa.

## 4.2. Remover Contas neste navegador

Remover integralmente a funcionalidade denominada Contas neste navegador.

Eliminar:

- Botão na barra lateral;
- Interface de seleção de contas;
- Modal de gerenciamento de contas locais;
- Alternância entre contas armazenadas no navegador;
- Componentes exclusivos;
- Estados exclusivos;
- Persistência local exclusiva dessa funcionalidade;
- Rotas específicas;
- Serviços e referências obsoletos.

Não deixar a funcionalidade apenas escondida.

### Preservar obrigatoriamente

- Autenticação principal;
- Login;
- Logout;
- Sessões legítimas;
- Recuperação de senha;
- Renovação de sessão;
- Controle de identidade;
- Gestão de usuários;
- Segurança de autenticação;
- Revogação de sessões;
- Cookies de autenticação;
- Auditoria de acesso.

A remoção da funcionalidade de múltiplas contas locais não poderá prejudicar o funcionamento da autenticação institucional.

---

# 5. Eliminação dos agrupadores legados

Descontinuar o modelo de navegação que mantém as quatro grandes áreas dentro de Diagnóstico de Oportunidades.

Remover Diagnóstico de Oportunidades como dashboard agrupador legado após a migração integral de suas funcionalidades.

Remover também Administração & DISEC como contêiner de múltiplos módulos administrativos.

Isso não significa eliminar suas funcionalidades.

Todas deverão ser redistribuídas conforme a estrutura definida neste documento.

Eliminar a necessidade de o usuário navegar por uma sequência de abas apenas para acessar áreas administrativas independentes.

Não deixar versões duplicadas das páginas antigas e novas.

Caso existam links antigos utilizados externamente, avaliar redirecionamentos compatíveis para os novos destinos, mantendo as validações de autorização.

---

# 6. Estrutura definitiva da barra lateral

A nova barra lateral deverá possuir exatamente as seguintes áreas funcionais, considerando os dashboards preservados e os módulos reorganizados.

## 6.1. Operações principais — dashboards protegidos

01. Visão Geral
02. Central de Análise
03. Gestão de Pessoas
04. Ranking Geral
05. Acompanhamento 360°
06. Metodologia DISEC

## 6.2. Monitoramento e inteligência

07. Web Analytics Global
08. Diagnóstico Empresarial
09. Gestão de Pessoas e Convites

## 6.3. Governança e segurança

10. Auditoria e Segurança
11. Diagnóstico e Saúde
12. Gestão Institucional
13. Aprovações — Maker-Checker
14. Relatórios Oficiais

## 6.4. Operações institucionais

15. Caixas Institucionais
16. Painéis de Clientes
17. E-mails e Entregas
18. Importação em Lote

## 6.5. Infraestrutura e integrações

19. APIs e Integrações
20. Automação
21. SLA e Benchmarking
22. Webhooks — HMAC
23. Inspeção Técnica — API

A arquitetura final deverá possuir 23 dashboards definidos, sendo seis dashboards protegidos e dezessete dashboards independentes resultantes da reorganização.

Os títulos das categorias serão exclusivamente elementos de organização visual da barra lateral.

Não transformar essas categorias em novos dashboards agrupadores.

Cada item deverá possuir acesso direto e independente.

---

# 7. Web Analytics Global

Transformar Web Analytics Global em um dashboard independente acessível diretamente pela barra lateral.

Não fragmentar suas funcionalidades em dashboards adicionais.

Preservar integralmente todas as áreas atualmente existentes.

Consolidar no mesmo dashboard:

### 7.1. Visão Global Executiva

- Usuários online;
- Sessões;
- Usuários únicos;
- Pageviews;
- Eventos por minuto;
- Formulários;
- Disponibilidade das APIs;
- Erros críticos;
- Incidentes;
- Indicadores consolidados.

### 7.2. Tráfego

- Origem do tráfego;
- Páginas acessadas;
- Eventos;
- Volume de acessos;
- Dispositivos;
- Navegadores;
- Sistemas operacionais;
- Períodos de acesso.

### 7.3. Sessões ao vivo

- Sessões ativas;
- Duração;
- Horários;
- Atividade recente;
- Navegação;
- Atualização em tempo real.

### 7.4. Geolocalização

- Distribuição territorial;
- Estados;
- Municípios;
- Ranking por UF;
- Indicadores geográficos.

### 7.5. Produto

- Adoção de funcionalidades;
- Engajamento;
- Utilização dos módulos;
- Indicadores de comportamento.

### 7.6. Funis e coortes

- Fluxos de conversão;
- Abandono;
- Retenção;
- Indicadores de jornada.

### 7.7. UX e Web Vitals

- LCP;
- INP;
- CLS;
- Indicadores de desempenho;
- Experiência do usuário.

### 7.8. Saúde das APIs

- Requisições;
- Latência;
- Disponibilidade;
- Erros;
- Indicadores HTTP.

### 7.9. Infraestrutura e dados

- Serviços;
- Banco de dados;
- Consumo de recursos;
- Telemetria;
- Indicadores de infraestrutura.

### 7.10. Incidentes

- Ocorrências;
- Severidade;
- Histórico;
- Estado operacional.

### 7.11. Logs globais

- Eventos;
- Requisições;
- Logs operacionais;
- Correlação de eventos.

### 7.12. Segurança

- Eventos de segurança;
- Acessos;
- Bloqueios;
- Indicadores de monitoramento.

### 7.13. Operações

- Controles existentes;
- Indicadores operacionais;
- Acompanhamento de atividades.

### 7.14. Relatórios

- Relatórios analíticos;
- Exportações;
- Indicadores consolidados.

### 7.15. Layout e regras

Preservar os controles atualmente existentes e necessários ao funcionamento do Web Analytics.

### 7.16. BI

Preservar o espaço e as funcionalidades de Business Intelligence efetivamente existentes, sem apresentar recursos ainda não implementados como funcionais.

Todas essas áreas deverão permanecer dentro de Web Analytics Global.

Não criar dezesseis dashboards separados para suas subseções.

Preservar:

- WebSocket;
- SSE;
- PostgreSQL LISTEN/NOTIFY;
- OpenTelemetry;
- Eventos;
- Filtros globais;
- Comparação de períodos;
- Atualização em tempo real;
- Seleção de sistemas;
- Seleção de ambientes;
- Fuso horário;
- Indicadores;
- Gráficos;
- Exportações.

Garantir a apresentação correta do horário institucional em America/Fortaleza, sem alterar a persistência de timestamps em UTC.

Não utilizar dados simulados para representar atividades reais em produção.

Os recursos de demonstração existentes, se necessários, deverão permanecer isolados dos dados operacionais.

---

# 8. Diagnóstico Empresarial — unificação integral do Sistema Filho

Esta é uma exigência obrigatória e prioritária.

O Sistema Filho deverá ser representado por um único dashboard independente denominado Diagnóstico Empresarial.

Não criar dashboards adicionais com os nomes:

- Sistema Filho;
- Sistema Filho — Analítica;
- Diagnóstico Empresarial — Sistema Filho;
- Analytics do Sistema Filho;
- Administração do Sistema Filho.

Consolidar integralmente as funcionalidades das áreas atualmente denominadas:

- Diagnóstico Empresarial (Sistema Filho);
- Sistema Filho (Analítica), localizada em Administração & DISEC.

As duas áreas deverão constituir um único módulo.

Não manter duplicidades na barra lateral.

## 8.1. Escopo funcional

Preservar e organizar dentro do Diagnóstico Empresarial, conforme as funcionalidades existentes no repositório:

- Recepção dos diagnósticos;
- Inscrições empresariais;
- Dados recebidos;
- Identificação das empresas;
- Histórico de diagnósticos;
- Resultados;
- Processamento;
- Validação;
- Qualificação;
- Revisão;
- Publicação;
- Pendências;
- Inconsistências;
- Status operacionais;
- Indicadores analíticos;
- Monitoramento de integrações;
- Comunicação entre sistemas;
- Histórico de transmissões;
- Falhas de integração;
- Dados consolidados;
- Gráficos;
- Tabelas;
- Filtros;
- Exportações;
- Controles administrativos específicos;
- Eventos em tempo real.

Identificar quais funcionalidades realmente existem e preservar todas elas.

Não inventar dados, endpoints ou operações inexistentes.

## 8.2. Organização interna

Organizar o Diagnóstico Empresarial internamente em áreas coesas, conforme necessário:

- Visão geral;
- Diagnósticos recebidos;
- Qualificação e revisão;
- Situação e publicação;
- Inteligência analítica;
- Monitoramento e integrações;
- Histórico.

Essas divisões são uma referência de organização interna, não uma autorização para criar novos dashboards na barra lateral.

Não modificar regras existentes de qualificação, revisão ou publicação sem necessidade comprovada.

## 8.3. Independência técnica

O Sistema Filho poderá continuar existindo internamente como serviço, aplicação, integração ou estrutura técnica.

A nomenclatura Sistema Filho poderá permanecer:

- Nas APIs;
- No backend;
- Nos serviços;
- No código;
- Na documentação técnica;
- Nos registros de integração.

A experiência do usuário deverá apresentar somente Diagnóstico Empresarial como módulo principal correspondente ao Sistema Filho.

---

# 9. Gestão de Pessoas e Convites

Transformar a área existente Gestão de Pessoas e Convites em um dashboard independente.

Preservar todas as suas funcionalidades internas.

Não fragmentar essa área em dashboards menores.

Preservar, conforme implementado:

- Gestão de convites;
- Envio de convites;
- Histórico;
- Convites pendentes;
- Convites aceitos;
- Convites expirados;
- Reenvios;
- Revogações;
- Ativação de contas;
- Vinculação institucional;
- Controle de identidade;
- Perfis;
- Permissões;
- Indicadores;
- Registros operacionais.

### Restrição fundamental

Gestão de Pessoas e Convites é um módulo diferente do dashboard Gestão de Pessoas já aprovado.

Não substituir, fundir ou modificar a Gestão de Pessoas protegida.

Caso existam funcionalidades compartilhadas, preservar a fonte de dados e os serviços responsáveis, evitando duplicação de regras de negócio.

---

# 10. Desmembramento integral de Administração & DISEC

As funcionalidades atualmente concentradas em Administração & DISEC deverão ser extraídas e transformadas em dashboards independentes.

Cada módulo deverá possuir:

- Rota própria;
- Página própria;
- Identificação própria;
- Controle de acesso próprio;
- Componentes organizados;
- Tratamento de erros;
- Estados de carregamento;
- Estados vazios;
- Integração real com os dados;
- Testes;
- Documentação.

A antiga área Administração & DISEC não deverá continuar existindo como agrupador operacional.

A Metodologia DISEC aprovada deverá permanecer completamente intacta.

---

# 11. Auditoria e Segurança

Criar um dashboard independente para Auditoria e Segurança.

Transferir todas as funcionalidades atualmente presentes na respectiva subseção.

Organizar o módulo para oferecer uma experiência institucional, analítica e operacional.

Considerar a apresentação dos dados existentes em:

- Indicadores de auditoria;
- Eventos registrados;
- Eventos críticos;
- Acessos bem-sucedidos;
- Tentativas malsucedidas;
- Requisições negadas;
- Alterações administrativas;
- Alterações de permissões;
- Histórico de autenticação;
- Ações sensíveis;
- Registros de segurança;
- Filtros por usuário;
- Filtros por evento;
- Filtros por período;
- Detalhamento de registros;
- Histórico cronológico;
- Exportação autorizada.

Substituir a apresentação excessivamente simples de registros técnicos por uma interface estruturada, pesquisável e legível.

Apresentar os nomes dos eventos em linguagem compreensível, preservando o identificador técnico quando necessário.

Exemplo:

LOGIN_SUCCEEDED → Autenticação bem-sucedida.

REQUEST_DENIED → Requisição negada.

Não remover os registros originais.

Garantir integridade, confidencialidade e controle de acesso aos logs.

Não permitir edição ou exclusão arbitrária dos registros de auditoria.

---

# 12. Diagnóstico e Saúde

Criar um dashboard independente destinado à saúde operacional e técnica do ADTIS.

Preservar os mecanismos de diagnóstico existentes.

Organizar:

- Estado dos serviços;
- Disponibilidade;
- Saúde do backend;
- Saúde do frontend;
- Banco de dados;
- Serviços Go;
- Workers;
- Integrações;
- Readiness;
- Liveness;
- Latência;
- Falhas;
- Incidentes;
- Histórico operacional;
- Diagnósticos técnicos.

Utilizar resultados reais de verificações existentes.

Não apresentar serviços como saudáveis sem evidência técnica.

Diferenciar claramente:

- Operacional;
- Degradado;
- Indisponível;
- Não verificado;
- Em manutenção.

Não confundir Diagnóstico e Saúde com Diagnóstico Empresarial.

O primeiro representa a saúde técnica do ADTIS; o segundo representa o Sistema Filho.

---

# 13. APIs e Integrações

Criar um dashboard independente responsável pelas integrações e APIs.

Preservar e organizar:

- APIs internas;
- APIs externas;
- Integrações entre sistemas;
- Disponibilidade;
- Estado das conexões;
- Histórico de requisições;
- Latência;
- Falhas;
- Configurações autorizadas;
- Credenciais mascaradas;
- Indicadores;
- Integrações com provedores;
- Monitoramento operacional.

Nunca expor:

- Tokens completos;
- Chaves de API;
- Senhas;
- Segredos;
- Credenciais de banco de dados;
- Chaves HMAC;
- Variáveis de ambiente sensíveis.

Evitar duplicar a lógica existente de integração.

---

# 14. Caixas Institucionais

Criar um dashboard independente para Caixas Institucionais.

Preservar as funcionalidades efetivamente existentes relacionadas a:

- Caixas;
- Canais institucionais;
- Configurações;
- Identidades;
- Mensagens;
- Responsáveis;
- Permissões;
- Histórico;
- Estado operacional.

Não inventar uma infraestrutura de correio eletrônico caso o módulo existente não possua essa finalidade.

Respeitar integralmente sua natureza funcional atual.

---

# 15. Gestão Institucional

Criar um dashboard independente para Gestão Institucional.

Preservar as configurações, os recursos administrativos e os controles institucionais atualmente existentes.

Organizar, quando disponíveis:

- Informações institucionais;
- Configurações organizacionais;
- Unidades;
- Responsabilidades;
- Políticas;
- Parâmetros administrativos;
- Histórico de alterações;
- Controles de governança.

Não alterar as configurações da Metodologia DISEC protegida.

Não transformar Gestão Institucional em um novo contêiner genérico para todas as funcionalidades administrativas.

---

# 16. Relatórios Oficiais

Criar um dashboard independente para Relatórios Oficiais.

Preservar:

- Relatórios existentes;
- Geração;
- Histórico;
- Exportação;
- Filtros;
- Períodos;
- Autorizações;
- Documentos;
- Identificação dos responsáveis;
- Configurações existentes.

Diferenciar relatórios oficiais de relatórios analíticos internos do Web Analytics.

Não utilizar resultados fictícios.

Não alterar os cálculos oficiais ou os critérios metodológicos existentes.

---

# 17. Painéis de Clientes

Criar um dashboard independente denominado Painéis de Clientes.

Preservar integralmente as funcionalidades atualmente presentes na respectiva subseção de Administração & DISEC.

Organizar os controles existentes relacionados a:

- Clientes;
- Empresas;
- Acessos;
- Painéis externos;
- Configurações;
- Disponibilidade;
- Indicadores;
- Permissões;
- Monitoramento;
- Histórico.

Não modificar os dashboards externos já existentes sem autorização específica.

Não alterar o Acompanhamento 360°.

---

# 18. E-mails e Entregas

Criar um dashboard independente para E-mails e Entregas.

Preservar a infraestrutura de envio de e-mails e suas integrações.

Organizar, conforme disponível:

- Estado do provedor;
- E-mails enviados;
- E-mails entregues;
- E-mails pendentes;
- E-mails rejeitados;
- Falhas;
- Bounces;
- Filas;
- Workers;
- Tentativas de entrega;
- Reprocessamento autorizado;
- Templates;
- Histórico;
- Webhooks de entrega;
- Indicadores operacionais.

Preservar a integração com Resend quando existente.

Garantir consistência entre os estados registrados no ADTIS e os estados efetivamente informados pelo provedor.

Não registrar uma mensagem como entregue apenas porque uma requisição foi aceita.

Não enviar e-mails reais durante testes automatizados sem autorização.

Não expor credenciais do provedor.

---

# 19. Automação

Criar um dashboard independente denominado Automação.

Extrair as funcionalidades atualmente presentes em Automação (Hora a Hora).

Preservar:

- Automações existentes;
- Agendamentos;
- Execuções;
- Histórico;
- Estado das tarefas;
- Falhas;
- Reprocessamento autorizado;
- Configurações;
- Frequência;
- Última execução;
- Próxima execução;
- Indicadores.

Garantir que a migração não provoque execução duplicada de tarefas.

Não duplicar cron jobs, workers ou agendadores.

Não iniciar automações desativadas sem autorização.

---

# 20. SLA e Benchmarking

Criar um dashboard independente para SLA e Benchmarking.

Preservar:

- Indicadores de desempenho;
- Metas existentes;
- Níveis de serviço;
- Histórico;
- Comparações;
- Tempos operacionais;
- Desvios;
- Violações;
- Indicadores comparativos;
- Filtros;
- Relatórios existentes.

Distinguir indicadores medidos de metas configuradas.

Não apresentar métricas estimadas como valores observados.

---

# 21. Webhooks — HMAC

Criar um dashboard independente para Webhooks — HMAC.

Preservar:

- Webhooks existentes;
- Eventos;
- Assinaturas;
- Validação HMAC;
- Histórico de entregas;
- Falhas;
- Respostas HTTP;
- Tentativas;
- Reprocessamento autorizado;
- Configurações;
- Indicadores.

Garantir:

- Verificação de assinaturas;
- Proteção contra replay, quando implementada;
- Idempotência;
- Validação de payloads;
- Controle de acesso;
- Mascaramento de segredos;
- Rastreabilidade.

Não desabilitar a validação HMAC para facilitar testes ou integrações.

---

# 22. Importação em Lote

Criar um dashboard independente para Importação em Lote.

Extrair as funcionalidades existentes de Importação em Lote (CSV).

Preservar:

- Importação de arquivos;
- Validação;
- Processamento;
- Mapeamento;
- Histórico;
- Erros;
- Registros válidos;
- Registros inválidos;
- Resultado da importação;
- Controles existentes.

Garantir tratamento adequado de:

- Arquivos inválidos;
- Registros duplicados;
- Falhas parciais;
- Campos obrigatórios;
- Limites de tamanho;
- Codificação;
- Inconsistências.

Não importar dados fictícios em ambientes operacionais.

Não adicionar operações destrutivas sem confirmação e autorização adequadas.

---

# 23. Aprovações — Maker-Checker

Criar um dashboard independente denominado Aprovações — Maker-Checker.

Preservar os mecanismos de aprovação existentes.

Organizar:

- Solicitações;
- Aprovações pendentes;
- Solicitações aprovadas;
- Solicitações rejeitadas;
- Histórico;
- Solicitantes;
- Aprovadores;
- Justificativas;
- Datas;
- Estados;
- Rastreabilidade.

Preservar o princípio de segregação de responsabilidades conforme as regras vigentes.

Não permitir que a modularização crie caminhos alternativos capazes de contornar uma aprovação obrigatória.

Não confundir este módulo com E-mails e Entregas.

---

# 24. Inspeção Técnica — API

Criar um dashboard independente denominado Inspeção Técnica — API.

Preservar todas as ferramentas existentes de inspeção técnica.

Organizar, conforme disponível:

- Endpoints;
- Métodos HTTP;
- Estado das requisições;
- Respostas;
- Latência;
- Inspeção de eventos;
- Diagnósticos;
- Logs;
- Resultados de verificações;
- Histórico técnico.

Diferenciar este módulo de APIs e Integrações.

APIs e Integrações deverá concentrar gestão e monitoramento das integrações.

Inspeção Técnica deverá concentrar análise e diagnóstico técnico das APIs.

Restringir operações sensíveis aos perfis autorizados.

Não permitir a execução arbitrária de comandos ou requisições externas sem mecanismos adequados de validação.

---

# 25. Arquitetura de navegação

Implementar uma navegação modular, centralizada e consistente.

Cada dashboard reorganizado deverá possuir uma rota independente.

Sugestão inicial de rotas, adaptável à arquitetura existente:

- /web-analytics
- /diagnostico-empresarial
- /pessoas-convites
- /auditoria-seguranca
- /diagnostico-saude
- /gestao-institucional
- /aprovacoes
- /relatorios-oficiais
- /caixas-institucionais
- /paineis-clientes
- /emails-entregas
- /importacao-lote
- /apis-integracoes
- /automacao
- /sla-benchmarking
- /webhooks
- /inspecao-tecnica

Essas rotas representam uma proposta de nomenclatura.

Antes de implementá-las, verificar as convenções existentes, possíveis colisões e dependências.

Não modificar as rotas dos seis dashboards protegidos.

Garantir:

- Navegação direta;
- Atualização correta da página;
- Deep links;
- Histórico do navegador;
- Identificação do módulo ativo;
- Controle de acesso;
- Redirecionamento compatível;
- Tratamento de rotas inexistentes;
- Preservação de filtros quando apropriado;
- Ausência de telas duplicadas.

---

# 26. Reestruturação visual da barra lateral

A barra lateral deverá ser reorganizada para suportar o aumento da quantidade de módulos sem se tornar confusa.

Utilizar categorias visuais claras:

- Operações principais;
- Monitoramento e inteligência;
- Governança e segurança;
- Operações institucionais;
- Infraestrutura e integrações.

Essas categorias não deverão possuir dashboards próprios.

Implementar:

- Seções recolhíveis, quando apropriado;
- Indicação visual do módulo ativo;
- Navegação compacta;
- Hierarquia tipográfica;
- Espaçamento equilibrado;
- Rolagem independente, quando necessária;
- Identificação integral dos nomes;
- Navegação por teclado;
- Acessibilidade;
- Persistência não sensível do estado de expansão.

Evitar:

- Excesso de ícones;
- Ícones decorativos;
- Elementos circulares desnecessários;
- Grandes espaços vazios;
- Nomes cortados;
- Menus duplicados;
- Submenus excessivos;
- Navegação horizontal redundante;
- Sobrecarga visual.

A barra lateral deverá transmitir organização institucional e profissionalismo.

Não redesenhar desnecessariamente o shell global ou os conteúdos das páginas aprovadas.

---

# 27. Identidade visual dos novos dashboards

Todos os dashboards reorganizados deverão seguir a identidade visual institucional do ADTIS.

Utilizar como referência:

- Verde institucional escuro: #0E3A34;
- Verde principal: #14574b;
- Verde intermediário: #2f9b83;
- Verde menta: #7fd4bd;
- Fundo institucional: #f1f5f3;
- Superfícies: #ffffff;
- Bordas: #e1eae6;
- Texto principal: #0d2925;
- Tipografia: Plus Jakarta Sans.

Preservar as exceções visuais já aprovadas nos módulos protegidos.

Não aplicar gradientes decorativos indiscriminadamente.

Priorizar uma experiência:

- Institucional;
- Premium;
- Analítica;
- Moderna;
- Compacta;
- Informativa;
- Profissional;
- Consistente.

## 27.1. Composição visual

Cada dashboard deverá ser planejado segundo sua finalidade.

Não utilizar um template genérico idêntico para todos os módulos.

Um dashboard de auditoria deverá parecer uma central de auditoria.

Um dashboard de infraestrutura deverá parecer uma central de monitoramento técnico.

Um dashboard de relatórios deverá priorizar documentos, geração e histórico.

Um dashboard de e-mails deverá priorizar entregabilidade, filas e ocorrências.

Utilizar, quando houver dados que justifiquem:

- Indicadores;
- Tabelas inteligentes;
- Gráficos;
- Séries temporais;
- Distribuições;
- Comparações;
- Painéis de detalhes;
- Filtros;
- Histórico;
- Barras de progresso;
- Estados operacionais.

Não adicionar gráficos apenas por estética.

Não utilizar elementos redundantes que apresentem o mesmo dado diversas vezes.

## 27.2. Aproveitamento do espaço

Priorizar notebooks e monitores.

Utilizar:

- Grid responsivo;
- Blocos lado a lado;
- Composições assimétricas;
- Distribuições em L, quando úteis;
- Tabelas de largura adequada;
- Cabeçalhos compactos;
- Agrupamentos funcionais;
- Tipografia legível;
- Espaçamento reduzido, sem prejudicar a leitura.

Evitar páginas excessivamente longas quando a informação puder ser organizada horizontalmente.

Não reduzir o tamanho dos textos apenas para encaixar mais informações.

---

# 28. Arquitetura de componentes

Organizar os novos dashboards de maneira modular.

Uma possível estrutura conceitual é:

- Módulos;
- Páginas;
- Componentes;
- Serviços;
- Hooks;
- Tipos;
- Configurações;
- Permissões;
- Testes.

Adaptar essa organização à arquitetura real do repositório.

Evitar:

- Arquivos monolíticos;
- Componentes gigantes;
- Dependências circulares;
- Importações desnecessárias;
- Estados globais excessivos;
- Duplicação de código;
- Acoplamento entre dashboards;
- Regras de negócio no layout;
- Chamadas de API repetidas;
- Componentes mortos.

Extrair componentes compartilhados apenas quando isso for tecnicamente vantajoso e não causar regressões nas páginas protegidas.

Não reescrever o sistema inteiro sem necessidade.

Não realizar migrações indiscriminadas de linguagem ou framework.

---

# 29. Backend, banco de dados e integridade funcional

A modularização dos dashboards não deverá provocar duplicação de serviços ou dados.

Preservar as fontes oficiais de informação.

Garantir:

- Consistência transacional;
- Integridade referencial;
- Validação no servidor;
- Controle de concorrência;
- Idempotência;
- Rastreabilidade;
- Compatibilidade das APIs;
- Tratamento de erros;
- Paginação;
- Consultas eficientes.

Não criar uma tabela para cada dashboard simplesmente porque ele se tornou independente.

Não duplicar tabelas existentes.

Não alterar migrações já aplicadas.

Quando uma mudança estrutural for comprovadamente necessária, utilizar uma nova migração versionada, revisável e segura.

Não executar exclusões destrutivas de dados.

Preservar o histórico institucional.

---

# 30. Segurança e permissões

Preservar os quatro perfis existentes do ADTIS:

1. Super Administrador;
2. Administrador;
3. Analista Geral;
4. Usuário Empresa/Startup.

Não criar novos perfis apenas para acomodar os novos dashboards.

Construir uma matriz de acesso baseada nas permissões efetivamente existentes.

Aplicar controle de acesso:

- Na barra lateral;
- Nas rotas;
- Nos componentes;
- Nos endpoints;
- Nas operações;
- No backend;
- No acesso aos dados.

A ausência de um item na barra lateral não deverá ser utilizada como mecanismo exclusivo de segurança.

Garantir que usuários não autorizados não possam acessar módulos por URL direta ou requisição manual.

Não ampliar privilégios existentes.

Não conceder acesso administrativo automaticamente durante a reorganização.

Preservar:

- RBAC;
- RLS, quando existente;
- Autenticação;
- Autorização;
- Validação de sessão;
- Auditoria;
- Proteção de operações sensíveis;
- Segregação de responsabilidades.

---

# 31. Tempo real e observabilidade

Preservar a infraestrutura de comunicação em tempo real existente.

Identificar os mecanismos utilizados:

- SSE;
- WebSocket;
- PostgreSQL LISTEN/NOTIFY;
- OpenTelemetry;
- Workers;
- Streams;
- Eventos internos.

Garantir que a separação dos módulos não crie conexões desnecessárias ou duplicadas.

Implementar, quando compatível com a arquitetura:

- Reaproveitamento de conexões;
- Inscrição por módulo;
- Cancelamento de inscrições ao sair da página;
- Reconexão controlada;
- Tratamento de eventos repetidos;
- Limpeza de listeners;
- Atualização seletiva dos componentes;
- Controle de frequência das atualizações.

Não substituir mecanismos em tempo real funcionais por polling indiscriminado.

Não degradar a observabilidade existente.

---

# 32. Desempenho e carregamento

A existência de 23 dashboards não deverá significar o carregamento simultâneo de todos eles.

Garantir que cada módulo carregue seus próprios recursos conforme necessário.

Avaliar:

- Lazy loading;
- Code splitting;
- Carregamento por rota;
- Tree shaking;
- Importações sob demanda;
- Paginação;
- Virtualização de grandes tabelas;
- Cancelamento de requisições;
- Cache controlado;
- Deduplicação de consultas;
- Otimização de gráficos;
- Redução do bundle inicial.

Não carregar todos os gráficos e bibliotecas analíticas ao abrir o sistema.

Preservar desempenho em notebooks com recursos limitados.

Medir antes e depois:

- Tamanho dos bundles;
- Tempo de carregamento;
- Número de requisições;
- Uso de memória;
- Tempo de resposta;
- Renderizações;
- Conexões em tempo real.

Não inventar resultados de benchmarking.

---

# 33. Estratégia de implementação

Executar a missão em fases controladas.

## Fase 01 — Auditoria e inventário

- Analisar o repositório;
- Mapear funcionalidades;
- Mapear rotas;
- Mapear dependências;
- Identificar páginas protegidas;
- Registrar baseline visual e funcional;
- Construir matriz de migração.

## Fase 02 — Arquitetura de navegação

- Planejar o registro dos módulos;
- Definir rotas;
- Definir categorias;
- Definir permissões;
- Preparar a nova estrutura da barra lateral.

## Fase 03 — Remoção de funcionalidades obsoletas

- Remover Captação e Questionários;
- Remover Contas neste navegador;
- Eliminar código morto exclusivo;
- Preservar dependências compartilhadas;
- Validar autenticação e Sistema Filho.

## Fase 04 — Migração dos três grandes dashboards

- Web Analytics Global;
- Diagnóstico Empresarial;
- Gestão de Pessoas e Convites.

Garantir a unificação completa do Sistema Filho em Diagnóstico Empresarial.

## Fase 05 — Desmembramento administrativo

Extrair os quatorze módulos administrativos definidos neste documento.

Transferir todas as funcionalidades, uma por uma.

Validar a integridade de cada módulo antes de prosseguir.

## Fase 06 — Refinamento visual

- Adaptar os dashboards à sua finalidade;
- Melhorar hierarquia;
- Organizar indicadores;
- Melhorar tabelas;
- Melhorar controles;
- Eliminar redundâncias;
- Preservar identidade institucional.

## Fase 07 — Integrações e segurança

- Validar APIs;
- Validar permissões;
- Validar banco de dados;
- Validar workers;
- Validar eventos;
- Validar e-mails;
- Validar webhooks;
- Validar automações.

## Fase 08 — Remoção dos agrupadores legados

Somente após confirmar que todas as funcionalidades foram transferidas:

- Descontinuar Diagnóstico de Oportunidades como agrupador;
- Descontinuar Administração & DISEC como agrupador;
- Remover componentes legados;
- Remover rotas obsoletas ou implementar redirecionamentos compatíveis;
- Eliminar referências duplicadas.

## Fase 09 — Testes e homologação

Executar testes completos de funcionamento, integração, segurança, regressão e desempenho.

## Fase 10 — Documentação e entrega

Documentar todas as mudanças e apresentar evidências da implementação.

---

# 34. Testes obrigatórios

Realizar testes unitários, de integração e end-to-end.

Quando compatível com o projeto, utilizar Playwright para testes visuais e funcionais.

Validar individualmente os 23 dashboards.

## 34.1. Testes das páginas protegidas

Comprovar que as seguintes páginas permanecem intactas:

- Visão Geral;
- Central de Análise;
- Gestão de Pessoas;
- Ranking Geral;
- Acompanhamento 360°;
- Metodologia DISEC.

Comparar:

- Capturas de tela antes e depois;
- Conteúdo;
- Componentes;
- Indicadores;
- Gráficos;
- Rotas;
- Regras;
- Comportamentos;
- Permissões;
- Resultados dos cálculos.

Desconsiderar apenas as diferenças esperadas na navegação global.

## 34.2. Testes dos módulos reorganizados

Validar:

- Carregamento;
- Navegação;
- Atualização de página;
- Filtros;
- Tabelas;
- Gráficos;
- Botões;
- Formulários;
- Exportações;
- Permissões;
- Dados;
- Operações;
- Integrações;
- Estados de erro;
- Estados vazios;
- Responsividade.

## 34.3. Testes de remoção

Comprovar que:

- Captação e Questionários não aparece na barra lateral;
- Suas funcionalidades exclusivas foram removidas;
- Contas neste navegador não aparece na barra lateral;
- Sua funcionalidade exclusiva foi removida;
- A autenticação continua funcional;
- O Sistema Filho continua funcional;
- Os dados históricos permanecem íntegros.

## 34.4. Testes de unificação

Comprovar que:

- Existe somente um dashboard Diagnóstico Empresarial;
- Não existe um dashboard separado Sistema Filho — Analítica;
- Todas as funcionalidades anteriores estão disponíveis;
- Os dados analíticos foram preservados;
- As integrações continuam funcionando;
- Não existem rotas concorrentes para o mesmo módulo.

## 34.5. Testes de segurança

Validar:

- Acessos autorizados;
- Acessos negados;
- Acesso direto por URL;
- Manipulação de requisições;
- Isolamento dos dados;
- Permissões por perfil;
- Auditoria;
- Proteção de credenciais;
- Aprovações;
- Sessões.

---

# 35. Controle de versão e proteção do repositório

Antes de alterar o código:

- Verificar a branch atual;
- Verificar o estado do Git;
- Identificar alterações locais;
- Preservar mudanças existentes;
- Confirmar a estratégia de versionamento aplicável.

Não sobrescrever trabalho existente.

Não executar reset destrutivo.

Não utilizar force push.

Não alterar branches protegidas sem autorização.

Realizar commits pequenos, coerentes e rastreáveis.

Exemplos:

- refactor(navigation): modularize institutional navigation
- refactor(legacy): remove deprecated capture module
- refactor(identity): remove browser account switcher
- refactor(analytics): extract global analytics dashboard
- refactor(diagnosis): consolidate child system dashboard
- refactor(admin): extract independent administrative modules
- test(regression): protect approved dashboards
- test(security): validate modular access controls
- docs(architecture): document dashboard modularization

Não realizar deploy automático sem autorização.

---

# 36. Critérios obrigatórios de aceite

A implementação somente poderá ser considerada concluída quando:

- Os seis dashboards protegidos permanecerem intactos;
- Captação e Questionários tiver sido efetivamente removido;
- Contas neste navegador tiver sido efetivamente removido;
- A autenticação permanecer funcional;
- Web Analytics Global possuir dashboard independente;
- Web Analytics Global preservar todas as suas áreas internas;
- Diagnóstico Empresarial possuir um único dashboard independente;
- Toda a analítica do Sistema Filho estiver dentro de Diagnóstico Empresarial;
- Não existir duplicidade do Sistema Filho;
- Gestão de Pessoas e Convites possuir dashboard independente;
- Gestão de Pessoas e Convites não substituir a Gestão de Pessoas aprovada;
- Os quatorze módulos administrativos estiverem independentes;
- Os agrupadores legados tiverem sido descontinuados;
- A barra lateral estiver organizada;
- As permissões estiverem funcionando;
- As APIs estiverem funcionando;
- Os dados históricos estiverem preservados;
- Os mecanismos em tempo real estiverem operacionais;
- Não existirem erros de navegação;
- Não existirem funcionalidades simuladas apresentadas como reais;
- Não existirem botões sem funcionamento;
- Não existirem regressões nas páginas protegidas;
- Os testes estiverem executados;
- O build estiver validado;
- A documentação estiver atualizada.

Não declarar uma funcionalidade concluída apenas porque sua interface foi criada.

---

# 37. Entrega técnica obrigatória

Ao finalizar, apresentar um relatório contendo:

## 37.1. Resumo executivo

- O que foi implementado;
- O que foi removido;
- O que foi preservado;
- O que foi reorganizado;
- Problemas identificados;
- Decisões arquiteturais;
- Riscos remanescentes.

## 37.2. Inventário final

Para cada dashboard, informar:

- Nome;
- Rota;
- Componentes;
- Serviços;
- Endpoints;
- Permissões;
- Estado funcional;
- Testes realizados.

## 37.3. Matriz de migração

Demonstrar a origem e o destino de cada funcionalidade transferida.

Comprovar que nenhuma funcionalidade necessária foi perdida.

## 37.4. Evidências visuais

Apresentar:

- Nova barra lateral;
- Novos dashboards;
- Organização interna;
- Diagnóstico Empresarial unificado;
- Comparação das páginas protegidas.

## 37.5. Evidências técnicas

Apresentar:

- Resultados dos testes;
- Resultado do build;
- Resultados das verificações de segurança;
- Alterações de desempenho;
- Commits realizados;
- Arquivos alterados;
- Pendências reais.

Classificar cada item como:

- Implementado e homologado;
- Implementado, mas não homologado;
- Parcialmente implementado;
- Bloqueado;
- Pendente.

Não declarar sucesso em testes que não foram executados.

---

# 38. Ordem final de prioridade

Respeitar rigorosamente a seguinte ordem:

1. Preservação dos seis dashboards aprovados.
2. Integridade dos dados.
3. Segurança e permissões.
4. Preservação das funcionalidades existentes.
5. Remoção das funcionalidades descontinuadas.
6. Unificação do Diagnóstico Empresarial.
7. Desmembramento dos módulos administrativos.
8. Organização da barra lateral.
9. Qualidade visual.
10. Desempenho.
11. Testes.
12. Documentação.

# DIRETRIZ FINAL

Não entregar apenas um planejamento, um protótipo, uma imagem, uma proposta visual ou uma lista de recomendações.

Implementar efetivamente a reorganização no código existente do ADTIS.

Não reconstruir os dashboards já aprovados.

Não criar sistemas paralelos.

Não duplicar funcionalidades.

Não inventar informações.

Não transformar Web Analytics Global em múltiplos dashboards.

Não dividir Gestão de Pessoas e Convites em múltiplos dashboards.

Não dividir o Sistema Filho em múltiplos dashboards.

O Sistema Filho deverá ser integralmente representado por Diagnóstico Empresarial.

Desmembrar as demais funcionalidades administrativas em módulos independentes.

O resultado final deverá ser um ADTIS modular, organizado, institucional, seguro, escalável, funcional e visualmente consistente, com 23 dashboards definidos e responsabilidades claramente delimitadas.

Execute a missão de forma incremental, verificável e completa, resolvendo os problemas encontrados dentro do escopo e documentando qualquer impedimento real.