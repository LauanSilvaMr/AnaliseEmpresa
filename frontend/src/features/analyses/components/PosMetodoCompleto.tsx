/**
 * Metodologia completa (2026.12.4): peças que acompanham o resultado e a reunião.
 *  - FichaReuniao: 1 página gerada da N1 (notas, indícios, riscos, confiança, pontos e perguntas-chave).
 *  - FaltaParaConverter: o que mudaria a trilha (simulação sobre as notas, sem inventar prova).
 *  - OpiniaoStartup: duas perguntas rápidas sobre a reunião, registradas pelo analista.
 *  - MarcosEContestacao: validade, prazo de contestação e marcos de 6 e 12 meses, com registro de evidência.
 * Nada aqui altera nota: são leituras e registros auxiliares.
 */
import { useEffect, useState, type ReactElement } from 'react';
import { proximosPassos, type ResultadoPesquisaCompleta } from '../../../../../shared/disec-completo.mjs';
import type { MetodoDisec, PayloadDisec } from '../../../../../shared/disec-method.mjs';
import { fm1 } from '../lib';
import { avisar, registrarOpiniao, registrarProvas, useCentral } from '../store';
import type { LinhaFila } from '../types';

const caixa = { background: '#f6faf8', border: '1px solid #cfe0d8', borderRadius: 12, padding: '12px 14px', display: 'grid', gap: 6, fontSize: 14 } as const;
const PILAR: Record<string, string> = { maturity: 'Maturidade', alignment: 'Alinhamento' };

/* ---------------------------------------------------------------- Ficha da reunião */

const esc = (v: unknown) => String(v ?? '').replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);

export function dadosDaFicha(l: LinhaFila, metodo: MetodoDisec | null) {
  const n1 = l.fluxo.data.n1;
  const p = n1?.pesquisa as ResultadoPesquisaCompleta | undefined;
  const vertical = n1?.inputs?.indicios?.primaryVertical || '';
  const perguntas = (metodo?.criteria ?? []).filter((c) => ['B1', 'B3'].includes(c.code)).map((c) => ({ code: c.code, nome: c.name, pergunta: c.keyQuestion?.text ?? '' }));
  return {
    empresa: l.e.n,
    maturidade: n1?.preliminar?.maturidade ?? null,
    alinhamento: n1?.preliminar?.alinhamento ?? null,
    trilha: n1?.preliminar?.trilha ?? null,
    confianca: p?.confidence?.level ?? null,
    peso: p?.confidence?.provenWeight ?? null,
    vertical,
    riscos: (p?.riscos?.signals ?? []).filter((s) => s.status && s.status !== 'clear').map((s) => `${s.code}: ${s.status}${s.detail ? ` — ${s.detail}` : ''}`),
    pontos: (n1?.pontos ?? []).map((x) => x.texto),
    provas: (l.fluxo.data.provas ?? []).map((x) => `${TIPOS_PROVA.find(([v]) => v === x.tipo)?.[1] ?? x.tipo}: ${x.descricao}${x.url ? ` (${x.url})` : ''}`),
    perguntas,
  };
}

