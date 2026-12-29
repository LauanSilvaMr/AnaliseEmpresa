import {Resumo} from '../../triagem/Resumo';
/**
 * Revisão (7 blocos + Resumo) e Validação (Painel, 7 blocos com a marcação do revisor, Revisão feita e
 * Resumo). Cada bloco é "Conferido" ou "Precisa de ajuste" (ajuste exige comentário). A Validação é feita
 * por outro analista: quem revisou fica travado e o parecer do validador é obrigatório.
 */
import { TermosDaEtapa } from './TermosDaEtapa';
import { FaltaParaConverter } from './PosMetodoCompleto';
import { useRef, useState, type ReactElement, type ReactNode } from 'react';
import { BLOCOS_REVISAO, BLOCOS_VALIDACAO, COLETA, blocoOk, blocosCompletos, descontoColeta, duracaoMin, formatarDuracao, mediaParticipantes, notaParticipante, pontosItemColeta, totalColeta, type ChaveCampo } from '../../../../../shared/analysis-flow.mjs';
import { BLOCOS_REVISAO_NOMES, BLOCOS_VALIDACAO_NOMES, CORES_ESCALA, CORTE, DIMENSOES, ROTULOS, ROTULOS_ESCALA, VERTICAIS } from '../config';
import { verticalChoices, verticalFits, fillers } from '../../../../../shared/disec-method.mjs';
import { alertasCoerencia } from '../../../../../shared/disec-coherence.mjs';
import { DIFERENCA_MAXIMA_SEM_JUSTIFICATIVA } from '../../../../../shared/disec-suggestion.mjs';
import { composicao, criteriosDe, diaCurto, fm1, iniciais, nomeAnalista, notaFinal, notaPilar } from '../lib';
import { fecharModal, salvarRevisao, salvarValidacao, useCentral } from '../store';
import { segundoOlharObrigatorio } from '../../../../../shared/fluxo-enxuto.mjs';
import { montarParecer } from '../../../../../shared/parecer-curto.mjs';
import { calculateAssessment } from '../../../../../shared/disec-method.mjs';
import type { Blocos, LinhaFila, RevisaoRegistro, ValidacaoRegistro } from '../types';
import { AnRow, Chips, Grp, LinhaDoTempo, Modal, cor } from './Comum';
import { Painel, useDisecLeitura } from './Painel';

const TITULOS_REV = ['Cadastro da empresa', 'Registro e situação cadastral', 'Classificação e verticais', 'Reunião N2 · DISEC', 'Coleta N2', 'Perguntas N2', 'Notas e resultado N2', 'Resumo e conclusão'];
const ORIGEM_REV = ['Dados da N1', 'Dados da N1', 'Dados da N1', 'Dados da N2 DISEC', 'Dados da N2 DISEC', 'Dados da N2 DISEC', 'Dados da N2 DISEC', 'Fechamento'];
const TITULOS_VAL = ['Painel analítico total', 'Cadastro da empresa', 'Registro e situação cadastral', 'Classificação e verticais', 'Reunião N2 · DISEC', 'Coleta N2', 'Perguntas N2', 'Notas e resultado N2', 'Revisão feita pelo analista', 'Resumo e validação'];
const ORIGEM_VAL = ['Todas as etapas', 'Dados da N1', 'Dados da N1', 'Dados da N1', 'Dados da N2 DISEC', 'Dados da N2 DISEC', 'Dados da N2 DISEC', 'Dados da N2 DISEC', 'Etapa anterior', 'Fechamento'];

const estadoBloco = (st?: string, vazio = 'Pendente') => (st === 'ok' ? 'Conferido' : st === 'aj' ? 'Ajuste' : vazio);

