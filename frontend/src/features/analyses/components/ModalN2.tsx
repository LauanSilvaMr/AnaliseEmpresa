/**
 * Janela N2 · DISEC (entrevista): Inicialização, Coleta, Perguntas e Dados.
 * Perguntas = metodologia DISEC Meta 4: a entrevista avalia B2, B4 e a Prontidão (C1 a C3) e confirma ou
 * corrige a triagem de mesa da N1 (vertical, B1, B3, B5 e Maturidade), com "preenchido por: startup"
 * quando a resposta vier dela. A nota final e a trilha são as do motor (calculateAssessment), salvas na
 * avaliação DISEC. Coleta, convidados, horários e notas dos participantes são registros da reunião e não
 * entram na nota DISEC.
 */
import { useEffect, useRef, useState, type ReactElement } from 'react';
import {
  COLETA,
  COLETA_MARCAS,
  coletaCompleta,
  descontoColeta,
  duracaoMin,
  formatarDuracao,
  mediaParticipantes,
  minutosDoDia,
  notaParticipante,
  participantesCompletos,
  pontosItemColeta,
  totalColeta,
  type EstadoColeta,
} from '../../../../../shared/analysis-flow.mjs';
import { calculateAssessment, phaseCriteria, type MetodoDisec, type NotaCriterio, type PayloadDisec } from '../../../../../shared/disec-method.mjs';
import { lerAnalise, rascunhoDisec, salvarDisec, type AvaliacaoDisec, type RespostaFormulario } from '../api';
import { CORES_ESCALA, CORTE, DIMENSOES, PASSOS_CALCULO, PASSOS_N2, VERTICAIS } from '../config';
import { composicao, diaCurto, fm1, horaAgora, iniciais, isoDia, n2Padrao, nomeAnalista, notaFinal, notaPilar, papelRotulo, perguntasRespondidas, pontosDeAtencao, respostaCompleta, trilhaDe } from '../lib';
import { acaoN2b, avisar, concluirN2, exigirAnalista, fecharModal, salvarN2, useCentral } from '../store';
import type { LinhaFila, N2Registro, PassoN2 } from '../types';
import { AnRow, Av, Barra, Grp, Insights, Modal, cor } from './Comum';
import { EnquadramentoVertical, ListaCriterios, notasIniciais, type Enquadramento } from './CriteriosDisec';
import { pontosPendentes, roteiroDaReuniao, type PontoConfirmar } from '../../../../../shared/n2-roteiro.mjs';
import { CONFIRMAR_NA_REUNIAO } from '../../../../../shared/disec-perguntas-2026-12-2.mjs';
import { sugestoesFormulario, type RespostaDisec } from '../../../../../shared/formulario-2026-12-1.mjs';
import { MAX_ACOES, planoValido, type AcaoPlano } from '../../../../../shared/parecer-curto.mjs';
import { progressoAprofundamento } from '../../../../../shared/disec-aprofundamento.mjs';
import { VerificacaoDecisao } from './VerificacaoDecisao';
import { isMetodoCompleto } from '../../../../../shared/disec-completo.mjs';
import type { ResultadoPesquisaCompleta } from '../../../../../shared/disec-completo.mjs';
import { ReuniaoCompleta, type CatalogItem } from './ReuniaoCompleta';
import { TermosDaEtapa } from './TermosDaEtapa';

interface Calculo {
  estado: 'run' | 'done';
  k: number;
  nota: number | null;
  rota: string;
  em: string;
}

const mascaraHora = (v: string) => {
  const dg = v.replace(/\D/g, '').slice(0, 4);
  return dg.length > 2 ? `${dg.slice(0, 2)}:${dg.slice(2)}` : dg;
};

