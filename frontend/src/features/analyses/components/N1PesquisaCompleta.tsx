import {Resumo} from '../../triagem/Resumo';
/**
 * N1 · pesquisa de mesa da metodologia completa (2026.12.4). Sem contato com a empresa.
 *   - Mede só a Maturidade (A1 a A5): pergunta-chave com as âncoras, fonte, link e data de cada consulta.
 *   - Levanta, sem nota oficial: indícios do Alinhamento (B1, B2, B3, B5), riscos e a confiança da pesquisa.
 *   - Entrega a trilha PREVISTA (rótulo "preliminar"); a oficial sai da N2.
 * Pergunta e apoio ficam separados; o que a pesquisa não comprovar vira ponto a confirmar na reunião.
 * LGPD: guarda conclusões e fontes, nunca perfis de pessoas.
 */
import { useEffect, useMemo, useRef, useState, type ReactElement } from 'react';
import { calcularPesquisa, isMetodoCompleto } from '../../../../../shared/disec-completo.mjs';
import { verticalChoices, type CriterioDisec, type Encaixe, type MetodoDisec, type NotaCriterio, type PayloadDisec } from '../../../../../shared/disec-method.mjs';
import { linksDePesquisa } from '../../../../../shared/kit-pesquisa.mjs';
import { situacaoDocumentos } from '../../../../../shared/fluxo-enxuto.mjs';
import { lerDisec, lerPedidosDocumento, type AvaliacaoDisec } from '../api';
import { canonicalJSON } from '../../../../../shared/disec-governance.mjs';
import { revisarSancao, concluirN1Completa, fecharModal, salvarN1, useCentral } from '../store';
import type { LinhaFila } from '../types';
import { AnRow, Modal } from './Comum';
import { TermosDaEtapa } from './TermosDaEtapa';

export interface ConsultaPesquisa { fonte: string; url: string; em: string }
export interface NotaPesquisa extends Omit<NotaCriterio, 'consultas'> { consultas?: ConsultaPesquisa[] }
export interface RiscoPesquisa { code: 'cadastro' | 'sancoes' | 'coerencia' | 'regulatorio' | 'concentracao'; status: 'clear' | 'alert' | 'blocked'; detail: string; source: string; url: string; at: string }
export interface PesquisaCompleta { indicios: { scores: NotaPesquisa[]; primaryVertical: string; verticalFit: '' | Encaixe; verticalReason: string }; riscos: RiscoPesquisa[] }
export const pesquisaDoPayload = (p: unknown): PesquisaCompleta | undefined => (p as { pesquisa?: PesquisaCompleta } | undefined)?.pesquisa;

const VERDE = '#14574b';
const LINHA = '#dbe7e2';
const SUAVE = '#f4f8f6';
const INDICIOS = ['vertical', 'anchor', 'sus', 'territory'] as const;
const RISCOS: Array<{ code: RiscoPesquisa['code']; rotulo: string; apoio: string; efeito: string; fonte: string }> = [
  { code: 'cadastro', rotulo: 'Situação cadastral', apoio: 'CNPJ ativo na Receita.', efeito: 'Bloqueia se não estiver ativo.', fonte: 'Receita' },
  { code: 'sancoes', rotulo: 'Cadastros de sanção', apoio: 'Empresa no CEIS ou no CNEP (Portal da Transparência)?', efeito: 'Bloqueia até a análise do administrador.', fonte: 'Portal da Transparência' },
  { code: 'coerencia', rotulo: 'Formulário × fontes', apoio: 'O que a empresa declarou aparece nas fontes públicas?', efeito: 'Alerta e vira ponto a confirmar.', fonte: 'Fontes consultadas' },
  { code: 'regulatorio', rotulo: 'Dependência regulatória', apoio: 'O produto exige ANVISA e não há protocolo?', efeito: 'Alerta para o plano de ação.', fonte: 'ANVISA' },
  { code: 'concentracao', rotulo: 'Concentração', apoio: 'Há um único cliente ou um único financiador?', efeito: 'Alerta para a reunião.', fonte: 'Fontes consultadas' },
];
const INDICIO_APOIO: Record<(typeof INDICIOS)[number], { titulo: string; pergunta: string; onde: string }> = {
  vertical: { titulo: 'B1 · Vertical provável', pergunta: 'Que vertical combina com a função descrita e com o CNAE?', onde: 'Site, CNAE e formulário. A vertical oficial é definida na N2.' },
  anchor: { titulo: 'B2 · Ligação com a âncora', pergunta: 'Há projeto, publicação ou parceria pública com a Fiocruz?', onde: 'Publicações, editais e site.' },
  sus: { titulo: 'B3 · Relação com o SUS', pergunta: 'Há contrato, piloto ou problema do SUS citado?', onde: 'PNCP, site e publicações.' },
  territory: { titulo: 'B5 · Território', pergunta: 'Onde ficam a sede e a operação?', onde: 'Município IBGE e formulário.' },
};
const NIVEIS_INDICIO: Array<[number | null, string]> = [[null, 'Não encontrei'], [1, 'Nada'], [3, 'Sinais parciais'], [5, 'Sinais fortes']];
const blank = (id: string): NotaPesquisa => ({ id, value: null, filledBy: 'analyst', justification: '', evidence: '', incerteza: '', consultas: [] });