export function ModalRevisao({ l, validacao }: { l: LinhaFila; validacao: boolean }): ReactElement {
  const { pessoas, ocupado } = useCentral();
  const f = l.fluxo;
  const V = validacao;
  const NB = V ? BLOCOS_VALIDACAO : BLOCOS_REVISAO;
  const inicial: ValidacaoRegistro = V
    ? { passo: 0, blocos: {}, parecer: '', ciente: false, ...(f.data.validacao ?? {}) }
    : { passo: 0, blocos: {}, parecer: '', ciente: false, ...(f.data.revisao ?? {}) };
  const [r, setR] = useState<ValidacaoRegistro>(inicial);
  const [salvo, setSalvo] = useState(inicial);
  const alterado = r !== salvo;
  const [falhaAoFechar, setFalhaAoFechar] = useState(false);
  const completo = f.data.workflow === '2026.12.4';
  const [vs, setVs] = useState(Math.min(inicial.passo, NB));
  const corpo = useRef<HTMLDivElement>(null);
  const leitura = useDisecLeitura(l.id);
  const { metodo, notas } = leitura;
  const campos = f.data.dados?.campos ?? {};
  const n2 = f.data.n2 ?? null;
  const revisores = f.data.revisao?.analistas ?? [];
  const nomes = (ids: readonly string[]) => ids.map((id) => nomeAnalista(pessoas, id));

  const marcar = (b: Blocos) => setR((x) => ({ ...x, blocos: { ...x.blocos, ...b } }));
  const okb = (i: number) => blocoOk(r.blocos[i]);
  const allok = () => blocosCompletos(r.blocos, NB);
  const semA = f.analysts.length === 0;
  const validadorRevisor = f.analysts.some((id) => revisores.includes(id));
  const vOk = r.parecer.trim().length >= 10 && r.ciente && !validadorRevisor;

  // 5.5 · Revisão seletiva (fluxos da versão nova): o segundo olhar é obrigatório só para Converter, zona de
  // revisão e N2b dispensada; nos demais casos o analista pode pedir.
  const seletiva = !V && f.data.workflow !== '2026.12.4' && Array.isArray(f.data.n1?.pontos);
  const [pedirOlhar, setPedirOlhar] = useState(false);
  const gravar = async (passo: number, concluir: boolean) => {
    const dados: ValidacaoRegistro = passo === r.passo ? r : { ...r, passo };
    setR(dados);
    const ok = await (V ? salvarValidacao(l, dados, concluir) : salvarRevisao(l, dados as RevisaoRegistro, concluir, seletiva ? pedirOlhar : undefined));
    if (ok && !concluir) {
      setSalvo(dados);
      setFalhaAoFechar(false);
    }
    return ok;
  };
  const irPara = (i: number) => {
    setVs(i);
    corpo.current?.scrollTo(0, 0);
  };
  const continuar = async () => {
    if (!okb(vs)) return;
    const passo = Math.max(r.passo, vs + 1);
    if (await gravar(passo, false)) irPara(vs + 1);
  };
  const fechar = async () => {
    if (ocupado) return;
    if (!alterado || await gravar(r.passo, false)) fecharModal();
    else setFalhaAoFechar(true);
  };

  /* ---------------------------------------------------------- blocos */
  const fv = (k: ChaveCampo): ReactNode => {
    const v = String(campos[k] ?? '');
    return v === '' ? <em className="rvx">não informado</em> : v;
  };
  const kv = (ks: readonly ChaveCampo[]) => (
    <div className="rvkv">
      {ks.map((k) => (
        <div key={k} className={ROTULOS[k].w ? 'w' : ''}>
          <small>{ROTULOS[k].l}</small>
          <b>{fv(k)}</b>
        </div>
      ))}
    </div>
  );
  const vc = (c: string | undefined, papel: string) => {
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
      </div>
    );
  };
  const vazio = (
    <div className="dnote">
      <span className="tg" style={cor('#b7791f')}>
        Sem registro
      </span>
      <p>Esta startup não tem registro da N2 DISEC. Marque o bloco para seguir.</p>
    </div>
  );
  const cp = composicao(metodo, notas);
  const pl = leitura.payload;
  const pre = f.data.n1?.preliminar ?? null;

  const BL: Array<() => ReactNode> = [
    () => (
      <>
        <Grp titulo="Identificação" sub="N1">
          {kv(['cnpj', 'nome', 'razao', 'responsavel'])}
        </Grp>
        <Grp titulo="Contato" sub="N1">
          {kv(['contato', 'contato_obs'])}
        </Grp>
        <Grp titulo="Localização" sub="N1">
          {kv(['cep', 'endereco'])}
        </Grp>
      </>
    ),
    () => (
      <>
        <div className="n2sum">
          <div className="n2big">
            <b>{pre ? fm1(pre.alinhamento) : '—'}</b>
            <span>alinhamento preliminar</span>
          </div>
          <div className="n2sb">
            <div className="n2sl">
              <span>
                <span className="dsc-badge">PRELIMINAR</span> Triagem de mesa (N1)
              </span>
              <em>Maturidade {pre ? fm1(pre.maturidade) : '—'} · trilha preliminar {pre?.trilha ?? '—'}</em>
            </div>
            <div className="n2pb">
              <i style={{ width: `${pre?.alinhamento ?? 0}%` }} />
            </div>
          </div>
        </div>
        <Grp titulo="Registro e situação cadastral" sub="Dados">
          {kv(['data_dados', 'doc', 'data_abertura', 'situacao', 'setor', 'segmento', 'just'])}
        </Grp>
      </>
    ),
    () => (
      <>
        <Grp titulo="Verticais DISEC" sub="enquadramento da N1, confirmado na N2 · alimenta o B1">
          <div className="n2vg">
            {vc(pl?.primaryVertical, 'Primária')}
            {vc(pl?.secondaryVerticals?.[0], 'Secundária')}
          </div>
          <p className="rvob">
            {pl?.primaryVertical ? `${verticalChoices.find(([v]) => v === pl.primaryVertical)?.[1] ?? pl.primaryVertical} · encaixe ${verticalFits.find(([v]) => v === pl.verticalFit)?.[1]?.toLowerCase() ?? '—'}` : 'Sem enquadramento registrado.'}
            {pl?.verticalReason ? ` · ${pl.verticalReason}` : ''}
          </p>
          <p className="rvob">Prioridade: {pl?.priority ? pl.priority : 'sem prioridade definida'} (campo do analista; não é automática)</p>
        </Grp>
      </>
    ),
    () => {
      if (!n2) return vazio;
      const reu = f.data.reuniao;
      return (
        <Grp titulo="Reunião N2 · DISEC" sub="time e participantes">
          <div className="rvkv">
            <div>
              <small>Time da reunião</small>
              <b>{n2.time || '—'}</b>
            </div>
            <div>
              <small>Empresa</small>
              <b>{l.e.n}</b>
            </div>
            <div>
              <small>Agendada</small>
              <b>{reu ? `${diaCurto(reu.data)} às ${reu.hora}` : '—'}</b>
            </div>
            <div>
              <small>Início</small>
              <b>{n2.inicio || '—'}</b>
            </div>
            <div>
              <small>Término</small>
              <b>{n2.termino || '—'}</b>
            </div>
            <div>
              <small>Duração</small>
              <b>{formatarDuracao(duracaoMin(n2.inicio, n2.termino))}</b>
            </div>
          </div>
          <div className="n2chips" style={{ marginTop: 12 }}>
            <Chips ids={n2.convidados} pessoas={pessoas} vazio="nenhum participante" />
          </div>
        </Grp>
      );
    },
    () => {
      if (!n2) return vazio;
      const t = totalColeta(n2.coleta);
      const c = (st: string) => COLETA.filter(([k]) => n2.coleta[k]?.st === st).length;
      return (
        <>
          <div className="n2sum">
            <div className="n2big">
              <b>{fm1(t)}</b>
              <span>/ 100 pts</span>
            </div>
            <div className="n2sb">
              <div className="n2sl">
                <span>Pontuação da coleta</span>
                <em>
                  {c('ok')} coletados · {c('pa')} parciais · {c('no')} não apresentados
                </em>
              </div>
              <div className="n2pb">
                <i style={{ width: `${t}%` }} />
              </div>
            </div>
          </div>
          <div className="n2cg">
            {COLETA.map(([k, rot, w]) => {
              const it = n2.coleta[k] ?? {};
              const g = pontosItemColeta(n2.coleta, k, w);
              return (
                <div key={k} className={`n2ci ${it.st ?? ''}`}>
                  <div className="n2ch2">
                    <b>{rot}</b>
                    <span className="n2pts">{w} pts</span>
                  </div>
                  <div className="rvst">
                    {it.st === 'ok' ? 'Coletado' : it.st === 'pa' ? 'Parcial' : it.st === 'no' ? 'Não apresentado' : 'Pendente'} · <b>{fm1(g)} pts</b>
                    {descontoColeta(it) ? <em className="n2dn"> −{descontoColeta(it)}%</em> : null}
                  </div>
                  {(it.tags ?? []).length > 0 && (
                    <div className="rvtg">
                      {(it.tags ?? []).map((tg) => (
                        <span key={tg}>{tg}</span>
                      ))}
                    </div>
                  )}
                  {it.obs && <p className="rvob">{it.obs}</p>}
                </div>
              );
            })}
          </div>
        </>
      );
    },
    () => {
      if (!metodo || !notas.length) return leitura.erro ? <div className="empty">{leitura.erro}</div> : vazio;
      const alertas = leitura.payload ? alertasCoerencia(leitura.payload, metodo, { uf: f.data.dados?.campos?.uf }) : [];
      const bloqueiosCoe = alertas.filter((a) => a.level === 'bloqueio');
      return (
        <>
          {alertas.length > 0 && (
            <div
              className="coe-faixa"
              role="status"
              aria-label="Alertas de coerência"
              style={{
                margin: '0 0 12px',
                padding: '10px 14px',
                borderRadius: 10,
                border: `1px solid ${bloqueiosCoe.length ? '#e9a5a0' : '#f0c36d'}`,
                background: bloqueiosCoe.length ? '#fdf0ef' : '#fff7e6',
                color: '#3d2a00',
                fontSize: 14,
              }}
            >
              <b>Faixa de coerência DISEC</b>
              <ul style={{ margin: '6px 0 0', paddingLeft: 18 }}>
                {alertas.map((a) => (
                  <li key={a.code} data-coerencia={a.code}>
                    <b>{a.level === 'bloqueio' ? 'Bloqueia' : 'Aviso'}</b> · {a.criterion}: {a.message}
                  </li>
                ))}
              </ul>
            </div>
          )}
          {DIMENSOES.map(([k, rot]) => {
            const av = notaPilar(metodo, notas, k);
            return (
              <Grp key={k} titulo={rot} sub={`peso ${metodo.weights[k]}% · nota ${av == null ? '—' : `${fm1(av)} / 100`}`}>
                <div className="rvq3">
                  {criteriosDe(metodo, k).map((c) => {
                    const s = notas.find((x) => x.id === c.id);
                    const v = s?.value ?? null;
                    const quem = fillers.find(([id]) => id === s?.filledBy)?.[1];
                    const sug = s?.suggested ?? null;
                    const divergente = sug != null && v != null && Math.abs(v - sug.value) > DIFERENCA_MAXIMA_SEM_JUSTIFICATIVA;
                    return (
                      <div key={c.id} className="rvqr">
                        <span className="n2qn">{c.code}</span>
                        <p>
                          {c.name}
                          {sug && (
                            <small
                              data-sugestao-comparativo={c.id}
                              style={{ display: 'block', color: divergente ? '#b42318' : '#0f766e', fontWeight: 600 }}
                            >
                              Sugerida {sug.value} → confirmada {v ?? '—'}
                              {divergente ? ` (diferença > ${DIFERENCA_MAXIMA_SEM_JUSTIFICATIVA} ponto)` : ''} · {sug.source}
                            </small>
                          )}
                          <small style={{ display: 'block', color: '#5d746d' }}>
                            {v == null ? 'em branco · fora da conta' : `preenchido por: ${quem ?? '—'}`}
                            {s?.evidence ? ` · evidência: ${s.evidence}` : ''}
                            {s?.justification ? ` · ${s.justification}` : ''}
                          </small>
                          {(c.questions ?? []).length > 0 && (
                            <small style={{ display: 'block', color: '#5d746d' }}>
                              perguntas respondidas: {(s?.answers ?? []).length}/{(c.questions ?? []).length}
                            </small>
                          )}
                          {(s?.answers ?? []).map((a) => (
                            <small key={a.id} style={{ display: 'block', color: '#0d2925' }}>
                              <b>{(c.questions ?? []).find((x) => x.id === a.id)?.text ?? a.id}</b> {a.text}
                            </small>
                          ))}
                        </p>
                        <span className="n2ql" style={v != null ? cor(CORES_ESCALA[v]) : undefined}>
                          {v != null ? `${v} · ${ROTULOS_ESCALA[v]}` : 'em branco'}
                        </span>
                      </div>
                    );
                  })}
                </div>
              </Grp>
            );
          })}
        </>
      );
    },
    () => {
      if (!n2) return vazio;
      const a = mediaParticipantes(n2);
      const nota = n2.nota ?? null;
      const media = notaFinal(cp);
      return (
        <>
          <Grp titulo="Notas dos participantes" sub={`média ${fm1(a)} / 10`}>
            <div className="n2j">
              {n2.convidados.length ? (
                n2.convidados.map((c) => {
                  const v = notaParticipante(n2, c);
                  return (
                    <div key={c} className={`n2jr2 ${v != null ? 'ok' : ''}`}>
                      <span className="av">{iniciais(nomeAnalista(pessoas, c))}</span>
                      <div className="n2un">
                        <b>{nomeAnalista(pessoas, c)}</b>
                        <i className="n2jb">
                          <u style={{ width: `${v == null ? 0 : v * 10}%` }} />
                        </i>
                      </div>
                      <b className="rvnt">{v == null ? '—' : fm1(v)}</b>
                      <em>/ 10</em>
                    </div>
                  );
                })
              ) : (
                <em className="rvx">sem notas</em>
              )}
            </div>
          </Grp>
          {nota != null ? (
            <div className={`n2rp ${n2.rota === 'Converter' ? 'up' : 'lo'}`} style={{ position: 'static' }}>
              <small>Nota final DISEC · Meta 4</small>
              <div className="n2rn">
                <b>{fm1(nota)}</b>
                <span>/ 100</span>
              </div>
              <span className="n2rv">
                Trilha {n2.rota ?? '—'} · Maturidade {fm1(cp[0].valor)} e Alinhamento {fm1(cp[1].valor)} (corte {CORTE} em cada)
              </span>
              <div className="n2bar">
                <i style={{ width: `${nota}%` }} />
              </div>
              <em className="n2bl">
                <span>0</span>
                <span>100</span>
              </em>
              <div className="n2cmp">
                <h5>Composição da nota · pilar × peso</h5>
                {cp.map((c) => (
                  <div key={c.titulo} className="n2cr">
                    <div className="n2cn">
                      <b>{c.titulo}</b>
                    </div>
                    <div className="n2cv">
                      <b>{fm1(c.valor)}</b>
                      <small>peso {c.peso}%</small>
                    </div>
                    <div className="n2cb2">
                      <i style={{ width: `${c.valor ?? 0}%` }} />
                    </div>
                  </div>
                ))}
                <div className="n2cr tot">
                  <div className="n2cn">
                    <b>Nota final</b>
                  </div>
                  <div className="n2cv">
                    <b>{fm1(media)}</b>
                  </div>
                </div>
              </div>
            </div>
          ) : (
            <div className="dnote">
              <span className="tg" style={cor('#b7791f')}>
                Sem nota
              </span>
              <p>A N2 ainda não tem a nota final DISEC calculada.</p>
            </div>
          )}
          {n2.justificativa && (
            <div className="cfj">
              <small>Justificativa final</small>
              <p>{n2.justificativa}</p>
            </div>
          )}
        </>
      );
    },
  ];

  const listaBlocos = (n: number, nomesB: readonly string[]) => (
    <div className="rvsm">
      {Array.from({ length: n }, (_, i) => {
        const b = r.blocos[i] ?? {};
        return (
          <button key={i} type="button" className={`rvsr ${b.st ?? ''}`} onClick={() => irPara(i)}>
            <span className="rvn">{i + 1}</span>
            <b>{nomesB[i]}</b>
            <span className={`rvbd ${b.st ?? ''}`}>{estadoBloco(b.st)}</span>
            <small>{b.obs ?? ''}</small>
          </button>
        );
      })}
    </div>
  );
  const resumoContagem = (n: number, rotulo: string) => {
    const idx = Array.from({ length: n }, (_, i) => i);
    const nok = idx.filter((i) => r.blocos[i]?.st === 'ok').length;
    const naj = idx.filter((i) => r.blocos[i]?.st === 'aj').length;
    return (
      <div className="n2sum">
        <div className="n2big">
          <b>{nok}</b>
          <span>de {n} blocos</span>
        </div>
        <div className="n2sb">
          <div className="n2sl">
            <span>{rotulo}</span>
            <em>
              {nok} conferidos · {naj} com ajuste · {n - nok - naj} pendentes
            </em>
          </div>
          <div className="n2pb">
            <i style={{ width: `${(nok / n) * 100}%` }} />
          </div>
        </div>
      </div>
    );
  };

  const resumoRevisao = () => (
    <>
      {resumoContagem(7, 'Resumo da revisão')}
      <Grp titulo="Blocos revisados" sub="clique para rever">
        {listaBlocos(7, BLOCOS_REVISAO_NOMES)}
      </Grp>
      <Grp titulo="Linha do tempo das etapas" sub="quando cada etapa foi concluída">
        <LinhaDoTempo f={f} />
      </Grp>
      <Grp titulo="Analistas da revisão" sub="obrigatório ao menos 1">
        <AnRow l={l} />
      </Grp>
      <Grp titulo="Parecer final" sub="opcional">
        <textarea rows={3} className="rvta" placeholder="Observação geral para a Validação (opcional)" value={r.parecer} onChange={(ev) => setR({ ...r, parecer: ev.target.value })} />
      </Grp>
    </>
  );

  const rvTag = (i: number) => {
    const b = f.data.revisao?.blocos?.[i] ?? {};
    return (
      <div className={`vtag ${b.st ?? ''}`}>
        <span className={`rvbd ${b.st ?? ''}`}>{b.st === 'ok' ? 'Revisão: conferido' : b.st === 'aj' ? 'Revisão: com ajuste' : 'Revisão: sem registro'}</span>
        <p>{b.obs ? b.obs : <em className="rvx">sem comentário do revisor</em>}</p>
        {revisores.length > 0 && <small>por {nomes(revisores).join(', ')}</small>}
      </div>
    );
  };
  const revisaoFeita = () => {
    const rb = f.data.revisao?.blocos ?? {};
    return (
      <>
        <Grp titulo="Revisão feita por" sub="analistas da revisão">
          {revisores.length ? (
            <div className="n2chips">
              <Chips ids={revisores} pessoas={pessoas} />
            </div>
          ) : (
            <em className="rvx">sem registro</em>
          )}
        </Grp>
        <Grp titulo="Resultado da revisão" sub="blocos conferidos pelo revisor">
          <div className="rvsm">
            {BLOCOS_REVISAO_NOMES.slice(0, 7).map((t, i) => (
              <div key={t} className={`rvsr ${rb[i]?.st ?? ''}`} style={{ cursor: 'default' }}>
                <span className="rvn">{i + 1}</span>
                <b>{t}</b>
                <span className={`rvbd ${rb[i]?.st ?? ''}`}>{estadoBloco(rb[i]?.st, 'Sem registro')}</span>
                <small>{rb[i]?.obs ?? ''}</small>
              </div>
            ))}
          </div>
        </Grp>
        <Grp titulo="Parecer final da revisão">
          <p className="rvob">{f.data.revisao?.parecer ? f.data.revisao.parecer : <em className="rvx">sem parecer registrado</em>}</p>
        </Grp>
      </>
    );
  };
  const resumoValidacao = () => (
    <>
      {resumoContagem(NB, 'Resumo da validação')}
      <Grp titulo="Blocos validados" sub="clique para rever">
        {listaBlocos(NB, BLOCOS_VALIDACAO_NOMES)}
      </Grp>
      <Grp titulo="Validadores" sub={`precisam ser diferentes de quem revisou${revisores.length ? ` (${nomes(revisores).join(', ')})` : ''}`}>
        <AnRow l={l} />
      </Grp>
      <Grp titulo="Parecer do validador" sub="obrigatório">
        <textarea rows={4} className="rvta" placeholder="Registre o que foi validado e a conclusão sobre o trabalho da revisão (mín. 10 caracteres)" value={r.parecer} onChange={(ev) => setR({ ...r, parecer: ev.target.value })} />
      </Grp>
      <label className="cfk">
        <input type="checkbox" checked={r.ciente} onChange={(ev) => setR({ ...r, ciente: ev.target.checked })} />
        <span>Confirmo que validei todas as etapas e o trabalho do analista de revisão.</span>
      </label>
    </>
  );

  const BK: Array<() => ReactNode> = V
    ? [
        () => <Painel l={l} leitura={leitura} />,
        ...BL.map(
          (b, i) => () => (
            <>
              {rvTag(i)}
              {b()}
            </>
          ),
        ),
        revisaoFeita,
        resumoValidacao,
      ]
    : [...BL, resumoRevisao];
  const NM = V ? BLOCOS_VALIDACAO_NOMES : BLOCOS_REVISAO_NOMES;
  const TI = V ? TITULOS_VAL : TITULOS_REV;
  const EM = V ? ORIGEM_VAL : ORIGEM_REV;
  const ultimo = vs === NB;
  const b = r.blocos[vs] ?? {};
  const pode = vs < NB ? okb(vs) : allok() && !semA && (!V || vOk);
  const motivo = ultimo
    ? semA
      ? ' · falta analista'
      : !allok()
        ? ' · há blocos pendentes'
        : V && validadorRevisor
          ? ' · validador não pode ser o revisor'
          : V && r.parecer.trim().length < 10
            ? ' · falta o parecer do validador'
            : V && !r.ciente
              ? ' · confirme a validação'
              : ''
    : !okb(vs)
      ? ' · marque o bloco para continuar'
      : '';

  return (
    <Modal aoFechar={() => void fechar()} className="mc dm n2m" rotulo={`${V ? 'Validação' : 'Revisão'} · ${l.e.n}`}>
      <div className="mh">
        <small>{V ? 'VALIDAÇÃO · DASH ANALÍTICO TOTAL' : 'REVISÃO · N1 + N2 DISEC'}</small>
        <h3>
          {V ? 'Validação' : 'Revisão completa'} · {l.e.n}
        </h3>
        <p>
          {l.e.s} · {V ? 'valide o trabalho da revisão · etapa feita por outro analista' : 'revise um bloco por vez e marque como conferido ou ajuste'}
        </p>
        <AnRow l={l} />
        {V && revisores.length > 0 && <div className="vwarn">Revisão feita por: {nomes(revisores).join(', ')} · o validador precisa ser outro analista</div>}
        <div className="n2st rvstp" style={{ ['--nc' as string]: V ? 5 : 8 }}>
          {NM.map((t, i) => {
            const dn = i < NB && okb(i) && i < r.passo;
            const aj = i < NB && r.blocos[i]?.st === 'aj';
            return (
              <button key={t + i} type="button" className={`n2sp ${i === vs ? 'on' : ''} ${dn ? 'fin' : ''}`} disabled={i > r.passo} onClick={() => irPara(i)}>
                <b>{dn ? (aj ? '!' : '✓') : i + 1}</b>
                <span>{t}</span>
              </button>
            );
          })}
        </div>
      </div>
      <div className="mb" ref={corpo} inert={ocupado}>
          <Resumo triagem={l.fluxo.data.triagem}/>
        <div className="rvh">
          <span className="rvno">
            Bloco {vs + 1} de {NB + 1}
          </span>
          <b>{TI[vs]}</b>
          <em>{EM[vs]}</em>
        </div>
        {ultimo && <ParecerCurto l={l} />}
        {BK[vs]()}
        {vs < NB && (
          <div className={`rvck ${b.st ?? ''}`}>
            <div className="rvqq">
              <b>Esta parte está correta?</b>
              <span>{b.st === 'ok' ? 'Conferido' : b.st === 'aj' ? 'Marcado para ajuste · descreva abaixo' : 'Marque uma opção para continuar'}</span>
            </div>
            <div className="n2seg rvseg">
              <button type="button" className={b.st === 'ok' ? 'on' : ''} onClick={() => marcar({ [vs]: { ...b, st: 'ok' } })}>
                ✓ Conferido
              </button>
              <button type="button" className={b.st === 'aj' ? 'on no' : ''} onClick={() => marcar({ [vs]: { ...b, st: 'aj' } })}>
                ⚠ Precisa de ajuste
              </button>
            </div>
            <input
              placeholder={b.st === 'aj' ? 'Descreva o que precisa ser ajustado (obrigatório)' : 'Comentário (opcional)'}
              value={b.obs ?? ''}
              aria-label="Comentário do bloco"
              onChange={(ev) => marcar({ [vs]: { ...b, obs: ev.target.value } })}
            />
          </div>
        )}
        {completo && ultimo && <>
          <button type="button" className="btn" disabled={ocupado || !alterado} onClick={() => void gravar(NB, false)}>Salvar para assinatura</button>
          {alterado && <p role="status">Salve as alterações antes de conferir e assinar o termo.</p>}
          <TermosDaEtapa key={f.revision} analysisId={l.id} stage={V ? 6 : 5} refresh={f.revision} bloquearAssinatura={ocupado || alterado || !pode} />
        </>}
      </div>
      <div className="mf">
        <span className="dsum">
          Bloco {vs + 1} de {NB + 1} · {NM[vs]}
          {motivo}
        </span>
        {seletiva && ultimo && <SegundoOlhar l={l} pedir={pedirOlhar} mudar={setPedirOlhar} />}
        <span style={{ flex: 1 }} />
        {falhaAoFechar && <button type="button" className="btn" disabled={ocupado} onClick={() => {
          if (window.confirm('Descartar as alterações que não foram salvas?')) fecharModal();
        }}>Descartar alterações</button>}
        <button type="button" className="btn" disabled={ocupado} onClick={() => void fechar()}>
          Fechar
        </button>
        {vs > 0 && (
          <button type="button" className="btn" onClick={() => irPara(vs - 1)}>
            ← Voltar
          </button>
        )}
        {ultimo ? (
          <button type="button" className="btn dk" disabled={!pode || ocupado || (completo && alterado)} onClick={() => void gravar(Math.max(r.passo, NB), true)}>
            {V ? 'Validar → Confirmação' : 'Concluir revisão → Validação'}
          </button>
        ) : (
          <button type="button" className="btn dk" disabled={!pode || ocupado} onClick={() => void continuar()}>
            Continuar →
          </button>
        )}
      </div>
    </Modal>
  );
}

