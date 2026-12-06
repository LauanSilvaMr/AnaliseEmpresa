import type { MouseEvent, ReactElement } from 'react';
import { ETAPAS_FLUXO, LEGENDA_PRAZO } from '../config';
import { FILTROS_PADRAO, filtrar, parada, pode, type Contexto, type resumo } from '../regras';
import type { AcaoTipo, Analistas, Empresa, Filtros, Situacao } from '../types';
import { IconeAlerta, IconeBloqueio, IconeBusca, IconeCadeadoGrande, IconeFechar, IconeMais, IconePessoaMais } from './Icones';
import { BotaoAcao, ChipEtapa, PassosEtapa, Responsavel, SituacaoEtapa, TempoEtapa, iniciaisNome } from './Partes';

const SITUACOES: Array<['' | Situacao, string]> = [
  ['', 'Situação: todas'],
  ['pend', 'Preenchimento pendente'],
  ['ok', 'Pronta para avançar'],
  ['lock', 'Aguardando liberação'],
  ['lib', 'Liberado para preencher'],
  ['dir', 'Sem analista'],
];
const ORDENS: Array<[Filtros['ordem'], string]> = [
  ['prio', 'Prioridade (atenção primeiro)'],
  ['rec', 'Mais recentes'],
  ['mat', 'Maior maturidade'],
  ['nome', 'Nome (A–Z)'],
];
const TAMANHOS = [5, 10, 25, 50, 100];

export interface FilaProps {
  empresas: Empresa[];
  r: ReturnType<typeof resumo>;
  filtros: Filtros;
  mudar: (parcial: Partial<Filtros>) => void;
  ctx: Contexto;
  analistas: Analistas;
  carregado: boolean;
  onAcao: (e: Empresa, tipo: AcaoTipo) => void;
  onDirecionar: (e: Empresa, ev: MouseEvent<HTMLButtonElement>) => void;
  onMenu: (e: Empresa, ev: MouseEvent<HTMLButtonElement>) => void;
}

function Linha({ e, ctx, analistas, onAcao, onDirecionar, onMenu }: { e: Empresa } & Pick<FilaProps, 'ctx' | 'analistas' | 'onAcao' | 'onDirecionar' | 'onMenu'>) {
  const p = parada(e, ctx.hoje);
  return (
    <div className={`tr r5${p ? ' at' : ''}`}>
      <span style={{ display: 'flex', alignItems: 'center', gap: 12, minWidth: 0 }}>
        <span className="av" style={{ background: ETAPAS_FLUXO[e.k].c }}>{iniciaisNome(e.n)}</span>
        <span style={{ minWidth: 0 }}>
          <b style={{ fontSize: 14, display: 'block' }}>{e.n}</b>
          <span className="tag" style={{ marginTop: 3 }}>{e.s}</span>
        </span>
      </span>
      <span style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
        <ChipEtapa k={e.k} />
        <PassosEtapa k={e.k} />
      </span>
      <span><SituacaoEtapa e={e} live={ctx.live} /></span>
      <Responsavel e={e} analistas={analistas} live={ctx.live} podeDirecionar={pode(ctx, 'direcionar')} onDirecionar={onDirecionar} />
      <TempoEtapa e={e} agora={ctx.hoje} />
      <span style={{ display: 'flex', gap: 6, alignItems: 'center', justifyContent: 'flex-end' }}>
        <BotaoAcao e={e} ctx={ctx} pequeno onAcao={onAcao} />
        <button className="ib" type="button" data-menu={e.id} aria-label={`Mais ações de ${e.n}`} aria-haspopup="menu" onClick={(ev) => onMenu(e, ev)}>
          <IconeMais />
        </button>
      </span>
    </div>
  );
}

function FiltroRapido({ id, ativo, rotulo, total, icone, onClick }: { id: string; ativo: boolean; rotulo: string; total: number; icone: ReactElement; onClick: () => void }) {
  return (
    <button className={`chip fchip${ativo ? ' on' : ''}`} id={id} aria-pressed={ativo} type="button" style={{ minHeight: 44, cursor: 'pointer' }} onClick={onClick}>
      {icone}
      {rotulo}
      <b>{total}</b>
    </button>
  );
}