function Botao({ ativo, onClick, children, desabilitado }: { ativo: boolean; onClick: () => void; children: React.ReactNode; desabilitado?: boolean }): ReactElement {
  return (
    <button type="button" aria-pressed={ativo} disabled={desabilitado} onClick={onClick}
      style={{ minHeight: 44, padding: '10px 14px', borderRadius: 12, cursor: desabilitado ? 'default' : 'pointer', textAlign: 'left', fontSize: 14.5, lineHeight: 1.35, fontWeight: ativo ? 700 : 500,
        border: `2px solid ${ativo ? VERDE : LINHA}`, background: ativo ? '#e3f1ea' : '#fff', color: ativo ? VERDE : '#24423b' }}>
      {ativo ? '✓ ' : ''}
      {children}
    </button>
  );
}

/** Consultas com fonte, link público e data conferida (a data nunca é preenchida sozinha). */
export function Consultas({ codigo, consultas, mudar, fontes }: { codigo: string; consultas: ConsultaPesquisa[]; mudar: (c: ConsultaPesquisa[]) => void; fontes: string[] }): ReactElement {
  const editar = (i: number, p: Partial<ConsultaPesquisa>) => mudar(consultas.map((x, n) => (n === i ? { ...x, ...p } : x)));
  return (
    <div aria-label={`Consultas ${codigo}`} style={{ display: 'grid', gap: 8 }}>
      <b style={{ fontSize: 13, color: '#2c4a43' }}>Fontes que consultei</b>
      {consultas.map((x, i) => (
        <div key={i} style={{ display: 'grid', gridTemplateColumns: 'minmax(130px, 1fr) minmax(200px, 2fr) 150px auto', gap: 8, alignItems: 'end' }}>
          <label className="fld2">Fonte<input list={`fontes-${codigo}`} aria-label={`Fonte ${codigo} ${i + 1}`} value={x.fonte} onChange={(e) => editar(i, { fonte: e.target.value })} /></label>
          <label className="fld2">Link público<input type="url" placeholder="https://" aria-label={`Link ${codigo} ${i + 1}`} value={x.url} onChange={(e) => editar(i, { url: e.target.value })} /></label>
          <label className="fld2">Data da consulta<input type="date" aria-label={`Data da consulta ${codigo} ${i + 1}`} value={x.em.slice(0, 10)} onChange={(e) => editar(i, { em: e.target.value })} /></label>
          <button type="button" className="btn" onClick={() => mudar(consultas.filter((_, n) => n !== i))}>Remover</button>
        </div>
      ))}
      <datalist id={`fontes-${codigo}`}>{fontes.map((f) => <option key={f} value={f} />)}</datalist>
      <div>
        <button type="button" className="btn" onClick={() => mudar([...consultas, { fonte: '', url: '', em: '' }])}>+ Fonte consultada · {codigo}</button>
      </div>
    </div>
  );
}

