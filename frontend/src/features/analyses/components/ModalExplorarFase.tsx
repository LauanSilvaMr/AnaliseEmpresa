/**
 * Explorador interativo de fases (exclusivo Superadmin):
 * Permite adentrar diretamente qualquer uma das 8 fases da Central de Análises mesmo com 0 startups
 * no fluxo, renderizando a VISÃO IDÊNTICA À DAS EMPRESAS (os mesmos componentes oficiais de Dados,
 * N1, Agenda, N2 · DISEC, Revisão, Validação, Confirmação e Publicação) com simulação local ao vivo
 * — sem criar startups fictícias e sem gravar nada no servidor.
 */
import { useDeferredValue, useEffect, useMemo, useRef, useState, type ReactElement } from 'react';
import {
  CAMPOS,
  COLETA,
  COLETA_MARCAS,
  LGPD_CONFIRMADO,
  PORTES,
  SITUACOES,
  UFS,
  campoValido,
  progressoDados,
  type Campos,
  type ChaveCampo,
  type Coleta,
  type EstadoColeta,
} from '../../../../../shared/analysis-flow.mjs';
import { MODELOS } from '../../../../../shared/devolutiva.mjs';
import { metodoComAncorasCompletas } from '../../../../../shared/disec-anchors.mjs';
import {
  calculateAssessment,
  calculatePreliminary,
  defaultMethod,
  isMeta4,
  phaseCriteria,
  type MetodoDisec,
  type NotaCriterio,
  type PayloadDisec,
  type Pilar,
  type ResultadoDisec,
  type ResultadoPreliminar,
} from '../../../../../shared/disec-method.mjs';
import { metodoVersao2026122 } from '../../../../../shared/disec-metodo-2026-12-2.mjs';
import { CONFIRMAR_NA_REUNIAO } from '../../../../../shared/disec-perguntas-2026-12-2.mjs';
import { GRUPO_DA_ETAPA, type ConfigPrazos } from '../../../../../shared/prazos.mjs';
import { segmentosDoSetor } from '../../../../../shared/setores-adtis.mjs';
import {
  BLOCOS_REVISAO_NOMES,
  BLOCOS_VALIDACAO_NOMES,
  CORTE,
  ETAPAS,
  GRUPOS_DADOS,
  HORARIOS_BASE,
  MESES,
  ORIGENS,
  PASSOS_CALCULO,
  PASSOS_N2,
  ROTULOS,
  SEMANA_CURTA,
  SETORES,
} from '../config';
import { etapa, feriado, fm1, isoDia, pad, trilhaDe } from '../lib';
import type { EtapaId, LinhaFila, OrigemId } from '../types';
import { Modal, cor } from './Comum';
import { EnquadramentoVertical, ListaCriterios, notasIniciais, type Enquadramento } from './CriteriosDisec';
import { ComoAvaliamos, Dica, FasesN1, GuiaTriagem, IndiceCriterios, MapaCriterios } from './GuiaN1';
import { ResultadoN1 } from './ResultadoN1';

interface Props {
  etapaInicial: EtapaId;
  todas: LinhaFila[];
  agora: Date;
  configPrazos: ConfigPrazos;
  aoFechar: () => void;
  aoAbrirReal?: (l: LinhaFila) => void;
}

const RESUMO_ETAPA: Record<
  EtapaId,
  { quemOpera: string; quemAprova: string; objetivo: string; saida: string; grupoLabel: string }
> = {
  1: {
    quemOpera: 'Analista atribuído ou Superadmin',
    quemAprova: 'Analista responsável conclui para a N1',
    objetivo: 'Conferir os dados recebidos da origem (Receita, endereço, contato, responsável) e completar o que faltou antes da triagem.',
    saida: 'Avança para a etapa N1 · Triagem de mesa',
    grupoLabel: 'DADOS',
  },
  2: {
    quemOpera: 'Analista atribuído ou Superadmin',
    quemAprova: 'Analista conclui a triagem de mesa',
    objetivo: 'Pesquisa de mesa (B1, B3, B5 e A1–A5) usando fontes públicas e respostas do diagnóstico, gerando nota e trilha preliminares.',
    saida: 'Avança para a etapa Agenda',
    grupoLabel: 'N1',
  },
  3: {
    quemOpera: 'Analista atribuído ou Superadmin',
    quemAprova: 'Agendamento libera a entrevista N2 automaticamente 1 h antes',
    objetivo: 'Marcar dia útil e horário da entrevista de diagnóstico com a startup.',
    saida: 'Avança para a etapa N2 · DISEC (liberada 1 h antes do horário)',
    grupoLabel: 'N2',
  },
  4: {
    quemOpera: 'Analista atribuído ou Superadmin',
    quemAprova: 'Motor oficial calcula a nota DISEC e envia para Revisão',
    objetivo: 'Registrar presença do decisor, coleta documental (100 pts), entrevistar B2/B4/C1–C3, confirmar pontos da N1 e definir Prioridade A/B/C.',
    saida: 'Avança para a etapa Revisão',
    grupoLabel: 'N2',
  },
  5: {
    quemOpera: 'Analista atribuído ou Superadmin',
    quemAprova: 'Revisor conclui os 8 blocos com parecer',
    objetivo: 'Conferir integralmente cadastro, situação cadastral, verticais, coleta e cálculo DISEC, apontando eventuais ajustes por bloco.',
    saida: 'Avança para a etapa Validação (com bloqueio de quem revisou)',
    grupoLabel: 'N2',
  },
  6: {
    quemOpera: 'Outro Analista (diferente do revisor) ou Superadmin',
    quemAprova: 'Validador distinto do revisor conclui os 10 blocos',
    objetivo: 'Validação técnica independente com segregação de função: o autor da revisão fica impedido de validar a própria análise.',
    saida: 'Avança para a etapa Confirmação',
    grupoLabel: 'N2',
  },
  7: {
    quemOpera: 'Somente Admin ou Superadmin (com autenticação recente)',
    quemAprova: 'Superadmin com ciência e senha publicada, ou devolve para Validação',
    objetivo: 'Revisar o painel consolidado e os pareceres de Revisão e Validação para publicar ou devolver com justificativa (mín. 10 caracteres).',
    saida: 'Publica o resultado oficial na etapa Publicação (ou devolve para Validação)',
    grupoLabel: 'PUBLICACAO',
  },
  8: {
    quemOpera: 'Analista redige rascunho · Somente Superadmin/Admin aprova envio',
    quemAprova: 'Aprovação explícita enfileira o envio da devolutiva por e-mail',
    objetivo: 'Resultado visível no Ranking e Painel de Empresas; equipe prepara e aprova a devolutiva padronizada da startup.',
    saida: 'Fluxo concluído · Histórico preservado e nova revisão possível no futuro',
    grupoLabel: 'PUBLICACAO',
  },
};

