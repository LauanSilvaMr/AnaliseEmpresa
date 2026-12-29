import { GUIA, EX, SIMPLE, CRIT_TXT } from './guia';
import { useState } from 'react';
import { perguntas, type Pergunta } from '../../../../shared/triagem-catalogo.mjs';
import { CCOR, CONF, CRIT, STATUS, config } from '../../../../shared/triagem-config.mjs';
import { erro, pendencias, pontos, type Pesquisa, type Registro, type Resposta } from '../../../../shared/triagem-pontos.mjs';

const fontes = {
  ANVISA: 'https://consultas.anvisa.gov.br/',
  PNCP: 'https://pncp.gov.br/app/editais',
  INPI: 'https://busca.inpi.gov.br/',
  DATASUS: 'https://datasus.saude.gov.br/',
  Finep: 'https://www.finep.gov.br/',
  Funcap: 'https://www.funcap.ce.gov.br/',
};
export const op = (id: string) => perguntas.find((q) => q.id === id)!.opcoes;
export const fmt = (n: number) => n.toLocaleString('pt-BR', { maximumFractionDigits: 1 });
export function Opcoes({
  q,
  alt = [],
  mudar,
  principal,
}: {
  q: Pergunta;
  alt?: number[];
  mudar: (v: number[]) => void;
  principal?: number;
}) {
  return (
    <div className="opcoes">
      {q.opcoes.map((o, i) => (
        <button
          type="button"
          key={i}
          aria-pressed={alt.includes(i)}
          disabled={q.id === 'B1.2' && i === (principal ?? -2) + 1}
          onClick={() => mudar(alt.includes(i) ? alt.filter((k) => k !== i) : q.tipo === 'multi' ? [...alt, i] : [i])}
        >
          <b>{o.rotulo}</b>
          <small>{EX[q.id]?.trl?.[i] || o.descricao}</small>
        </button>
      ))}
    </div>
  );
}
export function Segunda({ ad, mudar }: { ad?: number; mudar: (v: number | undefined) => void }) {
  return (
    <label className="segunda">
      Aderência própria da vertical secundária
      <select value={ad ?? ''} onChange={(e) => mudar(e.target.value === '' ? undefined : Number(e.target.value))}>
        <option value="">A confirmar</option>
        {op('B1.3').map((o, i) => (
          <option key={i} value={i}>
            {o.rotulo}
          </option>
        ))}
      </select>
    </label>
  );
}
export function PainelB1({ d, mudar }: { d: Pesquisa; mudar: (a: Resposta) => void }) {
  const v = pontos(d).vertical,
    s = d.ans['B1.2'];
  return (
    <div className="matriz">
      {(s?.alt?.[0] ?? 0) > 0 && <Segunda ad={s.ad2} mudar={(ad2) => mudar({ ad2 })} />}
      <strong>
        {v ?? 'Pendente'} {v && 'de 5'}
      </strong>
      <progress max={5} value={v ?? 0} />
      {v && fmt((config.pontosPorCriterio.B1 * v) / 5) + ' de 12 pontos'}
      {v && v < 5 && (
        <p className="aviso">
          <b>!</b> A combinação atual limita a nota. Confira a função da solução e a aderência de cada vertical.
        </p>
      )}
      <details>
        <summary>Como foi calculada e como melhorar</summary>Direta vale 5, complementar 4, adjacente até 2 e sem aderência 1.
        Para chegar a 5, comprove uma segunda vertical diferente com aderência direta ou complementar. Indeterminada fica em
        aberto.
      </details>
    </div>
  );
}
export function Evidencias({ d, on }: { d: Pesquisa; on: (v: Pesquisa) => void }) {
  return (
    <section>
      <h2>Evidências reutilizáveis</h2>
      <p>Registre a fonte, o link e a data de consulta. Vincule a referência às perguntas na aba Pesquisa.</p>
      {d.evs.map((v, i) => (
        <label key={i}>
          Referência {i + 1}
          <input
            value={v}
            maxLength={2500}
            onChange={(e) => on({ ...d, evs: d.evs.map((x, j) => (i === j ? e.target.value : x)) })}
          />
        </label>
      ))}
      <button disabled={d.evs.length >= 40} onClick={() => on({ ...d, evs: [...d.evs, ''] })}>
        Adicionar evidência
      </button>
    </section>
  );
}
export function Questionario({
  d,
  on,
  registro,
  criterio,
  filtrar,
}: {
  d: Pesquisa;
  on: (v: Pesquisa) => void;
  registro?: Registro<Pesquisa>;
  criterio: string;
  filtrar: (c: string) => void;
}) {
  const [dicas, mostrar] = useState(true);
  const [status, setStatus] = useState(''),
    [conf, setConf] = useState('');
  const faltam = pendencias(d);
  function alterar(id: string, x: Resposta) {
    const ans = { ...d.ans, [id]: { ...d.ans[id], ...x } };
    if (id === 'B1.1' && x.alt?.length && x.alt[0] + 1 === ans['B1.2']?.alt?.[0])
      ans['B1.2'] = { ...ans['B1.2'], alt: [], ad2: undefined };
    on({ ...d, ans });
  }
  const lista = perguntas.filter(
    (q) =>
      (!criterio || q.criterio === criterio) &&
      (!status || (status === 'pendente' ? faltam.includes(q.id) : d.ans[q.id]?.st === status)) &&
      (!conf || d.ans[q.id]?.conf === conf),
  );
  return (
    <>
      <section className="fontes">
        <b>Onde pesquisar</b>
        {Object.entries(fontes).map(([k, url]) => (
          <a target="_blank" rel="noreferrer" key={k} href={url}>
            {k}
          </a>
        ))}
      </section>
      <section className="campos">
        <label>
          Estado
          <select value={status} onChange={(e) => setStatus(e.target.value)}>
            <option value="">Todas</option>
            <option value="pendente">Pendentes</option>
            {STATUS.map(([id, t]) => (
              <option key={id} value={id}>
                {t}
              </option>
            ))}
          </select>
        </label>
        <label>
          Critério
          <select value={criterio} onChange={(e) => filtrar(e.target.value)}>
            <option value="">Todos</option>
            {Object.entries(CRIT).map(([k, c]) => (
              <option key={k} value={k}>
                {k} · {c.n}
              </option>
            ))}
          </select>
        </label>
        <label>
          Confiança
          <select value={conf} onChange={(e) => setConf(e.target.value)}>
            {CONF.map(([k, t]) => (
              <option key={k} value={k}>
                {k ? t : 'Todas'}
              </option>
            ))}
          </select>
        </label>
        <label className="dicas">
          <input type="checkbox" checked={dicas} onChange={(e) => mostrar(e.target.checked)} />
          Mostrar dicas e exemplos
        </label>
      </section>
      <section>
        <b>Antes de começar · 6 regras rápidas</b>
        <div className="regras">
          {GUIA.map(([num, t, p]) => (
            <div key={num}>
              <b>{num}</b>
              <div>
                <strong>{t}</strong>
                <small>{p}</small>
              </div>
            </div>
          ))}
        </div>
      </section>
      {!lista.length && <p>Nenhuma pergunta atende aos filtros.</p>}
      {lista.map((q, i) => {
        const { id, criterio: c } = q,
          a = d.ans[id] ?? {},
          set = (x: Resposta) => alterar(id, x);
        const campo = (k: 'just' | 'doc' | 'links' | 'outro' | 'n2txt', titulo: string) => (
          <label>
            {titulo}
            <textarea
              rows={2}
              maxLength={2500}
              value={a[k] ?? ''}
              placeholder={k === 'n2txt' ? q.n2 : ''}
              onChange={(e) => set({ [k]: e.target.value })}
            />
          </label>
        );
        const grupo = CRIT_TXT[c],
          ajuda = EX[id];
        return (
          <div key={id}>
            {lista[i - 1]?.criterio !== c && (
              <>
                {lista[i - 1]?.criterio[0] !== c[0] && (
                  <h2 className="pilar">{c[0] === 'A' ? 'Maturidade' : 'Alinhamento ao DISEC'}</h2>
                )}
                <section className="grupo" style={{ borderColor: CCOR[c], backgroundColor: CCOR[c] + '14' }}>
                  <b style={{ background: CCOR[c] }}>{c}</b>
                  <div>
                    <h2>{grupo.q}</h2>
                    <small>
                      {CRIT[c].n} · {config.pontosPorCriterio[c]} pontos
                    </small>
                    <p>{grupo.d}</p>
                    {dicas && (
                      <p className="dica">
                        <b>Dica do bloco</b> · {grupo.tip}
                      </p>
                    )}
                  </div>
                </section>
              </>
            )}
            <article id={'pergunta-' + id} style={{ borderTopColor: CCOR[c] }}>
              <b style={{ color: CCOR[c] }}>
                {id} · {CRIT[c].n}
              </b>
              <h2>{q.texto}</h2>
              {dicas && <p>{SIMPLE[id]}</p>}
              <details>
                <summary>Como responder e onde pesquisar</summary>
                <p>{ajuda.s}</p>
                <ol>
                  {ajuda.steps.map((t) => (
                    <li key={t}>{t}</li>
                  ))}
                </ol>
                {dicas && (
                  <>
                    <p>
                      <b>Exemplo</b> · {ajuda.ex}
                    </p>
                    <p>
                      <b>Evite</b> · {ajuda.ev}
                    </p>
                  </>
                )}
                <p>{q.como}</p>
                <b>Fontes</b> {q.fontes}
              </details>
              <Opcoes q={q} alt={a.alt} principal={d.ans['B1.1']?.alt?.[0]} mudar={(alt) => set({ alt, ad2: undefined })} />
              {a.alt?.some((i) => /^outr[oa]/i.test(q.opcoes[i].rotulo)) && campo('outro', 'Descreva a outra opção')}
              {id === 'B1.3' && <PainelB1 d={d} mudar={(x) => alterar('B1.2', x)} />}
              <div className="campos">
                <label>
                  Situação da resposta
                  <select value={a.st ?? ''} onChange={(e) => set({ st: e.target.value })}>
                    <option value="">Selecione</option>
                    {STATUS.map(([k, t]) => (
                      <option key={k} value={k}>
                        {t}
                      </option>
                    ))}
                  </select>
                </label>
                <label>
                  Confiança
                  <select value={a.conf ?? ''} onChange={(e) => set({ conf: e.target.value })}>
                    {CONF.map(([k, t]) => (
                      <option key={k} value={k}>
                        {t}
                      </option>
                    ))}
                  </select>
                </label>
              </div>
              <small>{STATUS.find((x) => x[0] === a.st)?.[2]}</small>
              {a.st && erro(d, id) && <p className="aviso">{erro(d, id)}</p>}
              {campo('just', 'Justificativa')}
              <details>
                <summary>Fontes, documentos e entrevista</summary>
                {campo('links', 'Links e datas de consulta')}
                {campo('doc', 'Documento ou referência')}
                {d.evs.map(
                  (ev, i) =>
                    ev && (
                      <label key={i}>
                        <input
                          type="checkbox"
                          checked={a.ev?.includes(i) ?? false}
                          onChange={(e) => set({ ev: e.target.checked ? [...(a.ev ?? []), i] : a.ev?.filter((k) => k !== i) })}
                        />
                        {ev}
                      </label>
                    ),
                )}
                {campo('n2txt', 'Pergunta para a N2')}
              </details>
              <details>
                <summary>Histórico</summary>
                {registro?.historico
                  .filter((h) => h.alterados.includes(id))
                  .map((h) => (
                    <p key={h.em}>{new Date(h.em).toLocaleString('pt-BR')} · revisão salva</p>
                  ))}
              </details>
            </article>
          </div>
        );
      })}
    </>
  );
}
