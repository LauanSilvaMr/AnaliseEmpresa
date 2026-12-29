import { perguntas } from '../../../../shared/triagem-catalogo.mjs';
import { CCOR, CRIT, N2AB, N2ENC, N2ESP, N2MODS, N2NAT, N2SC, N2VERT, Q3, config } from '../../../../shared/triagem-config.mjs';
import { erro, conferir, type Entrevista, type Pesquisa, type Revisao } from '../../../../shared/triagem-pontos.mjs';
import { op, Opcoes, Segunda } from './Pesquisa';

export function Roteiro({
  d,
  n,
  on,
  modulo,
  ir,
  feita,
}: {
  d: Pesquisa;
  n: Entrevista;
  on: (v: Entrevista) => void;
  modulo: string;
  ir: (m: string) => void;
  feita: boolean;
}) {
  const atual = conferir(d, n);
  const resposta = (id: string, base = atual) =>
    (base.ans[id]?.alt ?? []).map((i) => op(id)[i]?.rotulo).join(', ') || 'Em aberto';
  const nat = atual.ans['A1.3']?.alt?.[0],
    v = resposta('B1.1').split(' ')[0];
  const lista = perguntas.filter(
    (q) =>
      q.id === 'B1.2' ||
      d.ans[q.id]?.st !== 'comprovado' ||
      d.ans[q.id]?.n2txt ||
      (q.id === 'A4.2' && (d.ans[q.id]?.alt?.[0] ?? 5) < 2),
  );
  const set = (x: Partial<Entrevista>) => on({ ...n, ...x });
  const nota = (k: string, t: string) => (
    <label key={k}>
      {t}
      <textarea
        maxLength={2500}
        rows={2}
        value={n.notas[k] ?? ''}
        onChange={(e) => set({ notas: { ...n.notas, [k]: e.target.value } })}
      />
    </label>
  );
  const grupo = (k: string, sub: string, qs?: string[]) =>
    qs && (
      <section>
        <h3>{sub}</h3>
        {qs.map((q, i) => nota(k + i, q))}
      </section>
    );
  const progresso: Record<string, boolean[]> = {
    abertura: [...N2AB.map(([k]) => n.ab[k]), n.concorda === 'sim'],
    confirmar: lista.map((q) => !!n.revisoes[q.id]?.estado),
    B2: [!!n.sc.B2],
    B4: [!!n.sc.B4],
    pront: ['C1', 'C2', 'C3'].map((k) => !!n.sc[k]),
    fecha: [!!n.enc],
    final: [feita],
  };
  const escala = (k: string) => (
    <article key={k}>
      <h2>
        {k} · {N2SC[k][0]} · {config.pontosN2[k]} pontos
      </h2>
      {Q3[k]?.map((t) => (
        <p key={t}>{t}</p>
      ))}
      {N2SC[k][1].map((t, i) => (
        <label className="escolha" key={t}>
          <input type="radio" name={k} checked={n.sc[k] === i + 1} onChange={() => set({ sc: { ...n.sc, [k]: i + 1 } })} />
          Nível {i + 1} · {t}
        </label>
      ))}
      {nota(k, 'Justificativa por função, sem nomes ou valores')}
    </article>
  );
  return (
    <>
      <nav>
        {N2MODS.map(([k, t]) => (
          <button key={k} aria-pressed={modulo === k} onClick={() => ir(k)}>
            {t}{' '}
            <small>
              {progresso[k].filter(Boolean).length}/{progresso[k].length}
            </small>
          </button>
        ))}
      </nav>
      {modulo === 'abertura' && (
        <section>
          <h2>Abertura e LGPD</h2>
          <p>Marque os itens comunicados no início da reunião.</p>
          {N2AB.map(([k, t]) => (
            <label className="escolha" key={k}>
              <input type="checkbox" checked={!!n.ab[k]} onChange={(e) => set({ ab: { ...n.ab, [k]: e.target.checked } })} />
              {t}
            </label>
          ))}
          <label>
            A empresa concordou em seguir?
            <select value={n.concorda} onChange={(e) => set({ concorda: e.target.value })}>
              <option value="">Selecione</option>
              <option value="sim">Sim</option>
              <option value="nao">Não</option>
            </select>
          </label>
          {n.concorda === 'nao' ? (
            <p className="aviso">Interrompa a entrevista. É necessário o aceite para concluir.</p>
          ) : (
            nota('part', 'Participantes por função, sem nomes')
          )}
        </section>
      )}
      {modulo === 'confirmar' && (
        <>
          {grupo('nat' + nat + '-', resposta('A1.3'), N2NAT[nat ?? 9])}
          {grupo(v, resposta('B1.1'), N2VERT[v])}
          {Object.entries(CRIT).map(([c, crit]) => (
            <div key={c}>
              {lista
                .filter((q) => q.criterio === c)
                .map((q) => {
                  const id = q.id,
                    r = n.revisoes[id] ?? {};
                  const alterar = (x: Revisao) => set({ revisoes: { ...n.revisoes, [id]: { ...r, ...x } } });
                  return (
                    <article key={id} style={{ borderTopColor: CCOR[c] }}>
                      <b>
                        {id} · {crit.n}
                      </b>
                      <h3>{q.texto}</h3>
                      <p>
                        N1 · {d.ans[id]?.st?.replaceAll('_', ' ')} · {resposta(id, d)} · {d.ans[id]?.just}
                      </p>
                      <label>
                        Pergunta para a empresa
                        <textarea
                          value={r.pergunta ?? (d.ans[id]?.n2txt || q.n2)}
                          onChange={(e) => alterar({ pergunta: e.target.value })}
                        />
                      </label>
                      <label>
                        Resposta registrada
                        <textarea value={r.resposta ?? ''} onChange={(e) => alterar({ resposta: e.target.value })} />
                      </label>
                      <label>
                        Resultado da conferência
                        <select value={r.estado ?? ''} onChange={(e) => alterar({ estado: e.target.value })}>
                          <option value="">Pendente</option>
                          <option>Confirmada</option>
                          <option value="Alterada">Alterada pela empresa</option>
                          <option value="Não soube informar">Empresa não soube informar</option>
                        </select>
                      </label>
                      {r.estado === 'Alterada' && (
                        <>
                          <Opcoes q={q} principal={atual.ans['B1.1']?.alt?.[0]} alt={r.alt} mudar={(alt) => alterar({ alt })} />
                          {id === 'B1.2' && !!r.alt?.[0] && <Segunda ad={r.ad2} mudar={(ad2) => alterar({ ad2 })} />}
                        </>
                      )}
                      {erro(atual, id) && id === 'B1.2' && <p className="aviso">{erro(atual, id)}</p>}
                    </article>
                  );
                })}
            </div>
          ))}
          <h2>Aprofundamento</h2>
          {Object.entries(N2ESP).map(([k, qs]) => (
            <details key={k}>
              <summary>
                {k} · {CRIT[k].n}
              </summary>
              {grupo('prof' + k, CRIT[k].obj, qs)}
            </details>
          ))}
        </>
      )}
      {modulo === 'B2' && (
        <>
          <section>
            <h2>Sinergia com a âncora</h2>
            <p>
              {resposta('B1.1')} · {resposta('B1.3')} · {resposta('A1.3')}
            </p>
            <p>
              Qual atividade concreta de uma âncora do Distrito poderia usar a solução? Como atenderia às necessidades do SUS
              identificadas na N1?
            </p>
            <b>{resposta('B3.1')}</b>
          </section>
          {escala('B2')}
        </>
      )}
      {modulo === 'B4' && (
        <>
          <section>
            <h2>Persona</h2>
            <p>
              {resposta('B3.2')} · {resposta('B1.4')}
            </p>
            <p>Quem é o usuário principal, por função? Em que situação usa a solução e com que frequência?</p>
            {nota('persona', 'Código da persona e da via')}
          </section>
          {escala('B4')}
        </>
      )}
      {modulo === 'pront' && ['C1', 'C2', 'C3'].map(escala)}
      {modulo === 'fecha' && (
        <section>
          <h2>Fechamento</h2>
          <label>
            Encaminhamento final
            <select value={n.enc} onChange={(e) => set({ enc: e.target.value })}>
              <option value="">Selecione</option>
              {N2ENC.map((t) => (
                <option key={t}>{t}</option>
              ))}
            </select>
          </label>
          {nota('comp', 'Compromissos e prazos por função')}
          {nota('docs', 'Documentos a pedir, sem dados pessoais')}
          <label>
            Corte dos quadrantes (%) · a homologar
            <input type="number" min={0} max={100} value={n.corte} onChange={(e) => set({ corte: Number(e.target.value) })} />
          </label>
        </section>
      )}
    </>
  );
}
