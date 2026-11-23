# ADTIS 2.0 — Projeto de integração visual e funcional

## Base técnica
Integração aditiva sobre o AnaliseEmpresa, branch feat/adtis-v2: React 19, Node.js, PostgreSQL e APIs autenticadas. O novo HTML aprovado é a referência visual, não uma nova fonte de dados.

## Abordagens analisadas
Recriar sobre HTML puro perderia autenticação e histórico; incorporar iframes do protótipo manteria dados fictícios e múltiplos estados. A abordagem escolhida é reaproveitar os componentes e operações React existentes, estilizando-os gradualmente.

## Identidade visual
Verde #14574b, escuro #0e3a34, texto #0d2925, superfícies #f1f5f3 e #ffffff, bordas #e1eae6, fonte Plus Jakarta Sans. Comparação pixel a pixel requer navegador e homologação específica.

## Entrega inicial
Nova página Acompanhamento Empresarial 360° na navegação, exigindo startup.read no contexto interno. Empresas consultadas apenas pela API, filtro de busca e informações reais de perfil, planos, documentos e reavaliações via módulos existentes. Sem seeds, sem localStorage, sem fabricar notas ou classificações DISEC.

## Segurança e preservação
Sem alterações em contas reais, bancos Railway, migrações SQL, dados históricos, SMTP ou RLS. Controles de navegação não substituem autorização no backend. A branch mais recente feat/railway-test-auth divergiu da base feat/adtis-v2 e precisa ser reconciliada após revisão.

## Fases seguintes
Reconciliar as branches, ampliar as 17 abas com contratos e dados reais, reformular os demais dashboards e portal externo, acrescentar integrações e validar toda a jornada multiusuário, inclusive acessibilidade e responsividade.


## Correção de escopo — substituição dos dashboards
O objetivo do usuário não é apenas mudar cores, fontes ou acrescentar Acompanhamento. É **substituir a composição visual de todos os dashboards antigos pelas telas dos HTMLs novos**, preservando funcionalidades reais e integrando tudo à mesma API e PostgreSQL.

### Matriz de preservação
| Dashboard do novo layout | Componentes/ações anteriores que não podem desaparecer | Estado desta etapa |
|---|---|---|
| Visão Geral | Indicadores calculados, cadastro guiado, filtros, gráficos, jornadas, acesso a pendências e ranking | Shell e aparência renovados; reconstrução fiel do conteúdo HTML ainda pendente |
| Central de Análises | Triagem, auditoria, avaliação DISEC, atribuição, revisão, aprovação, publicação e rastreabilidade | Novo panorama e kanban reformulado; reconstrução fiel ainda pendente |
| Gestão de Pessoas | Solicitações, aprovação, convites, contas, grupos, equipes, vínculos, MFA/ativação, auditoria e revogação | Nova navegação por áreas e estilização; controles atuais preservados; reconstrução fiel ainda pendente |
| Ranking Geral | Filtros, pesquisa, favoritos, comparação, diagnóstico individual, exportação e estados oficiais | Novo panorama real, gráficos e área de ranking modernizada; visual completo da referência ainda pendente |
| Acompanhamento Empresarial 360° | Carteira e perfil 360°, planos, documentos, revisões, histórico, responsabilidades, pendências, interações e relatórios | 17 seções visuais; algumas conectadas à API, outras desabilitadas por falta de contrato; não equivalente ao protótipo completo |
| Portal Empresa | Identidade, cadastro, documentos, solicitações, acompanhamento e acesso limitado ao próprio vínculo | Interface atual preservada; substituição visual ainda pendente |

### Critérios de aceite finais (ainda não alcançados)
1. Comparação visual por dashboard com os HTMLs aprovados em 1366×768, 1920×1080 e dispositivos móveis.
2. Matriz de ações anteriores × novas telas sem nenhum botão, fluxo ou permissão perdido.
3. Cada botão novo executa ação real autorizada; simulações e integrações ausentes não são apresentadas como funcionais.
4. E2E de fluxo externo → aprovação → empresa → DISEC → ranking → acompanhamento, com persistência e reentrada.
5. Testes de regressão e carga, sem operar banco real sem backup e autorização específica.

**Status real:** esta branch é uma migração parcial em desenvolvimento, com build e testes automatizados, não substituição integral já homologada.