export function abrirFichaParaImpressao(l: LinhaFila, metodo: MetodoDisec | null): void {
  const d = dadosDaFicha(l, metodo);
  const lista = (xs: string[], vazio: string) => (xs.length ? `<ul>${xs.map((x) => `<li>${esc(x)}</li>`).join('')}</ul>` : `<p>${vazio}</p>`);
  const html = `<!doctype html><html lang="pt-BR"><head><meta charset="utf-8"><title>Ficha da reunião · ${esc(d.empresa)}</title>
<style>@page{size:A4;margin:14mm}body{font:12.5px/1.45 system-ui,sans-serif;color:#17332c}h1{font-size:19px;margin:0 0 2px}h2{font-size:13px;margin:12px 0 3px;text-transform:uppercase;letter-spacing:.05em;color:#14574b}p,ul{margin:2px 0}ul{padding-left:18px}.g{display:flex;gap:18px}.g b{font-size:18px}</style></head><body>
<h1>Ficha da reunião · ${esc(d.empresa)}</h1><p>Gerada da N1 (pesquisa de mesa). O Alinhamento abaixo é preliminar e não entra na nota final.</p>
<div class="g"><p>Maturidade<br><b>${esc(fm1(d.maturidade))}</b></p><p>Alinhamento preliminar<br><b>${esc(fm1(d.alinhamento))}</b></p><p>Trilha prevista<br><b>${esc(d.trilha ?? '—')}</b></p><p>Confiança da pesquisa<br><b>${esc(d.confianca ?? '—')}</b></p><p>Vertical provável<br><b>${esc(d.vertical || '—')}</b></p></div>
<h2>Riscos e alertas</h2>${lista(d.riscos, 'Nenhum sinal registrado.')}
<h2>Pontos a confirmar na reunião</h2>${lista(d.pontos, 'Nenhum ponto pendente.')}
<h2>Provas de alinhamento enviadas</h2>${lista(d.provas, 'Nenhuma prova enviada.')}
<h2>Perguntas-chave da vertical</h2>${lista(d.perguntas.map((q) => `${q.code} ${q.nome}: ${q.pergunta}`), 'Sem perguntas cadastradas.')}
<p style="margin-top:10px;font-size:11px;color:#5b706a">Módulos de perguntas extras por vertical aguardam validação da equipe e não constam desta ficha.</p>
</body></html>`;
  // Sem 'noopener': com ele window.open devolve null e a ficha não poderia ser escrita. O vínculo é cortado logo depois.
  const w = window.open('', '_blank', 'width=900,height=1100');
  if (!w) { avisar('O navegador bloqueou a janela da ficha. Libere pop-ups para imprimir.'); return; }
  w.opener = null;
  w.document.open(); w.document.write(html); w.document.close();
  w.focus(); w.print();
}

export function FichaReuniao({ l, metodo }: { l: LinhaFila; metodo: MetodoDisec | null }): ReactElement | null {
  if (l.fluxo.data.workflow !== '2026.12.4' || !l.fluxo.data.n1?.pesquisa) return null;
  const d = dadosDaFicha(l, metodo);
  return (
    <section data-ficha-reuniao style={caixa} aria-label="Ficha da reunião">
      <b>Ficha da reunião · 1 página</b>
      <span>Maturidade {fm1(d.maturidade)} · Alinhamento <i>preliminar</i> {fm1(d.alinhamento)} · trilha prevista {d.trilha ?? '—'} · confiança {d.confianca ?? '—'} · vertical provável {d.vertical || '—'}</span>
      <span>{d.pontos.length} ponto(s) a confirmar · {d.riscos.length} alerta(s) de risco</span>
      <div><button type="button" className="btn" onClick={() => abrirFichaParaImpressao(l, metodo)}>Imprimir a ficha</button></div>
    </section>
  );
}

/* ---------------------------------------------------------------- O que falta para Converter */