const DETALHE_BLOCO_REV: Record<string, string> = {
  Cadastro: 'CNPJ/CPF, nome, razão social, responsável, contato e endereço completo.',
  Registro: 'Protocolo, data de abertura, situação cadastral na Receita, porte, natureza e LGPD.',
  'Classificação': 'Vertical primária (V1–V6/ADJ/OUT), secundária, encaixe no B1 e justificativa do enquadramento.',
  'Reunião': 'Data, horário de início/término, duração, presença do decisor e convidados.',
  Coleta: 'Conferência dos 6 itens documentais (100 pontos no total) e respectivas marcações.',
  Perguntas: 'Respostas de N1 e N2, fontes consultadas, força das evidências e justificativas acima da nota 3.',
  Resultado: 'Notas de Maturidade, Alinhamento e Prontidão, corte 60 pts, faixa de coerência e trilha DISEC.',
  Resumo: 'Consolidação de todos os blocos marcados como Conferido ou Ajuste + parecer final.',
  Painel: 'Visão consolidada do painel analítico completo com gráficos dos 3 pilares e prioridades.',
  'Revisão': 'Parecer integral registrado pelo revisor anterior e eventuais apontamentos abertos.',
};

const INFO_DEVOLUTIVA = [
  { id: 'resultado', titulo: '1. Resultado', desc: 'Trilha oficial (Converter, Desenvolver, Conectar ou Nutrir) e versão do método DISEC.' },
  { id: 'fortes', titulo: '2. Pontos fortes', desc: `Critérios com nota 4 ou 5 seguindo o modelo: "${MODELOS.forte}"` },
  { id: 'falta', titulo: '3. O que falta para a próxima trilha', desc: `Lacuna no pilar mais fraco e próximo nível das âncoras: "${MODELOS.medio}"` },
  { id: 'plano', titulo: '4. Plano de 30, 60 e 90 dias', desc: 'Foco e entrega esperada para os próximos 30, 60 e 90 dias conforme o diagnóstico.' },
  { id: 'contestar', titulo: '5. Como contestar a avaliação', desc: MODELOS.contestar },
];

const METODO_PADRAO_EXPLORACAO: MetodoDisec = metodoVersao2026122(metodoComAncorasCompletas(defaultMethod));
const ENQ_INICIAL: Enquadramento = { primaryVertical: '', secondaryVerticals: [], verticalFit: '', verticalReason: '' };
const PILARES_N2: ReadonlyArray<{ id: Pilar; rot: string }> = [
  { id: 'maturity', rot: 'Maturidade (A1–A5)' },
  { id: 'alignment', rot: 'Alinhamento (B1–B5)' },
  { id: 'readiness', rot: 'Prontidão (C1–C3)' },
];
const ESTADOS_COLETA: ReadonlyArray<{ k: EstadoColeta; label: string }> = [
  { k: 'ok', label: 'Entregue (100%)' },
  { k: 'pa', label: 'Parcial (50%)' },
  { k: 'no', label: 'Não entregue (0%)' },
];