function CriterioMaturidade({ c, nota, mudar }: { c: CriterioDisec; nota: NotaPesquisa; mudar: (p: Partial<NotaPesquisa>) => void }): ReactElement {
  const ancoras = Object.entries(c.anchors) as Array<[string, string]>;
  const completa = nota.value != null && (nota.consultas?.length ?? 0) > 0;
  return (
    <article data-crit={c.id} style={{ background: '#fff', border: `1px solid ${completa ? '#b9d9c9' : LINHA}`, borderRadius: 16, padding: '22px 24px', display: 'grid', gap: 16 }}>
      <header style={{ display: 'flex', gap: 12, alignItems: 'baseline', flexWrap: 'wrap' }}>
        <span style={{ background: VERDE, color: '#fff', borderRadius: 8, padding: '2px 10px', fontWeight: 800 }}>{c.code}</span>
        <h4 style={{ margin: 0, fontSize: 19, color: '#14332c' }}>{c.name}</h4>
        <small style={{ color: '#64748b' }}>peso {String(c.weight).replace('.', ',')}% da Maturidade</small>
      </header>
      {/* PERGUNTA-CHAVE: as opções são as âncoras de 1 a 5. */}
      <div style={{ display: 'grid', gap: 8 }}>
        <span style={{ fontSize: 12, fontWeight: 800, letterSpacing: '.06em', textTransform: 'uppercase', color: '#7a8f88' }}>Pergunta-chave</span>
        <h5 style={{ margin: 0, fontSize: 17.5, lineHeight: 1.4, color: '#14332c' }}>{c.keyQuestion?.text ?? c.question}</h5>
        <div role="radiogroup" aria-label={`Nota ${c.code}`} style={{ display: 'grid', gap: 8, gridTemplateColumns: 'repeat(auto-fill, minmax(230px, 1fr))' }}>
          {ancoras.map(([v, t]) => (
            <Botao key={v} ativo={nota.value === Number(v)} onClick={() => mudar({ value: Number(v), filledBy: 'analyst' })}>
              <b>{v}</b> · {t}
            </Botao>
          ))}
          <Botao ativo={nota.value == null} onClick={() => mudar({ value: null, forca: null })}>Não sei · fica em branco</Botao>
        </div>
      </div>
      {/* APOIO: separado da pergunta. */}
      <aside style={{ display: 'flex', gap: 10, background: SUAVE, borderRadius: 12, padding: '12px 14px', color: '#3f564f', fontSize: 14, lineHeight: 1.55 }}>
        <span aria-hidden="true">ℹ</span>
        <span>
          <b style={{ color: '#2c4a43' }}>Onde pesquisar: </b>{c.keyQuestion?.sources?.join(' · ') ?? 'fontes públicas'}. <b style={{ color: '#2c4a43' }}>Vale para 4 ou 5: </b>
          {c.guidance} Resposta do formulário vale no máximo 3; acima disso, só com documento ou fonte oficial.
        </span>
      </aside>
      <Consultas codigo={c.code} fontes={c.keyQuestion?.sources ?? []} consultas={nota.consultas ?? []} mudar={(consultas) => mudar({ consultas })} />
      <div style={{ display: 'grid', gap: 12, gridTemplateColumns: 'repeat(auto-fit, minmax(240px, 1fr))' }}>
        <label className="fld2">Força da evidência
          <select aria-label={`Força ${c.code}`} value={nota.forca ?? ''} onChange={(e) => mudar({ forca: (e.target.value || null) as NotaPesquisa['forca'] })}>
            <option value="">Escolha…</option>
            <option value="declarada">Declarada (a startup disse) · até 3</option>
            <option value="documento">Documento (contrato, comprovante)</option>
            <option value="fonte_oficial">Fonte oficial (ANVISA, INPI, PNCP, edital)</option>
          </select>
        </label>
        <label className="fld2">Evidência verificável
          <textarea aria-label={`Evidência ${c.code}`} rows={2} maxLength={4000} value={nota.evidence} placeholder="Link, número de registro ou citação conferida." onChange={(e) => mudar({ evidence: e.target.value })} />
        </label>
        <label className="fld2">Conclusão da pesquisa
          <textarea aria-label={`Conclusão ${c.code}`} rows={2} maxLength={2000} value={nota.justification} placeholder="O que a pesquisa mostrou, em uma frase." onChange={(e) => mudar({ justification: e.target.value })} />
        </label>
        <label className="fld2">{nota.value == null ? 'Por que ficou em branco? (vira ponto na reunião)' : 'O que confirmar na reunião'}
          <textarea aria-label={`Incerteza ${c.code}`} rows={2} maxLength={1000} value={nota.incerteza ?? ''} placeholder="O que falta saber e como verificar." onChange={(e) => mudar({ incerteza: e.target.value })} />
        </label>
      </div>
    </article>
  );
}