export function FaltaParaConverter({ l, metodo, payload, trilha, notas }: { l: LinhaFila; metodo: MetodoDisec | null; payload: PayloadDisec | null; trilha: string | null; notas?: Record<string, number | null> | null }): ReactElement | null {
  if (l.fluxo.data.workflow !== '2026.12.4' || !metodo || !payload) return null;
  let passos: ReturnType<typeof proximosPassos> = [];
  try { passos = proximosPassos(payload as never, metodo as never); } catch { passos = []; }
  const pre = l.fluxo.data.n1?.preliminar;
  const dif = pre?.alinhamento != null && notas?.alignment != null ? Math.abs(notas.alignment - pre.alinhamento) : null;
  const nomeDe = (id: string) => metodo.criteria.find((c) => c.id === id);
  return (
    <section data-falta-converter style={caixa} aria-label="O que falta para Converter">
      <b>Trilha prevista na N1: {pre?.trilha ?? '—'} · trilha oficial: {trilha ?? 'em avaliação'}</b>
      {dif != null && (
        <span data-dif-alinhamento>
          Alinhamento: preliminar {fm1(pre?.alinhamento)} → oficial {fm1(notas?.alignment)} (diferença {fm1(dif)}){dif > 20 ? ' · acima de 20 pontos: a justificativa fica registrada na ata da reunião.' : '.'}
        </span>
      )}
      {trilha === 'Converter' ? (
        <span>Já está em Converter.</span>
      ) : passos.length ? (
        <>
          <span>Subir um ponto em um destes critérios (com a prova exigida) já mudaria a trilha:</span>
          <ul style={{ margin: 0, paddingLeft: 18 }}>
            {passos.map((x) => (
              <li key={x.id}>{x.code} {nomeDe(x.id)?.name ?? ''} ({PILAR[x.pillar] ?? x.pillar}): de {x.from} para {x.to} → trilha {x.route}</li>
            ))}
          </ul>
        </>
      ) : (
        <span>Nenhum critério isolado muda a trilha: é preciso evoluir mais de um (veja o plano de 30, 60 e 90 dias).</span>
      )}
    </section>
  );
}

/* ---------------------------------------------------------------- Três provas de alinhamento */

const TIPOS_PROVA: Array<[string, string]> = [['piloto_ou_contrato_sus', 'Piloto ou contrato no SUS'], ['contato_fiocruz_ou_sesa', 'Contato com a Fiocruz ou a Sesa'], ['estudo_de_impacto', 'Estudo de impacto']];

export function ProvasAlinhamento({ l }: { l: LinhaFila }): ReactElement | null {
  const { ocupado } = useCentral();
  const [itens, setItens] = useState<Array<{ tipo: string; descricao: string; url: string }>>(l.fluxo.data.provas ?? []);
  if (l.fluxo.data.workflow !== '2026.12.4') return null;
  const mudar = (i: number, p: Partial<{ tipo: string; descricao: string; url: string }>) => setItens(itens.map((x, n) => (n === i ? { ...x, ...p } : x)));
  const valido = itens.every((x) => x.descricao.trim().length >= 10);
  return (
    <section data-provas style={caixa} aria-label="Provas de alinhamento">
      <b>Até três provas de alinhamento (opcional)</b>
      <small>A startup envia, se tiver, itens que mostrem encaixe. A reunião parte de prova, não de promessa.</small>
      {itens.map((x, i) => (
        <div key={i} style={{ display: 'grid', gap: 6, gridTemplateColumns: 'minmax(180px,1fr) 2fr 2fr auto' }}>
          <select aria-label={`Tipo da prova ${i + 1}`} value={x.tipo} onChange={(e) => mudar(i, { tipo: e.target.value })}>{TIPOS_PROVA.map(([v, r]) => <option key={v} value={v}>{r}</option>)}</select>
          <input aria-label={`Descrição da prova ${i + 1}`} maxLength={500} placeholder="O que a prova mostra (mín. 10 caracteres)" value={x.descricao} onChange={(e) => mudar(i, { descricao: e.target.value })} />
          <input aria-label={`Link da prova ${i + 1}`} type="url" placeholder="https:// (opcional)" value={x.url} onChange={(e) => mudar(i, { url: e.target.value })} />
          <button type="button" className="btn" onClick={() => setItens(itens.filter((_, n) => n !== i))}>Remover</button>
        </div>
      ))}
      <div style={{ display: 'flex', gap: 8 }}>
        {itens.length < 3 && <button type="button" className="btn" onClick={() => setItens([...itens, { tipo: TIPOS_PROVA[0][0], descricao: '', url: '' }])}>+ Prova de alinhamento</button>}
        <button type="button" className="btn dk" disabled={ocupado || !valido} onClick={() => void registrarProvas(l, itens)}>Salvar provas</button>
      </div>
    </section>
  );
}

