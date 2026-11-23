# ADTIS 2.0 — Código-fonte separado (migração fiel)

Este pacote foi extraído **do HTML anexado**, mantendo a estrutura de apresentação, estilos e lógica já existentes. Não é uma reconstrução visual aproximada.

## Como abrir

Requer Node.js 18 ou superior. No terminal, dentro desta pasta:

```bash
npm start
```

Abra `http://localhost:4173`. Não abra `index.html` diretamente por `file://`: o carregamento dos módulos depende do servidor HTTP. Para conferir sintaxe e recursos locais: `npm run verify`. Para preparar uma pasta estática de publicação: `npm run build` (saída em `dist/`).

## Organização

- `index.html` — somente marcação e estrutura da Visão Geral, sem scripts JavaScript grandes nem CSS embutido.
- `src/shell/overview-controller.js` — dados, regras e ações da Visão Geral, antes embutidos no HTML.
- `src/shell/styles/` — estilos da Visão Geral e suas adaptações visuais na ordem original.
- `src/shell/scripts/` — navegação e pontes entre módulos.
- `src/shell/bootstrap.js` — inicialização do renderizador existente.
- `pages/` — marcação estrutural separada de cada painel.
- `src/panels/<painel>/styles/` — CSS de cada módulo.
- `src/panels/<painel>/scripts/` — JavaScript de cada módulo, mantendo ordem original.
- `vendor/` — dependências JavaScript originais para renderizar sem CDN. Fontes são carregadas via Google Fonts e não são redistribuídas neste pacote.

## Importante — o que foi e o que não foi feito

**Feito:** descompactação do HTML original; extração do CSS/JavaScript; páginas individuais para Central de Análises, Gestão de Pessoas, Ranking Geral e Acompanhamento 360; apontamento dos quatro iframes para páginas independentes, preservando a navegação e a aparência; servidor local sem dependências; build estático.

**Não feito:** migração integral dos milhares de elementos e das regras para componentes React/JSX/TypeScript; implementação de API, banco, autenticação, persistência no servidor ou remoção de dados demonstrativos. O runtime de renderização da Visão Geral usa React como no arquivo original; alguns módulos ainda compartilham mensagens via iframes. Isso é uma **primeira etapa de extração fiel**, não uma afirmação de que já está pronto para produção.

### Próximos passos recomendados

Refatorar primeiro o Acompanhamento 360 e o cadastro em componentes, criar contrato de API/serviços e substituir dados demonstrativos por registros reais. Só então remover as pontes de compatibilidade, com testes de regressão visual tela por tela.

## Verificações desta entrega

Foram conferidos os caminhos dos arquivos locais, a sintaxe de todos os scripts JavaScript e a geração de `dist/`. Uma comparação visual automática entre o HTML original e o projeto em execução não foi possível no ambiente de teste; portanto, revise visualmente as cinco telas antes de publicar.

## Correções de layout — 23/11/2026

- **Ranking Geral:** restaurada a folha de estilos de integração `src/shell/styles/16-ranking-view.css`. Ela define o tamanho do painel e do iframe para ocupar toda a região útil, impedindo que o ranking apareça apenas num quadro de 300×150 px no canto.
- **Acompanhamento Empresarial:** a nova folha `src/panels/acompanhamento-360/styles/02-layout-fluido.css` remove o limite de largura de 1540 px do contêiner principal e da visão detalhada, reduz as margens laterais e mantém as regras responsivas existentes.
- Não foram alterados os dados ilustrativos, os controladores, a paleta ou o conteúdo dos painéis.
- Validação estática: `npm run verify` e `npm run build`. A comparação visual automática não foi concluída neste ambiente.
