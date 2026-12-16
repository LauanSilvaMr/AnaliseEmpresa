/** Fila de análises: abas por etapa, filtros, tabela paginada e legenda. A linha só tem a ação da etapa. */
import { useState, type ReactElement } from 'react';
import { PRAZOS_PADRAO, ordenarFila, prazosDoFluxo, resumoFila, type ConfigPrazos } from '../../../../../shared/prazos.mjs';
import { alertaReuniaoN1 } from '../../../../../shared/fluxo-enxuto.mjs';
import { ETAPAS, PRAZO_DIAS } from '../config';
import { COR, acaoDaLinha, diaCurto, duracao, entradaFluxo, etapa, filtrar, iniciais, isoDia, liberaEm, n2Liberada, paginar, pad, pct, prazoDaLinha, situacao } from '../lib';
import { abrirModal, acionarLinha } from '../store';
import type { Analista, Atalho, EtapaId, Filtros, LinhaFila } from '../types';
import { AnBtn } from './Comum';

interface Props {
  todas: LinhaFila[];
  filtros: Filtros;
  mudar: (f: Partial<Filtros>) => void;
  pessoas: readonly Analista[];
  carregado: boolean;
  agora: Date;
  ocupado: boolean;
  somenteLeitura?: boolean;
  /** Abre a janela de remover (só para quem tem permissão de retenção). */
  aoRemover?: (l: LinhaFila) => void;
  usuarioId?: string;
  configPrazos?: ConfigPrazos;
  evidenciasPendentes?: Readonly<Record<string, number>>;
  podeEditarPrazos?: boolean;
  aoSalvarPrazos?: (cfg: ConfigPrazos) => Promise<void>;
  /** Abre o explorador interativo da fase selecionada (exclusivo Superadmin). */
  aoExplorarFase?: (etapa: EtapaId) => void;
}

function Progresso({ l }: { l: LinhaFila }): ReactElement {
  const cor = etapa(l.etapa).cor;
  const feita = (i: number) => i < l.etapa || l.etapa === 8;
  return (
    <div className="stp" title={`Etapa ${l.etapa} de ${ETAPAS.length}`} aria-label={`Etapa ${l.etapa} de ${ETAPAS.length}`}>
      {ETAPAS.map((s, i) => (
        <span key={s.id} style={{ display: 'contents' }}>
          <i className={feita(s.id) ? 'd' : s.id === l.etapa ? 'a' : ''} style={{ ['--c' as string]: cor }}>
            {feita(s.id) ? '✓' : ''}
          </i>
          {i < ETAPAS.length - 1 && <u className={feita(s.id) ? 'd' : ''} style={{ ['--c' as string]: cor }} />}
        </span>
      ))}
    </div>
  );
}

/** Quanto falta para a N2 liberar (etapa Agenda com reunião marcada). */
function Falta({ l, agora }: { l: LinhaFila; agora: Date }): ReactElement {
  const r = l.fluxo.data.reuniao;
  const t = liberaEm(l.fluxo) ?? 0;
  const quando = r ? `${r.data === isoDia(agora) ? 'hoje' : diaCurto(r.data)} às ${r.hora}` : '';
  const min = Math.round((t - agora.getTime()) / 6e4);
  if (min <= 0) {
    const d = new Date(t);
    return (
      <div className="tm">
        <b style={{ color: '#15803d' }}>
          Liberada desde {pad(d.getHours())}:{pad(d.getMinutes())}
        </b>
        <small>Reunião {quando}</small>
      </div>
    );
  }
  const D = Math.floor(min / 1440);
  const H = Math.floor((min % 1440) / 60);
  const M = min % 60;
  return (
    <div className="tm">
      <b>Faltam {D ? `${D} d ${H} h` : H ? `${H} h ${M} min` : `${M} min`} para liberar</b>
      <small>Reunião {quando}</small>
    </div>
  );
}

