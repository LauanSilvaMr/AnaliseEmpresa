/**
 * Formato dos dados do Ranking Geral (V4). Só documentação (JSDoc): o projeto não usa PropTypes.
 *
 * Origem de cada campo (nada é inventado; o que a API não traz fica null e a tela mostra "—"):
 *  - GET /api/v2/ranking ........ id, nome, setor, cidade, responsavel, trilha, nota, pilares, situação, datas
 *  - GET /api/startups .......... telefone, email, pendencias, n1Concluida (só com a permissão startup.read)
 *  - GET /api/v2/ranking/history  variacaoPosicao (pedido só para as linhas visíveis da tabela)
 *
 * @typedef {'Converter'|'Desenvolver'|'Conectar'|'Nutrir'} Trilha
 * @typedef {'Sem avaliação'|'Em avaliação'|'Avaliada'|'Confirmada'|'No ranking'} Situacao
 *
 * @typedef {Object} Empresa
 * @property {string} id
 * @property {string} nome
 * @property {string|null} setor
 * @property {string|null} cidade
 * @property {string|null} responsavel
 * @property {string|null} telefone          // contato da empresa (/api/startups); null sem acesso ou sem cadastro
 * @property {string|null} email
 * @property {Trilha|null} trilha
 * @property {number|null} nota              // nota DISEC
 * @property {number|null} maturidade
 * @property {number|null} alinhamento
 * @property {number|null} prontidao
 * @property {Situacao} situacao
 * @property {number|null} pendencias        // null = há pendência, mas a contagem não está disponível
 * @property {string|null} atualizadoEm      // ISO: publicação, senão aprovação, senão criação da avaliação
 * @property {number|null} variacaoPosicao   // positivo = subiu; null = histórico ainda não consultado
 * @property {number|null} posicao           // posição no ranking (só "No ranking")
 * @property {string|null} publicadoEm       // ISO da publicação DISEC
 * @property {'VIGENTE'|'REAVALIACAO_SUGERIDA'|'A_REAVALIAR'|null} validade  // validade da trilha (2.5)
 * @property {string|null} validadeMotivo
 * @property {string|null} validadeAte        // ISO do fim da validade
 * @property {boolean} n1Concluida           // etapa N1 (dados/triagem) concluída
 * @property {number} etapa                  // etapa do fluxo da Central (1 Dados … 8 Publicação)
 *
 * @typedef {Object} Filtros
 * @property {'Todas'|Trilha} trilha
 * @property {'Todas'|Situacao} situacao
 * @property {string} setor                  // 'Todos' ou o nome do setor
 * @property {string} busca
 * @property {boolean} pendentes
 *
 * @typedef {'pos'|'nota'|'nome'|'upd'} Ordem
 * @typedef {'ranking'|'panorama'|'comparar'} Aba
 */
export {};
