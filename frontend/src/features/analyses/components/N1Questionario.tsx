import {Resumo} from '../../triagem/Resumo';
/**
 * N1 · pesquisa de mesa (sem reunião). Questionário rápido e concreto em 3 pilares:
 *   Maturidade (TRL da NASA adaptada + sinais públicos), Alinhamento (nossa metodologia, só o que é público)
 *   e Prontidão (1 a 3, pelo contato com a empresa). Verticais, SUS e o DISEC inteiro ficam na N2.
 * Cada pergunta mostra, separados: a PERGUNTA (o que responder) e o APOIO (onde olhar, como decidir).
 * LGPD: só informação pública da empresa; as caixas escritas recusam e-mail, telefone, CPF e valores.
 */
import { useEffect, useMemo, useRef, useState, type ReactElement } from 'react';
import { PERGUNTAS_N1, PILARES_N1, PESOS_N1, calcularN1, pendentesN1, problemaNoTexto, type PerguntaN1, type RespostasN1 } from '../../../../../shared/n1-questionario.mjs';
import { linksDePesquisa } from '../../../../../shared/kit-pesquisa.mjs';
import { situacaoDocumentos } from '../../../../../shared/fluxo-enxuto.mjs';
import { lerPedidosDocumento } from '../api';
import { fecharModal, salvarN1Questionario, useCentral } from '../store';
import type { LinhaFila } from '../types';
import { AnRow, Modal } from './Comum';

const VERDE = '#14574b';
const SUAVE = '#f4f8f6';
const LINHA = '#dbe7e2';
const RESUMO: Record<string, string> = {
  maturidade: 'Quão pronta está a solução, pela escala TRL da NASA e pelo que a empresa mostra em público.',
  alinhamento: 'Quanto a empresa conversa com a saúde e com o território, pelo que é público. Verticais e SUS ficam na N2.',
  prontidao: 'Como foi o contato: facilidade, rapidez, disposição e documentos. De 1 a 3.',
};

/** Recolhe a barra lateral do sistema e a deixa indisponível enquanto a N1 está aberta (volta ao fechar). */
function useBarraLateralIndisponivel(): void {
  useEffect(() => {
    let doc: Document | null = null;
    try {
      doc = window.parent !== window ? window.parent.document : null;
    } catch {
      doc = null;
    }
    const ws = doc?.getElementById('adtis-workspace');
    const barra = doc?.querySelector<HTMLElement>('aside');
    if (!ws || !barra) return;
    const estavaRecolhida = ws.classList.contains('adtis-is-collapsed');
    const antes = { pointerEvents: barra.style.pointerEvents, opacity: barra.style.opacity };
    ws.classList.add('adtis-is-collapsed');
    barra.style.pointerEvents = 'none';
    barra.style.opacity = '0.35';
    barra.setAttribute('aria-disabled', 'true');
    barra.setAttribute('inert', '');
    return () => {
      if (!estavaRecolhida) ws.classList.remove('adtis-is-collapsed');
      barra.style.pointerEvents = antes.pointerEvents;
      barra.style.opacity = antes.opacity;
      barra.removeAttribute('aria-disabled');
      barra.removeAttribute('inert');
    };
  }, []);
}

function Botao({ ativo, onClick, children, rotulo }: { ativo: boolean; onClick: () => void; children: React.ReactNode; rotulo?: string }): ReactElement {
  return (
    <button
      type="button"
      aria-pressed={ativo}
      aria-label={rotulo}
      onClick={onClick}
      style={{
        minHeight: 44, padding: '10px 16px', borderRadius: 12, cursor: 'pointer', textAlign: 'left',
        fontSize: 15, lineHeight: 1.35, fontWeight: ativo ? 700 : 500,
        border: `2px solid ${ativo ? VERDE : LINHA}`, background: ativo ? '#e3f1ea' : '#fff', color: ativo ? VERDE : '#24423b',
        transition: 'border-color .15s, background .15s',
      }}
    >
      {ativo ? '✓ ' : ''}
      {children}
    </button>
  );
}