/* ---------------------------------------------------------------- Opinião da startup */

const NIVEIS: Array<['sim' | 'em parte' | 'nao', string]> = [['sim', 'Sim'], ['em parte', 'Em parte'], ['nao', 'Não']];

export function OpiniaoStartup({ l }: { l: LinhaFila }): ReactElement | null {
  const { ocupado } = useCentral();
  const atual = l.fluxo.data.opiniao;
  const [claro, setClaro] = useState<string>(atual?.claro ?? '');
  const [mostrou, setMostrou] = useState<string>(atual?.mostrou ?? '');
  const [comentario, setComentario] = useState(atual?.comentario ?? '');
  if (l.fluxo.data.workflow !== '2026.12.4') return null;
  const grupo = (rotulo: string, valor: string, mudar: (v: string) => void) => (
    <div role="radiogroup" aria-label={rotulo} style={{ display: 'flex', gap: 8, flexWrap: 'wrap', alignItems: 'center' }}>
      <span style={{ minWidth: 260 }}>{rotulo}</span>
      {NIVEIS.map(([v, r]) => (
        <button key={v} type="button" role="radio" aria-checked={valor === v} className={valor === v ? 'btn dk' : 'btn'} onClick={() => mudar(v)}>{r}</button>
      ))}
    </div>
  );
  return (
    <section data-opiniao-startup style={caixa} aria-label="Opinião da startup sobre a reunião">
      <b>Opinião da startup sobre a reunião</b>
      <small>Pergunte à startup e registre a resposta. Serve só para acompanhar a justiça da avaliação; não muda nota.</small>
      {grupo('A reunião foi clara?', claro, setClaro)}
      {grupo('Pudemos mostrar o que importa?', mostrou, setMostrou)}
      <label className="fld2">Comentário (opcional, sem dados pessoais)<textarea rows={2} maxLength={500} value={comentario} onChange={(e) => setComentario(e.target.value)} /></label>
      <div>
        <button type="button" className="btn dk" disabled={ocupado || !claro || !mostrou} onClick={() => void registrarOpiniao(l, { claro, mostrou, comentario })}>Registrar opinião</button>
        {atual && <small style={{ marginLeft: 10 }}>Registrada em {new Date(atual.em).toLocaleDateString('pt-BR')}.</small>}
      </div>
    </section>
  );
}

/* ---------------------------------------------------------------- Validade, contestação e marcos */

interface Acompanhamento { id: string; kind: 'appeal' | 'milestone' | 'feedback'; summary: string; evidence: string; month: number | null; created_at: string }
const SOMAR_DIAS = (iso: string, d: number) => new Date(new Date(iso).getTime() + d * 86400000);
const SOMAR_MESES = (iso: string, m: number) => { const x = new Date(iso); x.setMonth(x.getMonth() + m); return x; };
const dia = (x: Date) => x.toLocaleDateString('pt-BR');
const ROT: Record<Acompanhamento['kind'], string> = { appeal: 'Contestação com evidência nova', milestone: 'Marco de acompanhamento', feedback: 'Retorno da startup' };

