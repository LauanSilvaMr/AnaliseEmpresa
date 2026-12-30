/**
 * Critérios da metodologia DISEC — Meta 4, usados na triagem de mesa (N1) e na entrevista (N2).
 * Cada critério: pergunta guia, âncoras da escala, nota de 1 a 5 (ou em branco, fora da conta), quem
 * preencheu (analista ou startup) e evidência, obrigatória só para nota acima do limite (3).
 * O enquadramento nas verticais alimenta a régua do B1, que sugere a nota; o analista confirma.
 */
import { isMetodoCompleto } from '../../../../../shared/disec-completo.mjs';
import { Consultas, type ConsultaPesquisa } from './N1PesquisaCompleta';
import type { ReactElement } from 'react';
import {
  b1FromVertical,
  criterionPoints,
  fillers,
  verticalChoices,
  verticalFits,
  type CriterioDisec,
  type Encaixe,
  type MetodoDisec,
  type NotaCriterio,
} from '../../../../../shared/disec-method.mjs';
import type { RespostaFormulario } from '../api';
import { CORES_ESCALA, FORMULARIO_POR_CRITERIO, ROTULOS_ESCALA } from '../config';
import { fm1, respostaCompleta } from '../lib';
import { DIFERENCA_MAXIMA_SEM_JUSTIFICATIVA, temJustificativaPropria } from '../../../../../shared/disec-suggestion.mjs';
import { cor, Grp } from './Comum';
import { CartoesVerticais } from './GuiaN1';
import { opcoesPerguntaChave } from '../../../../../shared/disec-perguntas-2026-12-2.mjs';
import { FONTES_PADRAO, alternarConsulta } from '../../../../../shared/kit-pesquisa.mjs';
import { FORCAS, forcaDerivada } from '../../../../../shared/disec-evidence-strength.mjs';
import { perguntasAprofundamento } from '../../../../../shared/disec-aprofundamento.mjs';
import { DESK_RESEARCH_GUIDE } from '../../../../../shared/disec-desk-research.mjs';
import { PesquisaDesk } from './PesquisaDesk';

export interface Enquadramento {
  primaryVertical: string;
  secondaryVerticals: string[];
  verticalFit: '' | Encaixe;
  verticalReason: string;
}

/** Texto curto da resposta do formulário: Sim/Não, quantas opções marcadas ou a vertical declarada. */
export function textoRespostaFormulario(r: RespostaFormulario): string {
  if (!r.valores.length) return 'sem resposta';
  if (r.tipo === 'sn') return r.valores[0] === '1' ? 'Sim' : 'Não';
  if (r.tipo === 'vt') return r.valores.map((v) => verticalChoices.find(([id]) => id === v)?.[1] ?? v).join(', ');
  return `${r.valores.length} de 4 opções marcadas`;
}

const nomeVertical = (id: string) => verticalChoices.find(([v]) => v === id)?.[1] ?? id;