function Pergunta({ p, valor, mudar }: { p: PerguntaN1; valor: string | string[] | undefined; mudar: (v: string | string[]) => void }): ReactElement {
  const respondida = p.tipo === 'texto' ? typeof valor === 'string' && valor.trim().length >= 20 : Array.isArray(valor) ? valor.length > 0 : !!valor;
  const problema = p.tipo === 'texto' ? problemaNoTexto(typeof valor === 'string' ? valor : '') : null;
  const opcoes = p.opcoes ?? [];
  const alternar = (c: string) => {
    const atual = Array.isArray(valor) ? valor : [];
    if (c === 'nenhum') return mudar(atual.includes('nenhum') ? [] : ['nenhum']);
    const sem = atual.filter((x) => x !== 'nenhum');
    mudar(sem.includes(c) ? sem.filter((x) => x !== c) : [...sem, c]);
  };
  return (
    <article data-pergunta-n1={p.id} style={{ background: '#fff', border: `1px solid ${respondida ? '#b9d9c9' : LINHA}`, borderRadius: 16, padding: '22px 24px', display: 'grid', gap: 14 }}>
      {/* PERGUNTA: o que o analista responde. */}
      <div style={{ display: 'grid', gap: 6 }}>
        <span style={{ fontSize: 12, fontWeight: 800, letterSpacing: '.06em', textTransform: 'uppercase', color: respondida ? '#15803d' : '#7a8f88' }}>
          {respondida ? '✓ Respondida' : 'Pergunta'} · {p.id}
        </span>
        <h4 style={{ margin: 0, fontSize: 18, lineHeight: 1.4, color: '#14332c', fontWeight: 700 }}>{p.texto}</h4>
      </div>
      {/* Resposta. */}
      {p.tipo === 'texto' ? (
        <div style={{ display: 'grid', gap: 6 }}>
          <textarea
            aria-label={`${p.id} · ${p.texto}`}
            rows={3}
            maxLength={1000}
            value={typeof valor === 'string' ? valor : ''}
            placeholder="Escreva a conclusão e a fonte (pelo menos 20 caracteres)."
            onChange={(e) => mudar(e.target.value)}
            style={{ width: '100%', fontSize: 15, lineHeight: 1.5, padding: '12px 14px', borderRadius: 12, border: `1.5px solid ${problema ? '#d4574b' : LINHA}`, boxSizing: 'border-box' }}
          />
          {problema && (
            <small role="alert" style={{ color: '#b42318', fontSize: 13 }}>
              {problema}
            </small>
          )}
        </div>
      ) : (
        <div role={p.tipo === 'marcar' ? 'group' : 'radiogroup'} aria-label={p.texto}
          style={{ display: 'grid', gap: 8, gridTemplateColumns: p.tipo === 'sn' ? 'repeat(3, minmax(0, 180px))' : 'repeat(auto-fill, minmax(230px, 1fr))' }}>
          {opcoes.map(([c, t]) => (
            <Botao key={c} ativo={Array.isArray(valor) ? valor.includes(c) : valor === c} rotulo={`${p.id}: ${t}`} onClick={() => (p.tipo === 'marcar' ? alternar(c) : mudar(c))}>
              {t}
            </Botao>
          ))}
        </div>
      )}
      {/* APOIO: separado da pergunta, em outro tom. */}
      <aside data-apoio-n1={p.id} style={{ display: 'flex', gap: 10, alignItems: 'flex-start', background: SUAVE, borderRadius: 12, padding: '12px 14px', color: '#3f564f', fontSize: 14, lineHeight: 1.55 }}>
        <span aria-hidden="true" style={{ fontSize: 16 }}>ℹ</span>
        <span>
          <b style={{ color: '#2c4a43' }}>Como pesquisar: </b>
          {p.info}
          {p.tipo === 'marcar' && ' Pode marcar mais de uma.'}
        </span>
      </aside>
    </article>
  );
}

