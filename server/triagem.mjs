import { insist } from './domain.mjs';
import { config, N2AB, N2ENC, CONF } from '../shared/triagem-config.mjs';
import { perguntas } from '../shared/triagem-catalogo.mjs';
import { estados, pendencias, conferir, pronta, pontos } from '../shared/triagem-pontos.mjs';

const valido = (ok, msg = 'Dados de triagem inválidos.') => insist(ok, 422, 'INVALID_SCREENING', msg);
const objeto = (v) => v && typeof v === 'object' && !Array.isArray(v);
function campos(obj, permitidos) {
  valido(objeto(obj) && Object.keys(obj).every((k) => permitidos.includes(k)));
}
function texto(s) {
  valido(typeof s === 'string' && s.length <= 2500);
  valido(
    !/\S+@\S+\.\S+|\b\d{3}\.?\d{3}\.?\d{3}-?\d{2}\b|\b\d{2}\D?9\d{4}-?\d{4}\b|R\$\s*\d/i.test(s),
    'Retire dados pessoais e valores em dinheiro das anotações.',
  );
}
function validarItens(itens, revisao) {
  campos(
    itens,
    perguntas.map((q) => q.id),
  );
  for (const [id, a] of Object.entries(itens)) {
    const q = perguntas.find((x) => x.id === id);
    const livres = revisao ? ['pergunta', 'resposta'] : ['just', 'obs', 'data', 'outro', 'links', 'doc', 'n2txt'];
    campos(a, [...livres, 'alt', 'ad2', ...(revisao ? ['estado'] : ['st', 'ev', 'conf'])]);
    for (const k of livres) if (k in a) texto(a[k]);
    if ('alt' in a)
      valido(
        Array.isArray(a.alt) &&
          a.alt.length <= (q.tipo === 'multi' ? q.opcoes.length : 1) &&
          a.alt.every((i) => Number.isInteger(i) && q.opcoes[i]),
      );
    if ('ad2' in a) valido(id === 'B1.2' && Number.isInteger(a.ad2) && a.ad2 >= 0 && a.ad2 <= 4);
    if ('st' in a) valido(['', ...estados].includes(a.st));
    if ('conf' in a) valido(CONF.some(([k]) => a.conf === k));
    if ('ev' in a) valido(Array.isArray(a.ev) && a.ev.length <= 40 && a.ev.every((i) => Number.isInteger(i) && i >= 0 && i < 40));
    if ('estado' in a) valido(['', 'Confirmada', 'Alterada', 'Não soube informar'].includes(a.estado));
  }
}
export function registrarTriagem(dados, body, actor, agora) {
  const { ficha, concluir } = body;
  const n2 = body.action === 'entrevista';
  valido(typeof concluir === 'boolean' && objeto(ficha) && ficha.versao === config.versao);
  const anterior = dados.triagem ?? {};
  let base;
  if (n2) {
    insist(anterior.n1?.concluida, 409, 'SCREENING_REQUIRED', 'Conclua a pesquisa de mesa desta análise.');
    campos(ficha, ['versao', 'ab', 'concorda', 'sc', 'enc', 'notas', 'revisoes', 'corte']);
    campos(
      ficha.ab,
      N2AB.map((x) => x[0]),
    );
    valido(Object.values(ficha.ab).every((x) => typeof x === 'boolean'));
    campos(ficha.sc, Object.keys(config.pontosN2));
    valido(Object.values(ficha.sc).every((x) => Number.isInteger(x) && x >= 1 && x <= 5));
    valido(Number.isInteger(ficha.corte) && ficha.corte >= 0 && ficha.corte <= 100);
    valido(['', 'sim', 'nao'].includes(ficha.concorda) && ['', ...N2ENC].includes(ficha.enc));
    valido(objeto(ficha.notas) && Object.keys(ficha.notas).every((k) => /^[a-zA-Z0-9_.-]{1,36}$/.test(k)));
    Object.values(ficha.notas).forEach(texto);
    validarItens(ficha.revisoes, true);
    base = conferir(anterior.n1.ficha, ficha);
    if (concluir)
      valido(pronta(ficha) && !pendencias(base).length, 'Revise o aceite, as conferências, os cinco níveis e o encaminhamento.');
  } else {
    campos(ficha, ['versao', 'ans', 'evs', 'fontes']);
    validarItens(ficha.ans, false);
    valido(Array.isArray(ficha.evs) && ficha.evs.length <= 40);
    ficha.evs.forEach(texto);
    if (ficha.fontes !== undefined) {
      valido(Array.isArray(ficha.fontes) && ficha.fontes.length === ficha.evs.length);
      for (const fonte of ficha.fontes) {
        campos(fonte, ['tipo', 'titulo', 'inst', 'url', 'ref', 'pag', 'pub', 'consulta', 'conf', 'valid', 'res', 'doc']);
        Object.values(fonte).forEach(texto);
      }
    }
    base = ficha;
    if (concluir) valido(!pendencias(base).length, 'Trate todas as perguntas obrigatórias antes de concluir.');
  }
  const etapa = n2 ? 'n2' : 'n1';
  const prev = anterior[etapa];
  const historico = [
    ...(prev?.historico ?? []),
    {
      em: agora.toISOString(),
      por: actor,
      concluida: concluir,
      alterados: Object.keys(n2 ? ficha.revisoes : ficha.ans).filter(
        (k) =>
          JSON.stringify((n2 ? prev?.ficha.revisoes : prev?.ficha.ans)?.[k]) !==
          JSON.stringify((n2 ? ficha.revisoes : ficha.ans)[k]),
      ),
    },
  ].slice(-30);
  dados.triagem = {
    ...(n2 ? { n1: anterior.n1 } : {}),
    [etapa]: { ficha, concluida: concluir, historico, ...(concluir ? { resultado: pontos(base, n2 ? ficha : undefined) } : {}) },
  };
}