export function EnquadramentoVertical({ e, mudar, metodo, somenteLeitura = false }: { e: Enquadramento; mudar: (p: Partial<Enquadramento>) => void; metodo: MetodoDisec; somenteLeitura?: boolean }): ReactElement {
  const sug = b1FromVertical(e.primaryVertical, e.verticalFit, metodo);
  const precisaEncaixe = /^V[1-6]$/.test(e.primaryVertical);
  return (
    <Grp titulo="Enquadramento nas verticais · alimenta o B1" sub={sug ? `régua do B1 sugere nota ${sug.score} · ${sug.label}` : e.primaryVertical ? 'sem regra na régua: o analista dá a nota do B1' : 'escolha a vertical principal'}>
      <div className="gg c2">
        <div className="fld2">
          <div className="lb">
            <label>Vertical principal</label>
            <span className={`bd ${e.primaryVertical ? 'op' : 'rq'}`}>{e.primaryVertical ? 'Preenchida' : 'Obrigatória'}</span>
          </div>
          <select disabled={somenteLeitura} value={e.primaryVertical} aria-label="Vertical principal" onChange={(ev) => mudar({ primaryVertical: ev.target.value, secondaryVerticals: e.secondaryVerticals.filter((v) => v !== ev.target.value) })}>
            <option value="">Selecione</option>
            {verticalChoices.map(([id, nome]) => (
              <option key={id} value={id}>
                {/^V/.test(id) ? `${id} · ${nome}` : nome}
              </option>
            ))}
          </select>
        </div>
        <div className="fld2">
          <div className="lb">
            <label>Tipo de encaixe</label>
            <span className={`bd ${!precisaEncaixe || e.verticalFit ? 'op' : 'rq'}`}>{precisaEncaixe ? (e.verticalFit ? 'Preenchido' : 'Obrigatório') : 'Opcional'}</span>
          </div>
          <select disabled={somenteLeitura} value={e.verticalFit} aria-label="Tipo de encaixe" onChange={(ev) => mudar({ verticalFit: ev.target.value as Enquadramento['verticalFit'] })}>
            <option value="">Selecione</option>
            {verticalFits.map(([id, nome]) => (
              <option key={id} value={id}>
                {nome}
              </option>
            ))}
          </select>
        </div>
      </div>
      <div className="fld2" style={{ marginTop: 12 }}>
        <div className="lb">
          <label>Verticais secundárias (até 2)</label>
          <span className="bd op">Opcional</span>
        </div>
        <div className="dsc-chips">
          {verticalChoices
            .filter(([id]) => /^V/.test(id) && id !== e.primaryVertical)
            .map(([id, nome]) => {
              const on = e.secondaryVerticals.includes(id);
              const cheio = !on && e.secondaryVerticals.length >= 2;
              return (
                <button
                  key={id}
                  type="button"
                  className={`dsc-chip ${on ? 'on' : ''}`}
                  disabled={somenteLeitura || cheio}
                  title={nome}
                  onClick={() => mudar({ secondaryVerticals: on ? e.secondaryVerticals.filter((v) => v !== id) : [...e.secondaryVerticals, id] })}
                >
                  {id}
                </button>
              );
            })}
          {e.secondaryVerticals.length > 0 && <span className="n2hint">{e.secondaryVerticals.map(nomeVertical).join(' · ')}</span>}
        </div>
      </div>
      <div className="fld2" style={{ marginTop: 12 }}>
        <div className="lb">
          <label>Motivo do enquadramento</label>
          <span className={`bd ${e.verticalReason.trim() ? 'op' : 'rq'}`}>{e.verticalReason.trim() ? 'Preenchido' : 'Obrigatório'}</span>
        </div>
        <textarea disabled={somenteLeitura} rows={2} placeholder="Por que a solução se encaixa nesta vertical (pela descrição, na triagem de mesa)" value={e.verticalReason} onChange={(ev) => mudar({ verticalReason: ev.target.value })} />
      </div>
      {/* Com a vertical já escolhida, a explicação das 6 verticais fica recolhida (abre se precisar). */}
      <details open={!e.primaryVertical} data-verticais-explicacao>
        <summary style={{ cursor: 'pointer', fontWeight: 600, margin: '8px 0' }}>O que é cada vertical</summary>
        <CartoesVerticais
          principal={e.primaryVertical}
          secundarias={e.secondaryVerticals}
          somenteLeitura={somenteLeitura}
          escolher={(id) => mudar({ primaryVertical: id, secondaryVerticals: e.secondaryVerticals.filter((v) => v !== id) })}
        />
      </details>
    </Grp>
  );
}