function Indicio({ id, nota, mudar }: { id: (typeof INDICIOS)[number]; nota: NotaPesquisa; mudar: (p: Partial<NotaPesquisa>) => void }): ReactElement {
  const t = INDICIO_APOIO[id];
  const valor = nota.value;
  return (
    <article data-indicio={id} style={{ background: '#fff', border: `1px solid ${LINHA}`, borderRadius: 14, padding: '16px 18px', display: 'grid', gap: 10 }}>
      <div style={{ display: 'grid', gap: 4 }}>
        <span style={{ fontSize: 12, fontWeight: 800, letterSpacing: '.06em', textTransform: 'uppercase', color: '#7a8f88' }}>{t.titulo} · preliminar</span>
        <h5 style={{ margin: 0, fontSize: 16.5, lineHeight: 1.4 }}>{t.pergunta}</h5>
      </div>
      <div role="radiogroup" aria-label={t.titulo} style={{ display: 'flex', flexWrap: 'wrap', gap: 8 }}>
        {NIVEIS_INDICIO.map(([v, rot]) => (
          <Botao key={String(v)} ativo={valor === v} onClick={() => mudar({ value: v, filledBy: 'analyst', ...(v == null ? { forca: null } : {}) })}>{rot}</Botao>
        ))}
      </div>
      <small style={{ color: '#5b706a' }}>ℹ {t.onde}</small>
      {valor != null && (
        <>
          <Consultas codigo={id} fontes={[]} consultas={nota.consultas ?? []} mudar={(consultas) => mudar({ consultas })} />
          <label className="fld2">Força da evidência
            <select aria-label={`Força ${id}`} value={nota.forca ?? ''} onChange={(e) => mudar({ forca: (e.target.value || null) as NotaPesquisa['forca'] })}>
              <option value="">Escolha…</option>
              <option value="declarada">Declarada</option>
              <option value="documento">Documento</option>
              <option value="fonte_oficial">Fonte oficial</option>
            </select>
          </label>
        </>
      )}
    </article>
  );
}

