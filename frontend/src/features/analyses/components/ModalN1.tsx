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
import { situacaoDocumentos, sugestaoDataN2 } from '../../../../../shared/fluxo-enxuto.mjs';
import { alertasCoerencia } from '../../../../../shared/disec-coherence.mjs';
import { CORTE, FORMULARIO_POR_CRITERIO } from '../config';
import { respostaCompleta } from '../lib';
import { fecharModal, marcarReuniaoN1, salvarN1, useCentral } from '../store';
import type { LinhaFila } from '../types';
import { AnRow, Grp, Modal, cor } from './Comum';
import { EnquadramentoVertical, ListaCriterios, notasIniciais, type Enquadramento } from './CriteriosDisec';
import { ComoAvaliamos, Dica, FasesN1, GuiaTriagem, IndiceCriterios, MapaCriterios, type FaseN1 } from './GuiaN1';
import { ResultadoN1 } from './ResultadoN1';
import { PorQueResultado } from './PorQueResultado';
import { progressoAprofundamento } from '../../../../../shared/disec-aprofundamento.mjs';

export function ModalN1({ l }: { l: LinhaFila }): ReactElement {
  const { ocupado } = useCentral();
  const [metodo, setMetodo] = useState<MetodoDisec | null>(null);
  const [base, setBase] = useState<AvaliacaoDisec | null>(null);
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
  const [fase, setFase] = useState<1 | 2 | 3 | 4>(1);
  const [visitou, setVisitou] = useState(false);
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
  });

  const previa = useMemo(() => {
    if (!metodo) return null;
    try {
      return { r: calculatePreliminary(payload(), metodo), erro: '' };
    } catch (e) {
      return { r: null, erro: (e as Error).message };
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [metodo, notas, enq]);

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
        ? sugestaoN1(formulario, FORMULARIO_POR_CRITERIO)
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
  // Alertas de coerência (avisos e bloqueios); COH-SUG-DIF já aparece pela regra da sugestão.
  const alertas = metodo ? alertasCoerencia(payload(), metodo, { uf: l.fluxo.data.dados?.campos?.uf, concluindoN1: true, formulario: formDisec, cnae: registro?.cnae }).filter((a) => a.code !== 'COH-SUG-DIF') : [];
  const bloqueiosCoe = alertas.filter((a) => a.level === 'bloqueio');
  const progressoPerguntas = progressoAprofundamento(perguntas, 'desk', mesa.map(c => c.id));
  const pronta = !!previa?.r?.complete && !previa.erro && !bloqueioSug && !bloqueiosCoe.length && progressoPerguntas.completo;
  const faltas = [
    ...(previa?.r ? [...previa.r.pending.map((id) => metodo?.criteria.find((c) => c.id === id)?.code ?? id), ...previa.r.missingContext] : []),
    ...(bloqueioSug ? [bloqueioSug.code === 'UNCONFIRMED_SUGGESTION' ? `confirmar ${bloqueioSug.criteria.join(', ')}` : `justificar ${bloqueioSug.criteria.join(', ')}`] : []),
    ...bloqueiosCoe.map((a) => `${a.code} (${a.criterion})`),
    ...(!progressoPerguntas.completo ? [`responder ${progressoPerguntas.pendentes.length} perguntas obrigatórias`] : []),
  ];
  const salvar = (concluir: boolean) => void salvarN1(l, payload(), concluir, perguntas);
  const pre = previa?.r;
  // Fases da tela (só organização; a regra de conclusão é a mesma): F1 informativo, F2 perguntas, F3 verticais.
  const alinhamentoF2 = alinhamento.filter((c) => c.id !== 'vertical');
  const verticalF3 = mesa.filter((c) => c.id === 'vertical');
  const pendentes = (lista: readonly { id: string; code: string }[]) => lista.filter((c) => pre?.pending.includes(c.id) || progressoPerguntas.pendentes.some(p => p.criterio === c.id)).map((c) => c.code);
  const falta2 = pendentes([...alinhamentoF2, ...maturidade]);
  const falta3 = [...pendentes(verticalF3), ...(pre?.missingContext ?? []).map((t) => (/encaixe/i.test(t) ? 'encaixe' : 'enquadramento'))];
  const fases: FaseN1[] = [
    { n: 1, titulo: 'Triagem de mesa', sub: 'Informativo: como avaliar', status: 'Leitura', ok: visitou },
    { n: 2, titulo: 'Maturidade e Alinhamento', sub: 'A1 a A5, B3 e B5 · sua pesquisa', status: falta2.length ? `Falta ${falta2.join(', ')}` : 'Pronta', ok: !!pre && !falta2.length },
    { n: 3, titulo: 'Verticais DISEC', sub: 'Enquadramento e B1', status: falta3.length ? `Falta ${falta3.join(', ')}` : 'Pronta', ok: !!pre && !falta3.length },
    { n: 4, titulo: 'Resultado', sub: 'Nota e trilha preliminares', status: pronta ? 'Pronto para concluir' : 'Preliminar', ok: pronta },
  ];
  const proxima = ['', 'Começar a F2', 'Avançar para a F3', 'Ver o resultado'][fase];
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
  const irFase = (n: 1 | 2 | 3 | 4) => {
    setFase(n);
    if (n > 1) setVisitou(true);
    corpo.current?.scrollTo({ top: 0 });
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
            <FasesN1 fases={fases} atual={fase} ir={irFase}>
              {fase === 2 && (
                <IndiceCriterios
                  grupos={[
                    { titulo: 'Alinhamento', itens: alinhamentoF2.map(itemIndice) },
                    { titulo: 'Maturidade', itens: maturidade.map(itemIndice) },
                  ]}
                  ir={irCriterio}
                />
              )}
            </FasesN1>
            <MarcarN2 l={l} metodo={metodo} ocupado={ocupado} />
            {fase === 1 && (
              <>
                <GuiaTriagem />
                <ComoAvaliamos />
                <MapaCriterios metodo={metodo} criterios={mesa} faseDe={(c) => (c.id === 'vertical' ? 'F3 · Verticais' : 'F2 · Perguntas')} />
              </>
            )}
            {fase === 2 && sugestao === 'aplicada' && (
              <div className="dnote">
                <span className="tg" style={cor('#0f766e')}>Notas sugeridas</span>
                <p>
                  {formulario.length > 0 && 'As notas de Maturidade (A1 a A5) e a vertical principal vieram das respostas do Diagnóstico Empresarial, que são autodeclaradas e ficam no máximo em 3. '}
                  {notas.some((n) => n.suggested?.rule === 'b5-municipio-ibge') && 'O B5 veio do município da sede no cadastro CNPJ. '}
                  Confira cada nota sugerida e confirme ou ajuste antes de concluir.
                </p>
              </div>
            )}
            {fase === 2 && documentos && documentos.recebidos.length + documentos.aReceber.length > 0 && (
              <div className="dnote" data-documentos style={{ margin: '0 0 12px' }}>
                <span className="tg" style={cor(documentos.aReceber.length ? '#b45309' : '#0f766e')}>
                  {documentos.aReceber.length ? `Documentos a receber (${documentos.aReceber.length})` : 'Documentos recebidos'}
                </span>
                <p style={{ margin: '6px 0 0' }}>
                  {documentos.aReceber.length > 0 && <>A receber, até a N2: {documentos.aReceber.join(' · ')}. </>}
                  {documentos.recebidos.length > 0 && <>Recebidos: {documentos.recebidos.join(' · ')}. </>}
                  São opcionais: a N1 segue com o formulário e a pesquisa de mesa.
                </p>
              </div>
            )}
            {fase === 2 &&
              (() => {
                // 3.3 · Kit de pesquisa: só abre a busca no navegador do analista; o sistema não acessa esses sites.
                const campos = l.fluxo.data.dados?.campos;
                const links = linksDePesquisa({ cnpj: campos?.cnpj ?? (l.e.dados?.cnpj as string | undefined), nome: l.e.n, cidade: campos?.municipio });
                return links.length ? (
                  <div className="dnote" data-kit-pesquisa style={{ margin: '0 0 12px' }}>
                    <span className="tg" style={cor('#0f766e')}>Onde pesquisar</span>
                    <div style={{ flex: 1, minWidth: 0 }}>
                      <p style={{ margin: '0 0 8px' }}>Os links abrem a busca já preenchida no seu navegador. Marque em cada critério as fontes que consultou e cole o link da evidência.</p>
                      <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8 }}>
                        {links.map((k) => (
                          <a key={k.id} className="btn" data-kit={k.id} href={k.url} target="_blank" rel="noopener noreferrer" title={k.dica}>
                            {k.rotulo}
                          </a>
                        ))}
                      </div>
                    </div>
                  </div>
                ) : null;
              })()}
            {fase === 2 && evidenciasPub.length > 0 && (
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
            {fase === 2 && (
              <>
                <Grp titulo="Alinhamento ao DISEC · B3 e B5 na mesa" sub={`corte ${CORTE} · B1 na F3 · B2 e B4 na entrevista`}>
                  <Dica titulo="Alinhamento mede o quanto a empresa conversa com o Distrito.">
                    B3 (impacto no SUS) e B5 (território) são obrigatórios na N1. Responda as perguntas de apoio com o que a pesquisa mostrou e só então marque a nota. Na dúvida entre duas notas, fique com a menor e anote o motivo. O B1 (verticais) fica na F3.
                  </Dica>
                  <ListaCriterios metodo={metodo} criterios={alinhamentoF2} notas={notas} mudarNota={mudarNota} enquadramento={enq} formulario={formulario} fase="desk" perguntas={perguntas} mudarPerguntas={mudarPerguntas} />
                </Grp>
                <Grp titulo="Maturidade · o que a mesa permitir" sub="o que não souber fica em branco (não vale zero)">
                  <Dica titulo="Maturidade mede o quanto a empresa já está pronta (produto, mercado, equipe, regulação e capital).">
                    O bloco azul mostra o que a startup declarou no formulário. Use como pista, não como prova: confira no site e nos documentos. Sem informação, deixe em branco; a entrevista (N2) completa.
                  </Dica>
                  <ListaCriterios metodo={metodo} criterios={maturidade} notas={notas} mudarNota={mudarNota} enquadramento={enq} formulario={formulario} fase="desk" perguntas={perguntas} mudarPerguntas={mudarPerguntas} />
                </Grp>
              </>
            )}
            {fase === 3 && (
              <>
                <Dica titulo="Verticais DISEC: onde a solução se encaixa no Distrito.">
                  Leia os cartões V1 a V6, escolha a vertical principal (clique no cartão), até duas secundárias e o tipo de encaixe, e escreva o motivo. A régua sugere a nota do B1 a partir do enquadramento; confira e confirme. Na entrevista (N2), o enquadramento é revisto com a empresa.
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
              </>
            )}
            {fase > 1 && alertas.length > 0 && (
              <div className="coe-faixa" role="status" aria-label="Alertas de coerência" style={{ margin: '0 0 12px', padding: '10px 14px', borderRadius: 10, border: `1px solid ${bloqueiosCoe.length ? '#e9a5a0' : '#f0c36d'}`, background: bloqueiosCoe.length ? '#fdf0ef' : '#fff7e6', color: '#3d2a00', fontSize: 14 }}>
                <b>Alertas de coerência</b>
                <ul style={{ margin: '6px 0 0', paddingLeft: 18 }}>
                  {alertas.map((a) => <li key={a.code} data-coerencia={a.code}><b>{a.level === 'bloqueio' ? 'Bloqueia' : 'Aviso'}</b> · {a.criterion}: {a.message}</li>)}
                </ul>
              </div>
            )}
            {fase === 4 && <ResultadoN1 metodo={metodo} criterios={mesa} notas={notas} enq={enq} pre={pre ?? undefined} erro={previa?.erro} ir={irFase} />}
            {fase === 4 && base && <PorQueResultado analysisId={l.id} />}
          </>
        )}
      </div>
      <div className="mf">
        {(() => {
          const aviso = !metodo ? 'Carregando a metodologia…' : fase === 1 ? 'F1 é só leitura: leia e avance para a F2' : pronta ? 'Triagem de mesa pronta para concluir' : `Falta: ${faltas.join(', ') || 'revisar os critérios'}`;
          return <span className={`dsum${fase === 1 || pronta ? ' info' : ''}`} title={aviso}>{aviso}</span>;
        })()}
        <span style={{ flex: 1 }} />
        <button type="button" className="btn" onClick={fecharModal}>
          Cancelar
        </button>
        <button type="button" className="btn" disabled={!metodo || ocupado || !!previa?.erro} onClick={() => salvar(false)}>
          Salvar rascunho
        </button>
        {metodo && fase > 1 && (
          <button type="button" className="btn" onClick={() => irFase((fase - 1) as 1 | 2 | 3)}>
            ← Voltar
          </button>
        )}
        {fase < 4 ? (
          <button type="button" className="btn dk" disabled={!metodo} onClick={() => irFase((fase + 1) as 2 | 3 | 4)}>
            {proxima} →
          </button>
        ) : (
          <button type="button" className="btn dk" disabled={!pronta || ocupado} onClick={() => salvar(true)}>
            Concluir N1 → Agenda
          </button>
        )}
      </div>
    </Modal>
  );
}