export function CartaoCriterio({
  c,
  s,
  metodo,
  mudar,
  sugestaoB1,
  somenteLeitura = false,
  formulario = [],
  fase,
  respostasExtras = [],
  mudarExtras,
}: {
  formulario?: readonly RespostaFormulario[];
  c: CriterioDisec;
  s: NotaCriterio | undefined;
  metodo: MetodoDisec;
  mudar: (p: Partial<NotaCriterio>) => void;
  sugestaoB1?: { score: number; label: string } | null;
  somenteLeitura?: boolean;
  fase?: 'desk' | 'interview';
  respostasExtras?: readonly string[];
  mudarExtras?: (respostas: string[]) => void;
}): ReactElement {
  const v = s?.value ?? null;
  // Perguntas do catálogo podem depender de conversa; N1 apresenta só o roteiro público compartilhado.
  const perguntas = fase === 'desk' ? [] : c.questions ?? [];
  const deskGuide = fase === 'desk' ? DESK_RESEARCH_GUIDE[c.id] : undefined;
  const extras = fase && !(isMetodoCompleto(metodo) && fase === 'interview') ? perguntasAprofundamento(c.id, fase) : [];
  const resposta = (id: string) => s?.answers?.find((a) => a.id === id)?.text ?? '';
  const responder = (id: string, text: string) => {
    const outras = (s?.answers ?? []).filter((a) => a.id !== id);
    // Só respostas com texto são gravadas; em branco não vira resposta.
    mudar({ answers: text.trim() ? [...outras, { id, text: text.slice(0, 1000) }].sort((a, b) => perguntas.findIndex((x) => x.id === a.id) - perguntas.findIndex((x) => x.id === b.id)) : outras });
  };
  const respondidas = perguntas.filter((x) => resposta(x.id).trim()).length;
  const exigeEvid = v != null && v > metodo.evidenceAboveScore;
  const forcaAuto = s ? forcaDerivada(s) : null;
  const niveis = metodo.scale.map((x) => x.value);
  // 6.7 · N1 (mesa): pergunta-chave no topo do critério, as perguntas de apoio logo abaixo e a fonte consultada ao lado.
  const completo = isMetodoCompleto(metodo);
  const topoMesa = fase === 'desk' && !!c.keyQuestion;
  // Pergunta-chave: a nota é dada aqui, uma vez só (opções = âncoras 1 a 5, mais "Não sei" = em branco).
  const chave = c.keyQuestion ? (
    <div className="dsc-chave" data-chave={c.id} role="radiogroup" aria-label={`Pergunta-chave · ${c.code}`} style={{ display: 'grid', gap: 6 }}>
      <b title={deskGuide ? 'Marque nota apenas quando houver informação suficiente nas fontes disponíveis.' : c.keyQuestion.why} style={{ fontSize: '1.02em' }}>{deskGuide?.question ?? c.keyQuestion.text}</b>
      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(190px, 1fr))', gap: 6 }}>
        {opcoesPerguntaChave(c, metodo).map((o) => {
          const marcado = v === o.value;
          const tom = o.value != null ? (CORES_ESCALA[o.value] ?? '#14574b') : '#7a8f88';
          return (
            <label
              key={String(o.value)}
              style={{ display: 'flex', gap: 8, alignItems: 'flex-start', padding: '8px 10px', borderRadius: 10, cursor: somenteLeitura ? 'default' : 'pointer',
                border: `1.5px solid ${marcado ? tom : '#d6e4df'}`, background: marcado ? `${tom}14` : '#fff', fontSize: 13.5, lineHeight: 1.35 }}
            >
              <input
                type="radio"
                name={`chave-${c.id}`}
                disabled={somenteLeitura}
                checked={marcado}
                onChange={() => mudar(o.value == null ? { value: null } : { value: o.value, deskResearch: undefined, filledBy: s?.suggested ? 'analyst' : s?.filledBy ?? 'analyst', ...(completo && !s?.forca ? { forca: 'declarada' as const } : {}) })}
                style={{ marginTop: 2 }}
              />
              <span>
                {o.value != null && <b style={{ color: tom, marginRight: 4 }}>{o.value}</b>}
                {fase==='desk'&&o.value==null?'Sem informação suficiente nesta pesquisa':o.label}
              </span>
            </label>
          );
        })}
      </div>
      <small style={{ color: '#64748b' }}>Fontes: {(deskGuide?.sources??c.keyQuestion.sources).join(' · ')}</small>
    </div>
  ) : null;
  const consultasUI = !completo && metodo.phases.desk.includes(c.id) ? (<div className="dsc-consultas" role="group" aria-label={`Fontes consultadas · ${c.code}`} style={{ display: 'flex', flexWrap: 'wrap', alignItems: 'center', gap: 6, fontSize: 13 }}>
          <b style={{ fontSize: 12.5, color: '#14574b', marginRight: 2 }}>Fontes que consultei:</b>
          {(deskGuide?.sources ?? c.keyQuestion?.sources ?? FONTES_PADRAO).map((f) => {
            const on = (s?.consultas ?? []).some((x) => x.fonte === f);
            return (
              <label key={f} style={{ display: 'inline-flex', alignItems: 'center', gap: 4, padding: '3px 10px', borderRadius: 999, cursor: 'pointer', border: `1px solid ${on ? '#14574b' : '#d6e4df'}`, background: on ? '#e3f1ea' : '#fff', fontWeight: on ? 700 : 500 }}>
                <input type="checkbox" disabled={somenteLeitura} data-consulta={f} checked={on} onChange={() => mudar({ consultas: alternarConsulta(s?.consultas ?? [], f) })} style={{ width: 13, height: 13, margin: 0, accentColor: '#14574b' }} /> {f}
              </label>
            );
          })}
        </div>) : null;
  // Com as perguntas obrigatórias de pesquisa, as de apoio viram dicas (antes eram 6 caixas de texto por critério).
  const apoioComoDica = extras.length > 0;
  const apoio = apoioComoDica && perguntas.length > 0 ? (
    <div data-apoio-dica={c.id} style={{ fontSize: 13, color: '#3f544d' }}>
      <div className="dsc-perg-h">Perguntas de apoio · {fase === 'interview' ? 'pergunte' : 'como pesquisar'}</div>
      <ul style={{ margin: '2px 0 0 18px', padding: 0 }}>
        {perguntas.map((x) => (
          <li key={x.id}>{x.text ?? x.label}{resposta(x.id).trim()&&<small style={{display:'block'}}>Já registrado: {resposta(x.id)}</small>}</li>
        ))}
      </ul>
    </div>
  ) : perguntas.length > 0 ? (<>
              <div className="dsc-perg-h">
                Perguntas de apoio <span>{respondidas}/{perguntas.length} respondidas</span>
              </div>
              {perguntas.map((x, i) => (
                <label key={x.id} className="dsc-perg-i">
                  <span>
                    {c.code}.{i + 1} {x.text ?? x.label}
                  </span>
                  <textarea
                    rows={2}
                    disabled={somenteLeitura}
                    maxLength={1000}
                    aria-label={`${c.code}.${i + 1} ${x.text ?? x.label ?? ''}`}
                    placeholder={fase === 'desk' ? 'O que a pesquisa mostrou (e a fonte)' : 'O que a startup respondeu'}
                    value={resposta(x.id)}
                    onChange={(ev) => responder(x.id, ev.target.value)}
                  />
                </label>
              ))}
            </>) : null;
  return (
    <div className={`n2qc dsc-c ${respostaCompleta(metodo, s) ? 'ok' : ''}`} data-crit={c.id}>
      {/* dsc-top/dsc-info: na N1 viram duas colunas (o que é | perguntas); fora dela, display: contents. */}
      <div className="dsc-top">
      {/* N1: a coluna da esquerda (pergunta, fontes, formulário) acompanha a rolagem das respostas à direita. */}
      <div className="dsc-info" style={fase === 'desk' ? { position: 'sticky', top: 150, alignSelf: 'start' } : undefined}>
      <div className="n2qh">
        <span className="n2qn">{c.code}</span>
        <p title={c.guidance}>
          {c.name}
          <small className="dsc-pts">
            {fm1(criterionPoints(metodo, c))} pts · {fase==='desk'&&c.id!=='vertical'?'sem informação: encaminhe à N2':c.required ? 'obrigatório' : 'em branco fica fora da conta'}
          </small>
          <span className="dsc-q">{deskGuide?.question ?? c.question}</span>
          {fase==='desk'?<span className="dsc-guia">Use fontes públicas ou material já recebido. Não peça respostas nem marque reunião nesta etapa.</span>:c.guidance && <span className="dsc-guia">{c.guidance}</span>}
        </p>
        <span className="n2ql" style={v != null ? cor(CORES_ESCALA[v] ?? '#14574b') : undefined}>
          {v != null ? `${v} · ${ROTULOS_ESCALA[v] ?? ''}` : s?.deskResearch ? 'Confirmar na N2' : 'sem informação'}
        </span>
      </div>
      {topoMesa && (
        <div className="dsc-mesa" data-mesa={c.id} style={{ display: 'grid', gridTemplateColumns: 'minmax(0, 2fr) minmax(160px, 1fr)', gap: 12, alignItems: 'start', marginBottom: 10 }}>
          <div>
            {chave}
            {apoio && <div className="dsc-perg dsc-perg-topo">{apoio}</div>}
          </div>
          <div aria-label={`Fonte consultada · ${c.code}`}>{consultasUI}</div>
        </div>
      )}
      {!topoMesa && chave}
      {!topoMesa && consultasUI}
      <div className="dsc-anc" style={c.keyQuestion || fase === 'desk' ? { display: 'none' } : undefined}>
        {Object.entries(c.anchors).map(([k, t]) => (
          <span key={k}>
            <b>{k}</b> {t}
          </span>
        ))}
      </div>
      {(() => {
        const ligadas = (FORMULARIO_POR_CRITERIO[c.id] ?? []).map((i) => formulario.find((r) => r.indice === i)).filter((r): r is RespostaFormulario => !!r);
        return ligadas.length ? (
          <div className="dsc-form" aria-label={`Formulário · ${c.code}`}>
            <div className="dsc-perg-h">No formulário do Diagnóstico (declarado pela startup)</div>
            {ligadas.map((r) => (
              <div key={r.indice}>
                <span>{r.pergunta}</span> <b>{textoRespostaFormulario(r)}</b>
              </div>
            ))}
          </div>
        ) : null;
      })()}
      </div>
      {((!topoMesa && perguntas.length > 0) || extras.length > 0) && (
        <div className="dsc-perg" aria-label={`Perguntas · ${c.code}`}>
          {!topoMesa && apoio}
          {extras.length > 0 && (
            <details className="dsc-apf" data-aprofundamento={c.id} open={fase!=='desk'}>
              <summary className="dsc-perg-h">{fase==='desk'?'Roteiro de pesquisa e anotações (opcional)':'Perguntas obrigatórias de entrevista'} <span>{extras.filter((_, i) => respostasExtras[i]?.trim()).length}/{extras.length} registradas</span></summary>
              {extras.map((q, indice) => (
                <label key={q} className="dsc-perg-i">
                  <span>{c.code} · {indice + 1}. {q}{fase!=='desk'?' *':''}</span>
                  <textarea rows={3} required={fase!=='desk'} maxLength={1000} disabled={somenteLeitura || !mudarExtras}
                    aria-label={`${c.code} · ${fase === 'desk' ? 'N1' : 'N2'} · ${indice + 1}. ${q}`}
                    placeholder={fase === 'desk' ? 'Registre a conclusão e a fonte. Se não encontrou informação, descreva a pesquisa e a limitação.' : 'Registre a resposta e a evidência. Se não foi possível confirmar, explique a limitação.'}
                    value={respostasExtras[indice] ?? ''}
                    onChange={(ev) => mudarExtras?.(extras.map((_, i) => i === indice ? ev.target.value : respostasExtras[i] ?? ''))} />
                </label>
              ))}
              <p>{fase==='desk'?'Anote somente o que encontrou. Ausência de publicação vira ponto para a N2; estas anotações não bloqueiam a pesquisa.':'Estas respostas são salvas no registro da entrevista e precisam estar preenchidas para concluir.'}</p>
            </details>
          )}
        </div>
      )}
      </div>
      {fase==='desk'&&<PesquisaDesk criterion={c} score={s} change={mudar} readOnly={somenteLeitura}/>}
      {sugestaoB1 !== undefined && (
        <div className="dsc-sug">
          {sugestaoB1 ? (
            <>
              <span>
                Régua do B1: <b>nota {sugestaoB1.score}</b> · {sugestaoB1.label}
              </span>
              {!somenteLeitura && v !== sugestaoB1.score && (
                <button type="button" className="btn" onClick={() => mudar({ value: sugestaoB1.score, filledBy: s?.filledBy ?? 'analyst' })}>
                  Usar a nota sugerida
                </button>
              )}
            </>
          ) : (
            <span>Régua do B1 sem sugestão para este enquadramento: o analista dá a nota.</span>
          )}
        </div>
      )}
      {s?.suggested && <SugestaoNota s={s} somenteLeitura={somenteLeitura} confirmar={() => mudar({ filledBy: 'analyst' })} />}
      <div className="n2sg dsc-sg" style={c.keyQuestion ? { display: 'none' } : undefined}>
        {niveis.map((x) => (
            <button key={x} type="button" disabled={somenteLeitura} className={v === x ? 'on' : ''} style={cor(CORES_ESCALA[x] ?? '#14574b')} title={c.anchors[String(x)] ? `${x} · ${c.anchors[String(x)]}` : metodo.scale.find((e) => e.value === x)?.label} aria-description={c.anchors[String(x)] ?? undefined} onClick={() => mudar({ value: x, deskResearch: undefined, filledBy: s?.suggested ? 'analyst' : s?.filledBy ?? 'analyst' })}>
            <b>{x}</b>
            <small>{ROTULOS_ESCALA[x] ?? ''}</small>
            {(v === x || fase === 'desk') && c.anchors[String(x)] && <small className="dsc-anc-on" style={{ display: 'block', fontWeight: 400, whiteSpace: 'normal', fontSize: 11.5, lineHeight: 1.25, marginTop: 2 }}>{c.anchors[String(x)]}</small>}
          </button>
        ))}
        <button type="button" disabled={somenteLeitura} className={v == null ? 'on' : ''} style={cor('#7a8f88')} title="Em branco: não entra no numerador nem no denominador" onClick={() => mudar({ value: null })}>
          <b>—</b>
          <small>Em branco</small>
        </button>
      </div>
      <div className="dsc-row" style={fase === 'desk' ? { gridTemplateColumns: 'minmax(0, 2fr) minmax(200px, 1fr)' } : undefined}>
        {/* N1 é pesquisa de mesa, sem reunião: quem marca é sempre o analista (sugestão do formulário se confirma no aviso). */}
        <div className="dsc-seg" role="group" aria-label={`Quem preencheu · ${c.code}`} style={fase === 'desk' ? { display: 'none' } : undefined}>
          <span>Preenchido por</span>
          {fillers.map(([id, nome]) => (
            <button key={id} type="button" disabled={somenteLeitura || v == null} className={s?.filledBy === id ? 'on' : ''} onClick={() => mudar({ filledBy: id })}>
              {nome}
            </button>
          ))}
        </div>
        <input
          aria-label={`Evidência · ${c.name}`}
          disabled={somenteLeitura}
          className={exigeEvid && !s?.evidence.trim() ? 'bad' : ''}
          placeholder={fase==='desk'?'Fonte ou material já recebido que sustenta a nota (se houver)':exigeEvid ? `Evidência obrigatória (nota acima de ${metodo.evidenceAboveScore}): link ou anotação` : 'Evidência (link ou anotação) · opcional até a nota 3'}
          value={s?.evidence ?? ''}
          onChange={(ev) => mudar({ evidence: ev.target.value })}
        />
        <select
          aria-label={`Força da evidência · ${c.code}`}
          data-forca={c.id}
          disabled={somenteLeitura || v == null}
          value={s?.forca ?? ''}
          title="Declarada: a startup disse · Documento: enviou comprovante · Fonte oficial: ANVISA, INPI, PNCP, Receita ou edital conferido"
          onChange={(ev) => mudar({ forca: (ev.target.value || null) as NotaCriterio['forca'] })}
        >
          <option value="">{forcaAuto ? `Força: ${FORCAS.find(([id]) => id === forcaAuto)?.[0].replace('_', ' ')} (automática)` : 'Força da evidência'}</option>
          {FORCAS.map(([id, nome]) => (
            <option key={id} value={id}>
              {nome}
            </option>
          ))}
        </select>
      </div>
      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(260px, 1fr))', gap: 8 }}>
      <input aria-label={`Observação · ${c.name}`} disabled={somenteLeitura} placeholder="Observação do analista (opcional)" value={s?.justification ?? ''} onChange={(ev) => mudar({ justification: ev.target.value })} />
      {/* Proposta revisada: incerteza por critério e "não se aplica" justificado (não sobe a nota). */}
      <input
        aria-label={`Incerteza · ${c.code}`}
        data-incerteza={c.id}
        disabled={somenteLeitura}
        maxLength={300}
        placeholder="Incerteza: o que falta saber e como verificar (opcional)"
        value={s?.incerteza ?? ''}
        onChange={(ev) => mudar({ incerteza: ev.target.value })}
      />
      </div>
      {/* Metodologia completa: nota na reunião acima de 3 exige fonte, link público e data da consulta. */}
      {completo && fase === 'interview' && (
        <Consultas codigo={c.code} fontes={c.keyQuestion?.sources ?? []} consultas={(s?.consultas ?? []) as ConsultaPesquisa[]} mudar={(consultas) => mudar({ consultas })} />
      )}
      {!c.required && (
        <div data-nao-aplica={c.id} style={{ fontSize: 13 }}>
          <label>
            <input
              type="checkbox"
              disabled={somenteLeitura}
              checked={!!s?.naoAplica}
              onChange={(ev) => mudar(ev.target.checked ? { naoAplica: { justificativa: '' }, value: null, filledBy: null } : { naoAplica: undefined })}
            />{' '}
            Não se aplica a esta empresa
          </label>
          {s?.naoAplica && (
            <textarea
              rows={2}
              aria-label={`Por que não se aplica · ${c.code}`}
              disabled={somenteLeitura}
              placeholder="Justifique (pelo menos 20 caracteres). O critério fica fora da conta e não sobe a nota."
              value={s.naoAplica.justificativa}
              onChange={(ev) => mudar({ naoAplica: { justificativa: ev.target.value } })}
            />
          )}
        </div>
      )}
    </div>
  );
}