export function Fila(props: FilaProps): ReactElement {
  const { empresas, r, filtros: f, mudar, ctx, analistas, carregado } = props;
  const lista = filtrar(empresas, f, ctx.hoje);
  const n = lista.length;
  const paginas = Math.max(1, Math.ceil(n / f.tamanho));
  const pagina = Math.min(f.pagina, paginas);
  const inicio = (pagina - 1) * f.tamanho;
  const visiveis = lista.slice(inicio, inicio + f.tamanho);
  const setores = [...new Set(empresas.map((e) => e.s).filter(Boolean))].sort((a, b) => a.localeCompare(b, 'pt-BR'));
  const filtrando = !!(f.busca.trim() || f.atencao || f.liberacao || f.semAnalista || f.bloqueadas || f.setor || f.situacao || f.responsavel !== '__' || f.etapa >= 0);
  const limpar = () => mudar({ ...FILTROS_PADRAO, ordem: f.ordem, tamanho: f.tamanho });
  // Filtros rápidos são exclusivos entre si, como no layout aprovado.
  const rapido = (chave: 'atencao' | 'liberacao' | 'semAnalista' | 'bloqueadas') => () =>
    mudar({ atencao: false, liberacao: false, semAnalista: false, bloqueadas: false, [chave]: !f[chave], pagina: 1 });

  return (
    <section className="card" aria-label="Fila de análises">
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 12, padding: '18px 20px 0', flexWrap: 'wrap' }}>
        <div>
          <h2 style={{ margin: 0, fontSize: 18, fontWeight: 800 }}>Fila de análises</h2>
          <span style={{ fontSize: 13, color: 'var(--cor-texto-suave)' }}>
            <span id="adtis-base-operacional">Fila operacional · {r.total} startup{r.total !== 1 ? 's' : ''}</span> · Triagem → Auditoria → DISEC → Publicada
          </span>
        </div>
      </div>

      <div className="phs" id="phs" role="group" aria-label="Filtrar por etapa">
        <button className={`pc${f.etapa < 0 ? ' on' : ''}`} type="button" data-st="-1" aria-pressed={f.etapa < 0} style={{ ['--c' as string]: '#1f3f73' }} onClick={() => mudar({ etapa: -1, pagina: 1 })}>
          <span className="pl"><span className="dot" style={{ background: '#1f3f73' }} />Todas as etapas</span>
          <span className="pn2">{r.total}</span>
          <span className="pd">Visão completa do funil</span>
        </button>
        {ETAPAS_FLUXO.map((s, i) => {
          const p = r.total ? Math.round((r.porEtapa[i] / r.total) * 100) : 0;
          return (
            <button key={s.n} className={`pc${f.etapa === i ? ' on' : ''}`} type="button" data-st={i} aria-pressed={f.etapa === i} style={{ ['--c' as string]: s.c }} onClick={() => mudar({ etapa: i, pagina: 1 })}>
              <span className="pl"><span className="dot" style={{ background: s.c }} />{s.n}<small>{i + 1}</small></span>
              <span className="pn2">{r.porEtapa[i]}<small>{p}%</small></span>
              <span className="pd">{i === 2 ? `Avaliação de maturidade${r.liberacao ? ` · ${r.liberacao} aguardando liberação` : ''}` : s.d}</span>
              <span className="pb"><i style={{ width: `${p}%`, background: s.c }} /></span>
            </button>
          );
        })}
      </div>

      <div className="tb">
        <div className="sw">
          <IconeBusca />
          <input className="in" id="q" type="search" aria-label="Buscar" placeholder="Buscar por startup ou setor…" value={f.busca} onChange={(ev) => mudar({ busca: ev.target.value, pagina: 1 })} />
        </div>
        <FiltroRapido id="att" ativo={f.atencao} rotulo="Precisam de atenção" total={r.atencao} icone={<IconeAlerta />} onClick={rapido('atencao')} />
        <FiltroRapido id="bl" ativo={f.bloqueadas} rotulo="Bloqueadas" total={r.liberacao + r.semAnalista} icone={<IconeBloqueio />} onClick={rapido('bloqueadas')} />
        <FiltroRapido id="lk" ativo={f.liberacao} rotulo="Liberação pendente" total={r.liberacao} icone={<IconeCadeadoGrande />} onClick={rapido('liberacao')} />
        <FiltroRapido id="dr" ativo={f.semAnalista} rotulo="Sem analista" total={r.semAnalista} icone={<IconePessoaMais />} onClick={rapido('semAnalista')} />
        {filtrando && (
          <button className="chip" id="clrf" type="button" style={{ minHeight: 44, cursor: 'pointer' }} onClick={limpar}>
            <IconeFechar />
            Limpar filtros
          </button>
        )}
        <select className="sel" id="fs" aria-label="Setor" value={f.setor} onChange={(ev) => mudar({ setor: ev.target.value, pagina: 1 })}>
          <option value="">Todos os setores</option>
          {setores.map((s) => <option key={s} value={s}>{s}</option>)}
        </select>
        <select className="sel" id="fd" aria-label="Situação da etapa" value={f.situacao} onChange={(ev) => mudar({ situacao: ev.target.value as Filtros['situacao'], pagina: 1 })}>
          {SITUACOES.map(([v, t]) => <option key={v} value={v}>{t}</option>)}
        </select>
        <select className="sel" id="fo" aria-label="Responsável" value={f.responsavel} onChange={(ev) => mudar({ responsavel: ev.target.value, pagina: 1 })}>
          <option value="__">Responsável: todos</option>
          {Object.entries(analistas).map(([k, [nome]]) => <option key={k} value={k}>{nome}</option>)}
          <option value="">Sem responsável</option>
        </select>
        <select className="sel" id="so" aria-label="Ordenar" value={f.ordem} onChange={(ev) => mudar({ ordem: ev.target.value as Filtros['ordem'], pagina: 1 })}>
          {ORDENS.map(([v, t]) => <option key={v} value={v}>{t}</option>)}
        </select>
      </div>

      <div className="tw">
        <div className="tr h r5">
          <span>Startup / setor</span><span>Etapa e progresso</span><span>Situação da etapa</span><span>Responsável</span><span>Tempo na etapa ↓</span><span />
        </div>
        <div id="rows">
          {visiveis.length ? (
            visiveis.map((e) => <Linha key={`${e.realId ?? ''}#${e.id}`} e={e} {...props} />)
          ) : (
            <EstadoVazio carregado={carregado} filtrando={filtrando && empresas.length > 0} limpar={limpar} previa={!ctx.live} />
          )}
        </div>
      </div>

      <div className="lgd">
        <span>
          <b>Etapas</b>
          {ETAPAS_FLUXO.map((s) => <span key={s.n} style={{ display: 'contents' }}><i style={{ background: s.c }} />{s.n}</span>)}
        </span>
        <span>
          <b>Maturidade DISEC</b>
          <i style={{ background: 'var(--cor-marca-verde-3)' }} />70+ alta<i style={{ background: 'var(--cor-alerta)' }} />50–69 média<i style={{ background: 'var(--cor-perigo-texto)' }} />abaixo de 50 baixa
        </span>
        <span><b>Atenção</b><i style={{ background: 'var(--cor-perigo)' }} />{LEGENDA_PRAZO}</span>
      </div>
      <div className="pg">
        <span id="info">{n ? `Mostrando ${inicio + 1}–${inicio + visiveis.length} de ${n} startup${n > 1 ? 's' : ''} · página ${pagina} de ${paginas}` : 'Nenhum resultado'}</span>
        <span className="row" style={{ gap: 8 }}>
          Por página
          <select className="sel" id="size" style={{ minHeight: 36 }} aria-label="Itens por página" value={f.tamanho} onChange={(ev) => mudar({ tamanho: Number(ev.target.value), pagina: 1 })}>
            {TAMANHOS.map((t) => <option key={t} value={t}>{t}</option>)}
          </select>
          <button className="btn" id="prev" type="button" style={{ minHeight: 36 }} disabled={pagina <= 1} onClick={() => mudar({ pagina: pagina - 1 })}>← Anterior</button>
          <button className="btn" id="next" type="button" style={{ minHeight: 36 }} disabled={pagina >= paginas} onClick={() => mudar({ pagina: pagina + 1 })}>Próxima →</button>
        </span>
      </div>
    </section>
  );
}

function EstadoVazio({ carregado, filtrando, limpar, previa }: { carregado: boolean; filtrando: boolean; limpar: () => void; previa: boolean }) {
  const estilo = { padding: '40px 20px', textAlign: 'center' as const, color: 'var(--cor-texto-suave)' };
  const titulo = { display: 'block', fontSize: 15, color: 'var(--cor-texto)', marginBottom: 6 };
  if (!carregado) return <div style={estilo} role="status"><b style={titulo}>Carregando a fila autorizada…</b>Aguardando a resposta do sistema.</div>;
  if (filtrando)
    return (
      <div style={estilo}>
        <b style={titulo}>Nenhuma startup encontrada</b>
        Ajuste a busca ou os filtros.
        <div style={{ marginTop: 14 }}><button className="btn" type="button" id="clr" onClick={limpar}>Limpar filtros</button></div>
      </div>
    );
  return (
    <div style={estilo}>
      <b style={titulo}>Nenhuma startup na fila ainda</b>
      {previa ? 'Cadastre uma startup pelo botão “Nova startup” na Visão Geral para iniciar a triagem.' : 'As startups aparecem aqui assim que forem cadastradas no sistema.'}
    </div>
  );
}