/** 5.5 · Segundo olhar: motivos quando obrigatório; pedido opcional nos demais casos. */
function SegundoOlhar({ l, pedir, mudar }: { l: LinhaFila; pedir: boolean; mudar: (v: boolean) => void }): ReactElement {
  const { metodo, notas } = useDisecLeitura(l.id);
  const f = l.fluxo;
  const banda = metodo?.reviewBand;
  const naBorda = banda && metodo ? (['maturity', 'alignment'] as const).filter((p) => {
    const v = notaPilar(metodo, notas, p);
    return v != null && v >= banda[0] && v <= banda[1];
  }) : [];
  const olhar = segundoOlharObrigatorio({ result: { status: f.data.n2?.rota ?? undefined, reviewBandPillars: [...naBorda] }, n2b: f.data.n2b });
  return olhar.obrigatorio ? (
    <span className="dsum" data-segundo-olhar="obrigatorio" title={olhar.motivos.join('; ')}>
      Segundo olhar obrigatório: {olhar.motivos.join('; ')}
    </span>
  ) : (
    <label className="dsum info" data-segundo-olhar="opcional">
      <input type="checkbox" checked={pedir} onChange={(e) => mudar(e.target.checked)} /> Pedir segundo olhar (validação por outro analista)
    </label>
  );
}

