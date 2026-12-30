import { GUIA, EX, SIMPLE, CRIT_TXT, KW, MOD, WHY, TPL } from './guia';
import { Fragment, useState, type CSSProperties } from 'react';
import { perguntas, type Pergunta } from '../../../../shared/triagem-catalogo.mjs';
import { CCOR, CONF, CRIT, STATUS, config } from '../../../../shared/triagem-config.mjs';
import { erro, pontos, type Pesquisa, type Registro, type Resposta } from '../../../../shared/triagem-pontos.mjs';

const registrar: Record<string, string[]> = {
  'A1.1': ['Nível original', 'Nota convertida', 'Evidência do estágio', 'Justificativa da classificação'],
  'A2.3': [
    'Municípios atendidos',
    'Estados atendidos',
    'Unidades atendidas',
    'Organizações atendidas',
    'Abrangência nacional',
    'Abrangência internacional',
  ],
  'A4.1': [
    'Categoria do produto',
    'Finalidade de uso',
    'Autoridade competente',
    'Referência consultada',
    'Situação identificada',
    'Necessidade de revisão especializada',
  ],
  'B1.4': [
    'Problema identificado',
    'Público afetado',
    'Contexto de aplicação',
    'Território afetado',
    'Indicador relacionado',
    'Fonte do indicador',
  ],
  'B5.1': [
    'Município da sede',
    'UF da sede',
    'Município de operação',
    'UF de operação',
    'Filial',
    'Unidade produtiva',
    'Equipe local',
  ],
};
const fontes = {
  ANVISA: 'https://consultas.anvisa.gov.br/',
  PNCP: 'https://pncp.gov.br/app/contratos',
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
        <summary>Como foi calculada e como melhorar</summary>Direta vale 5, complementar 4, adjacente até 2 e sem aderência
        1. Para chegar a 5, comprove uma segunda vertical diferente com aderência direta ou complementar. Indeterminada fica
        em aberto.
      </details>
    </div>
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
  const [abas, abrir] = useState<Record<string, string>>({});
  function alterar(id: string, x: Resposta) {
    const ans = { ...d.ans, [id]: { ...d.ans[id], ...x } };
    if (id === 'B1.1' && x.alt?.length && x.alt[0] + 1 === ans['B1.2']?.alt?.[0])
      ans['B1.2'] = { ...ans['B1.2'], alt: [], ad2: undefined };
    on({ ...d, ans });
  }
  const lista = perguntas.filter((q) => {
    const a = d.ans[q.id];
    if ((criterio && q.criterio !== criterio) || (conf && a?.conf !== conf)) return false;
    if (status === 'respondidas') return !!a?.st;
    if (status === 'pendentes') return !a?.st;
    if (status === 'incompletas') return !!a?.st && !!erro(d, q.id);
    return !status || a?.st === status;
  });
  return (
    <>
      <section className="links">
        <b>Onde pesquisar</b>
        {Object.entries(fontes).map(([nome, url]) => (
          <a key={nome} target="_blank" rel="noopener" href={url}>
            {nome} ↗
          </a>
        ))}
      </section>
      <section className="flt">
        <b>Filtros</b>
        <label>
          Estado
          <select value={status} onChange={(e) => setStatus(e.target.value)}>
            {[
              ['', 'Todas'],
              ['respondidas', 'Respondidas'],
              ['pendentes', 'Não respondidas'],
              ['divergente', 'Divergências'],
              ['confirmar', 'A confirmar na N2'],
              ['incompletas', 'Com problema de validação'],
            ].map(([k, t]) => (
              <option value={k} key={k}>
                {t}
              </option>
            ))}
          </select>
        </label>
        <label>
          Critério
          <select value={criterio} onChange={(e) => filtrar(e.target.value)}>
            <option value="">Todos</option>
            {Object.entries(CRIT).map(([c, v]) => (
              <option value={c} key={c}>
                {c} · {v.n}
              </option>
            ))}
          </select>
        </label>
        <label>
          Confiança
          <select value={conf} onChange={(e) => setConf(e.target.value)}>
            <option value="">Todas</option>
            {CONF.slice(1).map(([k, t]) => (
              <option value={k} key={k}>
                {t}
              </option>
            ))}
          </select>
        </label>
        <label className="tipchk">
          <input type="checkbox" checked={dicas} onChange={(e) => mostrar(e.target.checked)} />
          <span>Mostrar dicas e exemplos</span>
        </label>
      </section>
      <div className="guia">
        <div className="gt">Antes de começar: 6 regras rápidas</div>
        <div className="gg">
          {GUIA.map(([n, t, desc]) => (
            <div className="gi" key={n}>
              <b>{n}</b>
              <div>
                <strong>{t}</strong>
                <span>{desc}</span>
              </div>
            </div>
          ))}
        </div>
      </div>
      <div className="frame">
        {!lista.length && <div className="empty">Nenhuma pergunta com esses filtros.</div>}
        {lista.map((q, i) => {
          const { id, criterio: c } = q,
            a = d.ans[id] ?? {},
            set = (x: Resposta) => alterar(id, x);
          const grupo = CRIT_TXT[c],
            ajuda = EX[id],
            { t, n } = progresso(d, c),
            sp = STATUS.find((x) => x[0] === a.st);
          const peso = config.pesosPerguntas[id],
            multi = q.tipo === 'multi',
            alt = a.alt ?? [],
            tab = abas[id];
          const hist = registro?.historico.filter((h) => h.alterados.includes(id)) ?? [];
          const campo = (k: 'just' | 'obs' | 'n2txt' | 'links' | 'doc' | 'outro', titulo: string, ajuste = '') => (
            <div className="rc pair">
              <div className="rch">
                <b>{titulo}</b>
              </div>
              {ajuste && <p className="rh">{ajuste}</p>}
              {(k === 'just' || k === 'obs' || k === 'n2txt') && (
                <div className="tpl">
                  <span>Respostas prontas:</span>
                  {TPL[k].map((v) => (
                    <button
                      key={v}
                      className="tp"
                      onClick={() => set({ [k]: [a[k], v].filter(Boolean).join(' ').slice(0, 2500) })}
                    >
                      {v}
                    </button>
                  ))}
                </div>
              )}
              <textarea
                aria-label={titulo + ' ' + id}
                rows={6}
                maxLength={2500}
                value={a[k] ?? ''}
                placeholder={k === 'n2txt' ? q.n2 : titulo}
                onChange={(e) => set({ [k]: e.target.value })}
              />
            </div>
          );
          return (
            <Fragment key={id}>
              {lista[i - 1]?.criterio[0] !== c[0] && (
                <h2 className="ph">
                  {c[0] === 'A' ? 'Maturidade' : 'Alinhamento ao DISEC'}
                  <small>
                    {c[0] === 'A'
                      ? 'medida inteira na N1'
                      : 'nesta etapa: verticais, SUS e território. Âncora e persona ficam para a N2'}
                  </small>
                </h2>
              )}
              {lista[i - 1]?.criterio !== c && (
                <div className="ch" id={'bloco-' + c} style={corBloco(c)}>
                  <span className="cb">{c}</span>
                  <div className="cx">
                    <div className="cq">
                      {grupo.q}{' '}
                      <small>
                        {CRIT[c].n} · peso oficial {CRIT[c].w}%
                      </small>
                    </div>
                    <p>{grupo.d}</p>
                    <p className="ct">
                      <b>Dica do bloco:</b> {grupo.tip}
                    </p>
                  </div>
                  <span className="cp">
                    {n}/{t}
                  </span>
                </div>
              )}
              <article className="q" id={'pergunta-' + id} style={corBloco(c)}>
                <div className="qh">
                  <div className="qm">
                    <span className="qc">PERGUNTA · {id}</span>
                    {['A1.1', 'A2.1', 'A3.1', 'A4.2', 'A5.2'].includes(id) && (
                      <span className="chip key">Pergunta-chave</span>
                    )}
                    {!!peso && (
                      <span className="chip wq">
                        Vale {Math.round(peso * 100)}% do bloco {c} ·{' '}
                        {(peso * config.pontosPorCriterio[c]).toFixed(2).replace('.', ',')} pts de 100
                      </span>
                    )}
                    {id === 'B1.2' && <span className="chip">Opcional</span>}
                    {multi && <span className="chip">Seleção múltipla</span>}
                    {q.tipo === 'class' && <span className="chip">Sem pontuação isolada</span>}
                  </div>
                  <span className="qs" style={sp ? { background: sp[3] + '1A', color: sp[3] } : {}}>
                    {sp?.[1] ?? 'Sem tratamento'}
                  </span>
                </div>
                <h3>{q.texto}</h3>
                <div className="simple">
                  <span className="sl">EM PALAVRAS SIMPLES</span>
                  {SIMPLE[id] || ajuda?.s}
                </div>
                {dicas && !!ajuda?.steps.length && (
                  <details className="dd">
                    <summary>
                      Como resolver, exemplo prático e erro a evitar<span className="dc">▾</span>
                    </summary>
                    <div className="db">
                      <div className="tips">
                        <div className="tp steps">
                          <span className="sl">COMO RESOLVER, PASSO A PASSO</span>
                          <ol>
                            {ajuda.steps.map((s) => (
                              <li key={s}>{s}</li>
                            ))}
                          </ol>
                        </div>
                        <div className="tp exm">
                          <span className="sl">EXEMPLO PRÁTICO</span>
                          <p>{ajuda.ex}</p>
                        </div>
                        <div className="tp evt">
                          <span className="sl">EVITE ESTE ERRO</span>
                          <p>{ajuda.ev}</p>
                        </div>
                      </div>
                    </div>
                  </details>
                )}
                <div className="alts">Escolha uma alternativa{multi ? ' (pode marcar várias)' : ''}:</div>
                <div
                  className={
                    'opts ' +
                    (q.opcoes.length > 9
                      ? 'dense'
                      : q.tipo === 'scale' && [4, 5].includes(q.opcoes.length)
                        ? 'row r' + q.opcoes.length
                        : '')
                  }
                >
                  {q.opcoes.map((o, j) => {
                    const ativo = alt.includes(j),
                      dis = id === 'B1.2' && j === (d.ans['B1.1']?.alt?.[0] ?? -2) + 1,
                      desc = ajuda?.trl?.[j] || o.descricao;
                    return (
                      <button
                        key={j}
                        aria-pressed={ativo}
                        className={'opt' + (ativo ? ' on' : '') + (multi ? ' mu' : '') + (dis ? ' prim' : '')}
                        disabled={dis}
                        onClick={() =>
                          set({ alt: ativo ? alt.filter((k) => k !== j) : multi ? [...alt, j] : [j], ad2: undefined })
                        }
                      >
                        <span className="mk">{ativo ? (multi ? '✔' : '●') : ''}</span>
                        <span className="ol">
                          {o.rotulo}
                          {dis && <em className="pr">JÁ É A VERTICAL PRINCIPAL</em>}
                          {!multi && desc && <small>{desc}</small>}
                        </span>
                        {multi ? (
                          <span className="nt">peso {config.pesosOpcoes[id][o.rotulo] ?? 3}</span>
                        ) : q.tipo === 'scale' && o.nota ? (
                          <span className="nt">nota {o.nota}</span>
                        ) : null}
                      </button>
                    );
                  })}
                </div>
                {alt.some((j) => /^outr[oa]/i.test(q.opcoes[j].rotulo)) && (
                  <div className="outro">{campo('outro', 'Descreva a alternativa "Outro" para poder cadastrar')}</div>
                )}
                {!!alt.length && (
                  <div className="strip">
                    <span>
                      <b>Alternativa marcada:</b> {alt.map((j) => q.opcoes[j].rotulo).join(' · ')}
                    </span>
                  </div>
                )}
                {id === 'B1.3' && <PainelB1 d={d} mudar={(x) => alterar('B1.2', x)} />}
                {dicas && (
                  <details className="dd">
                    <summary>
                      Por que importa, o que digitar na busca e como justificar<span className="dc">▾</span>
                    </summary>
                    <div className="db">
                      <div className="more">
                        <div className="mc">
                          <span className="sl">POR QUE ESTA PERGUNTA IMPORTA</span>
                          <p>{WHY[c]}</p>
                        </div>
                        <div className="mc">
                          <span className="sl">O QUE DIGITAR NA BUSCA</span>
                          <ul>
                            {KW[id]?.map((v) => (
                              <li key={v}>{v}</li>
                            ))}
                          </ul>
                        </div>
                        <div className="mc">
                          <span className="sl">COMO ESCREVER A JUSTIFICATIVA</span>
                          <p>{MOD[c]}</p>
                        </div>
                      </div>
                    </div>
                  </details>
                )}
                <details className="dd">
                  <summary>
                    Como escolher e fontes recomendadas<span className="dc">▾</span>
                  </summary>
                  <div className="db">
                    <div className="strip how">
                      <span>
                        <b>Como escolher:</b> {q.como}
                        <br />
                        <b>Fontes recomendadas:</b> {q.fontes}
                      </span>
                    </div>
                  </div>
                </details>
                {registrar[id] && (
                  <div className="reg">
                    <b>Registrar:</b> {registrar[id].join(' · ')}
                  </div>
                )}
                <div className="stl">
                  <div className="stt">Estado da pesquisa desta pergunta</div>
                  <div className="sts">
                    {STATUS.map(([k, t, desc, color]) => (
                      <button
                        key={k}
                        className={'sb' + (a.st === k ? ' on' : '')}
                        style={{ '--c': color } as CSSProperties}
                        title={desc}
                        aria-pressed={a.st === k}
                        onClick={() => set({ st: a.st === k ? '' : k })}
                      >
                        {t}
                      </button>
                    ))}
                  </div>
                  <div className="sth">
                    {sp?.[2] ??
                      'Escolha o estado para a pergunta contar na cobertura. Não encontrado não vale nota 1 nem zero.'}
                  </div>
                </div>
                {a.st && erro(d, id) && (
                  <div className="vmsg">
                    <div className="bad">{erro(d, id)}</div>
                  </div>
                )}
                <div className="reg">
                  <div className="regtabs">
                    {[
                      ['just', 'Justificativa', a.just || a.obs || a.conf],
                      ['ev', 'Evidências e links', a.ev?.length || a.links || a.doc || a.data],
                      ['n2', 'Pergunta para a N2', a.n2txt],
                      ['hist', 'Histórico', hist.length],
                    ].map(([k, label, ok]) => (
                      <button
                        key={String(k)}
                        className={'rt' + (tab === k ? ' on' : '') + (ok ? ' fil' : '')}
                        aria-expanded={tab === k}
                        onClick={() => abrir({ ...abas, [id]: tab === k ? '' : String(k) })}
                      >
                        {label}
                        {!!ok && <b> ✓</b>}
                      </button>
                    ))}
                  </div>
                  {tab === 'just' && (
                    <div className="regb g2c">
                      {campo(
                        'just',
                        'Justificativa',
                        'Explique por que esta alternativa e este estado. Não use dados pessoais nem valores em dinheiro.',
                      )}
                      {campo('obs', 'Observações', 'Anotações da pesquisa, dúvidas e o que falta consultar.')}
                      <div className="rc wide2">
                        <div className="rch">
                          <b>Grau de confiança da fonte</b>
                        </div>
                        <div className="cchips">
                          {CONF.map(([k, t]) => (
                            <label key={k} className="cch">
                              <input
                                type="radio"
                                name={'conf-' + id}
                                checked={(a.conf ?? '') === k}
                                onChange={() => set({ conf: k })}
                              />
                              <span>{t}</span>
                            </label>
                          ))}
                        </div>
                      </div>
                    </div>
                  )}
                  {tab === 'ev' && (
                    <div className="regb g2c">
                      {campo('links', 'Links')}
                      {campo('doc', 'Documento ou referência')}
                      <label>
                        Data da consulta
                        <input type="date" value={a.data ?? ''} onChange={(e) => set({ data: e.target.value })} />
                      </label>
                      {d.evs.map(
                        (ev, k) =>
                          ev && (
                            <label key={k}>
                              <input
                                type="checkbox"
                                checked={a.ev?.includes(k) ?? false}
                                onChange={(e) =>
                                  set({ ev: e.target.checked ? [...(a.ev ?? []), k] : a.ev?.filter((j) => j !== k) })
                                }
                              />
                              {ev}
                            </label>
                          ),
                      )}
                    </div>
                  )}
                  {tab === 'n2' && <div className="regb">{campo('n2txt', 'Pergunta para a N2', q.n2)}</div>}
                  {tab === 'hist' && (
                    <div className="regb">
                      {hist.length
                        ? hist.map((h) => <p key={h.em}>{new Date(h.em).toLocaleString('pt-BR')} · revisão salva</p>)
                        : 'Nenhuma alteração salva.'}
                    </div>
                  )}
                </div>
              </article>
            </Fragment>
          );
        })}
      </div>
    </>
  );
}
export function progresso(d: Pesquisa, c: string) {
  const qs = perguntas.filter((q) => q.criterio === c && q.id !== 'B1.2');
  return { t: qs.length, n: qs.filter((q) => d.ans[q.id]?.st).length };
}
export const corBloco = (c: string) => ({ '--cc': CCOR[c] }) as CSSProperties;
