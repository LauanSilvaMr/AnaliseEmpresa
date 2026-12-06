import { useEffect, useRef, useState, type ReactElement, type ReactNode } from 'react';
import { ETAPAS_FLUXO, PAPEIS, PERMISSOES, papel, type Campo } from '../config';
import { pode, podePapel, type Contexto } from '../regras';
import type { AcaoTipo, Analistas, Empresa, Matriz, PapelId, Usuario } from '../types';
import { BotaoAcao, ChipEtapa, PassosEtapa, SituacaoEtapa, TempoEtapa, iniciaisNome } from './Partes';

/* ------------------------------------------------------------- Moldura */

export function Dialogo({ titulo, rotulo, largo, fechar, children }: { titulo: string; rotulo: string; largo?: boolean; fechar: () => void; children: ReactNode }): ReactElement {
  const ref = useRef<HTMLElement>(null);
  useEffect(() => {
    const origem = document.activeElement as HTMLElement | null;
    const overflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    ref.current?.querySelector<HTMLButtonElement>('#dwx')?.focus();
    const prender = (ev: KeyboardEvent) => {
      if (ev.key !== 'Tab' || !ref.current) return;
      const f = [...ref.current.querySelectorAll<HTMLElement>('button:not(:disabled),input:not(:disabled),select:not(:disabled),textarea')];
      const a = f[0];
      const z = f[f.length - 1];
      if (ev.shiftKey && document.activeElement === a) {
        ev.preventDefault();
        z?.focus();
      } else if (!ev.shiftKey && document.activeElement === z) {
        ev.preventDefault();
        a?.focus();
      }
    };
    document.addEventListener('keydown', prender);
    return () => {
      document.removeEventListener('keydown', prender);
      document.body.style.overflow = overflow;
      origem?.focus?.();
    };
  }, []);
  return (
    <>
      <div className="ov" id="ov" onClick={fechar} />
      <aside ref={ref} className={`dw${largo ? ' wide' : ''}`} id="dw" role="dialog" aria-modal="true" aria-label={rotulo}>
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
          <span className="eyebrow" id="dwe">{titulo}</span>
          <button className="btn" id="dwx" type="button" style={{ minHeight: 36 }} onClick={fechar}>Fechar</button>
        </div>
        <div id="dwb" style={{ display: 'flex', flexDirection: 'column', gap: 16, flex: 1 }}>{children}</div>
      </aside>
    </>
  );
}

function Cabecalho({ e }: { e: Empresa }) {
  return (
    <div style={{ display: 'flex', alignItems: 'center', gap: 14 }}>
      <span className="av" style={{ width: 52, height: 52, fontSize: 18 }}>{iniciaisNome(e.n)}</span>
      <div>
        <h2 id="dwt" style={{ margin: 0, fontSize: 20 }}>{e.n}</h2>
        <span className="tag" style={{ marginTop: 4 }}>{e.s}</span>
      </div>
    </div>
  );
}

/* ----------------------------------------------------- Painel da empresa */

const CAMPOS_CADASTRO: Array<[string, string]> = [
  ['contato', 'Contato'],
  ['email', 'E-mail'],
  ['telefone', 'Telefone'],
  ['cnpj', 'CNPJ'],
  ['cidade', 'Cidade'],
  ['observacoes', 'Observações'],
];