function Tempo({ l, agora, prazos }: { l: LinhaFila; agora: Date; prazos: ConfigPrazos }): ReactElement {
  const nome = etapa(l.etapa).nome;
  const prazo = prazoDaLinha(l, agora, prazos);
  // 5.2 · Reunião marcada na abertura da N1: aparece na fila; alerta se a N1 não fechar 2 dias antes.
  const reuniao = l.etapa === 2 ? l.fluxo.data.reuniao : undefined;
  const alerta = alertaReuniaoN1({ etapa: l.etapa, reuniao }, agora);
  if (l.horas === null && !prazo)
    return (
      <div className="tm">
        <b>{nome}</b>
        <small>Entrada na etapa não registrada</small>
      </div>
    );
  return (
    <div className="tm">
      <b>
        {nome} {l.horas !== null ? `há ${duracao(l.horas)}` : ''}
      </b>
      {alerta && (
        <small className="al" data-alerta-reuniao>
          {alerta.texto}
        </small>
      )}
      {reuniao && !alerta && <small data-reuniao>N2 marcada para {diaCurto(reuniao.data)} às {reuniao.hora}</small>}
      {l.etapa === 8 ? (
        <small>Resultado publicado</small>
      ) : prazo?.status === 'atrasada' ? (
        <small className="al">Atrasada · venceu {diaCurto(prazo.vence)} ({prazo.prazoDias} d úteis)</small>
      ) : prazo?.status === 'vence-hoje' ? (
        <small className="al">Vence hoje · limite {prazo.prazoDias} d úteis</small>
      ) : prazo?.status === 'vence-em-breve' ? (
        <small>Vence em {prazo.diasRestantes} d útil(eis) · {diaCurto(prazo.vence)}</small>
      ) : prazo ? (
        <small>No prazo · {prazo.diasRestantes} d úteis ({diaCurto(prazo.vence)})</small>
      ) : l.atencao ? (
        <small className="al">Atrasada · acima do prazo</small>
      ) : (
        <small>Prazo: faltam {Math.max(0, Math.floor(PRAZO_DIAS - (l.horas ?? 0) / 24))} d</small>
      )}
    </div>
  );
}