export function N1PesquisaCompleta({ l }: { l: LinhaFila }): ReactElement {
  const { ocupado, usuario } = useCentral();
  const [motivo, setMotivo] = useState('');
  const revisao = l.fluxo.data.revisaoSancao;
  const corpo = useRef<HTMLDivElement>(null);
  const [method, setMethod] = useState<MetodoDisec | null>(null);
  const [payload, setPayload] = useState<PayloadDisec | null>(null);
  const [erro, setErro] = useState('');
  const [base, setBase] = useState<AvaliacaoDisec | null>(null);
  const [sujo, setSujo] = useState(false);
  const editar: typeof setPayload = (f) => { setSujo(true); setPayload(f); };
  const [documentos, setDocumentos] = useState<{ recebidos: string[]; aReceber: string[] } | null>(null);
  const pesquisa = pesquisaDoPayload(payload);

  // Recolhe a barra lateral do sistema enquanto a N1 está aberta (volta ao fechar).
  useEffect(() => {
    let doc: Document | null = null;
    try { doc = window.parent !== window ? window.parent.document : null; } catch { doc = null; }
    const ws = doc?.getElementById('adtis-workspace');
    const barra = doc?.querySelector<HTMLElement>('aside');
    if (!ws || !barra) return;
    const estava = ws.classList.contains('adtis-is-collapsed');
    ws.classList.add('adtis-is-collapsed');
    barra.style.pointerEvents = 'none'; barra.style.opacity = '0.35'; barra.setAttribute('aria-disabled', 'true'); barra.setAttribute('inert', '');
    return () => { if (!estava) ws.classList.remove('adtis-is-collapsed'); barra.style.pointerEvents = ''; barra.style.opacity = ''; barra.removeAttribute('aria-disabled'); barra.removeAttribute('inert'); };
  }, []);

  useEffect(() => {
    let vivo = true;
    if (l.e.realId) lerPedidosDocumento(l.e.realId).then((i) => vivo && setDocumentos(situacaoDocumentos(i))).catch(() => undefined);
    // Só lê: o rascunho da avaliação é criado ao salvar (depois da aprovação da triagem), como na N1 anterior.
    lerDisec(l.id).then((h) => {
      if (!vivo) return;
      const atual = h.items.find((x) => !x.completed_at) ?? null;
      const metodo = (atual?.method ?? h.methods.find((m) => m.version === atual?.method_version)?.config ?? h.methods[0]?.config) as MetodoDisec | undefined;
      if (!metodo) throw new Error('O administrador precisa ativar a metodologia DISEC.');
      if (!isMetodoCompleto(metodo)) throw new Error('Esta avaliação usa outra versão do método. Abra a N1 da versão correspondente.');
      const base = atual?.payload ?? ({ scores: [], primaryVertical: '', secondaryVerticals: [], verticalReason: '', interviewDate: '', participants: '', strengths: '', limitations: '' } as unknown as PayloadDisec);
      const existente = pesquisaDoPayload(base);
      const novo: PesquisaCompleta = existente ?? { indicios: { scores: INDICIOS.map((id) => metodo.criteria.find((c) => c.id === id)!).map((c) => blank(c.id)), primaryVertical: '', verticalFit: '', verticalReason: '' }, riscos: [] };
      const scores = metodo.criteria.map((c) => (c.pillar === 'maturity' ? (base.scores.find((s) => s.id === c.id) ?? blank(c.id)) : blank(c.id)));
      setBase(atual);
      setMethod(metodo);
      setPayload({ ...base, scores: scores as NotaCriterio[], phase: 'desk', pesquisa: novo } as PayloadDisec);
    }).catch((e: Error) => vivo && setErro(e.message));
    return () => { vivo = false; };
  }, [l.id, l.e.realId]);

  const resultado = useMemo(() => {
    if (!payload || !method) return null;
    const adminReview = revisao && canonicalJSON(revisao.riscos) === canonicalJSON(pesquisa?.riscos) ? revisao.review : undefined;
    return calcularPesquisa({ ...payload, pesquisa: { ...pesquisa, adminReview } } as never, method);
  }, [payload, method, pesquisa, revisao]);
  const atualizar = (patch: Partial<PesquisaCompleta>) => editar((p) => (p && pesquisa ? ({ ...p, pesquisa: { ...pesquisa, ...patch } } as PayloadDisec) : p));
  const nota = (id: string, ind = false) => (ind ? pesquisa?.indicios.scores : (payload?.scores as unknown as NotaPesquisa[]))?.find((s) => s.id === id) ?? blank(id);
  const mudarNota = (id: string, patch: Partial<NotaPesquisa>, ind = false) => {
    if (!pesquisa) return;
    if (ind) atualizar({ indicios: { ...pesquisa.indicios, scores: pesquisa.indicios.scores.map((s) => (s.id === id ? { ...s, ...patch } : s)) } });
    else editar((p) => (p ? ({ ...p, scores: (p.scores as unknown as NotaPesquisa[]).map((s) => (s.id === id ? { ...s, ...patch } : s)) } as unknown as PayloadDisec) : p));
  };
  const risco = (code: RiscoPesquisa['code']) => pesquisa?.riscos.find((r) => r.code === code);
  const mudarRisco = (code: RiscoPesquisa['code'], patch: Partial<RiscoPesquisa>) => {
    if (!pesquisa) return;
    const atual = risco(code) ?? { code, status: 'clear' as const, detail: '', source: '', url: '', at: '' };
    atualizar({ riscos: [...pesquisa.riscos.filter((r) => r.code !== code), { ...atual, ...patch }] });
  };
  // Salvar grava o rascunho; Concluir não regrava (a etapa pode já ter termo assinado sobre o retrato salvo).
  const salvar = (concluir: boolean) => {
    if (!payload) return;
    if (concluir) void concluirN1Completa(l);
    else void salvarN1(l, payload, false, {}, base, setBase).then((ok) => ok && setSujo(false));
  };
  const fechar = () => {
    if (ocupado) return;
    if (!sujo || window.confirm('Descartar as alterações da pesquisa que ainda não foram salvas?')) fecharModal();
  };
  const irPara = (sel: string) => {
    const alvo = corpo.current?.querySelector<HTMLElement>(sel);
    const caixa = corpo.current;
    if (alvo && caixa) caixa.scrollTo({ top: alvo.getBoundingClientRect().top - caixa.getBoundingClientRect().top + caixa.scrollTop - 110, behavior: 'smooth' });
  };
  const fmt = (x: number | null | undefined) => (x == null ? '—' : String(Math.round(x * 10) / 10).replace('.', ','));
  const campos = l.fluxo.data.dados?.campos;
  const links = linksDePesquisa({ cnpj: campos?.cnpj ?? (l.e.dados?.cnpj as string | undefined), nome: l.e.n, cidade: campos?.municipio });
  const maturidade = method?.criteria.filter((c) => c.pillar === 'maturity') ?? [];
  const pendentes = resultado?.pending ?? [];
  const NIVEL: Record<string, string> = { alta: 'Alta', media: 'Média', baixa: 'Baixa' };

  return (
    <Modal aoFechar={fechar} className="mc dm n2m n1m" rotulo={`N1 · ${l.e.n}`}>
      <div className="mh">
        <small>N1 · PESQUISA DE MESA · SEM CONTATO COM A EMPRESA</small>
        <h3>Pesquisa de mesa · {l.e.n}</h3>
        <p>{l.e.s} · mede a Maturidade (A1 a A5). Alinhamento e Prontidão oficiais são medidos na reunião (N2).</p>
        <AnRow l={l} />
      </div>
      <div className="mb" inert={ocupado} ref={corpo} style={{ fontSize: 15.5, lineHeight: 1.55 }}>
          <Resumo triagem={l.fluxo.data.triagem}/>
        {erro && <p role="alert" className="dnote">{erro}</p>}
        {!method && !erro && <p role="status">Carregando a avaliação e a metodologia…</p>}
        {method && pesquisa && (
          <>
            <nav data-indice-n1 aria-label="Resumo da pesquisa" style={{ position: 'sticky', top: -18, zIndex: 3, background: '#fff', border: `1px solid ${LINHA}`, borderRadius: 14, padding: '12px 16px', margin: '0 0 22px', display: 'flex', flexWrap: 'wrap', gap: 10, alignItems: 'center', boxShadow: '0 -18px 0 #eef6f2, 0 6px 14px -10px rgba(0,0,0,.3)' }}>
              <button type="button" className="btn" onClick={() => irPara('[data-bloco="maturidade"]')}>Maturidade <b>{fmt(resultado?.notas.maturity)}</b></button>
              <button type="button" className="btn" onClick={() => irPara('[data-bloco="indicios"]')} title="Só para ordenar a fila; nunca entra na nota final">Alinhamento <i>preliminar</i> <b>{fmt(resultado?.notas.alignment)}</b></button>
              <button type="button" className="btn" onClick={() => irPara('[data-bloco="riscos"]')}>Riscos {resultado?.riscos.blocked ? <b style={{ color: '#b42318' }}>bloqueio</b> : <b>{resultado?.riscos.signals.filter((r) => r.status === 'alert').length ?? 0} alerta(s)</b>}</button>
              <span style={{ flex: 1 }} />
              <span data-confianca>Confiança da N1: <b>{resultado ? NIVEL[resultado.confidence.level] : '—'}</b></span>
              <span data-trilha-prevista>Trilha prevista (preliminar): <b>{resultado?.preliminar.trilha ?? '—'}</b></span>
            </nav>

            <section style={{ display: 'grid', gap: 12, gridTemplateColumns: 'repeat(auto-fit, minmax(320px, 1fr))', margin: '0 0 26px' }}>
              {links.length > 0 && (
                <div data-kit-pesquisa style={{ background: SUAVE, borderRadius: 14, padding: '14px 18px', display: 'grid', gap: 8, alignContent: 'start' }}>
                  <b style={{ color: '#2c4a43' }}>ℹ Onde pesquisar</b>
                  <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8 }}>
                    {links.map((k) => (
                      <a key={k.id} data-kit={k.id} href={k.url} target="_blank" rel="noopener noreferrer" title={k.dica}
                        style={{ padding: '6px 12px', borderRadius: 999, background: '#fff', border: `1px solid ${LINHA}`, color: VERDE, fontSize: 13.5, fontWeight: 600, textDecoration: 'none' }}>{k.rotulo} ↗</a>
                    ))}
                  </div>
                  <small style={{ color: '#5b706a' }}>Só abre a busca no seu navegador. Guarde a conclusão e a fonte, nunca dados de pessoas.</small>
                </div>
              )}
              {documentos && documentos.recebidos.length + documentos.aReceber.length > 0 && (
                <div data-documentos style={{ background: SUAVE, borderRadius: 14, padding: '14px 18px', display: 'grid', gap: 6, alignContent: 'start' }}>
                  <b style={{ color: documentos.aReceber.length ? '#b45309' : '#15803d' }}>{documentos.aReceber.length ? `Documentos a receber (${documentos.aReceber.length})` : 'Documentos recebidos'}</b>
                  <span style={{ fontSize: 14, color: '#3f564f' }}>
                    {documentos.aReceber.length > 0 && <>{documentos.aReceber.join(' · ')}. </>}
                    {documentos.recebidos.length > 0 && <>Recebidos: {documentos.recebidos.join(' · ')}. </>}
                    São opcionais.
                  </span>
                </div>
              )}
            </section>

            <section data-bloco="maturidade" style={{ margin: '0 0 38px' }}>
              <header style={{ display: 'flex', alignItems: 'baseline', gap: 12, flexWrap: 'wrap', margin: '0 0 14px' }}>
                <h3 style={{ margin: 0, fontSize: 22 }}>Maturidade · A1 a A5</h3>
                <span style={{ color: '#5b706a' }}>Nota de 1 a 5 com âncora e fonte. “Não sei” deixa em branco, nunca vale 1. Pilar vale com 70% do peso respondido.</span>
              </header>
              <div style={{ display: 'grid', gap: 18 }}>
                {maturidade.map((c) => <CriterioMaturidade key={c.id} c={c} nota={nota(c.id)} mudar={(p) => mudarNota(c.id, p)} />)}
              </div>
            </section>

            <section data-bloco="indicios" style={{ margin: '0 0 38px' }}>
              <header style={{ display: 'flex', alignItems: 'baseline', gap: 12, flexWrap: 'wrap', margin: '0 0 6px' }}>
                <h3 style={{ margin: 0, fontSize: 22 }}>Indícios do Alinhamento · preliminar</h3>
                <span style={{ color: '#5b706a' }}>Só ordena quem é entrevistado primeiro. A nota oficial é a da N2 e pode subir ou descer.</span>
              </header>
              <div style={{ display: 'grid', gap: 14, gridTemplateColumns: 'repeat(auto-fit, minmax(420px, 1fr))', margin: '14px 0 0' }}>
                {INDICIOS.map((id) => <Indicio key={id} id={id} nota={nota(id, true)} mudar={(p) => mudarNota(id, p, true)} />)}
              </div>
              <div style={{ display: 'grid', gap: 12, gridTemplateColumns: 'repeat(auto-fit, minmax(260px, 1fr))', margin: '14px 0 0' }}>
                <label className="fld2">Vertical provável (só hipótese)
                  <select aria-label="Vertical provável" value={pesquisa.indicios.primaryVertical} onChange={(e) => atualizar({ indicios: { ...pesquisa.indicios, primaryVertical: e.target.value } })}>
                    <option value="">Ainda não identificada</option>
                    {verticalChoices.map(([id, nome]) => <option key={id} value={id}>{/^V/.test(id) ? `${id} · ${nome}` : nome}</option>)}
                  </select>
                </label>
                <label className="fld2">Fundamento do enquadramento provável
                  <textarea rows={2} maxLength={2000} aria-label="Fundamento da vertical provável" value={pesquisa.indicios.verticalReason} onChange={(e) => atualizar({ indicios: { ...pesquisa.indicios, verticalReason: e.target.value } })} />
                </label>
              </div>
            </section>

            <section data-bloco="riscos" style={{ margin: '0 0 38px' }}>
              <header style={{ display: 'flex', alignItems: 'baseline', gap: 12, flexWrap: 'wrap', margin: '0 0 14px' }}>
                <h3 style={{ margin: 0, fontSize: 22 }}>Riscos e integridade · sem nota</h3>
                <span style={{ color: '#5b706a' }}>Registre só o que foi conferido. Cadastro e sanção bloqueiam; os demais viram alerta.</span>
              </header>
              <div style={{ display: 'grid', gap: 14, gridTemplateColumns: 'repeat(auto-fit, minmax(420px, 1fr))' }}>
                {RISCOS.map((r) => {
                  const atual = risco(r.code);
                  return (
                    <fieldset key={r.code} data-risco={r.code} style={{ margin: 0, background: '#fff', border: `1px solid ${LINHA}`, borderRadius: 14, padding: '14px 18px', display: 'grid', gap: 10 }}>
                      <legend style={{ fontWeight: 800, padding: '0 6px' }}>{r.rotulo}</legend>
                      <h5 style={{ margin: 0, fontSize: 16 }}>{r.apoio}</h5>
                      <div role="radiogroup" aria-label={r.rotulo} style={{ display: 'flex', flexWrap: 'wrap', gap: 8 }}>
                        {([['clear', 'Nada encontrado'], ['alert', 'Alerta'], ['blocked', 'Bloqueio']] as const).map(([v, rot]) => (
                          <Botao key={v} ativo={atual?.status === v} onClick={() => mudarRisco(r.code, { status: v })}>{rot}</Botao>
                        ))}
                      </div>
                      <small style={{ color: '#5b706a' }}>ℹ {r.efeito}</small>
                      <div style={{ display: 'grid', gap: 8, gridTemplateColumns: 'repeat(auto-fit, minmax(160px, 1fr))' }}>
                        <label className="fld2">Fonte<input aria-label={`Fonte do risco ${r.rotulo}`} value={atual?.source ?? ''} placeholder={r.fonte} onChange={(e) => mudarRisco(r.code, { source: e.target.value })} /></label>
                        <label className="fld2">Link público<input type="url" aria-label={`Link do risco ${r.rotulo}`} value={atual?.url ?? ''} placeholder="https://" onChange={(e) => mudarRisco(r.code, { url: e.target.value })} /></label>
                        <label className="fld2">Data<input type="date" aria-label={`Data do risco ${r.rotulo}`} value={(atual?.at ?? '').slice(0, 10)} onChange={(e) => mudarRisco(r.code, { at: e.target.value })} /></label>
                      </div>
                      <label className="fld2">Resultado em uma frase
                        <input aria-label={`Resultado do risco ${r.rotulo}`} maxLength={500} value={atual?.detail ?? ''} onChange={(e) => mudarRisco(r.code, { detail: e.target.value })} />
                      </label>
                    </fieldset>
                  );
                })}
              </div>
            </section>

            <section data-bloco="resultado" style={{ background: '#fff', border: `1px solid ${LINHA}`, borderRadius: 16, padding: '20px 24px', margin: '0 0 24px', display: 'grid', gap: 10 }}>
              <h3 style={{ margin: 0, fontSize: 20 }}>Resultado da N1</h3>
              <p style={{ margin: 0 }}>
                Maturidade <b>{fmt(resultado?.notas.maturity)}</b> · Alinhamento preliminar <b>{fmt(resultado?.notas.alignment)}</b> · Confiança <b>{resultado ? NIVEL[resultado.confidence.level] : '—'}</b> ({fmt(resultado?.confidence.provenWeight)}% do peso comprovado) · Trilha prevista <b>{resultado?.preliminar.trilha ?? 'pendente'}</b>
              </p>
              {resultado && resultado.pontos.length > 0 && (
                <div data-pontos-n1>
                  <b>Pontos a confirmar na reunião ({resultado.pontos.length})</b>
                  <ul style={{ margin: '6px 0 0 18px' }}>{resultado.pontos.map((p) => <li key={p.id}>{p.criterio ? `${p.criterio} · ` : ''}{p.texto}</li>)}</ul>
                </div>
              )}
              <small style={{ color: '#5b706a' }}>O Alinhamento preliminar nunca entra na nota final. A trilha oficial sai depois da N2.</small>
            </section>
            {resultado?.riscos.adminReviewRequired && <div className="dnote">
              <p>Sanção pendente. Salve a pesquisa e solicite a revisão do Superadmin antes de assinar.</p>
              {usuario.papel === 'sa' && <><label className="fld2">Justificativa para prosseguir apesar da sanção<textarea value={motivo} maxLength={2000} onChange={e=>setMotivo(e.target.value)} /></label>
              <button type="button" className="btn" disabled={ocupado || sujo || motivo.trim().length<20} onClick={()=>void revisarSancao(l,pesquisa?.riscos,motivo.trim())}>Registrar revisão da sanção</button></>}
            </div>}
            {resultado?.riscos.adminReview && <p>Revisão de {resultado.riscos.adminReview.reviewerId} · {resultado.riscos.adminReview.reason}</p>}
            <TermosDaEtapa key={base?.revision} bloquearAssinatura={ocupado || sujo || !base} analysisId={l.id} stage={2} refresh={l.fluxo.revision} />
          </>
        )}
      </div>
      <div className="mf">
        <span className={`dsum${pendentes.length ? '' : ' info'}`} data-pendencias-n1 title={pendentes.join(' ')} style={{ flex: '1 1 auto', minWidth: 0, whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis', alignSelf: 'center' }}>
          {pendentes.length ? `Falta: ${pendentes[0]}${pendentes.length > 1 ? ` (e mais ${pendentes.length - 1})` : ''}` : 'Pesquisa pronta: salve, assine o termo e conclua a N1.'}
        </span>
        <button type="button" className="btn" disabled={ocupado} onClick={fechar}>Cancelar</button>
        <button type="button" className="btn" disabled={ocupado || !payload} onClick={() => salvar(false)}>Salvar rascunho</button>
        <button type="button" className="btn dk" disabled={ocupado || !payload || sujo || pendentes.length > 0 || !!resultado?.riscos.blocked} title={sujo ? 'Salve o rascunho e assine o termo antes de concluir.' : undefined} onClick={() => salvar(true)}>Concluir N1 → Agenda</button>
      </div>
    </Modal>
  );
}
