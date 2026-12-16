/**
 * Janela N1 · triagem de mesa (metodologia DISEC — Meta 4). Só pesquisa de mesa: a equipe enquadra a
 * vertical (B1, pela régua), avalia o impacto no SUS (B3), o território (B5) e o que der da Maturidade
 * (A1 a A5). O que não souber fica em branco (fora da conta, não vale zero). Gera a nota e a trilha
 * PRELIMINARES, nunca a final; B2, B4 e a Prontidão ficam para a entrevista (N2).
 */
import { useEffect, useMemo, useRef, useState, type ReactElement } from 'react';
import { calculatePreliminary, isMeta4, phaseCriteria, type MetodoDisec, type NotaCriterio, type PayloadDisec } from '../../../../../shared/disec-method.mjs';
import { lerAnalise, lerDisec, lerEvidenciasPublicas, lerPedidosDocumento, decidirEvidenciaPublica, type AvaliacaoDisec, type EvidenciaPublica, type RespostaFormulario } from '../api';
import { sugestaoN1 } from '../../../../../shared/diagnostico-plano.mjs';
import { sugestoesFormulario, type RespostaDisec } from '../../../../../shared/formulario-2026-12-1.mjs';
import { SUGESTAO_FORMULARIO, bloqueioSugestoes, registroSugestao } from '../../../../../shared/disec-suggestion.mjs';
import { sugestaoB5PorMunicipio, verticaisPorCnae } from '../../../../../shared/cnae-saude.mjs';
import { linksDePesquisa } from '../../../../../shared/kit-pesquisa.mjs';
import { situacaoDocumentos } from '../../../../../shared/fluxo-enxuto.mjs';
import { incertezasFaltando } from '../../../../../shared/parecer-curto.mjs';
import { alertasCoerencia } from '../../../../../shared/disec-coherence.mjs';
import { CORTE, FORMULARIO_POR_CRITERIO } from '../config';
import { respostaCompleta } from '../lib';
import { fecharModal, salvarN1, useCentral } from '../store';
import type { LinhaFila } from '../types';
import { AnRow, Grp, Modal, cor } from './Comum';
import { EnquadramentoVertical, ListaCriterios, notasIniciais, type Enquadramento } from './CriteriosDisec';
import { ComoAvaliamos, Dica, GuiaTriagem, IndiceCriterios, MapaCriterios } from './GuiaN1';
import { ResultadoN1 } from './ResultadoN1';
import { PorQueResultado } from './PorQueResultado';
import { deferMissingDeskScores } from '../../../../../shared/disec-desk-research.mjs';
import { pontosAConfirmar } from '../../../../../shared/n2-roteiro.mjs';

