/** Exportação CSV da lista filtrada: separador ";", BOM UTF-8, arquivo ranking-geral.csv. */
export const COLUNAS_CSV = ['Posição', 'Empresa', 'Setor', 'Cidade', 'Responsável', 'Trilha', 'Nota DISEC', 'Maturidade', 'Alinhamento', 'Prontidão', 'Situação', 'Pendências'];

// Texto que começa com = + - @ vira fórmula no Excel: prefixa com apóstrofo (números ficam como estão).
const celula = (v) => {
  const s = v == null ? '' : typeof v === 'string' && /^[=+\-@\t\r]/.test(v) ? `'${v}` : String(v);
  return `"${s.replaceAll('"', '""')}"`;
};

/** @param {import('../types').Empresa[]} lista */
export function gerarCsv(lista) {
  const linhas = lista.map((d) => [d.posicao ?? '', d.nome, d.setor, d.cidade, d.responsavel, d.trilha, d.nota, d.maturidade, d.alinhamento, d.prontidao, d.situacao, d.pendencias ?? 'Sim']);
  return '﻿' + [COLUNAS_CSV, ...linhas].map((r) => r.map(celula).join(';')).join('\r\n');
}

export function baixarCsv(conteudo, nome = 'ranking-geral.csv') {
  const a = document.createElement('a');
  a.href = URL.createObjectURL(new Blob([conteudo], { type: 'text/csv;charset=utf-8' }));
  a.download = nome;
  document.body.append(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(a.href), 1000);
}