export function ModalExplorarFase({ etapaInicial, todas, agora, configPrazos, aoFechar, aoAbrirReal }: Props): ReactElement {
  const [etapaAtiva, setEtapaAtiva] = useState<EtapaId>(etapaInicial);
  const [metodo, setMetodo] = useState<MetodoDisec>(METODO_PADRAO_EXPLORACAO);
  const topoRef = useRef<HTMLDivElement>(null);

  // Tenta carregar a versão mais recente ativa no banco (sem erro caso esteja em prévia/offline).
  useEffect(() => {
    const api = window.adtisApiReal;
    if (!api) return;
    let vivo = true;
    api
      .request<{ items?: Array<{ version: number; config: MetodoDisec }> }>('/api/disec/methods')
      .then((res) => {
        if (!vivo || !Array.isArray(res?.items) || !res.items.length) return;
        const maisRecente = res.items.reduce((a, b) => (b.version > a.version ? b : a));
        if (maisRecente?.config && isMeta4(maisRecente.config)) {
          setMetodo(maisRecente.config);
        }
      })
      .catch(() => undefined);
    return () => {
      vivo = false;
    };
  }, []);

  // Estado local de simulação — Fase 1 (Dados)
  const [origemDados, setOrigemDados] = useState<OrigemId>('manual');
  const [camposSim, setCamposSim] = useState<Campos>({});
  const [conferidosSim, setConferidosSim] = useState<ChaveCampo[]>([]);

  // Estado local de simulação — Fase 2 (N1)
  const [faseN1, setFaseN1] = useState<1 | 2 | 3 | 4>(2);
  const [notasN1, setNotasN1] = useState<NotaCriterio[]>(() => notasIniciais(METODO_PADRAO_EXPLORACAO));
  const [enqN1, setEnqN1] = useState<Enquadramento>(ENQ_INICIAL);
  const [perguntasN1, setPerguntasN1] = useState<Record<string, string[]>>({});

  // Estado local de simulação — Fase 3 (Agenda)
  const [diaSimulado, setDiaSimulado] = useState<string>(() => isoDia(agora));
  const [horaSimulada, setHoraSimulada] = useState<string>(HORARIOS_BASE[2]);

  // Estado local de simulação — Fase 4 (N2 · DISEC)
  const [subN2, setSubN2] = useState<0 | 1 | 2 | 3>(2);
  const [pilarN2, setPilarN2] = useState<Pilar>('alignment');
  const [decisorN2, setDecisorN2] = useState(false);
  const [convidadosN2, setConvidadosN2] = useState('');
  const [inicioN2, setInicioN2] = useState('10:00');
  const [terminoN2, setTerminoN2] = useState('11:00');
  const [coletaN2, setColetaN2] = useState<Coleta>({});
  const [notasN2, setNotasN2] = useState<NotaCriterio[]>(() => notasIniciais(METODO_PADRAO_EXPLORACAO));
  const [enqN2, setEnqN2] = useState<Enquadramento>(ENQ_INICIAL);
  const [perguntasN2, setPerguntasN2] = useState<Record<string, string[]>>({});
  const [prioN2, setPrioN2] = useState<'' | 'A' | 'B' | 'C'>('');
  const [fortesN2, setFortesN2] = useState('');
  const [limitesN2, setLimitesN2] = useState('');

  // Estado local — Fases 5 e 6 (Revisão / Validação)
  const [blocoRev, setBlocoRev] = useState(0);
  const [blocoVal, setBlocoVal] = useState(0);

  const limparSimulacao = () => {
    setCamposSim({});
    setConferidosSim([]);
    setNotasN1(notasIniciais(metodo));
    setEnqN1(ENQ_INICIAL);
    setPerguntasN1({});
    setColetaN2({});
    setNotasN2(notasIniciais(metodo));
    setEnqN2(ENQ_INICIAL);
    setPerguntasN2({});
    setPrioN2('');
    setDecisorN2(false);
    setConvidadosN2('');
    setFortesN2('');
    setLimitesN2('');
  };

  const info = etapa(etapaAtiva);
  const resumo = RESUMO_ETAPA[etapaAtiva];
  const grupoPrazo = GRUPO_DA_ETAPA[etapaAtiva];
  const diasPrazo = grupoPrazo ? configPrazos.dias[grupoPrazo] : configPrazos.dias.DADOS;
  const reaisDaFase = useMemo(() => todas.filter((l) => l.etapa === etapaAtiva), [todas, etapaAtiva]);

  const criteriosN1 = useMemo(() => phaseCriteria(metodo, 'desk'), [metodo]);
  const alinhamentoN1 = useMemo(() => criteriosN1.filter((c) => c.pillar === 'alignment' && c.id !== 'vertical'), [criteriosN1]);
  const maturidadeN1 = useMemo(() => criteriosN1.filter((c) => c.pillar === 'maturity'), [criteriosN1]);
  const verticalN1 = useMemo(() => criteriosN1.filter((c) => c.id === 'vertical'), [criteriosN1]);

  const mudarNotaN1 = (id: string, p: Partial<NotaCriterio>) => {
    setNotasN1((ns) => ns.map((x) => (x.id === id ? { ...x, ...p } : x)));
  };
  const mudarNotaN2 = (id: string, p: Partial<NotaCriterio>) => {
    setNotasN2((ns) => ns.map((x) => (x.id === id ? { ...x, ...p } : x)));
  };

  const notasN1Prev = useDeferredValue(notasN1);
  const enqN1Prev = useDeferredValue(enqN1);
  const notasN2Prev = useDeferredValue(notasN2);
  const enqN2Prev = useDeferredValue(enqN2);

  const previaN1: { res?: ResultadoPreliminar; erro?: string } = useMemo(() => {
    const payload: PayloadDisec = {
      scores: notasN1Prev,
      phase: 'desk',
      priority: '',
      primaryVertical: enqN1Prev.primaryVertical,
      secondaryVerticals: enqN1Prev.secondaryVerticals,
      verticalFit: enqN1Prev.verticalFit,
      verticalReason: enqN1Prev.verticalReason,
      interviewDate: '',
      participants: '',
      strengths: '',
      limitations: '',
    };
    try {
      return { res: calculatePreliminary(payload, metodo) };
    } catch (e) {
      return { erro: e instanceof Error ? e.message : 'Revise os campos.' };
    }
  }, [notasN1Prev, enqN1Prev, metodo]);

  const resultadoN2: { res?: ResultadoDisec; erro?: string } = useMemo(() => {
    const payload: PayloadDisec = {
      scores: notasN2Prev,
      phase: 'interview',
      priority: prioN2,
      primaryVertical: enqN2Prev.primaryVertical,
      secondaryVerticals: enqN2Prev.secondaryVerticals,
      verticalFit: enqN2Prev.verticalFit,
      verticalReason: enqN2Prev.verticalReason,
      interviewDate: isoDia(agora),
      participants: convidadosN2,
      strengths: fortesN2,
      limitations: limitesN2,
    };
    try {
      return { res: calculateAssessment(payload, metodo) };
    } catch (e) {
      return { erro: e instanceof Error ? e.message : 'Revise os campos da entrevista.' };
    }
  }, [notasN2Prev, enqN2Prev, prioN2, agora, convidadosN2, fortesN2, limitesN2, metodo]);

  const liberaSimulada = useMemo(() => {
    const [h, m] = horaSimulada.split(':').map(Number);
    const dt = new Date(2000, 0, 1, h - 1, m || 0);
    return `${pad(dt.getHours())}:${pad(dt.getMinutes())}`;
  }, [horaSimulada]);

  const irCriterioN1 = (id: string) => {
    if (id === 'vertical') setFaseN1(3);
    topoRef.current?.querySelector(`[data-crit="${id}"]`)?.scrollIntoView({ behavior: 'smooth', block: 'start' });
  };

  const renderDados = () => {
    const orig = ORIGENS[origemDados];
    const prog = progressoDados(camposSim, orig.recebe, conferidosSim, agora);
    const mud = (k: ChaveCampo, val: string) => setCamposSim((c) => ({ ...c, [k]: val }));
    const conf = (k: ChaveCampo) =>
      setConferidosSim((xs) => (xs.includes(k) ? xs.filter((x) => x !== k) : [...xs, k]));
    const sit = String(camposSim.situacao ?? '');
    const sitNaoAtiva = Boolean(sit && sit !== 'Ativa');
    const segmentos = segmentosDoSetor(String(camposSim.setor ?? ''));

    return (
      <div className="exp-sec">
        <div className="exp-subtabs" role="tablist" aria-label="Origem do cadastro">
          {(['manual', 'form', 'import'] as const).map((id) => (
            <button key={id} type="button" role="tab" aria-selected={origemDados === id} className={origemDados === id ? 'on' : ''} onClick={() => setOrigemDados(id)}>
              {ORIGENS[id].curto}
            </button>
          ))}
        </div>

        <div className="dnote" style={{ ['--c' as string]: info.cor }}>
          <span className="tg">{orig.nome} · Progresso simulado {prog.feitos}/{prog.total} ({prog.pct}%)</span>
          <p>{orig.desc}</p>
        </div>

        {sitNaoAtiva && (
          <div className="dnote" style={{ borderColor: '#f3c6c0', background: '#fff5f5' }}>
            <span className="tg" style={cor('#b42318')}>Situação cadastral {sit}</span>
            <p>O analista precisa registrar justificativa com pelo menos 10 caracteres antes de concluir para a N1.</p>
          </div>
        )}

        <div className="exp-groups">
          {GRUPOS_DADOS.map(([titulo, chaves]) => (
            <div key={titulo} className="grp">
              <div className="gh">
                <div>
                  <h4>{titulo}</h4>
                  <small>Mesmos campos e validações da tela oficial</small>
                </div>
              </div>
              <div className="gb gg c2">
                {chaves.map((k) => {
                  const def = CAMPOS.find((c) => c.k === k);
                  const rot = ROTULOS[k];
                  const val = String(camposSim[k] ?? '');
                  const ok = campoValido(k, val, camposSim, agora);
                  const recebido = orig.recebe.includes(k);
                  const estaConf = conferidosSim.includes(k);
                  return (
                    <div key={k} className={`fld2 ${rot.w ? 'w' : ''} ${val && !ok ? 'bad' : ''}`}>
                      <div className="lb">
                        <label>{rot.l}</label>
                        {recebido ? (
                          <button type="button" className={`bd ${estaConf ? 'ok' : 'cf'}`} onClick={() => conf(k)}>
                            {estaConf ? 'Conferido ✓' : 'Conferir'}
                          </button>
                        ) : (
                          <span className={`bd ${def?.r ? 'rq' : 'op'}`}>{def?.r ? 'Obrigatório' : 'Opcional'}</span>
                        )}
                      </div>
                      {k === 'situacao' ? (
                        <select value={val} onChange={(e) => mud(k, e.target.value)}>
                          <option value="">Selecione</option>
                          {SITUACOES.map((s) => (
                            <option key={s} value={s}>{s}</option>
                          ))}
                        </select>
                      ) : k === 'porte' ? (
                        <select value={val} onChange={(e) => mud(k, e.target.value)}>
                          <option value="">Selecione</option>
                          {PORTES.map((p) => (
                            <option key={p} value={p}>{p}</option>
                          ))}
                        </select>
                      ) : k === 'setor' ? (
                        <select value={val} onChange={(e) => setCamposSim((c) => ({ ...c, setor: e.target.value, segmento: '' }))}>
                          <option value="">Selecione</option>
                          {SETORES.map((s) => (
                            <option key={s} value={s}>{s}</option>
                          ))}
                        </select>
                      ) : k === 'segmento' ? (
                        <select value={val} disabled={!camposSim.setor} onChange={(e) => mud(k, e.target.value)}>
                          <option value="">{camposSim.setor ? 'Selecione' : 'Escolha o setor antes'}</option>
                          {segmentos.map((s) => (
                            <option key={s} value={s}>{s}</option>
                          ))}
                        </select>
                      ) : k === 'uf' ? (
                        <select value={val} onChange={(e) => mud(k, e.target.value)}>
                          <option value="">Selecione</option>
                          {UFS.map((u) => (
                            <option key={u} value={u}>{u}</option>
                          ))}
                        </select>
                      ) : k === 'lgpd' ? (
                        <label className="dsc-lgpd">
                          <input type="checkbox" checked={val === LGPD_CONFIRMADO} onChange={(e) => mud(k, e.target.checked ? LGPD_CONFIRMADO : '')} />
                          <span>A empresa conhece e autorizou o tratamento dos dados (LGPD).</span>
                        </label>
                      ) : k === 'just' ? (
                        <textarea rows={2} placeholder={rot.ph} value={val} onChange={(e) => mud(k, e.target.value)} />
                      ) : (
                        <input placeholder={rot.ph ?? ''} value={val} onChange={(e) => mud(k, e.target.value)} />
                      )}
                    </div>
                  );
                })}
              </div>
            </div>
          ))}
        </div>
      </div>
    );
  };

  const renderN1 = () => {
    const itemIdx = (c: (typeof criteriosN1)[number]) => {
      const s = notasN1.find((x) => x.id === c.id);
      const ok = s?.value != null && (s.value <= metodo.evidenceAboveScore || s.evidence.trim().length > 0);
      return { id: c.id, code: c.code, nome: c.name, nota: s?.value ?? null, ok, pendente: c.required && !ok };
    };
    const countF2 = notasN1.filter((n) => [...alinhamentoN1, ...maturidadeN1].some((c) => c.id === n.id) && n.value != null).length;
    const fasesMeta = [
      { n: 1 as const, titulo: 'Entenda', sub: 'como avaliamos e guia', status: 'Leitura', ok: true },
      { n: 2 as const, titulo: 'Perguntas', sub: 'pesquisa B3, B5 e A1–A5', status: `${countF2}/${alinhamentoN1.length + maturidadeN1.length}`, ok: countF2 >= 2 },
      { n: 3 as const, titulo: 'Verticais', sub: 'enquadramento e B1', status: enqN1.primaryVertical || 'Pendente', ok: Boolean(enqN1.primaryVertical) },
      { n: 4 as const, titulo: 'Resultado', sub: 'nota e trilha preliminares', status: previaN1.res?.route ?? 'Prévia', ok: Boolean(previaN1.res?.complete) },
    ];

    return (
      <div className="exp-sec">
        <FasesN1 fases={fasesMeta} atual={faseN1} ir={(n) => setFaseN1(n)}>
          {faseN1 === 2 && (
            <IndiceCriterios
              grupos={[
                { titulo: 'Alinhamento', itens: alinhamentoN1.map(itemIdx) },
                { titulo: 'Maturidade', itens: maturidadeN1.map(itemIdx) },
              ]}
              ir={irCriterioN1}
            />
          )}
        </FasesN1>

        {faseN1 === 1 && (
          <>
            <GuiaTriagem />
            <ComoAvaliamos />
            <MapaCriterios metodo={metodo} criterios={criteriosN1} faseDe={(c) => (c.id === 'vertical' ? 'F3 · Verticais' : 'F2 · Perguntas')} />
          </>
        )}

        {faseN1 === 2 && (
          <>
            <div className="grp">
              <div className="gh">
                <div>
                  <h4>Alinhamento ao DISEC · B3 e B5 na mesa</h4>
                  <small>corte {CORTE} · B1 na F3 · B2 e B4 na entrevista</small>
                </div>
              </div>
              <div className="gb">
                <Dica titulo="Alinhamento mede o quanto a empresa conversa com o Distrito.">
                  B3 (impacto no SUS) e B5 (território) são obrigatórios na N1. Responda as perguntas de apoio, expanda o aprofundamento opcional se desejar e marque a nota de 1 a 5.
                </Dica>
                <ListaCriterios metodo={metodo} criterios={alinhamentoN1} notas={notasN1} mudarNota={mudarNotaN1} enquadramento={enqN1} fase="desk" perguntas={perguntasN1} mudarPerguntas={(id, rs) => setPerguntasN1((p) => ({ ...p, [id]: rs }))} />
              </div>
            </div>
            <div className="grp">
              <div className="gh">
                <div>
                  <h4>Maturidade · o que a mesa permitir (A1–A5)</h4>
                  <small>o que não souber fica em branco (não vale zero)</small>
                </div>
              </div>
              <div className="gb">
                <ListaCriterios metodo={metodo} criterios={maturidadeN1} notas={notasN1} mudarNota={mudarNotaN1} enquadramento={enqN1} fase="desk" perguntas={perguntasN1} mudarPerguntas={(id, rs) => setPerguntasN1((p) => ({ ...p, [id]: rs }))} />
              </div>
            </div>
          </>
        )}

        {faseN1 === 3 && (
          <>
            <EnquadramentoVertical e={enqN1} mudar={(p) => setEnqN1((x) => ({ ...x, ...p }))} metodo={metodo} />
            <div className="grp">
              <div className="gh">
                <div>
                  <h4>B1 · Aderência às verticais</h4>
                  <small>obrigatório na N1</small>
                </div>
              </div>
              <div className="gb">
                <ListaCriterios metodo={metodo} criterios={verticalN1} notas={notasN1} mudarNota={mudarNotaN1} enquadramento={enqN1} fase="desk" perguntas={perguntasN1} mudarPerguntas={(id, rs) => setPerguntasN1((p) => ({ ...p, [id]: rs }))} />
              </div>
            </div>
          </>
        )}

        {faseN1 === 4 && (
          <ResultadoN1 metodo={metodo} criterios={criteriosN1} notas={notasN1} enq={enqN1} pre={previaN1.res} erro={previaN1.erro} ir={(n) => setFaseN1(n)} />
        )}
      </div>
    );
  };

  const renderAgenda = () => {
    const hoje = new Date(agora.getFullYear(), agora.getMonth(), agora.getDate());
    const y = hoje.getFullYear();
    const mo = hoje.getMonth();
    const nd = new Date(y, mo + 1, 0).getDate();
    const lead = new Date(y, mo, 1).getDay();
    const celulas: ReactElement[] = [];
    for (let i = 0; i < lead; i++) celulas.push(<i key={`v${i}`} />);
    for (let dd = 1; dd <= nd; dd++) {
      const t = new Date(y, mo, dd);
      const iso = isoDia(t);
      const g = t.getDay();
      const fim = g === 0 || g === 6;
      const fe = feriado(t);
      const antes = t < hoje;
      const n = todas.filter((x) => x.fluxo.data.reuniao?.data === iso).length;
      celulas.push(
        <button
          key={iso}
          type="button"
          className={`cd ${diaSimulado === iso ? 'on' : ''} ${fim ? 'we' : ''} ${fe ? 'fe' : ''} ${iso === isoDia(hoje) ? 'hj' : ''} ${antes ? 'ps' : ''}`}
          disabled={antes || fim || !!fe}
          onClick={() => setDiaSimulado(iso)}
        >
          <b>{dd}</b>
          <em>{fe || (fim ? 'fim de sem.' : n ? `${n} agend.` : 'livre')}</em>
        </button>,
      );
    }

    return (
      <div className="exp-sec">
        <div className="dnote">
          <span className="tg">Regra oficial de liberação da N2 (simulação local, nada é gravado)</span>
          <p>Ao agendar uma reunião para um dia útil e horário, a etapa N2 · DISEC é liberada automaticamente exatamente 1 hora antes do início.</p>
        </div>
        <div className="exp-agenda-grid">
          <div>
            <div className="lbl">
              Calendário real de {MESES[mo]} {y}
            </div>
            <div className="cwk">
              {SEMANA_CURTA.map((w) => (
                <small key={w}>{w}</small>
              ))}
            </div>
            <div className="cal">{celulas}</div>
          </div>
          <div>
            <div className="lbl">Horários padrão da agenda</div>
            <div className="hrs" style={{ gridTemplateColumns: 'repeat(3, minmax(0, 1fr))' }}>
              {HORARIOS_BASE.map((h) => (
                <button key={h} type="button" className={horaSimulada === h ? 'on' : ''} onClick={() => setHoraSimulada(h)}>
                  {h}
                </button>
              ))}
            </div>
            <div className="dnote" style={{ marginTop: 12 }}>
              <span className="tg">Simulação de horário selecionado</span>
              <p>
                Reunião em <b>{diaSimulado}</b> às <b>{horaSimulada}</b> → a N2 · DISEC liberaria às <b>{liberaSimulada}</b>.
              </p>
            </div>
          </div>
        </div>
      </div>
    );
  };

  const renderN2 = () => {
    const csPilar = metodo.criteria.filter((c) => c.pillar === pilarN2);
    const confirmarN2 = csPilar.filter((c) => CONFIRMAR_NA_REUNIAO[c.id as keyof typeof CONFIRMAR_NA_REUNIAO]);
    const marcaColeta = (k: string, st: EstadoColeta) =>
      setColetaN2((cur) => ({ ...cur, [k]: { ...(cur[k] ?? {}), st } }));
    const ptsColeta = COLETA.reduce((sum, [k, , w]) => {
      const st = coletaN2[k]?.st;
      return sum + (st === 'ok' ? w : st === 'pa' ? w * 0.5 : 0);
    }, 0);

    return (
      <div className="exp-sec">
        <div className="exp-subtabs" role="tablist" aria-label="Passos da N2 DISEC">
          {PASSOS_N2.map((lab, idx) => (
            <button key={lab} type="button" role="tab" aria-selected={subN2 === idx} className={subN2 === idx ? 'on' : ''} onClick={() => setSubN2(idx as 0 | 1 | 2 | 3)}>
              {idx + 1}. {lab}
            </button>
          ))}
        </div>

        {subN2 === 0 && (
          <div className="grp">
            <div className="gh">
              <div>
                <h4>Inicialização da entrevista N2 · DISEC</h4>
                <small>Abertura, presença do decisor e horários reais da reunião</small>
              </div>
            </div>
            <div className="gb gg c2">
              <div className="fld2 w">
                <label className="dsc-lgpd">
                  <input type="checkbox" checked={decisorN2} onChange={(e) => setDecisorN2(e.target.checked)} />
                  <span>O decisor da startup está presente nesta reunião de entrevista.</span>
                </label>
              </div>
              <div className="fld2 w">
                <div className="lb"><label>Participantes / Convidados</label><span className="bd op">Opcional</span></div>
                <input placeholder="Ex.: CEO, CTO, representante da âncora" value={convidadosN2} onChange={(e) => setConvidadosN2(e.target.value)} />
              </div>
              <div className="fld2">
                <div className="lb"><label>Início</label></div>
                <input value={inicioN2} onChange={(e) => setInicioN2(e.target.value)} />
              </div>
              <div className="fld2">
                <div className="lb"><label>Término</label></div>
                <input value={terminoN2} onChange={(e) => setTerminoN2(e.target.value)} />
              </div>
            </div>
          </div>
        )}

        {subN2 === 1 && (
          <div className="grp">
            <div className="gh">
              <div>
                <h4>Coleta documental da N2 — {Math.round(ptsColeta)} / 100 pontos</h4>
                <small>Marcações: {COLETA_MARCAS.map(([l]) => l).join(' · ')}</small>
              </div>
            </div>
            <div className="gb">
              <div className="exp-table">
                <div className="exp-tr hd">
                  <span>Item documental (peso)</span>
                  <span>Situação na reunião</span>
                </div>
                {COLETA.map(([k, label, pts]) => {
                  const st = coletaN2[k]?.st;
                  return (
                    <div key={k} className="exp-tr">
                      <span>
                        <b>{label}</b> <small className="exp-note">({pts} pts)</small>
                      </span>
                      <div style={{ display: 'flex', flexWrap: 'wrap', gap: 4 }}>
                        {ESTADOS_COLETA.map((op) => (
                          <button key={op.k} type="button" className={`btn sm ${st === op.k ? 'dk' : ''}`} onClick={() => marcaColeta(k, op.k)}>
                            {op.label}
                          </button>
                        ))}
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>
          </div>
        )}

        {subN2 === 2 && (
          <div className="exp-stack">
            <div className="exp-subtabs" role="tablist" aria-label="Pilares da entrevista N2">
              {PILARES_N2.map((p) => (
                <button key={p.id} type="button" role="tab" aria-selected={pilarN2 === p.id} className={pilarN2 === p.id ? 'on' : ''} onClick={() => setPilarN2(p.id)}>
                  {p.rot}
                </button>
              ))}
            </div>
            {pilarN2 === 'alignment' && <EnquadramentoVertical e={enqN2} mudar={(p) => setEnqN2((x) => ({ ...x, ...p }))} metodo={metodo} />}
            {confirmarN2.length > 0 && (
              <div className="n2hint" data-confirmar-reuniao>
                <b>Pontos a confirmar na reunião ({PILARES_N2.find((p) => p.id === pilarN2)?.rot}):</b>
                <ul style={{ margin: '4px 0 0 18px' }}>
                  {confirmarN2.map((c) => (
                    <li key={c.id}>
                      {c.code} · {CONFIRMAR_NA_REUNIAO[c.id as keyof typeof CONFIRMAR_NA_REUNIAO]}
                    </li>
                  ))}
                </ul>
              </div>
            )}
            <ListaCriterios metodo={metodo} criterios={csPilar} notas={notasN2} mudarNota={mudarNotaN2} enquadramento={enqN2} fase="interview" perguntas={perguntasN2} mudarPerguntas={(id, rs) => setPerguntasN2((p) => ({ ...p, [id]: rs }))} />
          </div>
        )}

        {subN2 === 3 && (
          <div className="exp-stack">
            <div className="grp">
              <div className="gh">
                <div>
                  <h4>Prioridade, síntese e resultado oficial DISEC</h4>
                  <small>Corte {CORTE} em Maturidade e Alinhamento · Prontidão ordena o ranking</small>
                </div>
              </div>
              <div className="gb gg c2">
                <div className="fld2 w">
                  <div className="lb"><label>Prioridade atribuída pelo analista</label><span className="bd op">Não automática</span></div>
                  <div style={{ display: 'flex', gap: 8 }}>
                    {(['A', 'B', 'C'] as const).map((p) => (
                      <button key={p} type="button" className={`btn ${prioN2 === p ? 'dk' : ''}`} onClick={() => setPrioN2((cur) => (cur === p ? '' : p))}>
                        Prioridade {p}
                      </button>
                    ))}
                  </div>
                </div>
                <div className="fld2">
                  <div className="lb"><label>Pontos fortes</label></div>
                  <textarea rows={2} placeholder="Principais evidências positivas" value={fortesN2} onChange={(e) => setFortesN2(e.target.value)} />
                </div>
                <div className="fld2">
                  <div className="lb"><label>Limitações / Riscos</label></div>
                  <textarea rows={2} placeholder="Lacunas observadas na entrevista" value={limitesN2} onChange={(e) => setLimitesN2(e.target.value)} />
                </div>
              </div>
            </div>
            <div className="dnote">
              <span className="tg">Cálculo ao vivo ({PASSOS_CALCULO.length} passos)</span>
              {resultadoN2.erro ? (
                <p style={{ color: '#b42318' }}>{resultadoN2.erro}</p>
              ) : resultadoN2.res ? (
                <p>
                  Trilha: <b>{trilhaDe(metodo, resultadoN2.res.notes.maturity, resultadoN2.res.notes.alignment) || resultadoN2.res.status}</b> · Nota final: <b>{fm1(resultadoN2.res.final)}</b> ·
                  Maturidade <b>{fm1(resultadoN2.res.notes.maturity)}</b> · Alinhamento <b>{fm1(resultadoN2.res.notes.alignment)}</b> ·
                  Prontidão <b>{fm1(resultadoN2.res.notes.readiness)}</b>
                </p>
              ) : null}
            </div>
          </div>
        )}
      </div>
    );
  };

  const renderRevisaoOuValidacao = (validacao: boolean) => {
    const nomes = validacao ? BLOCOS_VALIDACAO_NOMES : BLOCOS_REVISAO_NOMES;
    const idxAtivo = validacao ? blocoVal : blocoRev;
    const setIdx = validacao ? setBlocoVal : setBlocoRev;
    const atual = nomes[idxAtivo] ?? nomes[0];
    return (
      <div className="exp-sec">
        <div className="dnote">
          <span className="tg">{validacao ? 'Segregação obrigatória de função' : 'Conferência passo a passo (7 blocos + Resumo)'}</span>
          <p>
            {validacao
              ? 'Quem concluiu a Revisão fica impedido pelo banco e pela tela de validar a mesma análise. Exige parecer ≥ 10 caracteres e termo de ciência.'
              : 'Cada bloco deve ser marcado como “Conferido” ou “Precisa de ajuste” (com comentário obrigatório) antes de concluir com o parecer final.'}
          </p>
        </div>
        <div className="exp-subtabs" role="tablist" aria-label={validacao ? 'Blocos da validação' : 'Blocos da revisão'}>
          {nomes.map((n, idx) => (
            <button key={n} type="button" role="tab" aria-selected={idxAtivo === idx} className={idxAtivo === idx ? 'on' : ''} onClick={() => setIdx(idx)}>
              {idx + 1}. {n}
            </button>
          ))}
        </div>
        <div className="exp-rule-box" style={{ minHeight: 96 }}>
          <b>
            Bloco {idxAtivo + 1}: {atual}
          </b>
          <p>{DETALHE_BLOCO_REV[atual] ?? 'Conferência dos dados, marcações e consistência desta seção.'}</p>
        </div>
      </div>
    );
  };

  const renderConfirmacao = () => (
    <div className="exp-sec">
      <div className="exp-rules-grid">
        <div className="exp-rule-box">
          <b>Quem decide</b>
          <p>Exclusivo para Admin ou Superadmin atribuído com permissão evaluation.approve e confirmação de senha recente.</p>
        </div>
        <div className="exp-rule-box">
          <b>Painel e pareceres exibidos</b>
          <p>Faixa de recomendação vs corte de {CORTE} pts, resumo de ajustes da Revisão/Validação, Painel DISEC completo e os dois pareceres anteriores.</p>
        </div>
        <div className="exp-rule-box">
          <b>Aprovar e publicar</b>
          <p>Exige marcar o termo de ciência e informar sua senha atual para gravar a publicação oficial no banco.</p>
        </div>
        <div className="exp-rule-box warn">
          <b>Não publicar (devolução)</b>
          <p>Exige motivo escrito (mínimo 10 caracteres) e devolve a startup automaticamente para a etapa Validação.</p>
        </div>
      </div>
    </div>
  );

  const renderPublicacao = () => (
    <div className="exp-sec">
      <div className="exp-rules-grid">
        <div className="exp-rule-box">
          <b>Visibilidade na plataforma</b>
          <p>Ao entrar em Publicação, a nota oficial e a trilha DISEC passam a figurar no Ranking Geral e no Painel de Empresas.</p>
        </div>
        <div className="exp-rule-box">
          <b>Fluxo da Devolutiva</b>
          <p>Salvar rascunho não envia e-mail. Somente após revisão e aprovação explícita do Superadmin o envio entra na fila institucional.</p>
        </div>
      </div>
      <div className="exp-grp">
        <h4>Estrutura padrão da Devolutiva gerada pelo sistema</h4>
        <div className="exp-stack">
          {INFO_DEVOLUTIVA.map((s) => (
            <div key={s.id} className="exp-rule-box">
              <b>{s.titulo}</b>
              <p>{s.desc}</p>
            </div>
          ))}
        </div>
      </div>
    </div>
  );

  const renderConteudo = () => {
    switch (etapaAtiva) {
      case 1:
        return renderDados();
      case 2:
        return renderN1();
      case 3:
        return renderAgenda();
      case 4:
        return renderN2();
      case 5:
        return renderRevisaoOuValidacao(false);
      case 6:
        return renderRevisaoOuValidacao(true);
      case 7:
        return renderConfirmacao();
      case 8:
        return renderPublicacao();
    }
  };

  return (
    <Modal aoFechar={aoFechar} className={`mc dm n2m exp-m ${etapaAtiva === 2 ? 'n1m' : ''}`} rotulo={`Explorar fase ${info.nome}`}>
      <div className="mh" style={cor(info.cor)}>
        <small>MODO INSPEÇÃO SUPERADMIN · VISÃO DAS EMPRESAS · NADA É GRAVADO NO BANCO</small>
        <h3>
          Fase {etapaAtiva} de {ETAPAS.length} · {info.nome}
        </h3>
        <p>{info.descricao} · {resumo.objetivo}</p>

        <div className="exp-nav" role="navigation" aria-label="Navegação entre as 8 fases">
          {ETAPAS.map((e) => {
            const count = todas.filter((l) => l.etapa === e.id).length;
            return (
              <button
                key={e.id}
                type="button"
                data-exp-nav={e.id}
                aria-current={etapaAtiva === e.id ? 'step' : undefined}
                className={`exp-nav-btn ${etapaAtiva === e.id ? 'on' : ''}`}
                style={cor(e.cor)}
                onClick={() => setEtapaAtiva(e.id)}
              >
                <span className="exp-nav-num">{e.id}</span>
                <b>{e.nome}</b>
                <em>{count}</em>
              </button>
            );
          })}
        </div>
      </div>

      <div className="mb" ref={topoRef}>
        <div className="exp-meta">
          <div>
            <small>Quem opera</small>
            <b>{resumo.quemOpera}</b>
          </div>
          <div>
            <small>Avanço / Aprovação</small>
            <b>{resumo.quemAprova}</b>
          </div>
          <div>
            <small>Prazo configurado ({resumo.grupoLabel})</small>
            <b>{diasPrazo} dias úteis</b>
          </div>
          <div>
            <small>Próximo passo</small>
            <b>{resumo.saida}</b>
          </div>
        </div>

        <div className="exp-real-bar">
          {reaisDaFase.length > 0 ? (
            <>
              <span>Startups reais nesta fase agora ({reaisDaFase.length}):</span>
              {reaisDaFase.slice(0, 6).map((l) => (
                <button
                  key={l.id}
                  type="button"
                  className="btn sm"
                  data-exp-abrir-real={l.id}
                  onClick={() => {
                    aoFechar();
                    aoAbrirReal?.(l);
                  }}
                >
                  Abrir {l.e.n} →
                </button>
              ))}
            </>
          ) : (
            <span>Nenhuma startup real nesta fase no momento. Exibindo a tela oficial idêntica à usada para as empresas (simulação local, sem salvar).</span>
          )}
        </div>

        {renderConteudo()}
      </div>

      <div className="mf">
        <span className="dsum" style={{ flex: 1 }}>
          Simulação Superadmin · Fase {etapaAtiva} de {ETAPAS.length} ({info.nome})
        </span>
        <button type="button" className="btn" data-exp-limpar onClick={limparSimulacao}>
          Limpar simulação
        </button>
        <button type="button" className="btn" data-exp-prev disabled={etapaAtiva <= 1} onClick={() => setEtapaAtiva((e) => Math.max(1, e - 1) as EtapaId)}>
          ← Fase anterior
        </button>
        <button type="button" className="btn dk" data-exp-next disabled={etapaAtiva >= 8} onClick={() => setEtapaAtiva((e) => Math.min(8, e + 1) as EtapaId)}>
          Próxima fase →
        </button>
        <button type="button" className="btn" data-exp-fechar onClick={aoFechar}>
          Fechar
        </button>
      </div>
    </Modal>
  );
}