export function PainelEmpresa({
  e,
  ctx,
  analistas,
  onAcao,
  onResponsavel,
}: {
  e: Empresa;
  ctx: Contexto;
  analistas: Analistas;
  onAcao: (e: Empresa, tipo: AcaoTipo) => void;
  onResponsavel: (e: Empresa, chave: string) => void;
}): ReactElement {
  const dados = (e.dados ?? {}) as Record<string, unknown>;
  const cadastro = e._adtisAdded ? CAMPOS_CADASTRO.filter(([k]) => dados[k]) : [];
  return (
    <>
      <Cabecalho e={e} />
      {cadastro.length > 0 && (
        <div className="dwk" style={{ width: '100%' }}>
          <span className="l">Dados do cadastro</span>
          {cadastro.map(([k, rotulo]) => (
            <div key={k} style={{ width: '100%', display: 'flex', justifyContent: 'space-between', gap: 16, flexWrap: 'wrap', fontSize: 13 }}>
              <b style={{ color: 'var(--cor-texto-suave)' }}>{rotulo}</b>
              <span>{String(dados[k])}</span>
            </div>
          ))}
        </div>
      )}
      <div className="dwk">
        <span className="l">Etapa atual</span>
        <ChipEtapa k={e.k} />
        <PassosEtapa k={e.k} />
        <small style={{ color: 'var(--cor-texto-suave)' }}>{ETAPAS_FLUXO[e.k].d}</small>
        <TempoEtapa e={e} agora={ctx.hoje} />
      </div>
      <div className="dwk">
        <span className="l">Situação da etapa</span>
        <SituacaoEtapa e={e} live={ctx.live} />
      </div>
      <div className="dwk" style={{ width: '100%' }}>
        <span className="l">Percurso</span>
        <ul className="tl">
          {ETAPAS_FLUXO.map((s, i) => {
            const ok = i < e.k || (i === 3 && e.k === 3);
            return (
              <li key={s.n}>
                <span className="dot" style={{ background: i <= e.k ? s.c : 'var(--cor-borda-botao)' }} />
                <b>{s.n}</b>
                <span style={{ marginLeft: 'auto', color: 'var(--cor-texto-suave)' }}>{ok ? 'Concluída' : i === e.k ? 'Em andamento' : 'Futura'}</span>
              </li>
            );
          })}
        </ul>
      </div>
      <div className="dwk">
        <span className="l">Responsável</span>
        <select className="sel" id="dwo" aria-label="Responsável" value={e.o} disabled={!pode(ctx, 'direcionar')} onChange={(ev) => onResponsavel(e, ev.target.value)}>
          <option value="">Sem responsável</option>
          {Object.entries(analistas).map(([k, [nome]]) => <option key={k} value={k}>{nome}</option>)}
        </select>
        {Object.keys(analistas).length === 0 && <small style={{ color: 'var(--cor-texto-suave)' }}>Nenhum analista disponível para direcionamento.</small>}
      </div>
      <div className="ft">
        <BotaoAcao e={e} ctx={ctx} onAcao={onAcao} />
      </div>
    </>
  );
}

/* ------------------------------------------------- Formulário da etapa */

function CampoEtapa({ k, c, valor, mudar }: { k: number; c: Campo; valor: unknown; mudar: (v: unknown) => void }) {
  const id = `f_${k}_${c.id}`;
  const rotulo = `${c.l}${c.req ? ' *' : ''}`;
  if (c.t === 'check')
    return (
      <label className="op wide">
        <input type="checkbox" checked={!!valor} onChange={(ev) => mudar(ev.target.checked)} /> {rotulo}
      </label>
    );
  const definido = valor !== undefined && valor !== '';
  return (
    <div className={`fld${c.t === 'text' ? ' wide' : ''}`}>
      <label htmlFor={id}>{rotulo}</label>
      {c.t === 'sel' ? (
        <select className="sel" id={id} value={String(valor ?? '')} onChange={(ev) => mudar(ev.target.value)}>
          {(c.op ?? []).map((o, i) => <option key={o} value={i ? o : ''}>{o}</option>)}
        </select>
      ) : c.t === 'range' ? (
        <div style={{ display: 'flex', alignItems: 'center', gap: 12 }}>
          <input type="range" min="0" max="100" step="5" id={id} value={definido ? Number(valor) : 50} style={{ flex: 1, accentColor: 'var(--cor-primario)' }} onChange={(ev) => mudar(ev.target.value)} />
          <output htmlFor={id} style={{ fontWeight: 800, minWidth: 34, textAlign: 'right' }}>{definido ? String(valor) : '—'}</output>
        </div>
      ) : (
        <textarea className="in n" id={id} rows={3} style={{ padding: '10px 14px', resize: 'vertical' }} value={String(valor ?? '')} onChange={(ev) => mudar(ev.target.value)} />
      )}
    </div>
  );
}

export function FormularioEtapa({ e, etapa, salvar }: { e: Empresa; etapa: number; salvar: (dados: Record<string, unknown>, concluir: boolean) => string[] }): ReactElement {
  const [dados, setDados] = useState<Record<string, unknown>>(() => ({ ...((e.dados?.[etapa] as Record<string, unknown>) ?? {}) }));
  const [erros, setErros] = useState<string[]>([]);
  const publicar = etapa === 3;
  const enviar = (concluir: boolean) => setErros(salvar(dados, concluir));
  return (
    <>
      <Cabecalho e={e} />
      <p style={{ margin: 0, fontSize: 13, color: 'var(--cor-texto-suave)', lineHeight: 1.5 }}>
        {publicar ? `Nota DISEC ${e.nota ?? '—'}/100. Revise e confirme a publicação.` : 'Preencha conforme as regras da etapa. Campos com * são obrigatórios.'}
      </p>
      <div className="frm">
        {ETAPAS_FLUXO[etapa].campos.map((c) => (
          <CampoEtapa key={c.id} k={etapa} c={c} valor={dados[c.id]} mudar={(v) => setDados((d) => ({ ...d, [c.id]: v }))} />
        ))}
      </div>
      <div id="err" role="alert">
        {erros.length > 0 && <ul>{erros.map((m) => <li key={m}>{m}</li>)}</ul>}
      </div>
      <div className="ft">
        <button className="btn" type="button" id="sv" onClick={() => enviar(false)}>Salvar rascunho</button>
        <button className="btn p" type="button" id="cc" onClick={() => enviar(true)}>{publicar ? 'Publicar resultado' : 'Concluir etapa'}</button>
      </div>
    </>
  );
}

