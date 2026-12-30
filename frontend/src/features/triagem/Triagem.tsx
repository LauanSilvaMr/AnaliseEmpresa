import { Fragment, useRef, useState, useEffect, type CSSProperties, type ReactElement } from 'react';
import { perguntas } from '../../../../shared/triagem-catalogo.mjs';
import { config, CCOR, CRIT, STATUS } from '../../../../shared/triagem-config.mjs';
import {
  conferir,
  pendencias,
  pontos,
  pronta,
  type Entrevista,
  type Registro,
  type Pesquisa,
  type Resultado,
} from '../../../../shared/triagem-pontos.mjs';
import { Modal } from '../analyses/components/Comum';
import { fecharModal, guardarTriagem, useCentral } from '../analyses/store';
import type { LinhaFila } from '../analyses/types';
import { Evidencias } from './Evidencias';
import { Questionario, fmt, progresso, corBloco } from './Pesquisa';
import { importar } from './importar';
import { Roteiro } from './Entrevista';

function ResumoN1({ p, nome }: { p: Resultado; nome: string }) {
  const grupos = [
    { nome: 'Maturidade', max: 40, cor: '#1B8A6B', itens: ['A1', 'A2', 'A3', 'A4', 'A5'] },
    { nome: 'Alinhamento', max: 40, cor: '#2B6CB0', itens: ['B1', 'B2', 'B3', 'B4', 'B5'] },
    { nome: 'Prontidão', max: 20, cor: '#7FA7C9', itens: [] },
  ];
  const possivel = 65 - p.excluido;
  return (
    <>
      <div className={'cobb' + (p.preliminar ? '' : ' ok')}>
        <b>{p.preliminar ? 'Resultado preliminar.' : 'Cobertura suficiente.'}</b> A cobertura da pesquisa é{' '}
        {Math.round(p.cobertura)}%.{' '}
        {p.preliminar &&
          'Não use esta nota para classificar a empresa. Complemente a pesquisa ou envie as pendências para a N2.'}
      </div>
      <section className="id hero">
        <div className="hgrid">
          <div className="gauge">
            <svg viewBox="0 0 150 150" width="190" height="190" role="img" aria-label="Pontos obtidos">
              <circle cx="75" cy="75" r="62" fill="none" stroke="#DCE6E1" strokeWidth="14" />
              <circle
                cx="75"
                cy="75"
                r="62"
                fill="none"
                stroke="#1B8A6B"
                strokeWidth="14"
                strokeLinecap="round"
                transform="rotate(-90 75 75)"
                pathLength="100"
                strokeDasharray="100"
                strokeDashoffset={100 - p.ganho}
              />
              <text x="75" y="76" textAnchor="middle" fontSize="34" fontWeight="700" fill="#14282A">
                {fmt(p.ganho)}
              </text>
              <text x="75" y="95" textAnchor="middle" fontSize="11" fill="#5B6E6A">
                de 100 pontos
              </text>
              <text x="75" y="112" textAnchor="middle" fontSize="12" fontWeight="700" fill="#1B8A6B">
                {possivel ? Math.round((100 * p.ganho) / possivel) : 0}% da N1
              </text>
            </svg>
          </div>
          <div className="pcs">
            {grupos.map((g) => {
              const soma = g.itens.reduce((a, k) => a + (p.criterios[k]?.ganho ?? 0), 0);
              return (
                <div key={g.nome} className="pc" style={{ '--c': g.cor } as CSSProperties}>
                  <div className="pch">
                    <span>{g.nome}</span>
                    <em>vale {g.max} pontos</em>
                  </div>
                  <div className="pcn">
                    <b>{g.itens.length ? fmt(soma) : 'N2'}</b>
                    <i>/ {g.max} pts</i>
                  </div>
                  {g.itens.length ? (
                    g.itens.map((k) => {
                      const r = p.criterios[k];
                      return r ? (
                        <div key={k} className="pr">
                          <span style={{ color: CCOR[k] }}>
                            <b>{k}</b> {CRIT[k].n}
                          </span>
                          <div className="pb">
                            <i
                              style={{ width: (r.possivel ? (100 * r.ganho) / r.possivel : 0) + '%', background: CCOR[k] }}
                            />
                          </div>
                          <em>
                            <b>{fmt(r.ganho)}</b> / {fmt(r.possivel)}
                          </em>
                        </div>
                      ) : (
                        <div key={k} className="pr n2r">
                          <span>
                            <b>{k}</b> {k === 'B2' ? 'Sinergia com a âncora' : 'Persona'}
                          </span>
                          <em>{config.pontosN2[k]} pts · N2</em>
                        </div>
                      );
                    })
                  ) : (
                    <div className="pr n2r">
                      <span>C1, C2 e C3 · só na entrevista da N2</span>
                      <em>20 pts · N2</em>
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        </div>
        <div className="etapas">
          <div className="et n1">
            <span>Etapa N1 · pesquisa</span>
            <b>{fmt(p.ganho)}</b>
            <i>de {fmt(possivel)} pontos possíveis</i>
            <div className="etb">
              <u style={{ width: (100 * p.ganho) / (possivel || 1) + '%' }} />
            </div>
          </div>
          <div className="et n2">
            <span>Etapa N2 · entrevista</span>
            <b>0,0</b>
            <i>de 35 pontos reservados à entrevista</i>
            <div className="etb" />
          </div>
          <div className="et tot">
            <span>Total do DISEC</span>
            <b>
              {fmt(p.ganho)}
              <small> / 100</small>
            </b>
            <i>
              faixa projetada de {fmt(p.ganho)} a {fmt(p.ganho + p.aberto + 35)} pontos
            </i>
            <div className="etb">
              <u style={{ width: p.ganho + '%' }} />
            </div>
          </div>
        </div>
        <div className="hk">
          {[
            ['Cobertura da pesquisa', fmt(p.cobertura) + '%'],
            ['Pontos excluídos', fmt(p.excluido)],
            ['Pontos em aberto', fmt(p.aberto)],
            ['Pontos perdidos', fmt(p.perda)],
          ].map(([t, v]) => (
            <div key={t}>
              <span>{t}</span>
              <b>{v}</b>
            </div>
          ))}
        </div>
        <div className="idrow">
          <span>
            <em>Empresa</em> {nome}
          </span>
        </div>
      </section>
    </>
  );
}

function Placar({ p, n2, d }: { p: Resultado; n2: boolean; d: Pesquisa }) {
  const itens = Object.entries(p.criterios);
  const radar = (f: (v: number) => number) =>
    itens
      .map(([, r], i) => {
        const ang = (i * Math.PI) / 4,
          raio = f(r.possivel ? r.ganho / r.possivel : 0) * 84;
        return [110 + Math.sin(ang) * raio, 110 - Math.cos(ang) * raio].join(',');
      })
      .join(' ');
  const comprovadas = Object.values(d.ans).filter((x) => x.st === 'comprovado').length;
  return (
    <section>
      <h2>
        {n2 ? 'Resultado final' : 'Resultado da pesquisa'} · {fmt(p.total)} de {n2 ? 100 : 65} pontos
      </h2>
      {n2 && p.preliminar && (
        <p className="aviso">Resultado preliminar. Cobertura abaixo de {config.cobertura}%. Não usar para classificação.</p>
      )}
      <div className="campos">
        <b>N1 · {fmt(p.ganho)} / 65</b>
        <b>N2 · {n2 ? fmt(p.entrevista) + ' / 35' : '35 reservados'}</b>
        <b>Cobertura · {fmt(p.cobertura)}%</b>
        <b>Comprovadas · {comprovadas}</b>
      </div>
      <div className="barra">
        {[p.ganho, p.perda, p.aberto, p.excluido, p.entrevista, 35 - p.entrevista].map((x, i) => (
          <span
            key={i}
            style={{
              width: x + '%',
              background: ['#1b8a6b', '#a94753', '#eab64c', '#aabfb5', '#2b6cb0', '#dce8e3'][i],
            }}
          />
        ))}
      </div>
      <p>
        N1 · {fmt(p.ganho)} obtidos · {fmt(p.perda)} perdidos · {fmt(p.aberto)} em aberto · {fmt(p.excluido)} excluídos
      </p>
      {n2 && (
        <>
          <h3>{p.quadrante ?? 'Classificação pendente'}</h3>
          <p>
            Maturidade {fmt(p.maturidade)}% · Alinhamento {fmt(p.alinhamento)}% · Prontidão {fmt(p.prontidao)}%
          </p>
        </>
      )}
      <div className="campos">
        <svg width="220" height="220" viewBox="0 0 220 220" aria-label="Radar por critério">
          {[1, 0.75, 0.5, 0.25].map((x) => (
            <polygon key={x} points={radar(() => x)} fill="none" stroke="#9fbfb0" />
          ))}
          <polygon points={radar((x) => x)} fill="#a3ddc2" stroke="#14664f" />
          {itens.map(([k], i) => (
            <text
              key={k}
              x={110 + Math.sin((i * Math.PI) / 4) * 98}
              y={115 - Math.cos((i * Math.PI) / 4) * 98}
              textAnchor="middle"
            >
              {k}
            </text>
          ))}
        </svg>
        <div>
          {itens.map(([k, r]) => (
            <div key={k}>
              <b>{k}</b> <progress style={{ accentColor: CCOR[k] }} value={r.ganho} max={config.pontosPorCriterio[k]} />{' '}
              {fmt(r.ganho)} / {fmt(r.possivel)}
            </div>
          ))}
        </div>
      </div>
      <table className="tb">
        <thead>
          <tr>
            <th>Critério</th>
            <th>Obtidos</th>
            <th>Possíveis</th>
            <th>Em aberto</th>
          </tr>
        </thead>
        <tbody>
          {itens.map(([k, r]) => (
            <tr key={k}>
              <td>
                {k} · {CRIT[k].n}
              </td>
              <td>{fmt(r.ganho)}</td>
              <td>{fmt(r.possivel)}</td>
              <td>{fmt(r.aberto)}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </section>
  );
}
export const pesquisaVazia = (): Pesquisa => ({
  versao: config.versao,
  ans: {},
  evs: [],
});

interface SimulacaoN1 {
  nome: string;
  pesquisa: Pesquisa;
  registro?: Registro<Pesquisa>;
  alterar: (v: Pesquisa) => void;
  salvar: (concluir: boolean) => void;
  fechar: () => void;
  navegacao: ReactElement;
  controles: ReactElement;
  empresas: ReactElement;
}
type Props =
  | { l: LinhaFila; n2?: boolean; oficial: ReactElement; simulacao?: never }
  | { simulacao: SimulacaoN1; n2?: false; l?: never; oficial?: never };

export function Triagem({ l, n2 = false, oficial, simulacao }: Props) {
  const { pessoas, ator } = useCentral();
  const [base, setBase] = useState(l?.fluxo);
  const dados = base?.data.triagem;
  const nome = l?.e.n ?? simulacao?.nome ?? 'Simulação';
  const idAnalise = l?.id ?? 'simulacao';
  const fechar = simulacao?.fechar ?? fecharModal;
  const [pesquisaReal, setPesquisaReal] = useState<Pesquisa>(() => dados?.n1?.ficha ?? pesquisaVazia());
  const d = simulacao?.pesquisa ?? pesquisaReal;
  const setD = simulacao?.alterar ?? setPesquisaReal;
  const registroN1 = simulacao ? simulacao.registro : dados?.n1;
  const [n, setN] = useState<Entrevista>(
    () =>
      dados?.n2?.ficha ?? {
        versao: config.versao,
        ab: {},
        notas: {},
        sc: {},
        concorda: '',
        enc: '',
        revisoes: {},
        corte: config.corte,
      },
  );
  const [aba, setAba] = useState(n2 ? 'abertura' : 'Pesquisa'),
    [crit, setCrit] = useState(''),
    [erro, setErro] = useState(''),
    [manual, setSalvando] = useState(false),
    [automatico, setAutomatico] = useState(false),
    [validar, setValidar] = useState(false),
    [chave, setChave] = useState(0);
  const salvando = manual || automatico;
  const main = useRef<HTMLElement>(null);
  const [ampliada, ampliar] = useState(false);
  useEffect(() => {
    if (!ampliada || validar || n2) return;
    const frame = window.frameElement;
    if (frame?.id !== 'adtis-analises-frame') return;
    frame.setAttribute('data-n1-ampliada', '');
    return () => frame.removeAttribute('data-n1-ampliada');
  }, [ampliada, validar, n2]);
  const [edicao, setEdicao] = useState<Pesquisa>();
  function editarPesquisa(v: Pesquisa) {
    setD(v);
    setEdicao(v);
    setErro('');
  }
  const reg = n2 ? dados?.n2 : registroN1;
  const ficha = n2 ? n : d;
  const sujo = reg
    ? reg.ficha !== ficha
    : n2
      ? !!Object.keys(n.ab).length ||
        !!n.concorda ||
        !!Object.keys(n.sc).length ||
        !!Object.keys(n.notas).length ||
        !!n.enc ||
        !!Object.keys(n.revisoes).length ||
        n.corte !== config.corte
      : !!Object.keys(d.ans).length || !!d.evs.length;
  const feita = !!reg?.concluida && !sujo;
  const atual = n2 ? conferir(d, n) : d;
  const faltam = pendencias(atual);
  const obrigatorias = perguntas.filter((q) => q.id !== 'B1.2');

  const titulo = n2 ? 'N2 · Entrevista' : 'N1 · Pesquisa de mesa';
  const ir = (x: string) => {
    setAba(x);
    main.current?.scrollTo(0, 0);
  };
  const sair = () => !salvando && (!sujo || window.confirm('Descartar as alterações ainda não salvas?'));
  useEffect(() => {
    if (!sujo) return;
    const aviso = (e: BeforeUnloadEvent) => {
      e.preventDefault();
      e.returnValue = '';
    };
    window.addEventListener('beforeunload', aviso);
    return () => window.removeEventListener('beforeunload', aviso);
  }, [sujo]);
  // Só edições manuais de um rascunho podem ser persistidas automaticamente.
  // Importar, limpar e substituir uma pesquisa concluída exigem salvar explicitamente.
  useEffect(() => {
    if (n2 || simulacao || !base || registroN1?.concluida || !sujo || salvando || erro || validar || edicao !== d) return;
    const timer = window.setTimeout(() => {
      setAutomatico(true);
      void guardarTriagem(base, 'pesquisa', d, false)
        .then((r) => {
          setBase(r);
          setPesquisaReal((atual) => (atual === d ? r.data.triagem!.n1!.ficha : atual));
        })
        .catch((e) => setErro(e instanceof Error ? e.message : 'Falha ao salvar o rascunho.'))
        .finally(() => setAutomatico(false));
    }, 5000);
    return () => window.clearTimeout(timer);
  }, [n2, simulacao, base, registroN1, sujo, salvando, erro, validar, edicao, d]);
  if (validar && oficial) return oficial;
  if (n2 && !dados?.n1?.concluida)
    return (
      <Modal className="triagem" rotulo={titulo + ' · ' + nome} aoFechar={() => sair() && fechar()}>
        <header>
          <strong>Triagem N2 · Entrevista</strong>
          <span>{nome}</span>
          <button onClick={() => sair() && fechar()}>Fechar</button>
        </header>
        <main>
          <section>
            <h2>Importar a N1</h2>
            <p>
              Esta análise é anterior à nova pesquisa. Escolha o arquivo concluído da empresa ou continue o registro
              original.
            </p>
            <label>
              Escolher arquivo da N1
              <input
                type="file"
                accept=".json"
                disabled={salvando}
                onChange={(e) => {
                  void carregar(e.target.files?.[0]);
                  e.target.value = '';
                }}
              />
            </label>
            {erro && <p role="alert">{erro}</p>}
            <button disabled={salvando} onClick={() => setValidar(true)}>
              Continuar entrevista anterior
            </button>
          </section>
        </main>
      </Modal>
    );
  async function salvar(concluir: boolean) {
    if (simulacao) {
      simulacao.salvar(concluir);
      if (concluir) ir('Resultado');
      return;
    }
    if (!base || salvando) return;
    setSalvando(true);
    setErro('');
    try {
      const r = await guardarTriagem(base, n2 ? 'entrevista' : 'pesquisa', ficha, concluir);
      setBase(r);
      if (n2) setN(r.data.triagem!.n2!.ficha);
      else setD(r.data.triagem!.n1!.ficha);
      if (concluir) ir(n2 ? 'final' : 'Resultado');
    } catch (e) {
      setErro(e instanceof Error ? e.message : 'Falha ao salvar.');
    } finally {
      setSalvando(false);
    }
  }
  async function carregar(file?: File) {
    if (!file || !sair()) return;
    try {
      if (file.size > 1024 * 1024) throw new Error('Arquivo maior que 1 MB.');
      const pesquisa = importar(await file.text(), nome, idAnalise, n2);
      if (n2 && base && !simulacao) {
        if (
          !window.confirm(
            'Vincular esta pesquisa concluída a ' + nome + '? A ficha não poderá ser trocada durante a entrevista.',
          )
        )
          return;
        setSalvando(true);
        const r = await guardarTriagem(base, 'vincular-pesquisa', pesquisa, true);
        setBase(r);
        setD(r.data.triagem!.n1!.ficha);
        setErro('');
        return;
      }
      if (reg && !sujo && !window.confirm('Substituir a pesquisa exibida pelo arquivo?')) return;
      setD(pesquisa);
      setErro('');
      buscar('');
    } catch (e) {
      setErro(e instanceof Error ? e.message : 'Falha ao importar.');
    } finally {
      setSalvando(false);
    }
  }
  function exportar() {
    const conteudo = {
      versao: config.versao,
      analysisId: idAnalise,
      empresa: nome,
      concluida: feita,
      ficha,
      resultado: feita ? reg?.resultado : undefined,
    };
    const url = URL.createObjectURL(
      new Blob([JSON.stringify(conteudo, null, 2)], {
        type: 'application/json',
      }),
    );
    const a = document.createElement('a');
    a.href = url;
    a.download = (n2 ? 'N2-' : 'N1-') + idAnalise + '.json';
    a.click();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  }
  function buscar(c: string, id?: string) {
    setChave((k) => k + 1);
    setCrit(c);
    ir('Pesquisa');
    if (id)
      requestAnimationFrame(() =>
        document.getElementById((id.includes('.') ? 'pergunta-' : 'bloco-') + id)?.scrollIntoView(),
      );
  }
  if (!n2) {
    const validacao = !simulacao && (
      <button
        className="fb"
        disabled={salvando || (!feita && (!!reg || sujo || l?.e.analysisState !== 'EM_AUDITORIA'))}
        onClick={() => {
          if (sair()) setValidar(true);
        }}
      >
        Validação DISEC e termo
      </button>
    );
    const sem = obrigatorias.filter((q) => !d.ans[q.id]?.st).length;
    const pct = Math.round(((obrigatorias.length - sem) * 100) / obrigatorias.length);
    const estado = salvando
      ? 'Salvando…'
      : sujo
        ? 'Alterações não salvas'
        : feita
          ? 'N1 concluída'
          : reg
            ? 'Rascunho salvo'
            : 'Aguardando N1';
    const perfil = pessoas.find((p) => p.id === ator)?.nome;
    return (
      <Modal
        rotulo={titulo + ' · ' + nome}
        className={ampliada ? 'n1-html ampliada' : 'n1-html'}
        aoFechar={() => sair() && fechar()}
      >
        <div id="stage">
          <div id="box">
            <header id="hdr">
              <div className="hl">
                <div>
                  <div className="ttl">Triagem N1 · Pesquisa de mesa</div>
                  <div className="sub">
                    Metodologia {config.versao} · experimental{' '}
                    {simulacao && (
                      <details className="menu-fases">
                        <summary aria-label="Explorar fases">Fases ▾</summary>
                        <div>
                          {simulacao.navegacao}
                          {simulacao.controles}
                        </div>
                      </details>
                    )}
                  </div>
                </div>
              </div>
              <nav className="tabs">
                {['Pesquisa', 'Evidências', 'Resultado'].map((x) => (
                  <button
                    key={x}
                    className={'tab' + (aba === x ? ' on' : '')}
                    aria-pressed={aba === x}
                    onClick={() => ir(x)}
                  >
                    {x}
                  </button>
                ))}
              </nav>
              <div className="hr">
                <span className="estado">{estado}</span>
                <label className="an">
                  <input
                    aria-label="Nome ou perfil"
                    title={nome}
                    readOnly
                    placeholder="Nome ou perfil"
                    value={simulacao ? 'Simulação' : (perfil ?? '')}
                  />
                </label>
                <button className="hb" onClick={() => window.print()}>
                  Imprimir / PDF
                </button>
                <button className="hb" onClick={exportar}>
                  Exportar
                </button>
              </div>
              <div className="acoes-janela">
                <button className="hb tamanho-n1" aria-pressed={ampliada} onClick={() => ampliar((v) => !v)}>
                  {ampliada ? 'Restaurar' : 'Tela cheia'}
                </button>
                <button
                  className="hb sair-n1"
                  title="Sair da N1 (Esc)"
                  disabled={salvando}
                  onClick={() => sair() && fechar()}
                >
                  Sair
                </button>
              </div>
            </header>
            <div id="body">
              <aside id="rail">
                <div className="rbox">
                  <div className="cap">PROGRESSO GERAL</div>
                  <div className="ring">
                    <svg viewBox="0 0 100 100" width="104" height="104">
                      <circle cx="50" cy="50" r="42" fill="none" stroke="#DCE6E1" strokeWidth="9" />
                      <circle
                        cx="50"
                        cy="50"
                        r="42"
                        fill="none"
                        stroke="#1B8A6B"
                        strokeWidth="9"
                        strokeLinecap="round"
                        transform="rotate(-90 50 50)"
                        strokeDasharray="263.9"
                        strokeDashoffset={263.9 * (1 - pct / 100)}
                      />
                    </svg>
                    <span>{pct}%</span>
                  </div>
                  <div className="rtx">
                    <b>
                      {obrigatorias.length - sem} de {obrigatorias.length}
                    </b>{' '}
                    perguntas tratadas
                    <br />
                    <small>Cobertura de pesquisa: {Math.round(pontos(d).cobertura)}%</small>
                  </div>
                  {faltam.length ? (
                    <button className="pbtn" onClick={() => buscar('', faltam[0])}>
                      Próxima pendente: {faltam[0]} →
                    </button>
                  ) : (
                    <div className="okline">Todas tratadas ✓</div>
                  )}
                </div>
                <div className="rbox">
                  <div className="cap">CRITÉRIOS</div>
                  {Object.entries(CRIT).map(([c, def]) => {
                    const { t, n } = progresso(d, c);
                    return (
                      <Fragment key={c}>
                        {(c === 'A1' || c === 'B1') && (
                          <div className="rgrp">{c === 'A1' ? 'Maturidade' : 'Alinhamento (parcial)'}</div>
                        )}
                        <button className="crow" style={corBloco(c)} onClick={() => buscar('', c)}>
                          <span className={'cdot' + (n === t ? ' ok' : '')}>{n === t ? '✓' : ''}</span>
                          <span className="cn">
                            <b>{c}</b> {def.n}
                            <i style={{ width: (n / t) * 100 + '%' }} />
                          </span>
                          <span className="cm">
                            {n}/{t}
                          </span>
                        </button>
                      </Fragment>
                    );
                  })}
                </div>
                <div className="rbox">
                  <div className="cap">SITUAÇÃO DAS RESPOSTAS</div>
                  {STATUS.map(([id, t]) => (
                    <div className="stat" key={id}>
                      <span>{t}</span>
                      <b>{Object.values(d.ans).filter((a) => a.st === id).length}</b>
                    </div>
                  ))}
                  <div className="stat">
                    <span>Sem tratamento</span>
                    <b>{sem}</b>
                  </div>
                </div>
                <div className="rnote">
                  Na N2 ficam: B2 Sinergia com a âncora, B4 Persona e a Prontidão (C1 a C3). A Prontidão não é calculada na
                  N1.
                </div>
                <div className="rbox">
                  <b>{nome}</b>
                  <label>
                    Importar pesquisa ou hipóteses
                    <input
                      type="file"
                      accept=".json"
                      disabled={salvando}
                      onChange={(e) => {
                        void carregar(e.target.files?.[0]);
                        e.target.value = '';
                      }}
                    />
                  </label>
                  {!feita && validacao}
                </div>
                {simulacao?.empresas}
              </aside>
              <main id="main" ref={main} inert={manual ? true : undefined}>
                {aba === 'Pesquisa' ? (
                  <Questionario
                    key={chave}
                    d={d}
                    on={editarPesquisa}
                    registro={registroN1}
                    criterio={crit}
                    filtrar={setCrit}
                  />
                ) : aba === 'Evidências' ? (
                  <Evidencias d={d} on={editarPesquisa} />
                ) : feita && reg?.resultado ? (
                  <div className="resw">
                    <ResumoN1 p={reg.resultado} nome={nome} />
                    <section className="id">
                      <Placar p={reg.resultado} d={d} n2={false} />
                      <button className="fb" onClick={exportar}>
                        Baixar pesquisa para a N2
                      </button>
                    </section>
                  </div>
                ) : (
                  <section className="id">
                    <h2>Resultado da N1</h2>
                    <div className="lock" aria-label="Resultado bloqueado">
                      O resultado aparece quando a N1 é concluída. Faltam {sem} perguntas sem tratamento.
                    </div>
                  </section>
                )}
              </main>
            </div>
            <footer id="foot">
              <div className="fmsg" role={erro ? 'alert' : 'status'}>
                {erro ||
                  (feita
                    ? 'N1 concluída.'
                    : sem
                      ? 'Faltam ' + sem + ' perguntas sem tratamento · o resultado só aparece ao concluir'
                      : faltam.length
                        ? 'Revise as respostas de ' + faltam.join(', ')
                        : 'Pesquisa pronta para conclusão.')}
              </div>
              <span className="saved" title={nome}>
                {simulacao
                  ? 'Simulação · sem gravação'
                  : feita || registroN1?.concluida || erro || (sujo && edicao !== d)
                    ? nome
                    : 'Salvamento automático ativo'}
              </span>
              <button
                className="fb"
                disabled={salvando || feita || (!sujo && !simulacao)}
                onClick={() => void salvar(false)}
              >
                Salvar rascunho
              </button>
              <button
                className="fb"
                data-act="clear"
                disabled={salvando}
                onClick={() => {
                  if (window.confirm('Limpar as respostas e evidências desta pesquisa?')) {
                    setD(pesquisaVazia());
                    setErro('');
                    buscar('');
                  }
                }}
              >
                Limpar
              </button>
              {feita && validacao}
              <button
                className="fb pri"
                aria-label="Concluir N1"
                disabled={salvando || feita || !!faltam.length}
                onClick={() => void salvar(true)}
              >
                Concluir N1 →
              </button>
            </footer>
          </div>
        </div>
      </Modal>
    );
  }
  const resultado = aba === 'final';
  return (
    <Modal rotulo={titulo + ' · ' + nome} className="triagem" aoFechar={() => sair() && fechar()}>
      <header>
        <div>
          <strong>Triagem {titulo}</strong>
          <small>
            {nome} · {pessoas.find((p) => p.id === ator)?.nome ?? 'Analista'}
          </small>
        </div>
        <span>
          {salvando
            ? 'Salvando…'
            : sujo
              ? 'Alterações não salvas'
              : feita
                ? 'Concluída'
                : reg
                  ? 'Rascunho salvo'
                  : 'Aguardando ' + (n2 ? 'N2' : 'N1')}
        </span>
        <button onClick={() => window.print()}>Imprimir / PDF</button>
        <button onClick={exportar}>Exportar</button>
        <button onClick={() => sair() && fechar()}>Fechar</button>
      </header>
      <div className="miolo">
        <aside>
          <section className="progresso">
            <b>Pesquisa vinculada</b>
            <h2>{nome}</h2>
            <p>Cobertura da N1 · {fmt(pontos(atual).cobertura)}%</p>
          </section>
          <section>
            <h3>Situação das respostas</h3>
            {STATUS.map(([id, t]) => (
              <p key={id}>
                {t} · {Object.values(atual.ans).filter((x) => x.st === id).length}
              </p>
            ))}
          </section>
          <section>
            {config.versao} · Pesos, escalas, enquadramentos e cortes provisórios, a homologar. A validação DISEC mantém os
            termos e a publicação oficial.
          </section>
        </aside>
        <main ref={main}>
          {n2 && <p>Registre informações por função, sem nomes, dados pessoais ou valores em dinheiro.</p>}
          <div inert={salvando ? true : undefined}>
            <Roteiro d={d} n={n} on={setN} modulo={aba} ir={ir} feita={feita} />
            {resultado &&
              (feita && reg?.resultado ? (
                <>
                  <Placar p={reg.resultado} d={atual} n2={n2} />
                </>
              ) : (
                <section>
                  <h2>Resultado bloqueado</h2>Conclua a etapa para consultar os pontos.
                </section>
              ))}
          </div>
        </main>
      </div>
      <footer>
        {!erro && (
          <small>
            {feita
              ? 'Continue na validação oficial para assinar e avançar.'
              : 'Confirme a abertura, o aceite, os cinco níveis e o encaminhamento.'}
          </small>
        )}
        {erro && <span role="alert">{erro}</span>}
        <button
          disabled={salvando || (!feita && (n2 || !!reg || sujo || l?.e.analysisState !== 'EM_AUDITORIA'))}
          onClick={() => {
            if (sair()) setValidar(true);
          }}
        >
          Validação DISEC e termo
        </button>
        <button disabled={salvando || !sujo} onClick={() => void salvar(false)}>
          Salvar rascunho
        </button>
        <button
          className="principal"
          disabled={salvando || feita || !!faltam.length || (n2 && !pronta(n))}
          onClick={() => void salvar(true)}
        >
          Concluir {n2 ? 'N2' : 'N1'}
        </button>
      </footer>
    </Modal>
  );
}
