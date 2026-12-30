/**
 * Kit de pesquisa da N1 (item 3.3): links que abrem a busca já preenchida pelo CNPJ ou pelo nome da empresa.
 * Só ABRE links no navegador do analista: o sistema não acessa nem raspa nenhum desses sites.
 * Minimização (LGPD): a busca de perfis profissionais é só para o analista concluir sobre a equipe; o que se
 * grava é a conclusão e a fonte, nunca o perfil copiado da pessoa.
 */
export const KIT_VERSAO = "2026.12.2";
/** Fontes que o analista pode marcar como consultadas quando o critério não tem pergunta-chave. */
export const FONTES_PADRAO = Object.freeze(["Formulário", "Site", "ANVISA", "INPI", "PNCP", "Receita", "Notícias"]);
/** Fontes oficiais: marcadas como consultadas, com link de evidência, dão força "fonte oficial" (2.4). */
export const FONTES_OFICIAIS = /^(ANVISA|INPI|PNCP|Receita|CNAE|Município IBGE|Resultados de editais)/i;

const soDigitos = (v) => String(v ?? "").replace(/\D/g, "");
const q = (t) => encodeURIComponent(t);

/** Links do kit. `cnpj` com ou sem máscara; sem CNPJ válido, as buscas por CNPJ saem da lista. */
export function linksDePesquisa({ cnpj, nome, cidade } = {}) {
  const doc = soDigitos(cnpj);
  const temCnpj = /^\d{14}$/.test(doc);
  const n = String(nome ?? "").trim();
  const c = String(cidade ?? "").trim();
  const out = [];
  if (temCnpj) {
    out.push({ id: "anvisa", rotulo: "ANVISA · consulta pública de produtos", url: `https://consultas.anvisa.gov.br/#/saude/q/?cnpj=${doc}` });
    out.push({ id: "pncp", rotulo: "PNCP · contratos pelo CNPJ", url: `https://pncp.gov.br/app/contratos?q=${doc}` });
  }
  if (n) {
    out.push({ id: "inpi", rotulo: "INPI · busca de marcas, patentes e programas", url: `https://busca.inpi.gov.br/pePI/servlet/LoginController?action=login` , dica: `Pesquise por: ${temCnpj ? doc : n}` });
    out.push({ id: "web", rotulo: "Busca na web pelo nome e pela cidade", url: `https://www.google.com/search?q=${q(`"${n}"${c ? " " + c : ""}`)}` });
    out.push({ id: "perfis", rotulo: "Perfis profissionais públicos (guarde só a conclusão)", url: `https://www.google.com/search?q=${q(`"${n}" site:linkedin.com`)}` });
  }
  return out;
}

/** Marca ou desmarca uma fonte consultada na nota do critério, com a data da consulta (AAAA-MM-DD). */
export function alternarConsulta(consultas = [], fonte, hoje = new Date().toISOString().slice(0, 10)) {
  return consultas.some((x) => x.fonte === fonte) ? consultas.filter((x) => x.fonte !== fonte) : [...consultas, { fonte, em: hoje }].slice(0, 10);
}

/** Fontes consultadas válidas: até 10 itens, cada um só com { fonte, em: AAAA-MM-DD }. Ausente também vale. */
export function consultasValidas(consultas) {
  if (consultas === undefined) return true;
  return Array.isArray(consultas) && consultas.length <= 10 && consultas.every((x) =>
    x && typeof x === "object" && Object.keys(x).every(k=>['fonte','em','url'].includes(k)) &&
    (x.url===undefined||(typeof x.url==='string'&&x.url.length<=2000&&/^https?:\/\//i.test(x.url))) &&
    typeof x.fonte === "string" && x.fonte.trim().length > 0 && x.fonte.length <= 120 &&
    typeof x.em === "string" && /^\d{4}-\d{2}-\d{2}$/.test(x.em));
}