/**
 * Nota sugerida automaticamente (regra versionada): pede confirmação do analista e, depois, mostra
 * "Sugerida X → confirmada Y". Mudança de mais de 1 ponto exige justificativa própria.
 */
export function SugestaoNota({ s, confirmar, somenteLeitura = false }: { s: NotaCriterio; confirmar: () => void; somenteLeitura?: boolean }): ReactElement | null {
  const sug = s.suggested;
  if (!sug) return null;
  const pendente = s.filledBy === 'startup';
  const diverge = s.value != null && Math.abs(s.value - sug.value) > DIFERENCA_MAXIMA_SEM_JUSTIFICATIVA;
  const faltaJustificativa = !pendente && diverge && !temJustificativaPropria(s);
  return (
    <div className={`dsc-sug ${pendente || faltaJustificativa ? 'pend' : 'ok'}`} style={pendente || faltaJustificativa ? { background: '#fff7e6', borderColor: '#f0c36d', color: '#7a4f00' } : undefined} data-sugestao={pendente ? 'pendente' : 'confirmada'} title={`Regra ${sug.rule} · versão ${sug.version} · ${sug.source}`}>
      {pendente ? (
        <>
          <span>
            Nota <b>{sug.value}</b> sugerida pelo formulário (autodeclarada): confirme ou escolha outra nota.
          </span>
          {!somenteLeitura && (
            <button type="button" className="btn" onClick={confirmar}>
              Confirmar
            </button>
          )}
        </>
      ) : (
        <span>
          Sugerida {sug.value} → confirmada {s.value ?? 'em branco'}
          {faltaJustificativa && <b> · escreva a justificativa na observação (mudou mais de {DIFERENCA_MAXIMA_SEM_JUSTIFICATIVA} ponto)</b>}
        </span>
      )}
    </div>
  );
}

