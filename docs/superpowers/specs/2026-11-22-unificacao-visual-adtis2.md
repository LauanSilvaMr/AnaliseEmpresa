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
