import { useRef, useState, useEffect, type ReactElement } from 'react';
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
import { Evidencias, Questionario, fmt } from './Pesquisa';
import { importar } from './importar';
import { Roteiro } from './Entrevista';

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
      {p.preliminar && (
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
      <table>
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
    [salvando, setSalvando] = useState(false),
    [validar, setValidar] = useState(false),
    [chave, setChave] = useState(0);
  const main = useRef<HTMLElement>(null);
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
  const total = perguntas.filter((q) => q.id !== 'B1.2' || d.ans[q.id]?.st || d.ans[q.id]?.alt?.length).length;
  const percentual = Math.round((100 * (total - faltam.length)) / total);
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
    if (id) requestAnimationFrame(() => document.getElementById('pergunta-' + id)?.scrollIntoView());
  }
  const resultado = aba === 'Resultado' || aba === 'final';
  return (
    <Modal rotulo={titulo + ' · ' + nome} className="triagem" aoFechar={() => sair() && fechar()}>
      {simulacao?.navegacao}
      <header>
        <div>
          <strong>Triagem {titulo}</strong>
          <small>
            {nome} · {pessoas.find((p) => p.id === ator)?.nome ?? 'Analista'}
          </small>
        </div>
        {!n2 && (
          <nav>
            {['Pesquisa', 'Evidências', 'Resultado'].map((x) => (
              <button key={x} aria-pressed={aba === x} onClick={() => ir(x)}>
                {x}
              </button>
            ))}
          </nav>
        )}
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
            <b>{n2 ? 'Pesquisa vinculada' : 'Progresso geral'}</b>
            {!n2 && (
              <div className="anel">
                <svg viewBox="0 0 100 100" width="104" height="104">
                  <circle cx="50" cy="50" r="42" fill="none" stroke="#cde6db" strokeWidth="9" />
                  <circle
                    cx="50"
                    cy="50"
                    r="42"
                    fill="none"
                    stroke="#1b8a6b"
                    strokeWidth="9"
                    pathLength={100}
                    strokeDasharray={percentual + ' 100'}
                    transform="rotate(-90 50 50)"
                  />
                </svg>
                <strong>{percentual}%</strong>
              </div>
            )}
            <h2>{n2 ? nome : total - faltam.length + ' de ' + total}</h2>
            <p>Cobertura da N1 · {fmt(pontos(atual).cobertura)}%</p>
            {!n2 && faltam[0] && (
              <button onClick={() => buscar(faltam[0].split('.')[0], faltam[0])}>Próxima pendente · {faltam[0]}</button>
            )}
          </section>
          {!n2 && (
            <section>
              {Object.entries(CRIT).map(([c, def]) => {
                const qs = perguntas.filter(
                  (q) => q.criterio === c && (q.id !== 'B1.2' || d.ans[q.id]?.st || d.ans[q.id]?.alt?.length),
                );
                return (
                  <div key={c}>
                    {(c === 'A1' || c === 'B1') && <h3>{c === 'A1' ? 'Maturidade' : 'Alinhamento parcial'}</h3>}
                    <button
                      style={{
                        backgroundColor: CCOR[c] + '1b',
                        borderLeft: '6px solid ' + CCOR[c],
                      }}
                      aria-pressed={c === crit}
                      onClick={() => buscar(c === crit ? '' : c)}
                    >
                      {c} · {def.n}{' '}
                      <small>
                        {qs.filter((q) => !faltam.includes(q.id)).length}/{qs.length}
                      </small>
                    </button>
                  </div>
                );
              })}
            </section>
          )}
          <section>
            <h3>Situação das respostas</h3>
            {STATUS.map(([id, t]) => (
              <p key={id}>
                {t} · {Object.values(atual.ans).filter((x) => x.st === id).length}
              </p>
            ))}
          </section>
          {simulacao?.empresas}
          {!n2 && (
            <section>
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
              <small>
                {simulacao
                  ? 'Para importar hipóteses, informe o nome da empresa na fase Dados.'
                  : 'Somente a empresa atual. Revise as indicações antes de salvar.'}
              </small>
            </section>
          )}
          <section>
            {config.versao} · Pesos, escalas, enquadramentos e cortes provisórios, a homologar. A validação DISEC mantém os
            termos e a publicação oficial.
          </section>
        </aside>
        <main ref={main}>
          {n2 && <p>Registre informações por função, sem nomes, dados pessoais ou valores em dinheiro.</p>}
          <div inert={salvando ? true : undefined}>
            {n2 ? (
              <Roteiro d={d} n={n} on={setN} modulo={aba} ir={ir} feita={feita} />
            ) : aba === 'Pesquisa' ? (
              <Questionario key={chave} d={d} on={setD} registro={registroN1} criterio={crit} filtrar={setCrit} />
            ) : aba === 'Evidências' ? (
              <Evidencias d={d} on={setD} />
            ) : null}
            {resultado &&
              (feita && reg?.resultado ? (
                <>
                  <Placar p={reg.resultado} d={atual} n2={n2} />
                  {!simulacao && !n2 && <button onClick={exportar}>Baixar pesquisa para a N2</button>}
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
              ? simulacao
                ? 'Simulação concluída.'
                : 'Continue na validação oficial para assinar e avançar.'
              : n2
                ? 'Confirme a abertura, o aceite, os cinco níveis e o encaminhamento.'
                : faltam.length
                  ? 'Perguntas pendentes · ' + faltam.length
                  : 'Pesquisa pronta para conclusão.'}
          </small>
        )}
        {erro && <span role="alert">{erro}</span>}
        {simulacao ? (
          simulacao.controles
        ) : (
          <button
            disabled={salvando || (!feita && (n2 || !!reg || sujo || l?.e.analysisState !== 'EM_AUDITORIA'))}
            onClick={() => {
              if (sair()) setValidar(true);
            }}
          >
            Validação DISEC e termo
          </button>
        )}
        <button disabled={salvando || !sujo} onClick={() => void salvar(false)}>
          {simulacao ? 'Salvar na simulação' : 'Salvar rascunho'}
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
