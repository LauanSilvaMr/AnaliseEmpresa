/**
 * "Diagnóstico de origem": cópia congelada do que a captação (Sistema Filho) sabia da empresa no momento do
 * encaminhamento — resultado, trilha, vertical, pontuação e fatores, filtros de elegibilidade, histórico da
 * oportunidade, tempos e sessões. Vem de onboarding.childOrigin (GET /api/analyses/{id}); o servidor só o
 * entrega a quem pode ler a captação.
 */
import type { CSSProperties, ReactNode } from 'react';
import { TR_C, VERT_C } from '../../diagnosis/painel/dadosCaptacao';
import { OPORTUNIDADE, dataHora } from '../../diagnosis/painel/formato';

type Num = number | null | undefined;
interface Dimensao { nome: string; percentual: Num; praticas_implantadas?: Num; praticas_total?: Num }
interface Filtro { filtro: string; nome: string; situacao: string; justificativa: string }
interface Passo { em: string; de: string | null; para: string; motivo: string }
interface Etapa { etapa: number; concluidaEm: string; segundos: Num }
interface Sessao { etapa?: Num; inicio?: string; ultimo_sinal?: string; segundos_ativos?: Num }
interface Resposta { indice: number; etapa: number; dimensao: string; pergunta: string; tipo: string; valores: string[] }
export interface ChildOrigin {
  versao: number;
  capturadoEm: string;
  origem: { instancia: string; formVersao: string; revisaoDiagnostico: Num; atualizadoEm?: string };
  perfil: Record<string, string>;
  resultado: { percentual?: Num; nivel?: string; proximo_nivel?: string | null; pontos_ate_proximo_nivel?: Num; dimensoes?: Dimensao[]; pontos_fortes?: string[]; pontos_atencao?: string[] } | null;
  respostas: Resposta[];
  pontuacao: { leadScore: Num; fatores?: Record<string, Num>; prioridade?: string; trilha: string | null; vertical: { codigo: string; nome: string; nivel: string } | null; proximoPasso?: string } | null;
  elegibilidade: { regrasVersao: string; situacao: string; excecao: boolean; filtros: Filtro[]; pendencias: string[] } | null;
  oportunidade: { prioridade: string | null; motivoPrioridade: string; interessado: boolean | null; responsavel: string | null; historico: Passo[] };
  telemetria: { etapas: Etapa[]; sessoes: Sessao[]; contatos: Array<{ em: string; tipo: string }> };
  consentimento: { versao?: string; em?: string } | null;
  encaminhamento: { justificativa: string; excecao: boolean; porNome: string | null };
}

const css = (v: Record<string, string | number>) => v as CSSProperties;
const PRIORIDADE: Record<string, string> = { ALTA: 'Alta', MEDIA: 'Média', BAIXA: 'Baixa', HIGH: 'Alta', NORMAL: 'Normal', LOW: 'Baixa' };
const FATOR: Record<string, string> = { completude: 'Completude', maturidade: 'Maturidade', engajamento: 'Engajamento', contato: 'Contato' };
/** Pontos máximos de cada fator no lead score (scoreChildLead): somam 100. */
const FATOR_MAX: Record<string, number> = { completude: 35, maturidade: 35, engajamento: 15, contato: 15 };
const PERFIL: Record<string, string> = { tipo: 'Tipo de organização', setor: 'Setor', porte: 'Porte', tempo: 'Tempo de atuação', cidade: 'Cidade', uf: 'UF', responsavel: 'Responsável', email: 'E-mail', telefone: 'Telefone', organizacao: 'Organização' };
const ETAPA: Record<number, string> = { 1: 'Sobre a organização', 2: 'Organização e gestão', 3: 'Solução e operação', 4: 'Público e finanças', 5: 'Resultado' };
const CONTATO: Record<string, string> = { contato_email: 'Pediu contato por e-mail', contato_whatsapp: 'Pediu contato por WhatsApp' };

const duracao = (s: Num) => (s == null ? '—' : s < 60 ? `${s} s` : s < 3600 ? `${Math.floor(s / 60)} min ${s % 60} s` : `${Math.floor(s / 3600)} h ${Math.floor((s % 3600) / 60)} min`);
const corSit = (s: string) => (/^aprovad/i.test(s) ? '#14574B' : /reprov|fora/i.test(s) ? '#A34444' : '#B45309');

