/** Peças compartilhadas das janelas da Central: modal, analistas, popover, grupos e linha do tempo. */
import { useEffect, useLayoutEffect, useRef, useState, type CSSProperties, type KeyboardEvent, type ReactElement, type ReactNode } from 'react';
import { ehAdmin, iniciais, linhaDoTempo, nomeAnalista, papelRotulo, type TipoAlerta } from '../lib';
import { alternarPopover, confirmarSenhaAnalistas, definirAnalistas, fecharPopover, podeAtribuir, useCentral, type Popover } from '../store';
import type { Analista, LinhaFila, RegistroFluxo } from '../types';

/** Variável CSS --c (cor do tema de cada etapa). */
export const cor = (c: string, extra: CSSProperties = {}): CSSProperties => ({ ...extra, ['--c' as string]: c }) as CSSProperties;

/** Janela modal controlada por estado: fundo fecha, Esc fecha, rolagem da página travada. */
export function Modal({ aoFechar, className, children, camada, rotulo }: { aoFechar: () => void; className: string; children: ReactNode; camada?: number; rotulo: string }): ReactElement {
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const html = document.documentElement;
    const largura = window.innerWidth - html.clientWidth;
    const antes = { overflow: html.style.overflow, padding: document.body.style.paddingRight };
    html.style.overflow = 'hidden';
    if (largura > 0) document.body.style.paddingRight = `${largura}px`;
    ref.current?.focus();
    return () => {
      html.style.overflow = antes.overflow;
      document.body.style.paddingRight = antes.padding;
    };
  }, []);
  const tecla = (ev: KeyboardEvent<HTMLDivElement>) => {
    if (ev.key !== 'Escape') return;
    ev.stopPropagation();
    aoFechar();
  };
  return (
    <div
      className="mdl"
      id={camada ? 'cfm' : 'mdl'}
      ref={ref}
      tabIndex={-1}
      role="dialog"
      aria-modal="true"
      aria-label={rotulo}
      style={camada ? { zIndex: camada } : undefined}
      onKeyDown={tecla}
      onClick={(ev) => {
        if (ev.target === ev.currentTarget) aoFechar();
      }}
    >
      <div className={className}>{children}</div>
    </div>
  );
}

export const Av = ({ nome, className = 'av' }: { nome: string; className?: string }) => <span className={className}>{iniciais(nome)}</span>;

export function Chips({ ids, pessoas, vazio = 'sem registro' }: { ids: readonly string[]; pessoas: readonly Analista[]; vazio?: string }): ReactElement {
  if (!ids.length) return <em className="rvx">{vazio}</em>;
  return (
    <>
      {ids.map((id) => (
        <span key={id} className="n2chip">
          <Av nome={nomeAnalista(pessoas, id)} />
          {nomeAnalista(pessoas, id)}
        </span>
      ))}
    </>
  );
}

export function Grp({ titulo, sub, children, className = '' }: { titulo: string; sub?: ReactNode; children: ReactNode; className?: string }): ReactElement {
  return (
    <section className={`grp ${className}`.trim()}>
      <div className="gh">
        <h4>{titulo}</h4>
        <span>{sub ?? ''}</span>
      </div>
      {children}
    </section>
  );
}

export const Barra = ({ a, b }: { a: number; b: number }) => (
  <div className="n2pb">
    <i style={{ width: `${b ? (a / b) * 100 : 0}%` }} />
  </div>
);

export function Insights({ itens }: { itens: ReadonlyArray<readonly [TipoAlerta, string]> }): ReactElement {
  return (
    <ul className="n2in">
      {itens.length ? (
        itens.map(([t, x]) => (
          <li key={x} className={t}>
            <i />
            {x}
          </li>
        ))
      ) : (
        <li className="info">
          <i />
          Sem alertas.
        </li>
      )}
    </ul>
  );
}

/* ---------------------------------------------------------- Analistas */