/** Lista de critérios; o B1 recebe a sugestão da régua a partir do enquadramento. */
export function ListaCriterios({
  metodo,
  criterios,
  notas,
  mudarNota,
  enquadramento,
  somenteLeitura = false,
  formulario = [],
  fase,
  perguntas,
  mudarPerguntas,
}: {
  formulario?: readonly RespostaFormulario[];
  metodo: MetodoDisec;
  criterios: readonly CriterioDisec[];
  notas: readonly NotaCriterio[];
  mudarNota: (id: string, p: Partial<NotaCriterio>) => void;
  enquadramento: Enquadramento;
  somenteLeitura?: boolean;
  fase?: 'desk' | 'interview';
  perguntas?: Record<string, string[]>;
  mudarPerguntas?: (id: string, respostas: string[]) => void;
}): ReactElement {
  const sug = b1FromVertical(enquadramento.primaryVertical, enquadramento.verticalFit, metodo);
  return (
    <div className="n2q3">
      {criterios.map((c) => (
        <CartaoCriterio
          key={c.id}
          c={c}
          s={notas.find((x) => x.id === c.id)}
          metodo={metodo}
          // Dar nota desfaz o "não se aplica" (as duas coisas juntas o servidor recusa).
          mudar={(p) => mudarNota(c.id, p.value != null ? { ...p, naoAplica: undefined } : p)}
          sugestaoB1={c.id === 'vertical' ? sug : undefined}
          somenteLeitura={somenteLeitura}
          formulario={formulario}
          fase={fase}
          respostasExtras={perguntas?.[c.id]}
          mudarExtras={mudarPerguntas ? (respostas) => mudarPerguntas(c.id, respostas) : undefined}
        />
      ))}
    </div>
  );
}

/** Notas vazias de todos os critérios, completando as já gravadas. */
export function notasIniciais(metodo: MetodoDisec, gravadas: readonly NotaCriterio[] = []): NotaCriterio[] {
  return metodo.criteria.map((c) => {
    const s = gravadas.find((x) => x.id === c.id);
    return { id: c.id, value: s?.value ?? null, filledBy: s?.filledBy ?? null, justification: s?.justification ?? '', evidence: s?.evidence ?? '', ...(s?.answers ? { answers: s.answers } : {}), ...(s?.suggested ? { suggested: s.suggested } : {}), ...(s?.forca ? { forca: s.forca } : {}), ...(s?.consultas?.length ? { consultas: s.consultas } : {}), ...(s?.incerteza ? { incerteza: s.incerteza } : {}), ...(s?.naoAplica ? { naoAplica: s.naoAplica } : {}), ...(s?.deskResearch ? { deskResearch: s.deskResearch } : {}) };
  });
}
