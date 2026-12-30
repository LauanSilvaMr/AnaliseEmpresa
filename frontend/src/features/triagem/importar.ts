import { perguntas } from '../../../../shared/triagem-catalogo.mjs';
import { config, STATUS, CONF } from '../../../../shared/triagem-config.mjs';
import type { Pesquisa, Resposta } from '../../../../shared/triagem-pontos.mjs';

const nome = (s: unknown) => String(s).normalize('NFC').trim().toLocaleLowerCase('pt-BR');
function validar(ok: unknown): asserts ok {
  if (!ok) throw new Error('Arquivo de pesquisa inválido ou de outra empresa. Confira a análise e a versão.');
}
// Só os campos de pesquisa são importados. Pontos, assinaturas e conclusão pertencem ao servidor.
export function importar(json: string, empresa: string, id: string, exigirConclusao = false): Pesquisa {
  const raw = JSON.parse(json);
  const linhas = (Array.isArray(raw) ? raw : [raw]).filter((x) => nome(x?.empresa ?? x?.meta?.empresa) === nome(empresa));
  validar(linhas.length === 1);
  const row = linhas[0];
  if (exigirConclusao) validar(row.concluida === true);
  validar(!row.analysisId || row.analysisId === id);
  const obj = row.ficha ?? row;
  validar(
    (obj.versao === config.versao || (!obj.versao && row.meta)) &&
      obj.ans &&
      typeof obj.ans === 'object' &&
      !Array.isArray(obj.ans),
  );
  const referencias: unknown[] = obj.evs ?? [];
  validar(Array.isArray(referencias));
  const ids = new Map<unknown, number>();
  const evs = referencias.map((e, i) => {
    if (typeof e === 'string') return e;
    validar(e && typeof e === 'object' && 'id' in e);
    if ('del' in e && e.del) return '';
    ids.set(e.id, i);
    return Object.entries(e)
      .filter(
        ([k, v]) =>
          ['tipo', 'titulo', 'inst', 'url', 'ref', 'pag', 'pub', 'consulta', 'conf', 'valid', 'res', 'doc'].includes(k) &&
          typeof v === 'string' &&
          v,
      )
      .map(([, v]) => v)
      .join(' · ');
  });
  validar(evs.length <= 40);
  const ans: Pesquisa['ans'] = {};
  for (const q of perguntas) {
    const a = obj.ans[q.id];
    if (!a) continue;
    const alt: number[] = a.alt == null ? [] : Array.isArray(a.alt) ? a.alt : [a.alt];
    validar(alt.every((i) => Number.isInteger(i) && q.opcoes[i]) && (q.tipo === 'multi' || alt.length <= 1));
    const r: Resposta = { alt };
    for (const k of ['st', 'just', 'obs', 'data', 'links', 'doc', 'outro', 'conf', 'n2txt'] as const) {
      if (a[k] != null) {
        validar(typeof a[k] === 'string' && a[k].length <= 2500);
        r[k] = a[k];
      }
    }
    validar(!r.st || STATUS.some((x) => x[0] === r.st));
    validar(!r.conf || CONF.some((x) => x[0] === r.conf));
    if (q.id === 'B1.2' && a.ad2 != null && a.ad2 !== '') {
      const ad =
        typeof a.ad2 === 'number'
          ? a.ad2
          : perguntas.find((x) => x.id === 'B1.3')!.opcoes.findIndex((o) => o.rotulo === a.ad2);
      validar(Number.isInteger(ad) && ad >= 0 && ad <= 4);
      r.ad2 = ad;
    }
    if (a.ev?.length) {
      validar(Array.isArray(a.ev));
      r.ev = a.ev.map((v: unknown) => {
        const i = ids.get(v) ?? v;
        validar(typeof i === 'number' && Number.isInteger(i) && evs[i]);
        return i;
      });
    }
    ans[q.id] = r;
  }
  validar(Object.keys(ans).length);
  const fontes = evs.map((_, i) => {
    const dados = obj.fontes?.[i] ?? referencias[i];
    if (!dados || typeof dados !== 'object') return {};
    return Object.fromEntries(
      Object.entries(dados).filter(
        (entry): entry is [string, string] =>
          ['tipo', 'titulo', 'inst', 'url', 'ref', 'pag', 'pub', 'consulta', 'conf', 'valid', 'res', 'doc'].includes(
            entry[0],
          ) &&
          typeof entry[1] === 'string' &&
          entry[1].length <= 2500,
      ),
    );
  });
  return { versao: config.versao, ans, evs, ...(fontes.some((f) => Object.keys(f).length) ? { fontes } : {}) };
}
