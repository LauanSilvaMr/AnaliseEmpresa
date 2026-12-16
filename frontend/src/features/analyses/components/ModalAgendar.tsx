/** Janela Agendar/Reagendar a reunião (etapa Agenda). */
import { TermosDaEtapa } from './TermosDaEtapa';
import { FichaReuniao, ProvasAlinhamento } from './PosMetodoCompleto';
import { useDisecLeitura } from './Painel';
import { useState, type KeyboardEvent, type ReactElement } from 'react';
import { HORARIOS_BASE, MESES, SEMANA_CURTA } from '../config';
import { diaLongo, feriado, isoDia, pad, plural } from '../lib';
import { agendar, fecharModal, useCentral } from '../store';
import type { LinhaFila } from '../types';
import { Modal } from './Comum';

const HORA = /^([01]\d|2[0-3]):[0-5]\d$/;
const mi = (y: number, m: number) => y * 12 + m;

export function ModalAgendar({ l, todas, agora }: { l: LinhaFila; todas: LinhaFila[]; agora: Date }): ReactElement {
  const { ocupado } = useCentral();
  const { metodo: metodoFicha } = useDisecLeitura(l.id);
  const hoje = new Date(agora.getFullYear(), agora.getMonth(), agora.getDate());
  const reu = l.fluxo.data.reuniao;
  const miHoje = mi(hoje.getFullYear(), hoje.getMonth());
  const [dia, setDia] = useState<string | null>(reu?.data ?? null);
  const [extras, setExtras] = useState<string[]>(reu && !HORARIOS_BASE.some((h) => h === reu.hora) ? [reu.hora] : []);
  const passou = (h: string, d = dia) => {
    if (d !== isoDia(hoje)) return false;
    return h <= `${pad(agora.getHours())}:${pad(agora.getMinutes())}`;
  };
  const [hora, setHora] = useState<string | null>(reu && !passou(reu.hora, reu.data) ? reu.hora : null);
  const [vm, setVm] = useState(() => {
    const b = reu ? new Date(`${reu.data}T12:00:00`) : hoje;
    return mi(b.getFullYear(), b.getMonth());
  });
  const [cus, setCus] = useState('');

  const valida = (v: string) => HORA.test(v) && !passou(v);
  const slots = [...new Set([...HORARIOS_BASE, ...extras])].sort();
  const y = Math.floor(vm / 12);
  const mo = vm % 12;
  const nd = new Date(y, mo + 1, 0).getDate();
  const lead = new Date(y, mo, 1).getDay();
  const ocupacao = (iso: string) => todas.filter((x) => x.id !== l.id && x.fluxo.data.reuniao?.data === iso).length;
  const escolherDia = (iso: string) => {
    setDia(iso);
    if (hora && passou(hora, iso)) setHora(null);
    if (cus && passou(cus, iso)) setCus('');
  };
  const digitar = (v: string) => {
    const dg = v.replace(/\D/g, '').slice(0, 4);
    const c = dg.length > 2 ? `${dg.slice(0, 2)}:${dg.slice(2)}` : dg;
    setCus(c);
    if (valida(c)) setHora(c);
    else if (hora && !HORARIOS_BASE.some((h) => h === hora) && !extras.includes(hora)) setHora(null);
  };
  const adicionar = () => {
    if (!valida(cus)) return;
    if (!HORARIOS_BASE.some((h) => h === cus) && !extras.includes(cus)) setExtras([...extras, cus]);
    setHora(cus);
    setCus('');
  };
  const tecla = (ev: KeyboardEvent<HTMLInputElement>) => {
    if (ev.key === 'Enter' && valida(cus)) {
      ev.preventDefault();
      adicionar();
    }
  };
  const libera = hora
    ? (() => {
        const [h, m] = hora.split(':');
        const t = new Date(2000, 0, 1, Number(h) - 1, Number(m));
        return `${pad(t.getHours())}:${pad(t.getMinutes())}`;
      })()
    : '';

  const celulas: ReactElement[] = [];
  for (let i = 0; i < lead; i++) celulas.push(<i key={`v${i}`} />);
  for (let dd = 1; dd <= nd; dd++) {
    const t = new Date(y, mo, dd);
    const iso = isoDia(t);
    const g = t.getDay();
    const fim = g === 0 || g === 6;
    const fe = feriado(t);
    const antes = t < hoje;
    const n = ocupacao(iso);
    const eHoje = iso === isoDia(hoje);
    celulas.push(
      <button
        key={iso}
        type="button"
        className={`cd ${dia === iso ? 'on' : ''} ${fim ? 'we' : ''} ${fe ? 'fe' : ''} ${eHoje ? 'hj' : ''} ${antes ? 'ps' : ''}`}
        disabled={antes || fim || !!fe}
        title={fe || (fim ? 'Fim de semana' : '')}
        onClick={() => escolherDia(iso)}
      >
        <b>{dd}</b>
        <em>{fe ? fe : fim ? 'fim de sem.' : antes ? '' : eHoje ? 'hoje' : n ? plural(n) : 'livre'}</em>
      </button>,
    );
  }

  return (
    <Modal aoFechar={fecharModal} className="mc" rotulo={`Agendar reunião · ${l.e.n}`}>
      <div className="mh">
        <small>AGENDA · APÓS A N1</small>
        <h3>{reu ? 'Reagendar' : 'Agendar'} reunião</h3>
        <p>
          {l.e.n} · {l.e.s}
        </p>
      </div>
      <div className="mb">
        <div className="lbl">Escolha o dia</div>
        <div className="cnav">
          <button type="button" disabled={vm <= miHoje} onClick={() => setVm(vm - 1)} aria-label="Mês anterior">
            ‹
          </button>
          <b>
            {MESES[mo]} {y}
          </b>
          <button type="button" disabled={vm >= miHoje + 5} onClick={() => setVm(vm + 1)} aria-label="Próximo mês">
            ›
          </button>
        </div>
        <div className="cwk">
          {SEMANA_CURTA.map((w) => (
            <small key={w}>{w}</small>
          ))}
        </div>
        <div className="cal">{celulas}</div>
        <div className="cleg">
          <span>
            <i className="l1" />
            Livre
          </span>
          <span>
            <i className="l2" />
            Fim de semana
          </span>
          <span>
            <i className="l3" />
            Feriado
          </span>
          <span>
            <i className="l4" />
            Selecionado
          </span>
        </div>
        <div className="lbl" style={{ marginTop: 16 }}>
          Horário {dia == null ? '(escolha um dia)' : ''}
        </div>
        <div className="hrs">
          {slots.map((h) => {
            const cx = extras.includes(h);
            const ps = passou(h);
            return (
              <button key={h} type="button" className={`hr2 ${hora === h ? 'on' : ''} ${cx ? 'cx' : ''}`} disabled={dia == null || ps} title={ps ? 'Horário que já passou' : undefined} onClick={() => (setHora(h), setCus(''))}>
                {h}
                {cx && (
                  <span
                    className="hx"
                    role="button"
                    tabIndex={0}
                    title="Remover horário"
                    onClick={(ev) => {
                      ev.stopPropagation();
                      setExtras(extras.filter((x) => x !== h));
                      if (hora === h) setHora(null);
                    }}
                  >
                    ×
                  </span>
                )}
              </button>
            );
          })}
        </div>
        <div className="hcus">
          <label htmlFor="hcu">Outro horário</label>
          <input id="hcu" inputMode="numeric" maxLength={5} placeholder="hh:mm" value={cus} disabled={dia == null} className={cus.length === 5 && !valida(cus) ? 'bad' : ''} onChange={(ev) => digitar(ev.target.value)} onKeyDown={tecla} />
          <button type="button" className="btn" disabled={!valida(cus) || HORARIOS_BASE.some((h) => h === cus) || extras.includes(cus)} onClick={adicionar}>
            Adicionar à lista
          </button>
          <small>Digite a hora, ex.: 1530 vira 15:30. Vários horários iguais são permitidos.</small>
          {cus.length === 5 && HORA.test(cus) && passou(cus) && <small style={{ color: '#b42318', fontWeight: 700 }}>Esse horário já passou. Escolha uma hora a partir de agora.</small>}
        </div>
        <div className="note">
          {dia == null || !hora ? (
            'Selecione dia e horário para confirmar.'
          ) : (
            <>
              Reunião em <b>{diaLongo(dia)}</b> às <b>{hora}</b>. A N2 (DISEC) fica liberada para iniciar o processamento 1 hora antes da reunião, às {libera}.
            </>
          )}
        </div>
        <ProvasAlinhamento l={l} />
        <FichaReuniao l={l} metodo={metodoFicha} />
        {l.fluxo.data.workflow === '2026.12.4' && <TermosDaEtapa analysisId={l.id} stage={3} />}
      </div>
      <div className="mf">
        <button type="button" className="btn" onClick={fecharModal}>
          Cancelar
        </button>
        <button type="button" className="btn dk" disabled={ocupado || dia == null || !hora} onClick={() => dia && hora && void agendar(l, dia, hora)}>
          Confirmar agendamento
        </button>
      </div>
    </Modal>
  );
}