export function Fila({
  todas,
  filtros,
  mudar,
  pessoas,
  carregado,
  agora,
  ocupado,
  somenteLeitura = false,
  aoRemover,
  usuarioId = '',
  configPrazos = PRAZOS_PADRAO,
  evidenciasPendentes = {},
  podeEditarPrazos = false,
  aoSalvarPrazos,
  aoExplorarFase,
}: Props): ReactElement {
  const prazosAtivos = configPrazos ?? PRAZOS_PADRAO;
  const etapaSelecionada: EtapaId | null = filtros.etapa === 0 ? null : filtros.etapa;
  const [editandoPrazos, setEditandoPrazos] = useState(false);
  const [rascunhoDias, setRascunhoDias] = useState(prazosAtivos.dias);
  const [salvandoPrazos, setSalvandoPrazos] = useState(false);
  const [erroPrazos, setErroPrazos] = useState('');
  const total = todas.length;
  const minhas = usuarioId && usuarioId !== 'pendente' ? todas.filter((l) => l.fluxo.analysts.includes(usuarioId)) : [];
  const minhaOrdenada = ordenarFila(
    minhas.map((l) => ({
      id: l.id,
      etapa: l.etapa,
      entrada: entradaFluxo(l),
      config: prazosDoFluxo(l.fluxo.data.prazos, prazosAtivos),
      n2b: l.fluxo.data.n2b?.necessaria === true,
      trilhaProvavel: l.fluxo.data.n2?.rota ?? null,
      prioridade: null,
      evidenciasAConferir: l.e.realId ? (evidenciasPendentes[l.e.realId] ?? 0) : 0,
    })),
    agora,
    prazosAtivos,
  );
  const resumoMinha = resumoFila(minhaOrdenada);
  const lista = filtrar(todas, filtros, { usuarioId, prazos: prazosAtivos, hoje: agora });
  const pagina = paginar(lista, filtros.porPagina, filtros.pagina);
  const setores = [...new Set(todas.map((l) => l.e.s))].sort((a, b) => a.localeCompare(b, 'pt-BR'));
  const conta = (id: number) => todas.filter((l) => l.etapa === id).length;
  const atalho = (k: Atalho, rotulo: string, cor: string, n: number) => (
    <button
      type="button"
      data-atalho={k}
      data-minha-fila={k === 'minhaFila' ? '' : undefined}
      className={`ch ${filtros.atalhos.includes(k) ? 'on' : ''}`}
      style={{ ['--c' as string]: cor }}
      aria-pressed={filtros.atalhos.includes(k)}
      onClick={() => mudar({ atalhos: filtros.atalhos.includes(k) ? filtros.atalhos.filter((x) => x !== k) : [...filtros.atalhos, k], pagina: 1 })}
    >
      {rotulo}
      <b>{n}</b>
    </button>
  );

  return (
    <section className="panel" aria-label="Fila de análises">
      <h2>Fila de análises</h2>
      <p className="sub">
        Fila operacional · {total} {total === 1 ? 'startup' : 'startups'} · {ETAPAS.map((s) => s.nome).join(' → ')}
      </p>

      <div className="tabs" role="tablist" aria-label="Etapas">
        <button type="button" role="tab" aria-selected={filtros.etapa === 0} className={`tb ${filtros.etapa === 0 ? 'on' : ''}`} style={{ ['--c' as string]: COR.primaria }} onClick={() => mudar({ etapa: 0, pagina: 1 })}>
          <div className="t">
            <i />
            Todas
            <em>0</em>
          </div>
          <div className="n">
            <b>{total}</b>
          </div>
          <p>Visão completa do funil</p>
          <div className="pb">
            <i style={{ width: '100%' }} />
          </div>
        </button>
        {ETAPAS.map((s) => {
          const n = conta(s.id);
          const p = Math.round(pct(n, total));
          const card = (
            <button
              type="button"
              role="tab"
              key={s.id}
              aria-selected={filtros.etapa === s.id}
              className={`tb ${filtros.etapa === s.id ? 'on' : ''}`}
              style={{ ['--c' as string]: s.cor }}
              onClick={() => mudar({ etapa: s.id, pagina: 1 })}
            >
              <div className="t">
                <i />
                {s.nome}
                <em>{s.id}</em>
              </div>
              <div className="n">
                <b>{n}</b>
                <span className="tg" style={{ ['--c' as string]: s.cor }}>
                  {p}%
                </span>
              </div>
              <p>{s.descricao}</p>
              <div className="pb">
                <i style={{ width: `${p}%` }} />
              </div>
            </button>
          );
          if (!aoExplorarFase) return card;
          return (
            <div key={s.id} className="tb-slot" style={{ ['--c' as string]: s.cor }}>
              {card}
              <button type="button" className="tb-enter" data-entrar-fase={s.id} onClick={() => aoExplorarFase(s.id)}>
                Entrar na fase →
              </button>
            </div>
          );
        })}
      </div>

      <div className="fl">
        <input
          className="in"
          type="search"
          aria-label="Buscar por startup ou setor"
          placeholder="Buscar por startup ou setor..."
          value={filtros.busca}
          onChange={(ev) => mudar({ busca: ev.target.value, pagina: 1 })}
        />
        {atalho('minhaFila', 'Minha fila', COR.primaria, minhas.length)}
        {atalho('atencao', 'Precisam de atenção', COR.atencao, todas.filter((l) => l.atencao).length)}
        {atalho('semAnalista', 'Sem analista', COR.neutra, todas.filter((l) => l.semAnalista).length)}
        {podeEditarPrazos && aoSalvarPrazos && (
          <button
            type="button"
            className={`ch ${editandoPrazos ? 'on' : ''}`}
            data-config-prazos
            onClick={() => {
              setRascunhoDias({ ...prazosAtivos.dias });
              setErroPrazos('');
              setEditandoPrazos((v) => !v);
            }}
          >
            Prazos (dias úteis)
          </button>
        )}
        <button type="button" className="ch clr" onClick={() => mudar({ busca: '', atalhos: [], setor: '', responsavel: '', etapa: 0, pagina: 1 })}>
          ✕ Limpar filtros
        </button>
      </div>
      {filtros.atalhos.includes('minhaFila') && (
        <div className="dnote" data-minha-fila-resumo style={{ margin: '0 0 10px' }}>
          <span className="tg" style={{ ['--c' as string]: COR.primaria }}>Minha fila · resumo do dia</span>
          <p>
            Vence hoje: <b>{resumoMinha.venceHoje.length}</b> · Atrasadas: <b>{resumoMinha.atrasadas.length}</b> · Vencem em até 2 dias úteis:{' '}
            <b>{resumoMinha.venceEmBreve.length}</b> · Com evidências públicas a conferir: <b>{resumoMinha.evidenciasAConferir.length}</b>
          </p>
        </div>
      )}
      {editandoPrazos && podeEditarPrazos && aoSalvarPrazos && (
        <div className="dnote" data-prazos-editor style={{ margin: '0 0 12px' }}>
          <span className="tg" style={{ ['--c' as string]: COR.escura }}>Prazos por etapa (Superadmin)</span>
          <div style={{ display: 'flex', flexWrap: 'wrap', gap: 10, alignItems: 'flex-end', marginTop: 8 }}>
            {(['DADOS', 'N1', 'N2', 'PUBLICACAO'] as const).map((g) => (
              <label key={g} style={{ display: 'grid', gap: 4, fontSize: 13 }}>
                <span>{g}</span>
                <input
                  type="number"
                  min={1}
                  max={120}
                  data-prazo-grupo={g}
                  value={rascunhoDias[g]}
                  onChange={(ev) => setRascunhoDias((d) => ({ ...d, [g]: Math.max(1, Math.min(120, Number(ev.target.value) || 1)) }))}
                  style={{ width: 76, padding: '6px 8px', borderRadius: 8, border: '1px solid #d6e3de' }}
                />
              </label>
            ))}
            <button
              type="button"
              className="btn dk"
              data-salvar-prazos
              disabled={salvandoPrazos}
              onClick={() => {
                setSalvandoPrazos(true);
                setErroPrazos('');
                void aoSalvarPrazos({ versao: (prazosAtivos.versao || 1) + 1, dias: rascunhoDias })
                  .then(() => setEditandoPrazos(false))
                  .catch((e: Error) => setErroPrazos(e.message))
                  .finally(() => setSalvandoPrazos(false));
              }}
            >
              {salvandoPrazos ? 'Salvando…' : 'Salvar prazos'}
            </button>
          </div>
          {erroPrazos && <p style={{ color: COR.atencao, marginTop: 6 }}>{erroPrazos}</p>}
        </div>
      )}
      <div className="fl" style={{ marginTop: 0 }}>
        <select aria-label="Setor" value={filtros.setor} onChange={(ev) => mudar({ setor: ev.target.value, pagina: 1 })}>
          <option value="">Todos os setores</option>
          {setores.map((s) => (
            <option key={s} value={s}>
              {s}
            </option>
          ))}
        </select>
        <select aria-label="Responsável" value={filtros.responsavel} onChange={(ev) => mudar({ responsavel: ev.target.value, pagina: 1 })}>
          <option value="">Responsável: todos</option>
          <option value="__sem">Sem analista</option>
          {pessoas.map((p) => (
            <option key={p.id} value={p.id}>
              {p.nome}
            </option>
          ))}
        </select>
        <select aria-label="Ordenação" value={filtros.ordem} onChange={(ev) => mudar({ ordem: ev.target.value as Filtros['ordem'] })}>
          <option value="atencao">Prioridade (atenção primeiro)</option>
          <option value="prazo">Prazo (vencimento e trilha)</option>
          <option value="tempo">Maior tempo na etapa</option>
          <option value="etapa">Etapa do fluxo</option>
          <option value="vertical">Indício de vertical (V2 e V6 primeiro)</option>
          <option value="nome">Nome (A–Z)</option>
        </select>
      </div>

      <div className="tbl" role="table" aria-label="Startups na fila">
        <div className="hd" role="row">
          <span role="columnheader">Startup / setor</span>
          <span role="columnheader">Etapa e progresso</span>
          <span role="columnheader">Situação da etapa</span>
          <span role="columnheader">Responsável</span>
          <span role="columnheader">Tempo na etapa ↓</span>
          <span role="columnheader" />
        </div>
        {!carregado ? (
          <div className="empty">Carregando a fila do servidor…</div>
        ) : !pagina.itens.length ? (
          <div className="empty">
            <span>{total ? 'Nenhuma startup encontrada com os filtros atuais.' : 'Nenhuma startup no fluxo.'}</span>
            {aoExplorarFase && etapaSelecionada !== null && (
              <div style={{ marginTop: 10 }}>
                <button type="button" className="btn dk" data-entrar-fase-vazia={etapaSelecionada} onClick={() => aoExplorarFase(etapaSelecionada)}>
                  Entrar na fase {etapa(etapaSelecionada).nome} (inspeção Superadmin)
                </button>
              </div>
            )}
          </div>
        ) : (
          pagina.itens.map((l) => {
            const s = etapa(l.etapa);
            const [rotulo, cor, detalhe] = situacao(l, agora);
            const acao = acaoDaLinha(l, agora);
            const liberada = l.etapa === 3 && n2Liberada(l.fluxo, agora);
            return (
              <div className={`rw ${liberada ? 'lbd' : ''} ${l.semAnalista && l.e.analysisId ? 'nsa' : ''}`} role="row" key={l.id} data-etapa={l.etapa}>
                <div className="su" role="cell">
                  <div className="av" style={{ ['--c' as string]: s.cor }}>
                    {iniciais(l.e.n)}
                  </div>
                  <div style={{ minWidth: 0 }}>
                    <b>{l.e.n}</b>
                    <span className="tg">{l.e.s}</span>
                  </div>
                </div>
                <div className="et" role="cell">
                  <span className="tg" style={{ ['--c' as string]: s.cor }}>
                    {s.nome}
                  </span>
                  <Progresso l={l} />
                </div>
                <div className="sit" role="cell">
                  <span className="tg" style={{ ['--c' as string]: cor }}>
                    {rotulo}
                  </span>
                  <p>{detalhe}</p>
                </div>
                <div className="rs" role="cell">
                  {l.e.analysisId ? <AnBtn l={l} /> : <span className="rsn-vazio">Sem análise registrada</span>}
                </div>
                <div role="cell">{l.etapa === 3 && l.fluxo.data.reuniao ? <Falta l={l} agora={agora} /> : <Tempo l={l} agora={agora} prazos={prazosAtivos} />}</div>
                <div className="ac" role="cell">
                  {somenteLeitura ? (
                    l.fluxo.data.n2 ? (
                      <button type="button" className="btn" onClick={() => abrirModal({ tipo: 'registro', id: l.id })}>
                        Ver registro
                      </button>
                    ) : (
                      <span className="rsn-vazio">Visualização</span>
                    )
                  ) : acao.tipo === 'aguardar' ? (
                    <button type="button" className="btn dk" disabled title="A N2 (DISEC) é liberada 1 hora antes da reunião">
                      {acao.rotulo}
                    </button>
                  ) : acao.tipo !== 'nenhuma' ? (
                    <button type="button" className="btn dk" data-acao={acao.tipo} disabled={ocupado} onClick={() => void acionarLinha(l, agora)}>
                      {acao.rotulo}
                    </button>
                  ) : null}
                  {aoRemover && l.e.realId && (
                    <button type="button" className="btn" data-remover={l.e.n} title="Remover ou apagar empresa" aria-label={`Remover ${l.e.n}`} style={{ marginLeft: 6, padding: '0 10px', color: '#b42318' }} onClick={() => aoRemover(l)}>
                      <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                        <path d="M3 6h18M8 6V4h8v2M19 6l-1 14H6L5 6M10 11v6M14 11v6" />
                      </svg>
                    </button>
                  )}
                </div>
              </div>
            );
          })
        )}
        <div className="leg">
          <span>
            <b>Etapas</b>
          </span>
          {ETAPAS.map((s) => (
            <span key={s.id}>
              <i style={{ ['--c' as string]: s.cor }} />
              {s.nome}
            </span>
          ))}
          <span>
            <b>Maturidade DISEC</b> 70+ alta · 50–69 média · abaixo de 50 baixa
          </span>
          <span>
            <b>Atenção</b> mais de {PRAZO_DIAS} dias na mesma etapa
          </span>
        </div>
      </div>

      <div className="pg">
        <span>
          Mostrando {lista.length ? pagina.inicio + 1 : 0}–{Math.min(lista.length, pagina.inicio + filtros.porPagina)} de {lista.length} {lista.length === 1 ? 'startup' : 'startups'} · página {pagina.pagina} de {pagina.paginas}
        </span>
        <div>
          Por página
          <select aria-label="Startups por página" value={filtros.porPagina} onChange={(ev) => mudar({ porPagina: Number(ev.target.value) as Filtros['porPagina'], pagina: 1 })}>
            {[5, 10, 20].map((n) => (
              <option key={n} value={n}>
                {n}
              </option>
            ))}
          </select>
          <button type="button" className="btn" disabled={pagina.pagina <= 1} onClick={() => mudar({ pagina: pagina.pagina - 1 })}>
            ← Anterior
          </button>
          <button type="button" className="btn" disabled={pagina.pagina >= pagina.paginas} onClick={() => mudar({ pagina: pagina.pagina + 1 })}>
            Próxima →
          </button>
        </div>
      </div>
    </section>
  );
}
