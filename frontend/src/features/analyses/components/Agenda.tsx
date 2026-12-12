/**
 * Agenda de reuniões (registro do fluxo, db/095). Depois da N1 a startup entra na Agenda; a reunião é
 * marcada pela janela "Agendar" e a N2 (DISEC) libera 1 hora antes.
 */
import { useState, type ReactElement } from 'react';
import { PASSOS_N2, SEMANA_CURTA } from '../config';
import { diaLongo, isoDia, n2Liberada, pad, passoAtualN2, plural, textoLiberacao } from '../lib';
import { abrirModal, acionarLinha } from '../store';
import type { LinhaFila } from '../types';
import { AnLnk, cor } from './Comum';

function Pontos({ l }: { l: LinhaFila }): ReactElement {
  const st = l.fluxo.data.n2?.passo ?? 0;
  return (
    <span className="n2d">
      {PASSOS_N2.map((p, i) => (
        <i key={p} className={i < st ? 'd' : i === st ? 'a' : ''} />
      ))}
    </span>
  );
}

export function Agenda({ todas, agora, ocupado, somenteLeitura = false }: { todas: LinhaFila[]; agora: Date; ocupado: boolean; somenteLeitura?: boolean }): ReactElement {
  const [dia, setDia] = useState(0);
  const diaDe = (o: number) => {
    const t = new Date(agora.getFullYear(), agora.getMonth(), agora.getDate() + o);
    return { iso: isoDia(t), wd: SEMANA_CURTA[t.getDay()], dd: `${pad(t.getDate())}/${pad(t.getMonth() + 1)}`, we: t.getDay() === 0 || t.getDay() === 6 };
  };
  const eventos = (o: number) => {
    const iso = diaDe(o).iso;
    return todas
      .filter((l) => l.fluxo.data.reuniao?.data === iso && (l.etapa === 3 || (l.etapa === 4 && o === 0)))
      .sort((a, b) => String(a.fluxo.data.reuniao?.hora).localeCompare(String(b.fluxo.data.reuniao?.hora)));
  };
  const lista = eventos(dia);
  const sem = todas.filter((l) => l.etapa === 3 && !l.fluxo.data.reuniao);
  const hoje = eventos(0);
  const liberadas = hoje.filter((l) => l.etapa === 3 && n2Liberada(l.fluxo, agora)).length;
  const processando = hoje.filter((l) => l.etapa === 4).length;

  const linha = (l: LinhaFila) => {
    const ab = l.etapa === 4;
    const hj = !ab && n2Liberada(l.fluxo, agora);
    const c = ab ? '#c2650a' : hj ? '#15803d' : '#14574b';
    const r = l.fluxo.data.reuniao;
    return (
      <div key={l.id} className="ar" style={cor(c)}>
        <div className="hh">{r?.hora}</div>
        <div className="nm2">
          <b>{l.e.n}</b>
          <small>
            {l.e.s} · <AnLnk l={l} />
          </small>
        </div>
        <div>
          <span className="tg" style={cor(c)}>
            {ab ? `Em ${passoAtualN2(l.fluxo).toLowerCase()}` : hj ? 'N2 liberada' : r?.data === isoDia(agora) ? 'Reunião hoje' : 'Reunião marcada'}
          </span>
        </div>
        <div className="n2s">
          <small>N2 · DISEC</small>
          <b style={{ color: ab ? '#c2650a' : hj ? '#15803d' : '#6b7f78' }}>
            {ab ? `Etapa ${(l.fluxo.data.n2?.passo ?? 0) + 1} de ${PASSOS_N2.length} · ${passoAtualN2(l.fluxo)}` : hj ? 'Pode iniciar agora' : `Libera ${textoLiberacao(l.fluxo)}`}
          </b>
          {ab && <Pontos l={l} />}
        </div>
        <div className="ac">
          {somenteLeitura ? (
            l.fluxo.data.n2 ? (
              <button type="button" className="btn" onClick={() => abrirModal({ tipo: 'registro', id: l.id })}>
                Ver registro
              </button>
            ) : (
              <span className="rsn-vazio">Visualização</span>
            )
          ) : ab ? (
            <button type="button" className="btn dk" disabled={ocupado} onClick={() => void acionarLinha(l, agora)}>
              Continuar N2 →
            </button>
          ) : (
            <>
              <button type="button" className="btn" onClick={() => abrirModal({ tipo: 'agendar', id: l.id })}>
                Reagendar
              </button>
              {hj ? (
                <button type="button" className="btn dk" disabled={ocupado} onClick={() => void acionarLinha(l, agora)}>
                  Iniciar N2 →
                </button>
              ) : (
                <button type="button" className="btn dk" disabled title="A N2 (DISEC) é liberada 1 hora antes da reunião">
                  Libera {textoLiberacao(l.fluxo)}
                </button>
              )}
            </>
          )}
        </div>
      </div>
    );
  };

  return (
    <section className="panel" aria-label="Agenda de reuniões">
      <div className="agh">
        <div>
          <h2>Agenda · reuniões</h2>
          <p className="sub">
            Depois da N1 a startup entra na Agenda: escolha o dia e o horário e confirme. 1 hora antes da reunião, a N2 (DISEC) fica liberada para iniciar o processamento 1 hora antes da reunião.
          </p>
        </div>
        <div className="sm">
          <div style={cor('#14574b')}>
            <small>Reuniões hoje</small>
            <b>{hoje.length}</b>
          </div>
          <div style={cor('#15803d')}>
            <small>N2 liberadas</small>
            <b>{liberadas}</b>
          </div>
          <div style={cor('#c2650a')}>
            <small>Em processamento</small>
            <b>{processando}</b>
          </div>
          <div style={cor('#b7791f')}>
            <small>Sem agendamento</small>
            <b>{sem.length}</b>
          </div>
        </div>
      </div>
      <div className="agw">
        <div>
          <div className="wk">
            {[0, 1, 2, 3, 4, 5, 6].map((o) => {
              const i = diaDe(o);
              return (
                <button key={o} type="button" className={`dy ${dia === o ? 'on' : ''}`} onClick={() => setDia(o)}>
                  <small>{o === 0 ? 'hoje' : i.wd}</small>
                  <b>{i.dd}</b>
                  <em>{i.we ? 'fim de semana' : plural(eventos(o).length)}</em>
                </button>
              );
            })}
          </div>
          <div className="lbl" style={{ margin: '4px 0 10px' }}>
            {dia === 0 ? 'Hoje' : diaLongo(diaDe(dia).iso)} · {plural(lista.length)}
          </div>
          {lista.length ? lista.map(linha) : <div className="empty">{somenteLeitura ? 'Sem reuniões neste dia.' : 'Sem reuniões neste dia. Use "Agendar reunião" ao lado para marcar.'}</div>}
        </div>
        <aside className="aside">
          <h4>Aguardando agendamento ({sem.length})</h4>
          {sem.length ? (
            sem.map((l) => (
              <div key={l.id} className="wi">
                <div>
                  <b>{l.e.n}</b>
                  <small>{l.e.s} · N1 concluída</small>
                </div>
                {!somenteLeitura && (
                  <button type="button" className="btn dk" disabled={ocupado} onClick={() => void acionarLinha(l, agora)}>
                    Agendar reunião →
                  </button>
                )}
              </div>
            ))
          ) : (
            <p className="sub" style={{ margin: 0 }}>
              Nenhuma startup aguardando agendamento.
            </p>
          )}
        </aside>
      </div>
    </section>
  );
}