function Barra({ rotulo, valor, max = 100, extra }: { rotulo: string; valor: Num; max?: number; extra?: ReactNode }) {
  const v = Math.max(0, Math.min(max, Number(valor) || 0));
  return (
    <div className="ori-bar">
      <div className="ori-bar-t"><span>{rotulo}</span><b>{valor == null ? '—' : max === 100 ? `${Math.round(v)}%` : `${Math.round(v)} de ${max} pts`}</b></div>
      <div className="ori-bar-f" role="img" aria-label={`${rotulo}: ${valor ?? 'sem dado'}`}><i style={{ width: `${(v / max) * 100}%` }} /></div>
      {extra && <small>{extra}</small>}
    </div>
  );
}

function Bloco({ titulo, children }: { titulo: string; children: ReactNode }) {
  return <div className="ori-b"><h3>{titulo}</h3>{children}</div>;
}

export function OrigemDiagnostico({ o, comRespostas }: { o: ChildOrigin; comRespostas: boolean }) {
  const r = o.resultado, p = o.pontuacao, el = o.elegibilidade, op = o.oportunidade, tel = o.telemetria;
  const ativo = (tel.sessoes || []).reduce((s, x) => s + (Number(x.segundos_ativos) || 0), 0);
  const perfil = Object.entries(o.perfil || {}).filter(([k, v]) => v && !['organizacao', 'responsavel', 'email', 'telefone'].includes(k));
  const kpis: Array<[string, ReactNode, string?]> = [
    ['Resultado do diagnóstico', r?.percentual != null ? `${r.percentual}%` : '—', r?.nivel],
    ['Trilha', p?.trilha ? <span className="trl" style={{ background: (TR_C as Record<string, string>)[p.trilha] ?? '#0E3A34' }}>{p.trilha}</span> : '—'],
    ['Vertical', p?.vertical ? <span className="vtag" style={{ background: VERT_C[p.vertical.codigo] ?? '#8593A6' }}>{p.vertical.codigo}</span> : '—', p?.vertical?.nome],
    ['Pontuação de captação', p?.leadScore ?? '—', p?.prioridade ? `Prioridade ${PRIORIDADE[p.prioridade] ?? p.prioridade}` : undefined],
    ['Elegibilidade', el?.situacao || '—', el?.excecao ? 'Encaminhada por exceção' : undefined],
  ];

  return (
    <section id="ev4-origem" className="qd ori" style={{ ...css({ '--a': '#6D28D9' }), marginTop: 14 }} aria-labelledby="ev4-q-origem">
      <div className="qh"><div>
        <h2 id="ev4-q-origem">Diagnóstico de origem (captação)</h2>
        <p>Registro congelado em {dataHora(o.capturadoEm)}, no encaminhamento · formulário {o.origem.formVersao} · revisão {o.origem.revisaoDiagnostico ?? '—'}</p>
      </div></div>

      <div className="ori-kpis">{kpis.map(([k, v, s]) => <div key={k} className="ori-kpi"><small>{k}</small><b>{v}</b>{s && <span>{s}</span>}</div>)}</div>

      <div className="ori-g">
        <Bloco titulo="Dimensões do diagnóstico">
          {(r?.dimensoes || []).length ? (r!.dimensoes!).map((d) => (
            <Barra key={d.nome} rotulo={d.nome} valor={d.percentual} extra={d.praticas_total != null ? `${d.praticas_implantadas ?? 0} de ${d.praticas_total} práticas` : undefined} />
          )) : <p className="sub">Sem resultado por dimensão.</p>}
          {r?.proximo_nivel && <p className="sub">Próximo nível: <b>{r.proximo_nivel}</b>{r.pontos_ate_proximo_nivel != null ? ` (faltam ${r.pontos_ate_proximo_nivel} pontos)` : ''}.</p>}
          {!!r?.pontos_fortes?.length && <p className="sub">Pontos fortes: {r.pontos_fortes.join(', ')}.</p>}
          {!!r?.pontos_atencao?.length && <p className="sub">Pontos de atenção: {r.pontos_atencao.join(', ')}.</p>}
        </Bloco>
        <Bloco titulo="Pontuação de captação">
          {p?.fatores ? Object.entries(p.fatores).map(([k, v]) => <Barra key={k} rotulo={FATOR[k] ?? k} valor={v} max={FATOR_MAX[k] ?? 100} />) : <p className="sub">Sem fatores registrados.</p>}
          {p?.proximoPasso && <p className="sub">Próximo passo sugerido: {p.proximoPasso}</p>}
          {p?.vertical && <p className="sub">Vertical {p.vertical.codigo} · {p.vertical.nome} ({p.vertical.nivel}).</p>}
        </Bloco>
      </div>

      {el && (
        <Bloco titulo={`Filtros de elegibilidade${el.regrasVersao ? ` · regras ${el.regrasVersao}` : ''}`}>
          <div className="ori-tab" role="table" aria-label="Filtros de elegibilidade">
            {el.filtros.map((f) => (
              <div key={f.filtro} role="row"><span role="cell"><b>{f.filtro}</b> {f.nome}</span><span role="cell" className="pill" style={css({ '--c': corSit(f.situacao) })}>{f.situacao}</span><span role="cell" className="sub">{f.justificativa}</span></div>
            ))}
          </div>
          {!!el.pendencias.length && <p className="sub">Pendências: {el.pendencias.join(' ')}</p>}
          <p className="sub">Avaliação feita no painel do Diagnóstico Empresarial no momento do encaminhamento.</p>
        </Bloco>
      )}

      <div className="ori-g">
        <Bloco titulo="Perfil informado no formulário">
          <div className="kvg g">{perfil.length ? perfil.map(([k, v]) => <div key={k}><small>{PERFIL[k] ?? k}</small><b>{v}</b></div>) : <p className="sub">Sem dados adicionais.</p>}</div>
        </Bloco>
        <Bloco titulo="Tempo e engajamento">
          <div className="ori-tab" role="table" aria-label="Tempo por etapa">
            {tel.etapas.map((t) => <div key={t.etapa} role="row"><span role="cell">{t.etapa}. {ETAPA[t.etapa] ?? `Etapa ${t.etapa}`}</span><span role="cell">{duracao(t.segundos)}</span><span role="cell" className="sub">{dataHora(t.concluidaEm)}</span></div>)}
          </div>
          <p className="sub">{tel.sessoes.length} sessão(ões) · {duracao(ativo)} ativos{op.interessado ? ' · pediu contato' : ''}.</p>
          {tel.contatos.map((c, i) => <p key={i} className="sub">{CONTATO[c.tipo] ?? c.tipo} em {dataHora(c.em)}.</p>)}
        </Bloco>
      </div>

      <Bloco titulo="Oportunidade e encaminhamento">
        <div className="kvg g">
          <div><small>Prioridade na captação</small><b>{op.prioridade ? PRIORIDADE[op.prioridade] ?? op.prioridade : '—'}</b></div>
          <div><small>Motivo da prioridade</small><b>{op.motivoPrioridade || '—'}</b></div>
          <div><small>Encaminhada por</small><b>{o.encaminhamento.porNome || '—'}{o.encaminhamento.excecao ? ' (exceção)' : ''}</b></div>
          <div className="w2"><small>Justificativa</small><b>{o.encaminhamento.justificativa || '—'}</b></div>
          <div><small>Consentimento</small><b>{o.consentimento?.em ? `${dataHora(o.consentimento.em)}${o.consentimento.versao ? ` · versão ${o.consentimento.versao}` : ''}` : '—'}</b></div>
        </div>
        {!!op.historico.length && (
          <div className="ori-tab" role="table" aria-label="Histórico da oportunidade">
            {op.historico.map((h, i) => <div key={i} role="row"><span role="cell">{dataHora(h.em)}</span><span role="cell">{OPORTUNIDADE[h.de ?? ''] ?? h.de ?? '—'} → {OPORTUNIDADE[h.para] ?? h.para}</span><span role="cell" className="sub">{h.motivo}</span></div>)}
          </div>
        )}
      </Bloco>

      {comRespostas && o.respostas.length > 0 && (
        <details className="ori-b">
          <summary><b>Respostas registradas no encaminhamento ({o.respostas.length})</b></summary>
          <div className="ori-tab" role="table" aria-label="Respostas">
            {o.respostas.map((q) => <div key={q.indice} role="row"><span role="cell">{q.indice + 1}. {q.pergunta}</span><span role="cell" className="sub">{q.dimensao}</span><span role="cell"><b>{q.tipo === 'sn' ? (q.valores[0] === '1' ? 'Sim' : q.valores[0] === '0' ? 'Não' : '—') : q.valores.length ? `${q.valores.length} marcada(s)` : 'Nenhuma'}</b></span></div>)}
          </div>
        </details>
      )}
    </section>
  );
}
