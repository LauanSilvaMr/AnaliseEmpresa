/** Aba "Alertas" no layout do modelo: conclusões do Web-Forms, trilhas, fatores da pontuação e novas conclusões. */
import type { ContextoDiag } from './contexto';
import { GraficoLinhas, Kpi } from './Graficos';
import { FATORES, TRILHAS, TR_C, TR_MSG, type Linha } from './dadosCaptacao';
import { chaveDiag, dataHora, ha, telefone } from './formato';

const FUSO = 'America/Fortaleza';
const dia = (t: number | string) => new Intl.DateTimeFormat('pt-BR', { day: '2-digit', month: '2-digit', timeZone: FUSO }).format(new Date(t));

function SistemaChip({ l }: { l: Linha }) {
  if (l.sistema === 'in') return <span className="gtsc in">● No sistema</span>;
  if (l.sistema === 'rdy') return <span className="gtsc rdy">→ Vai para o sistema</span>;
  return null;
}

export function Alertas({ c }: { c: ContextoDiag }) {
  const C = c.linhas.filter((l) => l.concluido).sort((a, b) => Date.parse(b.d.atualizado_em) - Date.parse(a.d.atualizado_em));
  const agora = Date.now();
  const h24 = C.filter((l) => agora - Date.parse(l.d.atualizado_em) < 864e5).length;
  const d7 = C.filter((l) => agora - Date.parse(l.d.atualizado_em) < 7 * 864e5).length;
  const dias = [6, 5, 4, 3, 2, 1, 0].map((i) => { const r = dia(agora - i * 864e5); return { r, v: C.filter((l) => dia(l.d.atualizado_em) === r).length }; });
  const pcts = C.map((l) => l.p?.percentual).filter((x): x is number => typeof x === 'number');
  const media = pcts.length ? `${Math.round(pcts.reduce((a, b) => a + b, 0) / pcts.length)}%` : '—';
  const prontas = c.linhas.filter((l) => l.sistema === 'rdy').length, noSistema = c.linhas.filter((l) => l.sistema === 'in').length, sem = c.linhas.filter((l) => !l.trilha).length;

  const comFatores = C.filter((l) => l.p?.score_breakdown);
  const fator = (k: (typeof FATORES)[number]['k']) => comFatores.length ? comFatores.reduce((s, l) => s + (l.p!.score_breakdown![k] || 0), 0) / comFatores.length : null;

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 20 }}>
      <section className="k4">
        <Kpi rotulo="Últimas 24 h" valor={h24} sub="novas conclusões" cor="#7C3AED" />
        <Kpi rotulo="Últimos 7 dias" valor={d7} sub="conclusões" cor="#059669" />
        <Kpi rotulo="Total concluídos" valor={C.length} sub="diagnósticos finalizados" cor="#0284C7" />
        <Kpi rotulo="Resultado médio" valor={media} sub="dos concluídos" cor="#D97706" />
      </section>

      <section className="card" aria-label="Pontuação por trilha">
        <div className="between">
          <div><h2>Pontuação · trilhas</h2><p className="sub">Mesma classificação da Visão analítica: trilha projetada pelo servidor. Dentro de cada trilha, maior pontuação primeiro.</p></div>
          <div className="row" style={{ gap: 8 }}>
            <span className="chip g">{prontas} prontas para o sistema</span>
            <span className="chip" style={{ background: '#EEE8FC', color: '#5B21B6' }}>{noSistema} já no sistema</span>
            <span className="chip">{sem} sem trilha</span>
          </div>
        </div>
        <div className="atrs">
          {TRILHAS.map((t) => {
            const L = c.linhas.filter((l) => l.trilha === t).sort((a, b) => (b.p?.lead_score ?? -1) - (a.p?.lead_score ?? -1));
            return (
              <div className="atr" key={t} style={{ background: TR_C[t] }}>
                <div className="atr-h"><b>{t}</b><span>{L.length}</span></div>
                <div className="atr-m">{TR_MSG[t]}</div>
                {L.length ? <>
                  {L.slice(0, 4).map((l) => (
                    <button type="button" className="atr-r" key={chaveDiag(l.d)} onClick={() => c.abrirLead(l.d)}><span>{l.nome}</span><b>{l.p?.lead_score ?? '—'}</b>{l.sistema === 'in' && <i title="Já no sistema">SIS</i>}</button>
                  ))}
                  {L.length > 4 && <div className="atr-more">+ {L.length - 4} empresas</div>}
                </> : <div className="atr-more">Nenhuma empresa nesta trilha</div>}
              </div>
            );
          })}
        </div>
      </section>

      <div className="split">
        <section className="card">
          <div><h2>Conclusões por dia</h2><p className="sub">Últimos 7 dias, pela data de atualização do diagnóstico.</p></div>
          <GraficoLinhas rotulos={dias.map((d) => d.r)} series={[{ chave: 'con', rotulo: 'Conclusões', cor: '#7C3AED', valores: dias.map((d) => d.v) }]} altura={180} aria="Conclusões por dia" />
        </section>
        <section className="card">
          <div><h2 style={{ fontSize: 16 }}>Fatores da pontuação</h2><p className="sub">Média dos concluídos com pontuação do servidor.</p></div>
          <div style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
            {FATORES.map((f) => {
              const v = fator(f.k);
              return (
                <div className="dbar" key={f.k}>
                  <div className="between"><span><b style={{ color: f.c }}>{f.n}</b> <span className="mut">· máx. {f.max}</span></span><strong style={{ fontSize: 18 }}>{v == null ? '—' : v.toFixed(1).replace('.', ',')}</strong></div>
                  <div className="track" style={{ height: 12, position: 'relative' }}><div className="fill" style={{ width: `${v == null ? 0 : (v / f.max) * 100}%`, background: f.c }} /></div>
                  <div className="mut">média de {comFatores.length} empresa{comFatores.length === 1 ? '' : 's'} com pontuação</div>
                </div>
              );
            })}
          </div>
        </section>
      </div>

      <section className="card" aria-label="Novas conclusões">
        <div className="between"><div><h2>Novas conclusões</h2><p className="sub">Aviso de cada diagnóstico concluído no Web-Forms, do mais recente ao mais antigo.</p></div><span className="chip">{C.length}</span></div>
        <div>
          {C.length ? C.map((l) => (
            <article className="alert al2" key={chaveDiag(l.d)}>
              <div className="al2-main">
                <div className="row"><span className="tag" style={{ background: '#7C3AED1A', color: '#7C3AED' }}>CONCLUÍDO</span><strong style={{ fontSize: 15 }}>{l.nome}</strong><SistemaChip l={l} /></div>
                <div className="al2-s">{[l.d.setor, l.p?.email && `✉ ${l.p.email}`, l.p?.telefone && `☎ ${telefone(l.p.telefone)}`].filter(Boolean).join(' · ') || '—'}</div>
                <div className="al2-s">{dataHora(l.d.atualizado_em)} · {ha(l.d.atualizado_em)}</div>
              </div>
              <div className="al2-n"><b>{l.p?.lead_score ?? '—'}</b><span>pontuação</span></div>
              <div className="al2-n"><b>{l.p ? `${l.p.percentual}%` : '—'}</b><span>diagnóstico</span></div>
              <button type="button" className="btn-lead" onClick={() => c.abrirLead(l.d)}>Ver lead</button>
            </article>
          )) : <div className="empty">Nenhuma conclusão ainda.</div>}
        </div>
      </section>

    </div>
  );
}