export function ModalN2({ l }: { l: LinhaFila }): ReactElement {
  const { pessoas, ocupado } = useCentral();
  const f = l.fluxo;
  const reu = f.data.reuniao ?? null;
  const [n, setN] = useState<N2Registro>(() => ({ ...n2Padrao(), ...(f.data.n2 ?? {}) }));
  const [vs, setVs] = useState<number>(Math.min(f.data.n2?.passo ?? 0, 3));
  const [qd, setQd] = useState(0);
  const [disec, setDisec] = useState<{ av: AvaliacaoDisec; metodo: MetodoDisec } | null>(null);
  const [notas, setNotas] = useState<NotaCriterio[]>([]);
  const [enq, setEnq] = useState<Enquadramento>({ primaryVertical: '', secondaryVerticals: [], verticalFit: '', verticalReason: '' });
  // Prioridade A/B/C: campo editável do analista; nunca derivada automaticamente da nota.
  const [prio, setPrio] = useState<'' | 'A' | 'B' | 'C'>('');
  const [erro, setErro] = useState('');
  const [calc, setCalc] = useState<Calculo | null>(null);
  const [cfm, setCfm] = useState(false);
  const [ciente, setCiente] = useState(false);
  const [obsAbertas, setObsAbertas] = useState<Record<string, boolean>>({});
  const [entradasNota, setEntradasNota] = useState<Record<string, string>>({});
  const notasMudaram = useRef(false);
  const corpo = useRef<HTMLDivElement>(null);
  const timer = useRef(0);
  const [formulario, setFormulario] = useState<RespostaFormulario[]>([]);
  // Proposta revisada: plano do parecer curto (até 5 ações verificáveis; responsável é função, não nome).
  const [plano, setPlano] = useState<AcaoPlano[]>([]);
  const [previewVersion, setPreviewVersion] = useState(0);
  const [catalogs, setCatalogs] = useState<CatalogItem[]>([]);
  const [reuniaoC, setReuniaoC] = useState<unknown>(undefined);
  const [decision, setDecision] = useState<PayloadDisec['decision']>();
  const [trl, setTrl] = useState<PayloadDisec['trl']>();
  const [finalidade,setFinalidade] = useState<PayloadDisec['finalidade']>('');
  // 6.7 · Modo reunião: cronômetro discreto por parte do roteiro (início de cada parte nesta sessão).
  const [inicioParte, setInicioParte] = useState<Record<string, number>>({});
  const [agoraReuniao, setAgoraReuniao] = useState(() => Date.now());

  useEffect(() => {
    let vivo = true;
    const analise = lerAnalise(l.id).catch(() => null);
    void analise.then((a) => vivo && a && setFormulario(a.onboarding?.childOrigin?.respostas ?? []));
    rascunhoDisec(l.id)
      .then(async ({ avaliacao, metodo }) => {
        if (!vivo) return;
        setDisec({ av: avaliacao, metodo });
        // 2026.12.1 (BLOCO 4): critérios da reunião em branco recebem a resposta fechada do formulário como
        // sugestão autodeclarada (teto de 3), que o analista confirma ou troca ao ouvir a startup.
        const disecForm = ((await analise)?.onboarding?.childOrigin as { disec?: RespostaDisec[] } | null | undefined)?.disec ?? [];
        const sug = disecForm.length && !avaliacao.completed_at ? sugestoesFormulario(disecForm, metodo, { fases: ['interview'] }).notas : [];
        if (!vivo) return;
        setNotas(notasIniciais(metodo, avaliacao.payload.scores).map((s) => {
          const g = sug.find((x) => x.id === s.id);
          return g && s.value == null ? { ...s, value: g.value, filledBy: g.filledBy, justification: g.justification, suggested: g.suggested } : s;
        }));
        if (sug.length) notasMudaram.current = true;
        const p = avaliacao.payload;
        setEnq({ primaryVertical: p.primaryVertical ?? '', secondaryVerticals: p.secondaryVerticals ?? [], verticalFit: p.verticalFit ?? '', verticalReason: p.verticalReason ?? '' });
        setPrio((p.priority as '' | 'A' | 'B' | 'C') ?? '');
        setPlano(p.plano ?? []);
        setReuniaoC((p as { reuniao?: unknown }).reuniao);
        setDecision(p.decision);
        setTrl(p.trl);
        setFinalidade(p.finalidade??'');
      })
      .catch((e: Error) => vivo && setErro(e.message));
    return () => {
      vivo = false;
      window.clearInterval(timer.current);
    };
    // Só na montagem: a janela é montada com key = id da análise.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const metodo = disec?.metodo ?? null;
  useEffect(() => {
    if (vs !== 2 || !metodo?.meetingScript) return;
    const partes = roteiroDaReuniao(metodo).partes;
    const id = partes[Math.min(qd, partes.length - 1)]?.id;
    const start = Date.now();
    const frame = window.requestAnimationFrame(() => {
      if (id) setInicioParte(x => x[id] ? x : { ...x, [id]: start });
    });
    const t = window.setInterval(() => setAgoraReuniao(Date.now()), 1000);
    return () => { window.cancelAnimationFrame(frame); window.clearInterval(t); };
  }, [vs, qd, metodo]);
  const v1 = enq.primaryVertical;
  const v2 = enq.secondaryVerticals[0] ?? '';
  const preN1 = f.data.n1?.preliminar ?? null;
  // 3.4 · Pontos a confirmar gerados ao concluir a N1 (ausentes em fluxos anteriores a esta versão).
  const temPontos = Array.isArray(f.data.n1?.pontos);
  // Metodologia completa (2026.12.4): uma só reunião, sem N2b; ata, catálogos, aceite da data e termo da etapa.
  const completo = !!metodo && isMetodoCompleto(metodo);
  const pontosN1: PontoConfirmar[] = f.data.n1?.pontos ?? [];
  const mudarEnq = (p: Partial<Enquadramento>) => {
    notasMudaram.current = true;
    setEnq((x) => ({ ...x, ...p }));
    setCalc(null);
  };
  const mudar = (p: Partial<N2Registro>) => {
    setN((x) => ({ ...x, ...p }));
    setCalc(null);
  };
  const mudarNota = (id: string, p: Partial<NotaCriterio>) => {
    notasMudaram.current = true;
    setNotas((ns) => ns.map((s) => (s.id === id ? { ...s, ...p } : s)));
    setCalc(null);
  };

  const payload = (preview = false): PayloadDisec => {
    const base = disec?.av.payload;
    return {
      ...(completo ? ({ reuniao: { ...(reuniaoC ?? {}), catalogs: preview ? catalogs : undefined }, pesquisa: preview ? { snapshot: f.data.n1?.pesquisa } : undefined } as Partial<PayloadDisec>) : {}),
      scores: notas,
      phase: 'interview',
      priority: prio,
      primaryVertical: enq.primaryVertical,
      secondaryVerticals: enq.secondaryVerticals,
      verticalFit: enq.verticalFit,
      verticalReason: enq.verticalReason.trim(),
      interviewDate: reu?.data ?? isoDia(new Date()),
      participants: n.convidados.map((id) => nomeAnalista(pessoas, id)).join(', '),
      strengths: base?.strengths ?? '',
      limitations: base?.limitations ?? '',
      ...(base?.evidenceValidations ? { evidenceValidations: base.evidenceValidations } : {}),
      ...(finalidade ? { finalidade } : {}),
      ...(decision ? { decision } : {}),
      ...(trl ? { trl } : {}),
      ...(plano.length && planoValido(plano) ? { plano } : {}),
    };
  };

  /** Grava o registro da reunião e, se mudaram, as notas das perguntas (rascunho DISEC). */
  const gravar = async (passo: PassoN2): Promise<boolean> => {
    const r = await salvarN2(l, { ...n, passo }, true);
    if (!r) return false;
    if (disec && (notasMudaram.current || (completo && passo === 3)) && !disec.av.completed_at) {
      try {
        const av = await salvarDisec(l.id, disec.av, payload(), false);
        setDisec({ av, metodo: disec.metodo });
        setPreviewVersion(v => v+1);
        notasMudaram.current = false;
      } catch (e) {
        avisar((e as Error).message);
        return false;
      }
    }
    return true;
  };

  /* --------------------------------------------------------- regras */
  const okInicio = n.convidados.length > 0 && !!n.inicio && n.time.trim().length >= 2 && (!temPontos || completo || typeof n.decisor === 'boolean');
  const okColeta = coletaCompleta(n.coleta);
  const okEnq = !!enq.primaryVertical && !!enq.verticalReason.trim() && (!/^V[1-6]$/.test(enq.primaryVertical) || !!enq.verticalFit);
  const progressoPerguntas = progressoAprofundamento(n.perguntas, 'interview', metodo?.criteria.map(c => c.id));
  const okPerguntas =
    !!metodo &&
    (completo || progressoPerguntas.completo) &&
    okEnq &&
    metodo.criteria.every((c) => {
      const s = notas.find((x) => x.id === c.id);
      return s?.value == null ? !c.required : respostaCompleta(metodo, s);
    }) &&
    (['maturity', 'alignment', 'readiness'] as const).every((p) => notaPilar(metodo, notas, p) != null) &&
    pontosPendentes(pontosN1, n.pontos).length === 0;
  const passoOk = [okInicio, okColeta, okPerguntas, okInicio && okColeta && okPerguntas];
  const genOk = passoOk[3] && participantesCompletos(n);
  const jok = n.justificativa.trim().length >= 20;
  const finOk = (!completo || !!n.termino) && genOk && f.analysts.length > 0 && jok;
  const ultimo = vs === 3;

  const continuar = async () => {
    if (!passoOk[vs]) return;
    const passo = Math.max(n.passo, vs + 1) as PassoN2;
    if (!(await gravar(passo))) return;
    setN((x) => ({ ...x, passo }));
    setVs(vs + 1);
    avisar(`${l.e.n}: N2 em ${PASSOS_N2[passo].toLowerCase()}`);
    corpo.current?.scrollTo(0, 0);
  };
  const fechar = async () => {
    if (await gravar(n.passo)) fecharModal();
  };

  const calcular = () => {
    if (!metodo) return;
    let r;
    try {
      r = calculateAssessment(payload(true), metodo);
    } catch (e) {
      avisar((e as Error).message);
      return;
    }
    if (!r.complete) {
      avisar(`Faltam dados na avaliação DISEC: ${[...r.requiredPending.map((id) => metodo.criteria.find((c) => c.id === id)?.code ?? id), ...r.missingContext].join(', ')}`);
      return;
    }
    setCalc({ estado: 'run', k: 0, nota: null, rota: '', em: '' });
    let k = 0;
    window.clearInterval(timer.current);
    timer.current = window.setInterval(() => {
      k++;
      if (k >= PASSOS_CALCULO.length) {
        window.clearInterval(timer.current);
        setCalc({ estado: 'done', k, nota: r.final, rota: r.status, em: horaAgora() });
        avisar(`${l.e.n}: nota de maturidade final calculada · ${fm1(r.final)}`);
        return;
      }
      setCalc((c) => (c ? { ...c, k } : c));
    }, 420);
  };

  const abrirConfirmacao = () => {
    if (exigirAnalista(l)) return;
    if (!finOk) return;
    if (!calc || calc.estado !== 'done') calcularSilencioso();
    setCiente(false);
    setCfm(true);
  };
  const calcularSilencioso = () => {
    if (!metodo) return;
    let r;
    try {
      r = calculateAssessment(payload(true), metodo);
    } catch {
      return;
    }
    if (r.complete) setCalc({ estado: 'done', k: PASSOS_CALCULO.length, nota: r.final, rota: r.status, em: horaAgora() });
  };
  const confirmar = async () => {
    if (!ciente || !disec) return;
    const final = { ...n, termino: n.termino || horaAgora(), passo: 3 as PassoN2 };
    setN(final);
    setCfm(false);
    if (await concluirN2(l, final, disec.av, payload())) return;
    // 5.4 · N2b marcada (ou erro): a avaliação segue em rascunho; recarrega a revisão atual dela.
    try {
      const r = await rascunhoDisec(l.id);
      setDisec({ av: r.avaliacao, metodo: r.metodo });
      notasMudaram.current = false;
    } catch {
      /* mantém o estado; o próximo salvamento mostra o erro */
    }
  };

  /* ---------------------------------------------------------- telas */
  const nomeP = (id: string) => nomeAnalista(pessoas, id);
  const vsum = (c: string, papel: string) => {
    const v = VERTICAIS.find((x) => x.c === c);
    if (!v)
      return (
        <div className="n2vs none">
          <span className="n2vb">{papel}</span>
          <b>Não definida</b>
        </div>
      );
    return (
      <div className="n2vs" style={cor(v.col)}>
        <div className="n2vh">
          <span className="n2vb">{papel}</span>
          <b>
            {v.c} · {v.n}
          </b>
          <span className="vt">{v.tag}</span>
        </div>
        <p className="n2vf">{v.full}</p>
        <p>
          <b>Por que esta vertical:</b> {l.e.n} atua em {l.e.s.toLowerCase()} e se enquadra como vertical {papel.toLowerCase()} em {v.n}. {v.mk}
        </p>
      </div>
    );
  };

  const telaInicio = () => (
    <>
      {temPontos && <PontosConfirmar pontos={pontosN1} marcas={n.pontos ?? {}} resumo />}
      <Grp
        titulo="Convidados da reunião"
        sub={
          <>
            <b>{n.convidados.length}</b> selecionado{n.convidados.length === 1 ? '' : 's'} pelo superadmin
          </>
        }
      >
        <div className="n2inv">
          {pessoas.map((p) => {
            const on = n.convidados.includes(p.id);
            return (
              <button
                key={p.id}
                type="button"
                className={`n2uc ${on ? 'on' : ''}`}
                onClick={() => {
                  const conv = on ? n.convidados.filter((x) => x !== p.id) : [...n.convidados, p.id];
                  const nts = { ...n.notas };
                  if (on) delete nts[p.id];
                  mudar({ convidados: conv, notas: nts });
                }}
              >
                <Av nome={p.nome} />
                <span className="n2un">
                  <b>{p.nome}</b>
                  <small>{papelRotulo(p)}</small>
                </span>
                <i>{on ? '✓' : '+'}</i>
              </button>
            );
          })}
        </div>
        <div className="n2ia">
          <button type="button" className="btn" onClick={() => mudar({ convidados: pessoas.map((p) => p.id) })}>
            Selecionar todos
          </button>
          <button type="button" className="btn" disabled={!n.convidados.length} onClick={() => mudar({ convidados: [], notas: {} })}>
            Limpar
          </button>
          <span className="n2hint">Só quem for selecionado participa da reunião e dá nota no final. Os convidados entram como analistas da startup.</span>
        </div>
      </Grp>
      <Grp titulo="Verticais da empresa" sub="as verticais são definidas aqui, na reunião (N2), em Perguntas">
        <div className="n2vg">
          {vsum(v1, 'Primária')}
          {vsum(v2, 'Secundária')}
        </div>
        {preN1 && (
          <p className="n2hint" style={{ margin: '12px 0 0' }}>
            {f.data.n1?.questionario ? (
              <>
                <span className="dsc-badge">N1 · PESQUISA</span> Nota {fm1(f.data.n1.nota ?? null)} · Maturidade {fm1(f.data.n1.pilares?.maturidade ?? null)} · Alinhamento {fm1(f.data.n1.pilares?.alinhamento ?? null)} · Prontidão {fm1(f.data.n1.pilares?.prontidao ?? null)}
                {f.data.n1.trl ? ` · TRL ${f.data.n1.trl}` : ''} · vale 40% da maturidade geral
              </>
            ) : (
              <>
                <span className="dsc-badge">PRELIMINAR N1</span> Alinhamento {fm1(preN1.alinhamento)} · Maturidade {fm1(preN1.maturidade)} · trilha {preN1.trilha ?? '—'}
              </>
            )}
          </p>
        )}
      </Grp>
      <Grp titulo="Inicialização da reunião" sub={reu ? `agendada para ${diaCurto(reu.data)} às ${reu.hora}` : ''}>
        <div className="gg c2">
          <div className="fld2">
            <div className="lb">
              <label>Time da reunião</label>
              <span className="bd rq">Preencher</span>
            </div>
            <input placeholder="ex.: DISEC" value={n.time} onChange={(ev) => mudar({ time: ev.target.value })} />
          </div>
          <div className="fld2">
            <div className="lb">
              <label>Empresa</label>
              <span className="bd op">Automático</span>
            </div>
            <input value={l.e.n} readOnly className="ro" />
          </div>
        </div>
        <div className="lb" style={{ margin: '16px 0 8px' }}>
          <label style={{ fontSize: 12, fontWeight: 800, letterSpacing: '.4px', textTransform: 'uppercase', color: '#2c4b44' }}>Participantes</label>
        </div>
        {n.convidados.length ? (
          <div className="n2chips">
            {n.convidados.map((c) => (
              <span key={c} className="n2chip">
                <Av nome={nomeP(c)} />
                {nomeP(c)}
              </span>
            ))}
          </div>
        ) : (
          <p className="n2hint" style={{ margin: 0 }}>
            Selecione os convidados acima para listar os participantes.
          </p>
        )}
        {temPontos && !completo && (
          <div className="n2decisor" role="radiogroup" aria-label="Decisor presente na reunião" style={{ display: 'flex', gap: 16, alignItems: 'center', margin: '12px 0' }}>
            <b>Decisor presente na reunião?</b>
            {([true, false] as const).map((v) => (
              <label key={String(v)}>
                <input type="radio" name="decisor" data-decisor={String(v)} checked={n.decisor === v} onChange={() => mudar({ decisor: v })} /> {v ? 'Sim' : 'Não'}
              </label>
            ))}
            {n.decisor === false && <span className="n2hint">Sem decisor, a N2b pode ser necessária.</span>}
          </div>
        )}
        <div className="n2start">
          {n.inicio ? (
            <span className="tg okl">Reunião iniciada às {n.inicio}</span>
          ) : (
            <button className="btn dk" type="button" onClick={() => mudar({ inicio: horaAgora() })}>
              Registrar início da reunião
            </button>
          )}
        </div>
      </Grp>
    </>
  );

  const telaColeta = () => {
    const pts = totalColeta(n.coleta);
    const conta = (st: EstadoColeta) => COLETA.filter(([k]) => n.coleta[k]?.st === st).length;
    const pe = COLETA.length - conta('ok') - conta('pa') - conta('no');
    const mudarItem = (k: string, p: Partial<{ st: EstadoColeta; tags: string[]; obs: string }>) => mudar({ coleta: { ...n.coleta, [k]: { ...(n.coleta[k] ?? {}), ...p } } });
    return (
      <>
        <div className="n2sum">
          <div className="n2big">
            <b>{fm1(pts)}</b>
            <span>/ 100 pts</span>
          </div>
          <div className="n2sb">
            <div className="n2sl">
              <span>Pontuação da coleta</span>
              <em>
                {conta('ok')} coletados · {conta('pa')} parciais · {conta('no')} não apresentados · {pe} pendentes
              </em>
            </div>
            <Barra a={pts} b={100} />
          </div>
        </div>
        <div className="n2cg">
          {COLETA.map(([k, rot, w]) => {
            const c = n.coleta[k] ?? {};
            const g = pontosItemColeta(n.coleta, k, w);
            const aberta = obsAbertas[k] ?? (!!c.obs || !!(c.tags ?? []).length);
            const tags = c.tags ?? [];
            return (
              <div key={k} className={`n2ci ${c.st ?? ''}`}>
                <div className="n2ch2">
                  <b>{rot}</b>
                  <span className="n2pts">{w} pts</span>
                </div>
                <div className="n2seg">
                  <button type="button" className={c.st === 'ok' ? 'on' : ''} onClick={() => mudarItem(k, { st: 'ok' })}>
                    Coletado
                  </button>
                  <button type="button" className={c.st === 'pa' ? 'on pa' : ''} onClick={() => mudarItem(k, { st: 'pa' })}>
                    Parcial
                  </button>
                  <button type="button" className={c.st === 'no' ? 'on no' : ''} onClick={() => mudarItem(k, { st: 'no' })}>
                    Não apresentado
                  </button>
                </div>
                <div className="n2cf">
                  <span className={c.st ? 'got' : ''}>
                    {c.st ? (
                      <>
                        + {fm1(g)} pts{descontoColeta(c) ? <em className="n2dn"> −{descontoColeta(c)}%</em> : null}
                      </>
                    ) : (
                      'pendente'
                    )}
                  </span>
                  <button type="button" className="n2lk" onClick={() => setObsAbertas({ ...obsAbertas, [k]: !aberta })}>
                    {aberta ? '− ocultar observação' : `+ observação${c.obs ? ' (1)' : ''}${tags.length ? ` · ${tags.length} marc.` : ''}`}
                  </button>
                </div>
                {aberta && (
                  <>
                    <div className="n2qk">
                      {COLETA_MARCAS.map(([t, p]) => (
                        <button key={t} type="button" className={tags.includes(t) ? 'on' : ''} onClick={() => mudarItem(k, { tags: tags.includes(t) ? tags.filter((x) => x !== t) : [...tags, t] })}>
                          {t}
                          {p ? <small> −{p}%</small> : null}
                        </button>
                      ))}
                    </div>
                    <input placeholder="observação" value={c.obs ?? ''} onChange={(ev) => mudarItem(k, { obs: ev.target.value })} />
                  </>
                )}
              </div>
            );
          })}
        </div>
        <p className="n2hint" style={{ margin: '12px 0 0' }}>
          Coletado vale todos os pontos do item, parcial vale metade e não apresentado vale 0. Cada marcação de qualidade (ex.: Raso −25%) reduz a pontuação do item.
        </p>
      </>
    );
  };

  const telaPerguntas = () => {
    if (!metodo) return <div className="empty">{erro || 'Carregando as perguntas da avaliação DISEC…'}</div>;
    const entrevista = phaseCriteria(metodo, 'interview');
    const mesa = phaseCriteria(metodo, 'desk');
    // 3.5/5.3 · Com roteiro no método, as abas são as partes da reunião, na ordem e com o tempo sugerido.
    const roteiro = metodo.meetingScript ? roteiroDaReuniao(metodo) : null;
    const abas = roteiro
      ? roteiro.partes.map((p) => ({ rot: p.titulo, sub: `${p.minutos} min · ${p.conteudo ?? p.criterios.map((c) => c.code).join(', ')}`, cs: completo && p.pontos ? mesa.filter(c => pontosN1.some(x => x.criterio === c.code)) : p.criterios, pontos: p.pontos, id: p.id }))
      : [
          { rot: 'Entrevista (N2)', sub: 'B2, B4 e Prontidão', cs: entrevista, pontos: false, id: 'entrevista' },
          { rot: 'Confirmar a N1', sub: 'vertical, B1, B3, B5 e Maturidade', cs: mesa, pontos: false, id: 'mesa' },
        ];
    const ultima = abas.length - 1;
    const aba = abas[Math.min(qd, ultima)];
    const emBranco = new Set(pontosN1.map((p) => p.criterio).filter(Boolean));
    const confirmar = aba.cs.filter((c) => emBranco.has(c.code) && CONFIRMAR_NA_REUNIAO[c.id as keyof typeof CONFIRMAR_NA_REUNIAO]);
    const tot = metodo.criteria.length;
    const an = perguntasRespondidas(metodo, notas);
    const completos = (cs: typeof mesa) => cs.filter((c) => respostaCompleta(metodo, notas.find((s) => s.id === c.id))).length;
    const parte = roteiro ? roteiro.partes[Math.min(qd, ultima)] : null;
    const decorrido = parte && inicioParte[parte.id] ? Math.max(0, Math.floor((agoraReuniao - inicioParte[parte.id]) / 1000)) : 0;
    const pendentesN1 = pontosPendentes(pontosN1, n.pontos);
    return (
      <div data-modo-reuniao={roteiro ? 'on' : undefined} style={roteiro ? { fontSize: '1.08rem' } : undefined}>
        {roteiro && temPontos && (
          <div data-pontos-fixos style={{ position: 'sticky', top: 0, zIndex: 3, background: '#fff', border: '1px solid #d6e4df', borderRadius: 8, padding: '6px 10px', margin: '0 0 8px', fontSize: 14 }}>
            <b>Pontos a confirmar:</b> {pontosN1.length - pendentesN1.length} de {pontosN1.length} marcados
            {pendentesN1.length > 0 && <span> · em aberto: {pendentesN1.map((p) => p.criterio ?? p.tipo).join(', ')}</span>}
          </div>
        )}
        {/* No modo reunião as abas das partes já mostram o progresso: o quadro grande sai. */}
        <div className="n2sum" style={roteiro ? { display: 'none' } : undefined}>
          <div className="n2big">
            <b>{an}</b>
            <span>de {tot}</span>
          </div>
          <div className="n2sb">
            <div className="n2sl">
              <span>Critérios com nota</span>
              <em>escala de 1 a 5 · em branco fica fora da conta · evidência obrigatória acima de {metodo.evidenceAboveScore} · marque quem preencheu</em>
            </div>
            <Barra a={an} b={tot} />
          </div>
        </div>
        {!completo && <p className="n2hint" role="status">Perguntas obrigatórias da N2: <b>{progressoPerguntas.respondidas} de {progressoPerguntas.total}</b> respondidas. Salve o rascunho para continuar depois; responda todas para concluir.</p>}
        <div className="n2dt dsc-tabs">
          {abas.map((a, i) => {
            const k = completos(a.cs);
            return (
              <button key={a.rot} type="button" data-parte={a.id} className={`n2dtb ${i === Math.min(qd, ultima) ? 'on' : ''} ${k === a.cs.length ? 'full' : ''}`} onClick={() => setQd(i)}>
                <span className="n2dtn">
                  <b>{a.rot}</b>
                  <small>{a.sub}</small>
                </span>
                <span className="n2dtc">
                  {k === a.cs.length ? '✓ ' : ''}
                  {k}/{a.cs.length}
                </span>
                <Barra a={k} b={a.cs.length} />
              </button>
            );
          })}
        </div>
        {(roteiro ? aba.pontos : !roteiro && qd === 0) && temPontos && (
          <PontosConfirmar pontos={pontosN1} marcas={n.pontos ?? {}} marcar={(id, v) => mudar({ pontos: { ...(n.pontos ?? {}), [id]: v } })} />
        )}
        {(roteiro ? aba.cs.some((c) => c.id === 'vertical') : qd >= 1) && <EnquadramentoVertical e={enq} mudar={mudarEnq} metodo={metodo} />}
        {confirmar.length > 0 && (
          <div className="n2hint" data-confirmar-reuniao style={{ margin: '8px 0' }}>
            <b>Pergunte só o que está na lista:</b>
            <ul style={{ margin: '4px 0 0 18px' }}>
              {confirmar.map((c) => (
                <li key={c.id}>
                  {c.code} · {CONFIRMAR_NA_REUNIAO[c.id as keyof typeof CONFIRMAR_NA_REUNIAO]}
                </li>
              ))}
            </ul>
          </div>
        )}
        {parte && (
          <small data-cronometro style={{ display: 'block', textAlign: 'right', color: decorrido > parte.minutos * 60 ? '#b45309' : '#64748b', margin: '4px 0' }}>
            {parte.titulo}: {String(Math.floor(decorrido / 60)).padStart(2, '0')}:{String(decorrido % 60).padStart(2, '0')} de {parte.minutos} min
          </small>
        )}
        <ListaCriterios metodo={metodo} criterios={aba.cs} notas={notas} mudarNota={mudarNota} enquadramento={enq} formulario={formulario} fase="interview" perguntas={n.perguntas} mudarPerguntas={(id, respostas) => mudar({ perguntas: { ...n.perguntas, [id]: respostas } })} />
        <div className="n2nd">
          <span>
            {aba.rot}: <b>{completos(aba.cs)}</b> de {aba.cs.length} completos
          </span>
          {qd < ultima ? (
            <button
              type="button"
              className="btn dk n2go"
              onClick={() => {
                setQd(qd + 1);
                corpo.current?.scrollTo(0, 0);
              }}
            >
              {roteiro ? `${abas[qd + 1].rot} →` : 'Confirmar a triagem de mesa (N1) →'}
            </button>
          ) : (
            <span className="n2hint">Ao corrigir uma nota da N1 com a startup, marque "Startup" em preenchido por.</span>
          )}
        </div>
      </div>
    );
  };

  const telaDados = () => {
    const run = calc?.estado === 'run';
    const has = calc?.estado === 'done' && calc.nota != null;
    const nota = has ? (calc?.nota ?? null) : null;
    const cp = composicao(metodo, notas);
    const trilha = trilhaDe(metodo, cp[0].valor, cp[1].valor);
    const ok = trilha === 'Converter';
    const a = mediaParticipantes(n);
    const vals = n.convidados.map((c) => notaParticipante(n, c)).filter((v): v is number => v != null);
    const mx = vals.length ? Math.max(...vals) : null;
    const mn = vals.length ? Math.min(...vals) : null;
    const amp = mx != null && mn != null ? mx - mn : null;
    const media = notaFinal(cp);
    const dur = duracaoMin(n.inicio, n.termino);
    const atr = duracaoMin(reu?.hora, n.inicio);
    const qa = metodo ? metodo.criteria.map((c) => ({ c, v: notas.find((s) => s.id === c.id)?.value ?? null })).filter((q): q is { c: (typeof q)['c']; v: number } => q.v != null) : [];
    const fracas = qa.filter((q) => q.v <= 2).sort((x, y) => x.v - y.v);
    const fortes = qa.filter((q) => q.v >= 4);
    const cn = { ok: 0, pa: 0, no: 0 };
    const tg: Record<string, number> = {};
    for (const [k] of COLETA) {
      const c = n.coleta[k] ?? {};
      if (c.st) cn[c.st]++;
      for (const t of c.tags ?? []) tg[t] = (tg[t] ?? 0) + 1;
    }
    const colMax = COLETA.reduce((x, [, , w]) => x + w, 0);
    const perdaTag = Math.round(COLETA.reduce((x, [k, , w]) => x + (n.coleta[k]?.st === 'ok' ? w : n.coleta[k]?.st === 'pa' ? w / 2 : 0) - pontosItemColeta(n.coleta, k, w), 0) * 10) / 10;
    const perdaSt = Math.round((colMax - totalColeta(n.coleta) - perdaTag) * 10) / 10;
    const ins = pontosDeAtencao({ nota, comp: cp, n2: n, nomes: nomeP, agendada: reu?.hora ?? null, fracas: 0, modoN2: true });
    const jl = n.justificativa.trim().length;
    const setHora = (campo: 'inicio' | 'termino', v: string) => {
      const m = mascaraHora(v);
      mudar({ [campo]: minutosDoDia(m) != null ? m : m.length < 5 ? m : '' } as Partial<N2Registro>);
    };
    return (
      <>
        {temPontos && !completo && <PainelN2b l={l} />}
        {completo && metodo && (
          <>
            <ReuniaoCompleta
              payload={{ ...payload() } as PayloadDisec}
              method={metodo}
              n1={f.data.n1?.pesquisa as ResultadoPesquisaCompleta | undefined} analysisId={l.id} onCatalogs={setCatalogs}
              startupId={String(l.e.realId ?? '')}
              onChange={(patch) => {
                if ('reuniao' in patch) setReuniaoC((patch as { reuniao?: unknown }).reuniao);
                notasMudaram.current = true;
                setCalc(null);
              }}
            />
            <button type="button" className="btn" disabled={ocupado || !n.termino} onClick={async () => { if (await gravar(3)) avisar('Rascunho da reunião salvo. Confira o termo antes de assinar.'); }}>Salvar reunião para assinatura</button>
            {!n.termino && <p>Registre o horário de término abaixo para salvar e assinar.</p>}
            <TermosDaEtapa analysisId={l.id} stage={4} refresh={previewVersion} />
          </>
        )}
        {metodo&&<VerificacaoDecisao method={metodo} payload={payload()} onChange={p=>{
          if(Object.hasOwn(p,'decision'))setDecision(p.decision);
          if(Object.hasOwn(p,'trl'))setTrl(p.trl);
          if(Object.hasOwn(p,'finalidade'))setFinalidade(p.finalidade);
          notasMudaram.current=true;
          setCalc(null);
        }}/>}
        <Grp titulo="Plano do parecer" sub={`até ${MAX_ACOES} ações verificáveis · responsável é a função, não o nome`}>
          <div data-plano style={{ display: 'grid', gap: 6 }}>
            {plano.map((a, i) => (
              <div key={i} style={{ display: 'grid', gridTemplateColumns: '2fr 1.5fr 1.5fr 1fr auto auto', gap: 6 }}>
                {(['acao', 'entrega', 'evidencia', 'responsavel'] as const).map((k) => (
                  <input
                    key={k}
                    aria-label={`${{ acao: 'Ação', entrega: 'Entrega', evidencia: 'Evidência de conclusão', responsavel: 'Responsável (função)' }[k]} ${i + 1}`}
                    placeholder={{ acao: 'Ação', entrega: 'Entrega esperada', evidencia: 'Evidência de conclusão', responsavel: 'Responsável (função)' }[k]}
                    value={a[k]}
                    onChange={(e) => {
                      setPlano(plano.map((x, j) => (j === i ? { ...x, [k]: e.target.value } : x)));
                      notasMudaram.current = true;
                    }}
                  />
                ))}
                <input type="date" aria-label={`Prazo ${i + 1}`} value={a.prazo} onChange={(e) => { setPlano(plano.map((x, j) => (j === i ? { ...x, prazo: e.target.value } : x))); notasMudaram.current = true; }} />
                <button type="button" className="btn" onClick={() => { setPlano(plano.filter((_, j) => j !== i)); notasMudaram.current = true; }}>
                  Remover
                </button>
              </div>
            ))}
            {plano.length < MAX_ACOES && (
              <button type="button" className="btn" onClick={() => setPlano([...plano, { acao: '', entrega: '', evidencia: '', responsavel: '', prazo: '' }])}>
                + Ação
              </button>
            )}
            {plano.length > 0 && !planoValido(plano) && <small className="al">Preencha todos os campos de cada ação (prazo em data) antes de salvar.</small>}
          </div>
        </Grp>
        <div className="n2mt">
          <div>
            <small>Time da reunião</small>
            <b>{n.time || '—'}</b>
          </div>
          <div>
            <small>Empresa</small>
            <b>{l.e.n}</b>
          </div>
          <div>
            <small>Coleta</small>
            <b>
              {fm1(totalColeta(n.coleta))} <i>/ 100 pts</i>
            </b>
          </div>
          <div>
            <small>Preliminar da N1</small>
            <b>
              {preN1 ? `${fm1(preN1.alinhamento)} / ${fm1(preN1.maturidade)}` : '—'} <i>alin. / mat.</i>
            </b>
          </div>
        </div>
        <Grp titulo="Horários da reunião" sub="edite à mão se precisar corrigir" className="n2tl">
          <div className="n2tg">
            <div className="n2tc">
              <small>Agendada</small>
              <b>{reu?.hora ?? '—'}</b>
              <em>{reu ? diaCurto(reu.data) : ''}</em>
            </div>
            <div className="n2tc">
              <small>Início real</small>
              <input inputMode="numeric" maxLength={5} placeholder="hh:mm" value={n.inicio} onChange={(ev) => setHora('inicio', ev.target.value)} aria-label="Início real" />
              <em className={atr != null && atr > 0 ? 'warn' : 'ok'}>{atr == null ? '—' : atr > 0 ? `atraso de ${atr} min` : atr < 0 ? `${Math.abs(atr)} min antes` : 'no horário'}</em>
            </div>
            <div className={`n2tc ${n.termino ? '' : 'need'}`}>
              <small>Término</small>
              <input inputMode="numeric" maxLength={5} placeholder="hh:mm" value={n.termino} onChange={(ev) => setHora('termino', ev.target.value)} aria-label="Término" />
              <button type="button" className="n2now" onClick={() => mudar({ termino: horaAgora() })}>
                {n.termino ? 'Atualizar para agora' : 'Registrar término agora'}
              </button>
            </div>
            <div className="n2tc dur">
              <small>Duração</small>
              <b>{formatarDuracao(dur)}</b>
              <em>{dur == null ? 'informe início e término' : dur < 0 ? 'término antes do início' : dur < 20 ? 'reunião curta' : dur > 150 ? 'reunião longa' : 'dentro do esperado'}</em>
            </div>
          </div>
        </Grp>
        <div className="n2d2">
          <Grp titulo="Notas dos participantes" sub={a == null ? 'registro da reunião · não entra na nota DISEC' : `média ${fm1(a)} / 10 · não entra na nota DISEC`}>
            <div className="n2j">
              {n.convidados.length ? (
                n.convidados.map((c) => {
                  const v = notaParticipante(n, c);
                  const p = pessoas.find((x) => x.id === c);
                  const txt = entradasNota[c] ?? (v == null ? '' : String(v).replace('.', ','));
                  const num = txt === '' ? null : Number(txt.replace(',', '.'));
                  const ruim = num != null && !(num >= 0 && num <= 10);
                  return (
                    <div key={c} className={`n2jr2 ${v != null ? 'ok' : ''}`}>
                      <span className="av">{iniciais(nomeP(c))}</span>
                      <div className="n2un">
                        <b>{nomeP(c)}</b>
                        <small>{p ? papelRotulo(p) : ''}</small>
                        <i className="n2jb">
                          <u style={{ width: `${v == null ? 0 : v * 10}%` }} />
                        </i>
                      </div>
                      <input
                        inputMode="decimal"
                        maxLength={4}
                        placeholder="0 a 10"
                        className={ruim ? 'bad' : ''}
                        value={txt}
                        aria-label={`Nota de ${nomeP(c)}`}
                        onChange={(ev) => {
                          const t = ev.target.value.replace(/[^0-9,.]/g, '');
                          setEntradasNota({ ...entradasNota, [c]: t });
                          const x = t === '' ? null : Number(t.replace(',', '.'));
                          const nts = { ...n.notas };
                          if (x != null && !Number.isNaN(x) && x >= 0 && x <= 10) nts[c] = Math.round(x * 10) / 10;
                          else delete nts[c];
                          mudar({ notas: nts });
                        }}
                      />
                      <em>/ 10</em>
                    </div>
                  );
                })
              ) : (
                <p className="n2hint" style={{ margin: 0 }}>
                  Nenhum convidado. Volte à Inicialização e selecione os participantes.
                </p>
              )}
            </div>
            {vals.length > 0 && (
              <div className="n2st4">
                <div>
                  <small>Média</small>
                  <b>{fm1(a)}</b>
                </div>
                <div>
                  <small>Maior</small>
                  <b>{fm1(mx)}</b>
                </div>
                <div>
                  <small>Menor</small>
                  <b>{fm1(mn)}</b>
                </div>
                <div>
                  <small>Amplitude</small>
                  <b className={amp != null && amp >= 3 ? 'warn' : ''}>{fm1(amp)}</b>
                </div>
              </div>
            )}
          </Grp>
          <Grp titulo="Pilares DISEC" sub="0 a 100 · só critérios preenchidos">
            {DIMENSOES.map(([k, rot]) => {
              const v = metodo ? notaPilar(metodo, notas, k) : null;
              return (
                <div key={k} className="n2ar">
                  <span>{rot}</span>
                  <div className="n2ab">
                    <i style={{ width: `${v ?? 0}%`, background: v == null ? '#cfdcd7' : v >= CORTE ? '#14574b' : '#b7791f' }} />
                  </div>
                  <b>
                    {v == null ? '—' : fm1(v)}
                    <small> / 100</small>
                  </b>
                </div>
              );
            })}
            <div className="n2fw">
              <div className="g">
                <b>{fortes.length}</b>
                <small>fortes · 4 ou 5</small>
              </div>
              <div className="r">
                <b>{fracas.length}</b>
                <small>fracas · 2 ou menos</small>
              </div>
              <div className="n">
                <b>
                  {qa.length}/{metodo?.criteria.length ?? 0}
                </b>
                <small>respondidas</small>
              </div>
            </div>
            {fracas.length > 0 && (
              <div className="n2wk">
                <small>Perguntas mais fracas</small>
                {fracas.slice(0, 4).map((q) => (
                  <div key={q.c.id}>
                    <span>{q.c.name}</span>
                    <b style={{ background: CORES_ESCALA[q.v] }}>{q.v}</b>
                  </div>
                ))}
              </div>
            )}
            {fortes.length > 0 && (
              <div className="n2wk">
                <small>Perguntas mais fortes</small>
                {fortes.slice(0, 3).map((q) => (
                  <div key={q.c.id}>
                    <span>{q.c.name}</span>
                    <b style={{ background: CORES_ESCALA[q.v] }}>{q.v}</b>
                  </div>
                ))}
              </div>
            )}
          </Grp>
        </div>
        <div className="n2d2">
          <Grp titulo="Coleta em números" sub={`${fm1(totalColeta(n.coleta))} de ${colMax} pts · registro da reunião, não entra na nota DISEC`}>
            <div className="n2cc">
              <div className="g">
                <b>{cn.ok}</b>
                <small>coletados</small>
              </div>
              <div className="y">
                <b>{cn.pa}</b>
                <small>parciais</small>
              </div>
              <div className="r">
                <b>{cn.no}</b>
                <small>não apresentados</small>
              </div>
            </div>
            <div className="n2ls">
              <span>Perda por parcial / não apresentado</span>
              <b>−{fm1(perdaSt)} pts</b>
            </div>
            <div className="n2ls">
              <span>Perda por qualidade (marcações)</span>
              <b>−{fm1(perdaTag)} pts</b>
            </div>
            <div className="n2wk">
              <small>Itens da coleta</small>
              {COLETA.map(([k, rot, w]) => {
                const st = n.coleta[k]?.st;
                const c = st === 'ok' ? '#14574b' : st === 'pa' ? '#b7791f' : st === 'no' ? '#b42318' : '#7a8f88';
                return (
                  <div key={k}>
                    <span>{rot}</span>
                    <b style={{ background: c }}>{st ? `${fm1(pontosItemColeta(n.coleta, k, w))}/${w}` : '—'}</b>
                  </div>
                );
              })}
            </div>
            {Object.keys(tg).length > 0 && (
              <p className="n2mini">
                {Object.entries(tg)
                  .map(([t, c]) => `${t} ×${c}`)
                  .join(' · ')}
              </p>
            )}
          </Grp>
          <Grp titulo="Pontos de atenção" sub="geradas pelo sistema">
            <Insights itens={ins} />
          </Grp>
        </div>
        <section className={`n2calc ${has ? (ok ? 'up' : 'lo') : ''}`}>
          <div className="n2ch3">
            <div className="n2at">
              <b>{run ? 'Calculando…' : has ? `Nota calculada às ${calc?.em ?? ''}` : 'Cálculo da nota DISEC e da trilha'}</b>
              <span>{run ? 'O sistema está aplicando a metodologia Meta 4.' : has ? 'Refaça o cálculo se alterar alguma nota.' : genOk ? 'Tudo pronto. Calcule agora ou conclua direto.' : 'Preencha as etapas, os critérios e as notas dos participantes.'}</span>
            </div>
            <button type="button" className={has ? 'n2rc' : 'btn dk n2cb'} disabled={run || !genOk || !metodo} onClick={calcular}>
              {run ? 'Calculando…' : has ? '↻ Recalcular nota' : 'Calcular nota'}
            </button>
          </div>
          {(run || has) && (
            <details className="n2lg" open={run}>
              <summary>Passos do cálculo</summary>
              <ol className="n2log">
                {PASSOS_CALCULO.map((t, i) => (
                  <li key={t} className={run && i === calc?.k ? 'cur' : 'ok'} hidden={run && i > (calc?.k ?? 0)}>
                    <b>{run && i === calc?.k ? '…' : '✓'}</b>
                    {t}
                  </li>
                ))}
              </ol>
            </details>
          )}
          {has && nota != null ? (
            <div className="n2cw">
              <div className="n2cf2">
                <small>Nota final DISEC · Meta 4</small>
                <div className="n2rn">
                  <b>{fm1(nota)}</b>
                  <span>/ 100</span>
                </div>
                <span className="n2rv">
                  Trilha {calc?.rota} · Maturidade {fm1(cp[0].valor)} e Alinhamento {fm1(cp[1].valor)} (corte {CORTE} em cada)
                </span>
                <div className="n2bar">
                  <i style={{ width: `${nota}%` }} />
                </div>
                <em className="n2bl">
                  <span>0</span>
                  <span>100</span>
                </em>
              </div>
              <div className="n2cg5">
                {cp.map((c) => (
                  <div key={c.titulo} className="n2c5">
                    <small>{c.titulo}</small>
                    <b>{c.valor ?? '—'}</b>
                    <em>
                      {c.sub} · peso {c.peso}% · vale {fm1(((c.valor ?? 0) * c.peso) / 100)} de {c.peso}
                    </em>
                    <div className="n2cb2">
                      <i style={{ width: `${c.valor ?? 0}%` }} />
                    </div>
                  </div>
                ))}
                <div className="n2c5 mg">
                  <small>Nota final</small>
                  <b>{fm1(media)}</b>
                  <em>0,4 × Maturidade + 0,4 × Alinhamento + 0,2 × Prontidão</em>
                </div>
              </div>
              <label className="dsc-prio">
                <small>Prioridade (definida pelo analista; não é automática)</small>
                <select value={prio} onChange={(e) => setPrio(e.target.value as '' | 'A' | 'B' | 'C')}>
                  <option value="">Sem prioridade</option>
                  <option value="A">A</option>
                  <option value="B">B</option>
                  <option value="C">C</option>
                </select>
              </label>
            </div>
          ) : (
            <div className="n2ph">
              <b>{run ? 'Calculando…' : 'Aguardando cálculo'}</b>
              <span>A nota final, os três pilares e a trilha aparecem aqui depois de calcular.</span>
            </div>
          )}
        </section>
        <Grp
          titulo="Justificativa final da nota"
          sub={
            <span className="bd rq" style={{ background: jl >= 20 ? '#14574b' : '#b7791f' }}>
              {jl >= 20 ? 'Preenchida' : 'Obrigatória'}
            </span>
          }
          className={`n2jf ${jl >= 20 ? 'okj' : ''}`}
        >
          <p className="n2hint" style={{ margin: '0 0 10px' }}>
            Explique o motivo da nota: o que foi encontrado na reunião, os pontos fortes e as fragilidades que levaram a esse resultado.
          </p>
          <textarea
            rows={7}
            className="rvta n2fj"
            placeholder="ex.: A startup apresentou produto em operação e boa tração comercial, mas a documentação regulatória está incompleta e a equipe ainda é enxuta…"
            value={n.justificativa}
            onChange={(ev) => setN({ ...n, justificativa: ev.target.value })}
          />
          <div className="n2jc2">
            <span>{jl}/20 caracteres mínimos</span>
          </div>
        </Grp>
      </>
    );
  };

  const telas = [telaInicio, telaColeta, telaPerguntas, telaDados];
  const durCfm = duracaoMin(n.inicio, n.termino || horaAgora());

  return (
    <>
      <Modal aoFechar={() => void fechar()} className="mc dm n2m" rotulo={`N2 · ${l.e.n}`}>
        <div className="mh">
          <small>N2 · DISEC · REUNIÃO</small>
          <h3>Avaliação DISEC · {l.e.n}</h3>
          <p>
            {l.e.s}
            {reu ? ` · reunião ${diaCurto(reu.data)} às ${reu.hora}` : ''}
          </p>
          <AnRow l={l} />
          <div className="n2st">
            {PASSOS_N2.map((s, i) => {
              const dn = i < n.passo && passoOk[i];
              return (
                <button key={s} type="button" className={`n2sp ${i === vs ? 'on' : ''} ${dn ? 'fin' : ''}`} disabled={i > n.passo} onClick={() => setVs(i)}>
                  <b>{dn ? '✓' : i + 1}</b>
                  <span>{s}</span>
                </button>
              );
            })}
          </div>
        </div>
        <div className="mb" ref={corpo}>
          {erro && vs !== 2 && <div className="dnote"><span className="tg" style={cor('#b42318')}>Avaliação DISEC</span><p>{erro}</p></div>}
          {telas[vs]()}
        </div>
        <div className="mf">
          <span className="dsum">
            Etapa {vs + 1} de {PASSOS_N2.length} · {PASSOS_N2[vs]}
            {ultimo
              ? !f.analysts.length
                ? ' · falta analista'
                : !genOk
                  ? !passoOk[3]
                    ? ' · complete as etapas anteriores'
                    : ' · falta nota de participante'
                  : !jok
                    ? ' · falta a justificativa final'
                    : ''
              : !passoOk[vs]
                ? ' · complete para continuar'
                : ''}
          </span>
          <span style={{ flex: 1 }} />
          <button type="button" className="btn" onClick={() => void fechar()}>
            Fechar
          </button>
          {vs > 0 && (
            <button type="button" className="btn" onClick={() => setVs(vs - 1)}>
              ← Voltar
            </button>
          )}
          {ultimo ? (
            <button type="button" className="btn dk" disabled={!finOk || ocupado || !disec} onClick={abrirConfirmacao}>
              Concluir N2 → Revisão
            </button>
          ) : (
            <button type="button" className="btn dk" disabled={!passoOk[vs] || ocupado} onClick={() => void continuar()}>
              Continuar →
            </button>
          )}
        </div>
      </Modal>
      {cfm && (
        <Modal aoFechar={() => setCfm(false)} className="mc cfm" camada={70} rotulo="Concluir a N2">
          <div className="mh">
            <small>CONFIRMAÇÃO</small>
            <h3>Concluir a N2 e enviar para a Revisão?</h3>
            <p>{l.e.n} · confira o resumo antes de confirmar</p>
          </div>
          <div className="mb">
            <div className="cfg">
              <div>
                <small>Nota final · trilha</small>
                <b className={calc?.rota === 'Converter' ? 'g' : calc?.rota === 'Nutrir' ? 'r' : ''}>{fm1(calc?.nota ?? null)}</b>
                <em>trilha {calc?.rota ?? '—'}</em>
              </div>
              <div>
                <small>Média dos participantes</small>
                <b>{fm1(mediaParticipantes(n))}</b>
                <em>
                  {n.convidados.length} participante{n.convidados.length === 1 ? '' : 's'}
                </em>
              </div>
              <div>
                <small>Duração</small>
                <b>{formatarDuracao(durCfm)}</b>
                <em>
                  {n.inicio || '—'} → {n.termino || 'agora'}
                </em>
              </div>
              <div>
                <small>Coleta</small>
                <b>{fm1(totalColeta(n.coleta))}</b>
                <em>de 100 pts</em>
              </div>
            </div>
            <div className="cfj">
              <small>Justificativa final</small>
              <p>{n.justificativa}</p>
            </div>
            <div className="cfa">
              <small>Analistas</small>
              {f.analysts.map((x) => (
                <span key={x} className="n2chip">
                  <Av nome={nomeP(x)} />
                  {nomeP(x)}
                </span>
              ))}
            </div>
            <label className="cfk">
              <input type="checkbox" checked={ciente} onChange={(ev) => setCiente(ev.target.checked)} />
              <span>Li e conferi todos os dados da N2 (critérios DISEC, origem das respostas, coleta, notas dos participantes e justificativa). Quero enviar para a Revisão.</span>
            </label>
          </div>
          <div className="mf">
            <span style={{ flex: 1 }} />
            <button type="button" className="btn" onClick={() => setCfm(false)}>
              Voltar e revisar
            </button>
            <button type="button" className="btn dk" disabled={!ciente || ocupado} onClick={() => void confirmar()}>
              Confirmar e enviar para Revisão
            </button>
          </div>
        </Modal>
      )}
    </>
  );
}

/** 3.4 · Lista "Confirmar na reunião" gerada ao concluir a N1: cada ponto é marcado confirmado ou ajustado. */
function PontosConfirmar({
  pontos,
  marcas,
  marcar,
  resumo = false,
}: {
  pontos: PontoConfirmar[];
  marcas: Partial<Record<string, 'confirmado' | 'ajustado'>>;
  marcar?: (id: string, v: 'confirmado' | 'ajustado') => void;
  resumo?: boolean;
}): ReactElement {
  const faltam = pontosPendentes(pontos, marcas).length;
  const rotulo = { branco: 'Em branco', declarada: 'Só declarada', incerteza: 'Incerteza', coerencia: 'Coerência', revisao: 'Zona de revisão' } as const;
  return (
    <Grp titulo="Confirmar na reunião" sub={pontos.length ? `${pontos.length - faltam} de ${pontos.length} marcados · gerada ao concluir a N1` : 'a N1 não deixou pontos a confirmar'}>
      <ul data-pontos-confirmar style={{ listStyle: 'none', margin: 0, padding: 0, display: 'grid', gap: 6 }}>
        {pontos.map((p) => (
          <li key={p.id} data-ponto={p.id} style={{ display: 'flex', gap: 10, alignItems: 'baseline', flexWrap: 'wrap' }}>
            <span className="dsc-badge">{rotulo[p.tipo]}</span>
            <span style={{ flex: 1, minWidth: 220 }}>{p.texto}</span>
            {resumo || !marcar ? (
              <em>{marcas[p.id] ?? 'a marcar'}</em>
            ) : (
              <span role="radiogroup" aria-label={`Ponto ${p.id}`}>
                {(['confirmado', 'ajustado'] as const).map((v) => (
                  <label key={v} style={{ marginLeft: 8 }}>
                    <input type="radio" name={`ponto-${p.id}`} value={v} checked={marcas[p.id] === v} onChange={() => marcar(p.id, v)} /> {v === 'confirmado' ? 'Confirmado' : 'Ajustado'}
                  </label>
                ))}
              </span>
            )}
          </li>
        ))}
      </ul>
    </Grp>
  );
}

/** 5.4 · N2b condicional: motivos, roteiro só dos pontos dos motivos, dispensa e pedido com justificativa. */
function PainelN2b({ l }: { l: LinhaFila }): ReactElement {
  const n2b = l.fluxo.data.n2b;
  const [texto, setTexto] = useState<Record<string, string>>({});
  const { ocupado } = useCentral();
  const campo = (k: string, rotulo: string) => (
    <textarea aria-label={rotulo} placeholder={rotulo} rows={2} style={{ width: '100%' }} value={texto[k] ?? ''} onChange={(e) => setTexto({ ...texto, [k]: e.target.value })} />
  );
  const ok = (k: string) => (texto[k] ?? '').trim().length >= 20;
  return (
    <Grp titulo="Segunda reunião (N2b)" sub={n2b ? n2b.registro : 'os gatilhos são calculados ao concluir a N2a'}>
      <div data-n2b={n2b ? (n2b.necessaria ? (n2b.realizada ? 'realizada' : 'marcada') : 'nao-necessaria') : 'pendente'} style={{ display: 'grid', gap: 8 }}>
        {n2b?.necessaria && n2b.roteiro && (
          <div>
            <b>Roteiro da N2b · {n2b.roteiro.minutos} min (só os pontos dos motivos)</b>
            <ul style={{ margin: '4px 0 0 18px' }}>
              {n2b.roteiro.pontos.map((p) => (
                <li key={p.code} data-motivo={p.code}>
                  <b>{p.code}</b> · {p.motivo} {p.ponto}
                </li>
              ))}
            </ul>
          </div>
        )}
        {n2b?.necessaria && !n2b.realizada &&
          n2b.pendentes.map((g) => (
            <div key={g.code} data-dispensar={g.code}>
              {campo(`d:${g.code}`, `Justificativa para dispensar ${g.code}`)}
              <button type="button" className="btn" disabled={ocupado || !ok(`d:${g.code}`)} onClick={() => void acaoN2b(l, { dispensar: { code: g.code, justificativa: texto[`d:${g.code}`] } })}>
                Dispensar {g.code}
              </button>
            </div>
          ))}
        {n2b?.necessaria && !n2b.realizada && (
          <div data-registrar-n2b>
            {campo('r', 'Resumo da N2b realizada')}
            <button type="button" className="btn dk" disabled={ocupado || !ok('r')} onClick={() => void acaoN2b(l, { realizada: { resumo: texto.r } })}>
              Registrar N2b realizada
            </button>
          </div>
        )}
        {n2b?.realizada && <span className="tg okl">N2b realizada em {n2b.realizada.em.slice(0, 10).split('-').reverse().join('/')} · conclua a N2</span>}
        {n2b?.dispensas.map((d) => (
          <small key={d.code}>
            {d.code} dispensado: {d.justificativa}
          </small>
        ))}
        {!n2b?.necessaria && (
          <div data-pedir-n2b>
            {campo('p', 'Justificativa para pedir uma N2b sem gatilho')}
            <button type="button" className="btn" disabled={ocupado || !ok('p')} onClick={() => void acaoN2b(l, { pedir: texto.p })}>
              Pedir N2b
            </button>
          </div>
        )}
      </div>
    </Grp>
  );
}