/** 5.2 · Ao abrir a N1, a tela pede a data da N2 (sugestão: 10 dias corridos, configurável no método). */
function MarcarN2({ l, metodo, ocupado }: { l: LinhaFila; metodo: MetodoDisec | null; ocupado: boolean }): ReactElement {
  const reuniao = l.fluxo.data.reuniao;
  const [data, setData] = useState(() => reuniao?.data ?? sugestaoDataN2(new Date(), metodo));
  const [hora, setHora] = useState(reuniao?.hora ?? '10:00');
  const [editar, setEditar] = useState(false);
  if (reuniao && !editar)
    return (
      <div className="dnote" data-marcar-n2 style={{ margin: '0 0 12px' }}>
        <span className="tg" style={cor('#0f766e')}>Reunião da N2</span> Marcada para {reuniao.data.split('-').reverse().join('/')} às {reuniao.hora}. A N1 precisa fechar até 2 dias antes.{' '}
        <button type="button" className="btn" onClick={() => setEditar(true)}>
          Mudar a data
        </button>
      </div>
    );
  return (
    <div className="dnote" data-marcar-n2 style={{ margin: '0 0 12px', display: 'flex', flexWrap: 'wrap', gap: 8, alignItems: 'center' }}>
      <span className="tg" style={cor('#b45309')}>Marque a N2</span>
      <span style={{ flex: '1 1 260px' }}>A reunião com a startup é marcada já agora; a N1 corre até 2 dias antes dela.</span>
      <input type="date" aria-label="Data da N2" value={data} onChange={(e) => setData(e.target.value)} style={{ width: 'auto', flex: '0 0 auto' }} />
      <input type="time" aria-label="Hora da N2" value={hora} onChange={(e) => setHora(e.target.value)} style={{ width: 'auto', flex: '0 0 auto' }} />
      <button
        type="button"
        className="btn dk"
        disabled={ocupado || !data || !hora}
        onClick={() => void marcarReuniaoN1(l, data, hora).then((ok) => ok && setEditar(false))}
      >
        Marcar a N2
      </button>
    </div>
  );
}