/* ------------------------------------------------ Permissões de acesso */

export function PermissoesAcesso({
  matriz,
  usuarios,
  mudarPermissao,
  mudarPapel,
}: {
  matriz: Matriz;
  usuarios: Usuario[];
  mudarPermissao: (p: Exclude<PapelId, 'sa'>, id: string, ativo: boolean) => void;
  mudarPapel: (id: string, p: PapelId) => void;
}): ReactElement {
  const total = PERMISSOES.length;
  const grupos = [...new Set(PERMISSOES.map((x) => x.g))];
  return (
    <>
      <p style={{ margin: 0, fontSize: 13, color: 'var(--cor-texto-suave)', lineHeight: 1.5 }}>
        O <b>Superadmin</b> tem acesso total. Os demais papéis só veem ou usam o que for liberado aqui. Sem permissão, a funcionalidade fica <b>oculta</b> ou <b>bloqueada</b>, conforme a configuração de cada uma.
        {' '}Esta configuração vale só para esta prévia e não é gravada no servidor.
      </p>
      <div className="hr">
        {PAPEIS.map((p) => {
          const n = PERMISSOES.filter((x) => podePapel(p.id, x.id, matriz)).length;
          return (
            <div key={p.id} className="hc" style={{ ['--c' as string]: p.c, marginTop: (p.nv - 1) * 12 }}>
              <span className="hn">Nível {p.nv}</span>
              <b>{p.n}</b>
              <small>{p.d}</small>
              <div className="hb"><i style={{ width: `${Math.round((n / total) * 100)}%` }} /></div>
              <span className="hz">{n} de {total} funcionalidades</span>
            </div>
          );
        })}
      </div>
      <div style={{ overflowX: 'auto' }}>
        <table className="pt">
          <thead>
            <tr>
              <th>Funcionalidade</th>
              {PAPEIS.map((p) => <th key={p.id} style={{ color: p.c }}>{p.n}</th>)}
              <th>Sem permissão</th>
            </tr>
          </thead>
          <tbody>
            {grupos.map((g) => [
              <tr key={g} className="gh2"><td colSpan={6}>{g}</td></tr>,
              ...PERMISSOES.filter((x) => x.g === g).map((x) => (
                <tr key={x.id}>
                  <td><b>{x.n}</b></td>
                  {PAPEIS.map((p) => (
                    <td key={p.id} className="tc">
                      <input
                        type="checkbox"
                        checked={podePapel(p.id, x.id, matriz)}
                        disabled={p.id === 'sa' || !!x.so}
                        aria-label={`${p.n}: ${x.n}`}
                        onChange={(ev) => p.id !== 'sa' && mudarPermissao(p.id, x.id, ev.target.checked)}
                      />
                    </td>
                  ))}
                  <td className="tc"><span className={`md ${x.modo}`}>{x.modo === 'ocultar' ? 'Oculta' : 'Bloqueada'}</span></td>
                </tr>
              )),
            ])}
          </tbody>
        </table>
      </div>
      <div>
        <div className="rkt" style={{ marginBottom: 8 }}>Usuários e papéis</div>
        <div className="us">
          {usuarios.map((u) => (
            <div key={u.id} className="ur">
              <span className="an" style={{ background: papel(u.papel).c }} aria-hidden="true">{u.i}</span>
              <b>{u.n}</b>
              <select className="sel" aria-label={`Papel de ${u.n}`} value={u.papel} disabled={u.papel === 'sa'} onChange={(ev) => mudarPapel(u.id, ev.target.value as PapelId)}>
                {PAPEIS.filter((p) => u.papel === 'sa' || p.id !== 'sa').map((p) => <option key={p.id} value={p.id}>{p.n}</option>)}
              </select>
            </div>
          ))}
        </div>
      </div>
      <div style={{ height: 8 }} />
    </>
  );
}