export function MarcosEContestacao({ l, metodo }: { l: LinhaFila; metodo: MetodoDisec | null }): ReactElement | null {
  const startupId = l.e.realId;
  const evaluationId = l.fluxo.data.n2?.avaliacao;
  const [result, setResult] = useState<{id:string;published_at:string} | null>(null);
  const publicadaEm = result?.id === evaluationId ? result?.published_at : undefined;
  const politica = (metodo as unknown as { workflowPolicy?: { contestDays?: number } } | null)?.workflowPolicy;
  const meses = metodo?.validityMonths ?? 12;
  const prazo = politica?.contestDays ?? 15;
  const [itens, setItens] = useState<Acompanhamento[]>([]);
  const [kind, setKind] = useState<Acompanhamento['kind']>('milestone');
  const [mes, setMes] = useState(6);
  const [resumo, setResumo] = useState('');
  const [evid, setEvid] = useState('');
  const [erro, setErro] = useState('');
  const [busy, setBusy] = useState(false);
  const caminho = `/api/startups/${encodeURIComponent(startupId ?? '')}/disec-followup`;
  const [versao, setVersao] = useState(0);
  useEffect(() => {
    const api=window.adtisApiReal;
    if (!api || !startupId || !evaluationId || l.fluxo.data.workflow !== '2026.12.4') return;
    let alive=true;
    void api.request<{result:{id:string;published_at:string}|null; items:Acompanhamento[]}>(caminho).then(data => {
      if (!alive) return;
      setResult(data.result);
      setItens(data.items);
      setErro('');
    }).catch((e: Error) => { if (alive) setErro(e.message); });
    return () => { alive=false; };
  }, [caminho, startupId, evaluationId, l.fluxo.data.workflow, versao]);
  if (l.fluxo.data.workflow !== '2026.12.4' || !startupId) return null;
  if (!publicadaEm) return erro ? <p role="alert">{erro}</p> : null;
  const registrar = async () => {
    const api = window.adtisApiReal; if (!api || busy) return;
    setBusy(true); setErro('');
    try {
      await api.request(caminho, { method: 'POST', body: { evaluationId, kind, summary: resumo.trim(), evidence: evid.trim(), month: kind === 'milestone' ? mes : null } });
      setResumo(''); setEvid(''); setVersao(v=>v+1); avisar('Acompanhamento registrado');
    } catch (e) { setErro((e as Error).message); } finally { setBusy(false); }
  };
  return (
    <section data-marcos style={caixa} aria-label="Validade, contestação e marcos">
      <b>Validade, contestação e marcos</b>
      <span>Resultado publicado em {dia(new Date(publicadaEm))} · vale até {dia(SOMAR_MESES(publicadaEm, meses))} ({meses} meses).</span>
      <span>Contestação com evidência nova até {dia(SOMAR_DIAS(publicadaEm, prazo))} ({prazo} dias); a reavaliação é feita por outro analista.</span>
      <span>Marcos de acompanhamento: {dia(SOMAR_MESES(publicadaEm, 6))} (6 meses) e {dia(SOMAR_MESES(publicadaEm, 12))} (12 meses).</span>
      {itens.length > 0 && (
        <ul style={{ margin: 0, paddingLeft: 18 }}>
          {itens.map((x) => <li key={x.id}>{ROT[x.kind]}{x.month ? ` (${x.month} meses)` : ''}: {x.summary} · <a href={x.evidence} target="_blank" rel="noopener noreferrer">evidência</a> · {dia(new Date(x.created_at))}</li>)}
        </ul>
      )}
      <div style={{ display: 'grid', gap: 6 }}>
        <label className="fld2">Tipo<select value={kind} onChange={(e) => setKind(e.target.value as Acompanhamento['kind'])}><option value="milestone">Marco (piloto, registro, contrato, investimento, admissão)</option><option value="appeal">Contestação com evidência nova</option><option value="feedback">Retorno da startup</option></select></label>
        {kind === 'milestone' && <label className="fld2">Marco de<select value={mes} onChange={(e) => setMes(Number(e.target.value))}><option value={6}>6 meses</option><option value={12}>12 meses</option></select></label>}
        <label className="fld2">Relato (mín. 20 caracteres)<textarea rows={2} maxLength={4000} value={resumo} onChange={(e) => setResumo(e.target.value)} /></label>
        <label className="fld2">Link da evidência<input type="url" placeholder="https://" value={evid} onChange={(e) => setEvid(e.target.value)} /></label>
        {erro && <p role="alert" className="dnote">{erro}</p>}
        <div><button type="button" className="btn dk" disabled={busy || resumo.trim().length < 20 || !evid.trim()} onClick={() => void registrar()}>Registrar</button></div>
      </div>
    </section>
  );
}