/** Botão "Responsável" da linha da fila. */
export function AnBtn({ l }: { l: LinhaFila }): ReactElement {
  const { pessoas, usuario } = useCentral();
  const a = l.fluxo.analysts;
  const leitura = !podeAtribuir(usuario);
  if (!a.length) {
    if (leitura) {
      return <span className="rsn-vazio">Sem analista</span>;
    }
    return (
      <button type="button" className="rsb none" data-anp={l.id} onClick={(ev) => alternarPopover(l.id, ev.currentTarget)}>
        <span className="av">!</span>
        <span className="rsn">
          <b>Sem analista</b>
          <small>Obrigatório · atribuir</small>
        </span>
        <i>▾</i>
      </button>
    );
  }
  const nomes = a.map((id) => nomeAnalista(pessoas, id));
  if (leitura) {
    return (
      <span className="rsb">
        <span className="avs">
          {nomes.slice(0, 3).map((n, i) => (
            <span key={a[i]} className="av" title={n}>
              {iniciais(n)}
            </span>
          ))}
          {a.length > 3 && <span className="av more">+{a.length - 3}</span>}
        </span>
        <span className="rsn">
          <b>{nomes[0]}</b>
          <small>{a.length > 1 ? `+ ${a.length - 1} analista${a.length > 2 ? 's' : ''}` : 'Responsável'}</small>
        </span>
      </span>
    );
  }
  return (
    <button type="button" className="rsb" data-anp={l.id} onClick={(ev) => alternarPopover(l.id, ev.currentTarget)}>
      <span className="avs">
        {nomes.slice(0, 3).map((n, i) => (
          <span key={a[i]} className="av" title={n}>
            {iniciais(n)}
          </span>
        ))}
        {a.length > 3 && <span className="av more">+{a.length - 3}</span>}
      </span>
      <span className="rsn">
        <b>{nomes[0]}</b>
        <small>{a.length > 1 ? `+ ${a.length - 1} analista${a.length > 2 ? 's' : ''}` : 'Responsável'}</small>
      </span>
      <i>▾</i>
    </button>
  );
}

/** Link curto de analistas (agenda). */
export function AnLnk({ l }: { l: LinhaFila }): ReactElement {
  const { pessoas, usuario } = useCentral();
  const a = l.fluxo.analysts;
  if (!podeAtribuir(usuario)) {
    return (
      <span className={`anl ${a.length ? '' : 'none'}`}>
        {a.length ? nomeAnalista(pessoas, a[0]) + (a.length > 1 ? ` +${a.length - 1}` : '') : 'sem analista'}
      </span>
    );
  }
  return (
    <button type="button" className={`anl ${a.length ? '' : 'none'}`} data-anp={l.id} onClick={(ev) => alternarPopover(l.id, ev.currentTarget)}>
      {a.length ? nomeAnalista(pessoas, a[0]) + (a.length > 1 ? ` +${a.length - 1}` : '') : 'sem analista · atribuir'} ▾
    </button>
  );
}

/** Linha "Analistas" do cabeçalho das janelas. */
export function AnRow({ l }: { l: LinhaFila }): ReactElement {
  const { pessoas } = useCentral();
  const a = l.fluxo.analysts;
  return (
    <div className="anrow">
      <span className="anl2">Analistas</span>
      {a.length ? (
        a.map((id) => (
          <span key={id} className="anc">
            <Av nome={nomeAnalista(pessoas, id)} />
            {nomeAnalista(pessoas, id)}
          </span>
        ))
      ) : (
        <span className="anc none">Nenhum analista · obrigatório</span>
      )}
      <button type="button" className="anadd" data-anp={l.id} onClick={(ev) => alternarPopover(l.id, ev.currentTarget)}>
        + Adicionar / remover ▾
      </button>
    </div>
  );
}

