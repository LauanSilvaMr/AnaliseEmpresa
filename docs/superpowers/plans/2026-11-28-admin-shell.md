# Administração dentro do sistema

Pedido: preservar o layout dos painéis e manter todas as áreas administrativas no mesmo sistema, acessíveis pela barra lateral principal. A execução permanece na branch autorizada; sem alterar banco, permissões ou enviar mensagens.

Solução: usar a mesma composição dos painéis existentes, com Administração na região central e uma única barra lateral. Seus oito itens ficam subordinados a Administração. O conteúdo administrativo incorporado não mostra uma segunda barra lateral. Links internos de relatórios, analítica e pedidos passam pela navegação do sistema. URLs antigas continuam compatíveis para referências e testes existentes; a navegação do produto usa exclusivamente o shell. Preservar as autorizações de API e a seleção de conta por aba.

Prévia 4173: apresentar exemplos identificados como demonstração, somente leitura, sem conceder sessão ou chamar mutações. A interface autenticada 3000 continua consultando o backend.

1. Testar primeiro a navegação interna, preservação de destinos e restrição por capacidade.
2. Integrar painel, submenu, área selecionada e links; incorporar conteúdo sem sidebar duplicada; exemplos somente na prévia estática.
3. Rodar unidades, build e teste isolado de navegador autenticado e restrito; inspecionar desktop/mobile na prévia e aplicação real. Revisão independente final e commit na branch existente.

Foco da revisão: mensagens somente da janela incorporada e da mesma origem; controles ocultos sem capacidade não abrem área privilegiada; conteúdo real nunca substituído por dados fictícios após erro de API; mudança de aba/conta preserva seleção correta; submenu acessível recolhido e em celular; links não removem o shell.

## Decisões e revisão

A composição incorporada foi escolhida para preservar os módulos e o desenho existentes. As URLs antigas continuam atendidas por compatibilidade; os links do produto usam o shell. Esta compatibilidade não cria uma autorização alternativa.

A revisão independente encontrou navegação alterada por mensagem tardia e rótulos indistintos no menu recolhido; ambos foram reproduzidos por testes antes da correção. O teste visual também reproduziu a Visão Geral aparecendo junto de um link administrativo direto; seleção e montagem inicial agora são reconciliadas. Mensagens exigem origem, janela, rota ativa e consulta correspondente à carga atual. Rótulos compactos ficam visíveis no menu estreito.

O achado inicialmente menor de limpar o filtro de empresa foi reclassificado como regressão funcional: a URL do shell restauraria um filtro que o usuário acabou de remover. Ele entra na mesma correção para preservar a operação existente. A revisão não executou navegador, troca autenticada de contas ou testes de banco; os resultados são do executor, sem alegar auditoria nova do backend. Sem novas permissões ou mudanças de banco.

A fonte institucional Plus Jakarta Sans foi preservada. A exceção do detector é limitada a esse valor em `frontend/src/admin/embedded.css`; os avisos preexistentes no HTML principal não motivaram um redesenho fora do pedido.

## Resultado

Entrega local implementada e validada por341unidades, navegador da prévia em desktop/celular, quatro regressões e ensaio autenticado/conta restrita em PostgreSQL18 descartável. Filtro individual reproduzido RED e corrigido GREEN no ensaio final. Nenhum achado da revisão permaneceu sem correção.

A regressão ampla passou nas etapas iniciais e parou por timeout de Inteligência Empresarial em `v2-approved-ui-browser.mjs:298`; não está integralmente aprovada. Evidência, limites e IDs no avanço19 de `docs/ADTIS-ID-PROGRESSO.md`. Servidores3000/4173 disponíveis. Sem mudança de schema/dados existentes ou envio externo.


## Correção de entendimento — opções expostas

O usuário esclareceu que não deseja grupo expansível. Administração agora é apenas título de seção; todos os destinos autorizados ficam permanentemente expostos na barra lateral, inclusive na Visão Geral. Retiradas as setas de expansão e o link do título. Roteamento e autorização mantidos por um marcador de disponibilidade sem interação. A nova exigência teve RED/GREEN no navegador;341 unidades, prévia desktop/mobile, quatro regressões e ensaio autenticado/negativo passaram. Evidência no avanço20.