/** Proposta revisada: parecer curto de uma página, montado a partir do que já foi registrado. */
function ParecerCurto({ l }: { l: LinhaFila }): ReactElement | null {
  const { metodo, payload } = useDisecLeitura(l.id);
  if (!metodo || !payload) return null;
  let result: unknown = null;
  try {
    result = calculateAssessment(payload, metodo);
  } catch {
    result = null;
  }
  const p = montarParecer({ payload, result, method: metodo });
  const PIL: Record<string, string> = { maturity: 'Maturidade', alignment: 'Alinhamento', readiness: 'Prontidão' };
  return (
    <Grp titulo="Parecer curto" sub="uma página · montado a partir da avaliação">
      <FaltaParaConverter l={l} metodo={metodo} payload={payload} trilha={p.trilha ?? null} notas={p.notas as Record<string, number | null> | undefined} />
      <div data-parecer style={{ display: 'grid', gap: 6, fontSize: 14 }}>
        <div>
          <b>Finalidade:</b> {p.finalidade} · <b>Trilha:</b> {p.trilha ?? 'em avaliação'}
          {l.fluxo.data.n1?.questionario && (
            <span data-nota-geral>
              {' · '}
              <b>Maturidade geral:</b> {l.fluxo.data.n2?.notaGeral != null ? fm1(l.fluxo.data.n2.notaGeral) : '—'} (N1 {fm1(l.fluxo.data.n1.nota ?? null)} × 40% + N2 {p.final != null ? fm1(p.final) : '—'} × 60%)
            </span>
          )}
          {p.final != null && <> · <b>Nota:</b> {fm1(p.final)}</>}
        </div>
        {p.notas && (
          <div>
            {Object.entries(p.notas).map(([k, v]) => `${PIL[k] ?? k} ${v == null ? '—' : fm1(v)}`).join(' · ')}
            {p.cobertura.incompletos.length > 0 && <> · cobertura insuficiente: {p.cobertura.incompletos.map((x) => PIL[x] ?? x).join(', ')}</>}
            {p.cobertura.zonaRevisao.length > 0 && <> · zona de revisão: {p.cobertura.zonaRevisao.map((x) => PIL[x] ?? x).join(', ')}</>}
          </div>
        )}
        <div>
          <b>Requisitos críticos:</b>{p.requisitos.length ? <ul>{p.requisitos.map(r=><li key={r.id}>{r.label}: {r.status==='met'?'atendido':`pendente — ${r.nextAction}`}{r.verifiedBy&&` · ${r.verifiedBy} · ${r.verifiedOn}`}</li>)}</ul> : ' sem exigências adicionais para esta finalidade e versão.'}
        </div>
        <div>
          <b>Incertezas que podem mudar a decisão:</b>{' '}
          {p.incertezas.length ? p.incertezas.map((i) => `${i.criterio}: ${i.texto}`).join(' · ') : 'nenhuma registrada'}
        </div>
        {p.naoAplica.length > 0 && (
          <div>
            <b>Não se aplica:</b> {p.naoAplica.map((x) => `${x.criterio} (${x.justificativa})`).join(' · ')}
          </div>
        )}
        <div>
          <b>Plano:</b>
          {p.plano.length ? (
            <ol style={{ margin: '4px 0 0 18px' }}>
              {p.plano.map((a, i) => (
                <li key={i}>
                  {a.acao} → {a.entrega} · evidência: {a.evidencia} · {a.responsavel} · até {a.prazo.split('-').reverse().join('/')}
                </li>
              ))}
            </ol>
          ) : (
            ' nenhuma ação registrada na N2'
          )}
        </div>
      </div>
    </Grp>
  );
}