/** Popover de analistas: adiciona e remove; travas na Validação (revisor) e na Confirmação (só admin). */
export function PopoverAnalistas({ pop, l }: { pop: Popover; l: LinhaFila }): ReactElement {
  const { pessoas, ocupado, senhaAnalistas } = useCentral();
  const ref = useRef<HTMLDivElement>(null);
  const [senha, setSenha] = useState('');
  const pedeSenha = senhaAnalistas?.id === l.id;
  const [pos, setPos] = useState<{ left: number; top: number }>({ left: pop.ancora.left, top: pop.ancora.bottom + 6 });
  useLayoutEffect(() => {
    const el = ref.current;
    if (!el) return;
    const w = el.offsetWidth;
    const h = el.offsetHeight;
    const left = Math.min(Math.max(8, pop.ancora.left), window.innerWidth - w - 8);
    let top = pop.ancora.bottom + 6;
    if (top + h > window.innerHeight - 8) top = Math.max(8, pop.ancora.top - h - 6);
    setPos({ left, top });
  }, [pop, pedeSenha]);
  const f = l.fluxo;
  const revisores = f.data.revisao?.analistas ?? [];
  const trava = (p: Analista) => (f.stage === 6 && revisores.includes(p.id) ? 'Fez a revisão · não pode validar' : f.stage === 7 && !ehAdmin(pessoas, p.id) ? 'Só admin e superadmin' : '');
  const n = f.analysts.length;
  const dica =
    f.stage === 6
      ? 'Validação: precisa ser outro analista, diferente de quem revisou'
      : f.stage === 7
        ? 'Confirmação: somente admin e superadmin'
        : n
          ? `${n} selecionado${n > 1 ? 's' : ''} · adicione ou remova quantos quiser`
          : 'Nenhum selecionado · é obrigatório ao menos 1';
  const alternar = (id: string) => void definirAnalistas(l, f.analysts.includes(id) ? f.analysts.filter((x) => x !== id) : [...f.analysts, id]);
  return (
    <div className="anpop" ref={ref} style={{ left: pos.left, top: pos.top }} role="dialog" aria-label={`Analistas · ${l.e.n}`}>
      <div className="anph">
        <b>
          {f.stage === 6 ? 'Validadores' : f.stage === 7 ? 'Confirmação' : 'Analistas'} · {l.e.n}
        </b>
        <small>{dica}</small>
      </div>
      <div className="anpl">
        {pessoas.length === 0 && <p className="n2hint" style={{ margin: 8 }}>Nenhuma pessoa interna disponível para esta análise.</p>}
        {pessoas.map((p) => {
          const on = f.analysts.includes(p.id);
          const lk = trava(p);
          return lk ? (
            <div key={p.id} className="anpi off">
              <Av nome={p.nome} />
              <span className="anpn">
                <b>{p.nome}</b>
                <small>{lk}</small>
              </span>
              <i>🔒</i>
            </div>
          ) : (
            <button key={p.id} type="button" className={`anpi ${on ? 'on' : ''}`} disabled={ocupado} onClick={() => alternar(p.id)}>
              <Av nome={p.nome} />
              <span className="anpn">
                <b>{p.nome}</b>
                <small>{papelRotulo(p)}</small>
              </span>
              <i>{on ? '✓' : '+'}</i>
            </button>
          );
        })}
      </div>
      {pedeSenha && (
        <form
          className="anpf"
          style={{ flexDirection: 'column', alignItems: 'stretch', gap: 6 }}
          onSubmit={(ev) => {
            ev.preventDefault();
            void confirmarSenhaAnalistas(l, senha).then(() => setSenha(''));
          }}
        >
          <label htmlFor="anpsenha">
            <small>Para dar acesso à startup, confirme sua senha</small>
          </label>
          <input id="anpsenha" type="password" autoComplete="current-password" autoFocus value={senha} onChange={(ev) => setSenha(ev.target.value)} />
          <button type="submit" className="btn dk" disabled={ocupado || senha.length === 0}>
            Confirmar senha
          </button>
        </form>
      )}
      <div className="anpf">
        <button type="button" className="btn dk" onClick={fecharPopover}>
          Concluir
        </button>
      </div>
    </div>
  );
}

/* ------------------------------------------------------ Linha do tempo */

export function LinhaDoTempo({ f }: { f: RegistroFluxo }): ReactElement {
  return (
    <div className="tlv">
      {linhaDoTempo(f).map((r) => (
        <div key={r.i} className={`tlr ${r.feito ? 'd' : r.ativo ? 'a' : ''}`}>
          <i>{r.feito ? '✓' : r.ativo ? '●' : ''}</i>
          <div>
            <b>
              {r.titulo}
              {r.protocolo && <code className="tlr-prot">{r.protocolo}</code>}
            </b>
            <small>{r.sub}</small>
          </div>
          <span>{r.quando}</span>
        </div>
      ))}
    </div>
  );
}