export function ModalN1({ l }: { l: LinhaFila }): ReactElement {
  const { ocupado } = useCentral();
  const [metodo, setMetodo] = useState<MetodoDisec | null>(null);
  const [base, setBase] = useState<AvaliacaoDisec | null>(null);
  // Proposta revisada: finalidade declarada da avaliação (opcional, não muda a nota).
  const [finalidade, setFinalidade] = useState<'' | 'desenvolvimento' | 'piloto' | 'parceria'>('');
  const [decision, setDecision] = useState<PayloadDisec['decision']>();
  const [trl, setTrl] = useState<PayloadDisec['trl']>();
  const [notas, setNotas] = useState<NotaCriterio[]>([]);
  const [perguntas, setPerguntas] = useState<Record<string, string[]>>(() => structuredClone(l.fluxo.data.perguntasN1 ?? {}));
  const mudarPerguntas = (id: string, respostas: string[]) => setPerguntas(atual => ({ ...atual, [id]: respostas }));
  const [enq, setEnq] = useState<Enquadramento>({ primaryVertical: '', secondaryVerticals: [], verticalFit: '', verticalReason: '' });
  const [erro, setErro] = useState('');
  const [formulario, setFormulario] = useState<RespostaFormulario[]>([]);
  // Formulário 2026.12.1: bloco DISEC de perguntas fechadas (BLOCO 4).
  const [formDisec, setFormDisec] = useState<RespostaDisec[]>([]);
  const [verticalSugerida, setVerticalSugerida] = useState('');
  // Cadastro CNPJ (só CNAEs e município IBGE interessam aqui): dica de vertical e sugestão de B5.
  const [registro, setRegistro] = useState<{ cnae?: string; cnaesSecundarios?: Array<{ codigo?: string; descricao?: string }>; municipioIbge?: string; queriedAt?: string } | null>(null);
  const [analiseLida, setAnaliseLida] = useState(false);
  const [setorDeclarado, setSetorDeclarado] = useState('');
  // Primeira N1 (sem avaliação gravada): sugere as notas de Maturidade e a vertical a partir do formulário.
  const corpo = useRef<HTMLDivElement>(null);
  const [sugestao, setSugestao] = useState<'aguardando' | 'aplicada' | 'nenhuma'>('aguardando');
  const [evidenciasPub, setEvidenciasPub] = useState<EvidenciaPublica[]>([]);
  const [salvandoEv, setSalvandoEv] = useState('');
  // 5.1 · Coleta em paralelo: a N1 abre com o formulário recebido; os documentos podem chegar até a N2.
  const [documentos, setDocumentos] = useState<{ recebidos: string[]; aReceber: string[] } | null>(null);

  useEffect(() => {
    let vivo = true;
    if (l.e.realId) {
      lerEvidenciasPublicas(l.e.realId)
        .then((items) => { if (vivo) setEvidenciasPub(items); })
        .catch(() => undefined);
      lerPedidosDocumento(l.e.realId)
        .then((items) => { if (vivo) setDocumentos(situacaoDocumentos(items)); })
        .catch(() => undefined);
    }
    // Respostas do formulário de origem (quando a empresa veio do Diagnóstico e a sessão pode ler a captação).
    lerAnalise(l.id)
      .then((a) => {
        if (!vivo) return;
        const origem = a.onboarding?.childOrigin as { respostas?: RespostaFormulario[]; disec?: RespostaDisec[]; pontuacao?: { vertical?: { codigo?: string } | null } } | null | undefined;
        setFormulario(origem?.respostas ?? []);
        setFormDisec(origem?.disec ?? []);
        setVerticalSugerida(origem?.pontuacao?.vertical?.codigo ?? '');
        setRegistro(a.onboarding?.registry ?? null);
        setSetorDeclarado([a.onboarding?.childOrigin?.perfil?.setor, a.onboarding?.businessModel].filter(Boolean).join(' '));
        setAnaliseLida(true);
      })
      .catch(() => undefined);
    lerDisec(l.id)
      .then((h) => {
        if (!vivo) return;
        const atual = h.items.find((x) => !x.completed_at) ?? null;
        const m = (atual?.method ?? h.methods.find((x) => x.version === atual?.method_version)?.config ?? h.methods[0]?.config) as MetodoDisec | undefined;
        if (!m || !isMeta4(m)) {
          setErro('A metodologia DISEC Meta 4 ainda não está ativa. Peça ao administrador para ativá-la em Metodologia DISEC.');
          return;
        }
        setMetodo(m);
        setBase(atual);
        const p = atual?.payload;
        setNotas(notasIniciais(m, p?.scores ?? []));
        if (p) setEnq({ primaryVertical: p.primaryVertical ?? '', secondaryVerticals: p.secondaryVerticals ?? [], verticalFit: p.verticalFit ?? '', verticalReason: p.verticalReason ?? '' });
        setFinalidade(p?.finalidade ?? '');
        setDecision(p?.decision);
        setTrl(p?.trl);
      })
      .catch((e: Error) => vivo && setErro(e.message));
    return () => {
      vivo = false;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const payload = (): PayloadDisec => ({
    scores: notas,
    phase: 'desk',
    priority: base?.payload.priority ?? '',
    primaryVertical: enq.primaryVertical,
    secondaryVerticals: enq.secondaryVerticals,
    verticalFit: enq.verticalFit,
    verticalReason: enq.verticalReason.trim(),
    interviewDate: base?.payload.interviewDate ?? '',
    participants: base?.payload.participants ?? '',
    strengths: base?.payload.strengths ?? '',
    limitations: base?.payload.limitations ?? '',
    ...(base?.payload.evidenceValidations ? { evidenceValidations: base.payload.evidenceValidations } : {}),
    ...(finalidade ? { finalidade } : {}),
    ...(base?.payload.plano ? { plano: base.payload.plano } : {}),
    ...(decision ? { decision } : {}),
    ...(trl ? { trl } : {}),
  });

  const previa = useMemo(() => {
    if (!metodo) return null;
    try {
      return { r: calculatePreliminary(payload(), metodo), erro: '' };
    } catch (e) {
      return { r: null, erro: (e as Error).message };
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [metodo, notas, enq, finalidade, decision, trl]);

  useEffect(() => {
    if (sugestao !== 'aguardando' || !metodo) return;
    if (base) return setSugestao('nenhuma');
    if (!analiseLida) return;
    // 2026.12.1: cada resposta fechada vira a sugestão do critério (teto de 3, autodeclarada); versões
    // anteriores seguem com a sugestão pelas práticas do Diagnóstico.
    const doBloco = formDisec.length ? sugestoesFormulario(formDisec, metodo, { fases: ['desk'] }) : null;
    const sugeridas: Array<{ id: string; value: number; justification: string; suggested?: NonNullable<NotaCriterio['suggested']> }> = doBloco
      ? doBloco.notas
      : formulario.length
        ? sugestaoN1(formulario, FORMULARIO_POR_CRITERIO).filter(s=>!metodo.decisionPolicy || !['regulatory','capital'].includes(s.id))
        : [];
    const enqForm = doBloco?.enquadramento && /^(V[1-6]|ADJ|OUT)$/.test(doBloco.enquadramento.primaryVertical) ? doBloco.enquadramento : null;
    const vertical = enqForm ? '' : /^V[1-6]$/.test(verticalSugerida) ? verticalSugerida : '';
    // B5 pelo município IBGE da sede (Fortaleza 4, outro do CE 3, fora do CE nada).
    const b5 = sugestaoB5PorMunicipio(registro?.municipioIbge, registro?.queriedAt);
    if (!sugeridas.length && !vertical && !b5 && !enqForm) return setSugestao('nenhuma');
    setNotas((ns) => ns.map((s) => {
      const g = sugeridas.find((x) => x.id === s.id);
      // Sugestões automáticas: ficam como 'startup' + suggested até o analista confirmar ou trocar (LGPD art. 20).
      // B5 pelo município (fonte oficial) tem precedência sobre o B5 declarado no formulário.
      if (b5 && s.id === 'territory' && s.value === null) return { ...s, value: b5.value, filledBy: 'startup', justification: b5.justification, suggested: b5.suggested };
      if (g && s.value === null) return { ...s, value: g.value, filledBy: 'startup', justification: g.justification, suggested: g.suggested ?? registroSugestao(g.value, SUGESTAO_FORMULARIO) };
      return s;
    }));
    if (vertical) setEnq((e) => (e.primaryVertical ? e : { ...e, primaryVertical: vertical }));
    if (enqForm) setEnq((e) => (e.primaryVertical ? e : { ...e, primaryVertical: enqForm.primaryVertical, verticalFit: (enqForm.verticalFit || e.verticalFit) as Enquadramento['verticalFit'] }));
    setSugestao('aplicada');
  }, [sugestao, metodo, base, formulario, formDisec, verticalSugerida, analiseLida, registro]);

  const cnae = verticaisPorCnae(registro, { setor: setorDeclarado });
  const mudarNota = (id: string, p: Partial<NotaCriterio>) => setNotas((ns) => ns.map((s) => (s.id === id ? { ...s, ...p } : s)));
  const mesa = metodo ? phaseCriteria(metodo, 'desk') : [];
  const alinhamento = mesa.filter((c) => c.pillar === 'alignment');
  const maturidade = mesa.filter((c) => c.pillar === 'maturity');
  // Notas sugeridas pelo formulário precisam de confirmação (e de justificativa se mudarem mais de 1 ponto).
  const bloqueioSug = metodo ? bloqueioSugestoes(notas, metodo) : null;
  const temAnvisa = evidenciasPub.some((ev) => ev.source === 'ANVISA' && ev.state !== 'DESCARTADA');
  const consultouAnvisa = notas.find((n) => n.id === 'regulatory')?.consultas?.some((x) => /^ANVISA/i.test(String(x?.fonte ?? '')));
  const anvisaRegistro = temAnvisa ? true : consultouAnvisa ? false : undefined;
  // Alertas de coerência (avisos e bloqueios); COH-SUG-DIF já aparece pela regra da sugestão.
  const alertas = metodo ? alertasCoerencia(payload(), metodo, { uf: l.fluxo.data.dados?.campos?.uf, concluindoN1: true, formulario: formDisec, cnae: registro?.cnae, anvisaRegistro }).filter((a) => a.code !== 'COH-SUG-DIF') : [];
  const bloqueiosCoe = alertas.filter((a) => a.level === 'bloqueio');
  const pronta = !!previa?.r?.complete && !previa.erro && !bloqueioSug && !bloqueiosCoe.length;
  const faltas = [
    ...(previa?.r ? [...previa.r.pending.map((id) => metodo?.criteria.find((c) => c.id === id)?.code ?? id), ...previa.r.missingContext] : []),
    ...(bloqueioSug ? [bloqueioSug.code === 'UNCONFIRMED_SUGGESTION' ? `confirmar ${bloqueioSug.criteria.join(', ')}` : `justificar ${bloqueioSug.criteria.join(', ')}`] : []),
    ...bloqueiosCoe.map((a) => `${a.code} (${a.criterion})`),
  ];
  const salvar = (concluir: boolean) => void salvarN1(l, payload(), concluir, perguntas);

  // Com a N1 aberta, a barra lateral do sistema fica recolhida e indisponível (a janela ganha largura, a altura
  // é a mesma). Ao fechar, volta como estava. O painel roda num iframe da mesma origem.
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
  const pre = previa?.r;
  const alinhamentoF2 = alinhamento.filter((c) => c.id !== 'vertical');
  const verticalF3 = mesa.filter((c) => c.id === 'vertical');
  const pendentes = (lista: readonly { id: string; code: string }[]) => lista.filter((c) => pre?.pending.includes(c.id)).map((c) => c.code);
  const pautaN2 = metodo ? pontosAConfirmar({payload:payload(),method:metodo}).filter(p=>p.criterio!=='B1') : [];
  const falta2 = pendentes([...alinhamentoF2, ...maturidade]);
  const falta3 = [...pendentes(verticalF3), ...(pre?.missingContext ?? []).map((t) => (/encaixe/i.test(t) ? 'encaixe' : 'enquadramento'))];
  const itemIndice = (c: (typeof mesa)[number]) => {
    const n = notas.find((x) => x.id === c.id);
    return { id: c.id, code: c.code, nome: c.name, nota: n?.value ?? null, ok: !!metodo && respostaCompleta(metodo, n), pendente: !!pre?.pending.includes(c.id) };
  };
  const irCriterio = (id: string) => {
    const alvo = corpo.current?.querySelector<HTMLElement>(`[data-crit="${id}"]`);
    const topo = corpo.current?.querySelector<HTMLElement>('.g1-fases')?.offsetHeight ?? 0;
    const caixa = corpo.current;
    if (alvo && caixa) caixa.scrollTo({ top: alvo.getBoundingClientRect().top - caixa.getBoundingClientRect().top + caixa.scrollTop - topo - 12, behavior: 'smooth' });
  };
  /** Tela única: "ir para" rola até a seção (2 = Alinhamento e Maturidade, 3 = Verticais). */
  const irSecao = (n: 2 | 3) => {
    const alvo = corpo.current?.querySelector<HTMLElement>(`[data-secao-n1="${n}"]`);
    const caixa = corpo.current;
    if (alvo && caixa) caixa.scrollTo({ top: alvo.getBoundingClientRect().top - caixa.getBoundingClientRect().top + caixa.scrollTop - 12, behavior: 'smooth' });
  };

  return (
    <Modal aoFechar={fecharModal} className="mc dm n2m n1m" rotulo={`N1 · ${l.e.n}`}>
      <div className="mh">
        <small>N1 · TRIAGEM DE MESA · DISEC META 4</small>
        <h3>Triagem de mesa · {l.e.n}</h3>
        <p>{l.e.s} · só pesquisa de mesa: B1, B3, B5 e o que der da Maturidade (A1 a A5)</p>
        <AnRow l={l} />
      </div>
      <div className="mb" ref={corpo}>
        {erro && (
          <div className="dnote">
            <span className="tg" style={cor('#b42318')}>Avaliação DISEC</span>
            <p>{erro}</p>
          </div>
        )}
        {metodo && (
          <>
            {/* N1 em uma tela só, sem reunião: índice fixo dos critérios no topo (antes eram as abas F1 a F4). */}
            <div className="g1-fases" style={{ position: 'sticky', top: -18, zIndex: 3, background: '#fff', boxShadow: '0 -18px 0 #f3f8f5, 0 4px 10px -8px rgba(0,0,0,.25)' }} data-indice-n1>
              <IndiceCriterios
                grupos={[
                  { titulo: 'Alinhamento', itens: alinhamentoF2.map(itemIndice) },
                  { titulo: 'Maturidade', itens: maturidade.map(itemIndice) },
                  { titulo: 'Verticais', itens: verticalF3.map(itemIndice) },
                ]}
                ir={irCriterio}
              />
            </div>
            {/* Preparação em um quadro: data da N2, finalidade e documentos (antes eram três faixas). */}
            <div className="dnote" data-preparacao style={{ margin: '0 0 12px', display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(240px, 1fr))', gap: 12, alignItems: 'start' }}>
              <div data-finalidade style={{ display: 'grid', gap: 4 }}>
                <b style={{ fontSize: 13 }}>Finalidade</b>
                <select aria-label="Finalidade da avaliação" value={finalidade} onChange={(e) => setFinalidade(e.target.value as typeof finalidade)}>
                  <option value="">Não declarada</option>
                  <option value="desenvolvimento">Desenvolvimento da empresa</option>
                  <option value="piloto">Seleção para piloto</option>
                  <option value="parceria">Avanço de parceria</option>
                </select>
                <small style={{ color: '#64748b' }}>{metodo.decisionPolicy ? 'Define os requisitos de avanço; obrigatória para concluir a avaliação.' : 'Orienta o parecer; não muda a nota nesta versão.'}</small>
              </div>
              {documentos && documentos.recebidos.length + documentos.aReceber.length > 0 && (
                <div data-documentos style={{ display: 'grid', gap: 4 }}>
                  <b style={{ fontSize: 13, color: documentos.aReceber.length ? '#b45309' : '#0f766e' }}>
                    {documentos.aReceber.length ? `Documentos a receber (${documentos.aReceber.length})` : 'Documentos recebidos'}
                  </b>
                  <small style={{ color: '#3f544d' }}>
                    {documentos.aReceber.length > 0 && <>{documentos.aReceber.join(' · ')}. </>}
                    {documentos.recebidos.length > 0 && <>Recebidos: {documentos.recebidos.join(' · ')}. </>}
                    Opcionais, até a N2.
                  </small>
                </div>
              )}
            </div>
            <div className="dnote" data-n1-pesquisa style={{display:'grid',gap:8,marginBottom:12}}>
              <b>N1 · pesquisa com as fontes disponíveis</b>
              <p>Consulte site, cadastros, publicações e material já recebido. Dê nota apenas ao que puder sustentar. Não é necessário obter respostas, demonstração ou compromissos da startup nesta etapa.</p>
              <button type="button" className="btn" disabled={ocupado} onClick={()=>setNotas(ns=>deferMissingDeskScores(ns,metodo))}>Levar critérios sem informação para a N2</button>
              <small>O enquadramento nas verticais (B1) continua obrigatório. Lacunas ficam sem nota e seguem para confirmação na entrevista. Execução, recursos, proteção de dados e TRL são tratados na N2.</small>
            </div>
            <details className="dnote" data-pauta-n2 style={{marginBottom:12}}>
              <summary style={{cursor:'pointer',fontWeight:600}}>Pauta para a N2 · {pautaN2.length} pontos a confirmar</summary>
              {pautaN2.length?<ul>{pautaN2.map(p=><li key={p.id}>{p.texto}</li>)}</ul>:<p>Nenhuma lacuna registrada na pesquisa.</p>}
            </details>
            <details data-guia-n1 style={{ margin: '0 0 12px' }}>
              <summary style={{ cursor: 'pointer', fontWeight: 600 }}>Como avaliamos na N1 (guia rápido)</summary>
              <>
                <GuiaTriagem />
                <ComoAvaliamos />
                <MapaCriterios metodo={metodo} criterios={mesa} faseDe={(c) => (c.id === 'vertical' ? 'Verticais' : 'Alinhamento e Maturidade')} />
              </>
            </details>
            {sugestao === 'aplicada' && (
              <div className="dnote">
                <span className="tg" style={cor('#0f766e')}>Notas sugeridas</span>
                <p>
                  {formulario.length > 0 && 'As notas de Maturidade (A1 a A5) e a vertical principal vieram das respostas do Diagnóstico Empresarial, que são autodeclaradas e ficam no máximo em 3. '}
                  {notas.some((n) => n.suggested?.rule === 'b5-municipio-ibge') && 'O B5 veio do município da sede no cadastro CNPJ. '}
                  Confira cada nota sugerida e confirme ou ajuste antes de concluir.
                </p>
              </div>
            )}
            {metodo && (() => {
              // Proposta revisada: incerteza esperada (nota só declarada, critério em branco, pilar na zona de revisão).
              // Só aviso: a obrigatoriedade entra depois da calibração.
              // "Em branco" é o estado normal durante a pesquisa: as pendências aparecem no resultado, no fim da tela.
              const faltam = incertezasFaltando(payload(), metodo, { notas: previa?.r?.notes ?? {}, fase: 'desk' }).filter((x) => x.motivo !== 'critério em branco');
              return faltam.length ? (
                <div className="dnote" data-incertezas-faltando style={{ margin: '0 0 12px' }}>
                  <span className="tg" style={cor('#b45309')}>Incerteza a registrar</span>
                  <span style={{ flex: 1 }}>
                    {/* Agrupado por motivo: só os códigos (antes repetia o motivo em cada critério). */}
                    {[...new Set(faltam.map((x) => x.motivo))].map((m) => `${faltam.filter((x) => x.motivo === m).map((x) => x.code).join(', ')}: ${m}`).join(' · ')}. Diga o que falta saber e como verificar; vira ponto a confirmar na N2.
                  </span>
                </div>
              ) : null;
            })()}
            {(() => {
                // 3.3 · Kit de pesquisa: só abre a busca no navegador do analista; o sistema não acessa esses sites.
                const campos = l.fluxo.data.dados?.campos;
                const links = linksDePesquisa({ cnpj: campos?.cnpj ?? (l.e.dados?.cnpj as string | undefined), nome: l.e.n, cidade: campos?.municipio });
                return links.length ? (
                  <div className="dnote" data-kit-pesquisa style={{ margin: '0 0 12px', display: 'flex', flexWrap: 'wrap', gap: 8, alignItems: 'center' }}
                    title="Os links abrem a busca já preenchida no seu navegador. Marque em cada critério as fontes que consultou e cole o link da evidência.">
                    <b style={{ fontSize: 13 }}>Onde pesquisar:</b>
                    {links.map((k) => (
                      <a key={k.id} className="btn" data-kit={k.id} href={k.url} target="_blank" rel="noopener noreferrer" title={k.dica} style={{ padding: '4px 10px', fontSize: 13 }}>
                        {k.rotulo}
                      </a>
                    ))}
                  </div>
                ) : null;
              })()}
            {evidenciasPub.length > 0 && (
              <div className="dnote" data-evidencias-publicas style={{ margin: '0 0 12px' }}>
                <span className="tg" style={cor('#0f766e')}>Evidências públicas (ANVISA / PNCP)</span>
                <p style={{ margin: '6px 0 8px' }}>
                  Sugestões coletadas por CNPJ não mudam a nota automaticamente. Confirme o que for válido para a empresa ou descarte o que não se aplicar.
                </p>
                <div style={{ display: 'grid', gap: 8 }}>
                  {evidenciasPub.map((ev) => (
                    <div
                      key={ev.id}
                      data-evidencia-id={ev.id}
                      style={{
                        display: 'flex',
                        gap: 10,
                        alignItems: 'center',
                        justifyContent: 'space-between',
                        padding: '8px 10px',
                        borderRadius: 8,
                        border: '1px solid #d6e3de',
                        background: '#fff',
                      }}
                    >
                      <div style={{ minWidth: 0 }}>
                        <div style={{ fontSize: 13, fontWeight: 700, color: '#1f3d37' }}>
                          {ev.source} · {ev.identifier} ·{' '}
                          <span style={{ color: ev.state === 'CONFIRMADA' ? '#15803d' : ev.state === 'DESCARTADA' ? '#b42318' : '#0f766e' }}>
                            {ev.state}
                          </span>
                        </div>
                        <div style={{ fontSize: 13, color: '#475569' }}>
                          {ev.summary} {ev.data_date ? `(${ev.data_date})` : ''}
                        </div>
                      </div>
                      <div style={{ display: 'flex', gap: 6, flexShrink: 0 }}>
                        <button
                          type="button"
                          className="btn"
                          data-evidencia-acao="CONFIRMADA"
                          disabled={ocupado || salvandoEv === ev.id || ev.state === 'CONFIRMADA'}
                          onClick={() => {
                            setSalvandoEv(ev.id);
                            void decidirEvidenciaPublica(ev.id, 'CONFIRMADA')
                              .then((up) => setEvidenciasPub((xs) => xs.map((x) => (x.id === up.id ? up : x))))
                              .catch((e: Error) => setErro(e.message))
                              .finally(() => setSalvandoEv(''));
                          }}
                        >
                          Confirmar
                        </button>
                        <button
                          type="button"
                          className="btn"
                          data-evidencia-acao="DESCARTADA"
                          disabled={ocupado || salvandoEv === ev.id || ev.state === 'DESCARTADA'}
                          style={{ color: '#b42318', borderColor: '#f1c4bf' }}
                          onClick={() => {
                            setSalvandoEv(ev.id);
                            void decidirEvidenciaPublica(ev.id, 'DESCARTADA')
                              .then((up) => setEvidenciasPub((xs) => xs.map((x) => (x.id === up.id ? up : x))))
                              .catch((e: Error) => setErro(e.message))
                              .finally(() => setSalvandoEv(''));
                          }}
                        >
                          Descartar
                        </button>
                      </div>
                    </div>
                  ))}
                </div>
              </div>
            )}
            {(
              <div data-secao-n1="2">
                <Grp titulo="Alinhamento ao DISEC · B3 e B5 na mesa" sub={`corte ${CORTE} · B1 em Verticais · B2 e B4 ficam para a N2`}>
                  <Dica titulo="Alinhamento mede o quanto a empresa conversa com o Distrito.">
                    B3 (impacto no SUS) e B5 (território) são obrigatórios na N1. Pesquise, registre o que encontrou e só então marque a nota. Na dúvida entre duas notas, fique com a menor e anote o motivo. O B1 fica em Verticais, mais abaixo.
                  </Dica>
                  <ListaCriterios metodo={metodo} criterios={alinhamentoF2} notas={notas} mudarNota={mudarNota} enquadramento={enq} formulario={formulario} fase="desk" perguntas={perguntas} mudarPerguntas={mudarPerguntas} />
                </Grp>
                <Grp titulo="Maturidade · o que a mesa permitir" sub="o que não souber fica em branco (não vale zero)">
                  <Dica titulo="Maturidade mede o quanto a empresa já está pronta (produto, mercado, equipe, regulação e capital).">
                    O bloco azul mostra o que a startup declarou no formulário. Use como pista, não como prova: confira no site e nos documentos. Sem informação, deixe em branco e registre a incerteza; a N2 confirma.
                  </Dica>
                  <ListaCriterios metodo={metodo} criterios={maturidade} notas={notas} mudarNota={mudarNota} enquadramento={enq} formulario={formulario} fase="desk" perguntas={perguntas} mudarPerguntas={mudarPerguntas} />
                </Grp>
              </div>
            )}
            {(
              <div data-secao-n1="3">
                <Dica titulo="Verticais DISEC: onde a solução se encaixa no Distrito.">
                  Escolha a vertical principal, até duas secundárias e o tipo de encaixe, e escreva o motivo. A régua sugere a nota do B1 a partir do enquadramento; confira e confirme.
                </Dica>
                {cnae.candidatas.length > 0 && (
                  <div className="dnote" data-cnae-dica style={{ margin: '0 0 12px' }}>
                    <span className="tg" style={cor('#475569')}>Pista do CNAE</span>
                    <p>
                      Pelo cadastro CNPJ, o CNAE sugere {cnae.candidatas.join(', ')} (
                      {cnae.origem.map((o) => `${o.codigo}${o.principal ? ' principal' : ''} → ${o.verticais.join('/')}`).join('; ')}). O CNAE é o que a empresa declarou à
                      Receita, não prova o que ela faz: use só como dica. Régua {cnae.versao}.
                    </p>
                  </div>
                )}
                <EnquadramentoVertical e={enq} mudar={(p) => setEnq((x) => ({ ...x, ...p }))} metodo={metodo} />
                <Grp titulo="B1 · Aderência às verticais" sub="obrigatório na N1">
                  <ListaCriterios metodo={metodo} criterios={verticalF3} notas={notas} mudarNota={mudarNota} enquadramento={enq} formulario={formulario} fase="desk" perguntas={perguntas} mudarPerguntas={mudarPerguntas} />
                </Grp>
              </div>
            )}
            {alertas.length > 0 && (
              <div className="coe-faixa" role="status" aria-label="Alertas de coerência" style={{ margin: '0 0 12px', padding: '10px 14px', borderRadius: 10, border: `1px solid ${bloqueiosCoe.length ? '#e9a5a0' : '#f0c36d'}`, background: bloqueiosCoe.length ? '#fdf0ef' : '#fff7e6', color: '#3d2a00', fontSize: 14 }}>
                <b>Alertas de coerência</b>
                <ul style={{ margin: '6px 0 0', paddingLeft: 18 }}>
                  {alertas.map((a) => <li key={a.code} data-coerencia={a.code}><b>{a.level === 'bloqueio' ? 'Bloqueia' : 'Aviso'}</b> · {a.criterion}: {a.message}</li>)}
                </ul>
              </div>
            )}
            <div data-secao-n1="4">
              <ResultadoN1 metodo={metodo} criterios={mesa} notas={notas} enq={enq} pre={pre ?? undefined} erro={previa?.erro} ir={irSecao} />
              {base && <PorQueResultado analysisId={l.id} />}
            </div>
          </>
        )}
      </div>
      <div className="mf">
        {(() => {
          if (!metodo) return <span className="dsum">Carregando a metodologia…</span>;
          if (pronta) return <span className="dsum info">Triagem de mesa pronta para concluir</span>;
          // Rodapé curto: códigos dos critérios pendentes (clicáveis, levam ao critério) e um resumo do resto.
          const codigos = [...new Set(faltas.flatMap((t) => t.match(/\b[ABC][1-5]\b/g) ?? []))];
          const outros = faltas.filter((t) => !/\b[ABC][1-5]\b/.test(t)).map((t) => t.replace(/^responder /, ''));
          return (
            <span className="dsum" data-pendencias-n1 title={faltas.join(' · ')} style={{ flex: '1 1 auto', minWidth: 0, whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis', alignSelf: 'center' }}>
              Falta:{' '}
              {codigos.map((code, i) => (
                <button key={code} type="button" onClick={() => { const c = metodo.criteria.find((x) => x.code === code); if (c) (code === 'B1' ? irSecao(3) : irCriterio(c.id)); }}
                  style={{ border: 0, background: 'none', padding: 0, color: 'inherit', textDecoration: 'underline', cursor: 'pointer', font: 'inherit', fontWeight: 700 }}>
                  {(i ? ', ' : '') + code}
                </button>
              ))}
              {outros.length > 0 && <>{codigos.length ? ' · ' : ''}{outros.join(' · ')}</>}
              {!codigos.length && !outros.length && 'revisar os critérios'}
            </span>
          );
        })()}
        <button type="button" className="btn" onClick={fecharModal}>
          Cancelar
        </button>
        <button type="button" className="btn" disabled={!metodo || ocupado || !!previa?.erro} onClick={() => salvar(false)}>
          Salvar rascunho
        </button>
        <button type="button" className="btn dk" disabled={!pronta || ocupado} onClick={() => salvar(true)}>
          Concluir N1 → Agenda
        </button>
      </div>
    </Modal>
  );
}