export function N1Questionario({ l }: { l: LinhaFila }): ReactElement {
  const { ocupado } = useCentral();
  useBarraLateralIndisponivel();
  const corpo = useRef<HTMLDivElement>(null);
  const [respostas, setRespostas] = useState<RespostasN1>(() => ({ ...(l.fluxo.data.n1q?.respostas ?? {}) }));
  const [documentos, setDocumentos] = useState<{ recebidos: string[]; aReceber: string[] } | null>(null);
  useEffect(() => {
    let vivo = true;
    if (l.e.realId) lerPedidosDocumento(l.e.realId).then((items) => vivo && setDocumentos(situacaoDocumentos(items))).catch(() => undefined);
    return () => {
      vivo = false;
    };
  }, [l.e.realId]);
  const nota = useMemo(() => calcularN1(respostas), [respostas]);
  const faltam = useMemo(() => pendentesN1(respostas), [respostas]);
  const temProblema = PERGUNTAS_N1.some((p) => p.tipo === 'texto' && problemaNoTexto(String(respostas[p.id] ?? '')));
  const mudar = (id: string, v: string | string[]) => setRespostas((r) => ({ ...r, [id]: v }));
  const irPara = (id: string) => {
    const alvo = corpo.current?.querySelector<HTMLElement>(`[data-pergunta-n1="${id}"]`);
    const caixa = corpo.current;
    if (alvo && caixa) caixa.scrollTo({ top: alvo.getBoundingClientRect().top - caixa.getBoundingClientRect().top + caixa.scrollTop - 110, behavior: 'smooth' });
  };
  const campos = l.fluxo.data.dados?.campos;
  const links = linksDePesquisa({ cnpj: campos?.cnpj ?? (l.e.dados?.cnpj as string | undefined), nome: l.e.n, cidade: campos?.municipio });
  const fmt = (x: number | null) => (x == null ? '—' : String(x).replace('.', ','));

  return (
    <Modal aoFechar={fecharModal} className="mc dm n2m n1m" rotulo={`N1 · ${l.e.n}`}>
      <div className="mh">
        <small>N1 · PESQUISA DE MESA · SEM REUNIÃO</small>
        <h3>Pesquisa de mesa · {l.e.n}</h3>
        <p>{l.e.s} · maturidade (TRL), alinhamento e prontidão, só com o que é público. Verticais, SUS e o DISEC ficam na N2.</p>
        <AnRow l={l} />
      </div>
      <div className="mb" ref={corpo} style={{ fontSize: 15.5, lineHeight: 1.55 }}>
          <Resumo triagem={l.fluxo.data.triagem}/>
        {/* Barra fixa: pilares com progresso e a nota da N1 ao vivo. */}
        <nav data-indice-n1 aria-label="Pilares da N1"
          style={{ position: 'sticky', top: -18, zIndex: 3, background: '#fff', border: `1px solid ${LINHA}`, borderRadius: 14, padding: '12px 16px', margin: '0 0 22px', display: 'flex', flexWrap: 'wrap', gap: 10, alignItems: 'center', boxShadow: '0 -18px 0 #eef6f2, 0 6px 14px -10px rgba(0,0,0,.3)' }}>
          {PILARES_N1.map(([k, rot]) => {
            const qs = PERGUNTAS_N1.filter((p) => p.pilar === k);
            const ok = qs.filter((p) => !faltam.includes(p)).length;
            return (
              <button key={k} type="button" onClick={() => irPara(qs[0].id)}
                style={{ border: `1.5px solid ${ok === qs.length ? '#15803d' : LINHA}`, background: ok === qs.length ? '#e9f6ee' : '#fff', borderRadius: 999, padding: '8px 14px', cursor: 'pointer', fontSize: 14, fontWeight: 600, color: '#24423b' }}>
                {rot} · {ok}/{qs.length} · {fmt(nota.pilares[k])}
              </button>
            );
          })}
          <span style={{ flex: 1 }} />
          <span data-nota-n1 style={{ fontSize: 15 }}>
            Nota da N1: <b style={{ fontSize: 20, color: VERDE }}>{fmt(nota.nota)}</b>
            <small style={{ color: '#64748b' }}> · vale 40% da maturidade geral</small>
          </span>
        </nav>

        {/* Apoio geral: onde pesquisar e documentos (informação, não pergunta). */}
        <section style={{ display: 'grid', gap: 12, gridTemplateColumns: 'repeat(auto-fit, minmax(320px, 1fr))', margin: '0 0 26px' }}>
          {links.length > 0 && (
            <div data-kit-pesquisa style={{ background: SUAVE, borderRadius: 14, padding: '14px 18px', display: 'grid', gap: 8 }}>
              <b style={{ color: '#2c4a43' }}>ℹ Onde pesquisar</b>
              <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8 }}>
                {links.map((k) => (
                  <a key={k.id} data-kit={k.id} href={k.url} target="_blank" rel="noopener noreferrer" title={k.dica}
                    style={{ padding: '6px 12px', borderRadius: 999, background: '#fff', border: `1px solid ${LINHA}`, color: VERDE, fontSize: 13.5, fontWeight: 600, textDecoration: 'none' }}>
                    {k.rotulo} ↗
                  </a>
                ))}
              </div>
              <small style={{ color: '#5b706a' }}>Só abre a busca no seu navegador. Guarde a conclusão e a fonte, nunca dados de pessoas.</small>
            </div>
          )}
          {documentos && documentos.recebidos.length + documentos.aReceber.length > 0 && (
            <div data-documentos style={{ background: SUAVE, borderRadius: 14, padding: '14px 18px', display: 'grid', gap: 6, alignContent: 'start' }}>
              <b style={{ color: documentos.aReceber.length ? '#b45309' : '#15803d' }}>
                {documentos.aReceber.length ? `Documentos a receber (${documentos.aReceber.length})` : 'Documentos recebidos'}
              </b>
              <span style={{ fontSize: 14, color: '#3f564f' }}>
                {documentos.aReceber.length > 0 && <>{documentos.aReceber.join(' · ')}. </>}
                {documentos.recebidos.length > 0 && <>Recebidos: {documentos.recebidos.join(' · ')}. </>}
                São opcionais.
              </span>
            </div>
          )}
        </section>

        {PILARES_N1.map(([k, rot]) => (
          <section key={k} data-pilar-n1={k} style={{ margin: '0 0 34px' }}>
            <header style={{ display: 'flex', alignItems: 'baseline', gap: 12, flexWrap: 'wrap', margin: '0 0 14px' }}>
              <h3 style={{ margin: 0, fontSize: 22, color: '#14332c' }}>{rot}</h3>
              <span style={{ color: '#5b706a', fontSize: 15 }}>{RESUMO[k]}</span>
              <span style={{ marginLeft: 'auto', color: '#5b706a', fontSize: 14 }}>peso {PESOS_N1[k as keyof typeof PESOS_N1]}%</span>
            </header>
            <div style={{ display: 'grid', gap: 16 }}>
              {PERGUNTAS_N1.filter((p) => p.pilar === k).map((p) => (
                <Pergunta key={p.id} p={p} valor={respostas[p.id]} mudar={(v) => mudar(p.id, v)} />
              ))}
            </div>
          </section>
        ))}
      </div>
      <div className="mf">
        <span className={`dsum${faltam.length ? '' : ' info'}`} data-pendencias-n1 style={{ flex: '1 1 auto', minWidth: 0, whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis', alignSelf: 'center' }}>
          {faltam.length ? (
            <>
              Faltam {faltam.length}:{' '}
              {faltam.slice(0, 10).map((p, i) => (
                <button key={p.id} type="button" onClick={() => irPara(p.id)} style={{ border: 0, background: 'none', padding: 0, color: 'inherit', textDecoration: 'underline', cursor: 'pointer', font: 'inherit', fontWeight: 700 }}>
                  {(i ? ', ' : '') + p.id}
                </button>
              ))}
              {faltam.length > 10 && ' …'}
            </>
          ) : temProblema ? (
            'Corrija as caixas escritas marcadas em vermelho.'
          ) : (
            'Tudo respondido: pode concluir a N1.'
          )}
        </span>
        <button type="button" className="btn" onClick={fecharModal}>
          Cancelar
        </button>
        <button type="button" className="btn" disabled={ocupado || temProblema} onClick={() => void salvarN1Questionario(l, respostas, false)}>
          Salvar rascunho
        </button>
        <button type="button" className="btn dk" disabled={ocupado || temProblema || faltam.length > 0} onClick={() => void salvarN1Questionario(l, respostas, true)}>
          Concluir N1 → Agenda
        </button>
      </div>
    </Modal>
  );
}
