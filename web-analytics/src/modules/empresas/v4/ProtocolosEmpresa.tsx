/**
 * Arquivo completo de protocolos por fase dentro do perfil da empresa (`EmpresaDetalhe`).
 * Reúne passagens oficiais (`stageEntries`) e protocolos por fase (`phaseProtocols`), com
 * sincronização em tempo real (`useDomainRealtime`), modos Lista e Linha do tempo cronológica,
 * barra de cobertura das 11 fases, modelos rápidos, cópia de resumo, CSV e dossiê imprimível.
 */
import { useCallback, useEffect, useMemo, useRef, useState, type CSSProperties, type FormEvent } from 'react';
import {
  PHASE_ORDER, PHASE_PRESETS, PHASE_PROTOCOLS, buildProtocolsCsv, elapsedBetweenProtocols,
  formatProtocolSummaryText, manualPhaseList, suggestPhaseForCompany, type PhaseProtocolKey,
} from '../../../../../shared/phase-protocols.mjs';
import { useDomainRealtime } from '../../shared/useDomainRealtime';
import { Comprovante } from '../ProtocoloModal';
import { dataCurta, type ProtocoloFase } from '../jornada';
import type { LinhaEmpresa } from './modelo';
import type { useEmpresas } from './useEmpresas';

type Ops = ReturnType<typeof useEmpresas>;
const css = (v: Record<string, string | number>) => v as CSSProperties;

const ORIGEM_SELO: Record<string, { rotulo: string; cls: string }> = {
  STAGE_GATE: { rotulo: 'Passagem oficial', cls: 'gate' },
  AUTOMATIC: { rotulo: 'Automático · Central', cls: 'auto' },
  MANUAL: { rotulo: 'Emitido no perfil', cls: 'man' },
};

const fasesManuais = manualPhaseList();
const INDICE_FASE = new Map<string, number>(PHASE_ORDER.map((k, i) => [k, i]));

function normalizarProtocolos(l: LinhaEmpresa, sincronizados: ProtocoloFase[] | null, locais: ProtocoloFase[]): ProtocoloFase[] {
  const mapa = new Map<string, ProtocoloFase>();
  for (const s of l.e.stageEntries || []) {
    mapa.set(s.protocol, {
      phase: s.stage,
      protocol: s.protocol,
      origin: 'STAGE_GATE',
      summary: s.reason,
      metadata: s.snapshot || null,
      createdAt: s.createdAt,
      createdBy: s.createdBy,
      createdByName: s.createdByName,
      source: 'STAGE_ENTRY',
    });
  }
  for (const p of [...(l.e.phaseProtocols || []), ...(sincronizados || []), ...locais]) {
    if (p?.protocol && !mapa.has(p.protocol)) mapa.set(p.protocol, p);
  }
  return [...mapa.values()].sort((a, b) => Date.parse(b.createdAt) - Date.parse(a.createdAt));
}

export function ProtocolosEmpresa({
  l,
  ops,
  pode,
  onProtocoloCriado,
}: {
  l: LinhaEmpresa;
  ops: Ops;
  pode: (permissao: string) => boolean;
  onProtocoloCriado?: (p: ProtocoloFase) => void;
}) {
  const { e, status } = l;
  const podeGerar = pode('evaluation.triage');
  const [sincronizados, setSincronizados] = useState<ProtocoloFase[] | null>(null);
  const [locais, setLocais] = useState<ProtocoloFase[]>([]);
  const [atualizando, setAtualizando] = useState(false);
  const [erroSync, setErroSync] = useState<string | null>(null);
  const [modo, setModo] = useState<'lista' | 'timeline'>('lista');
  const [tudoAberto, setTudoAberto] = useState(false);
  const [faseFiltro, setFaseFiltro] = useState<string>('');
  const [origemFiltro, setOrigemFiltro] = useState<string>('');
  const [ordem, setOrdem] = useState<'recentes' | 'fases' | 'antigos'>('recentes');
  const [busca, setBusca] = useState('');
  const [abertoForm, setAbertoForm] = useState(false);
  const [faseNova, setFaseNova] = useState<PhaseProtocolKey>(() => suggestPhaseForCompany(status));
  const [resumoNovo, setResumoNovo] = useState('');
  const [refNova, setRefNova] = useState('');
  const [enviando, setEnviando] = useState(false);
  const [erroForm, setErroForm] = useState<string | null>(null);
  const [recemEmitido, setRecemEmitido] = useState<ProtocoloFase | null>(null);
  const [copiado, setCopiado] = useState<string | null>(null);
  const [imprimir, setImprimir] = useState<string | null>(null);
  const chaveIdemp = useRef<string>(crypto.randomUUID());
  const empresaAtivaRef = useRef<string>(e.id);
  empresaAtivaRef.current = e.id;
  const statusRef = useRef(status);
  statusRef.current = status;
  const montadoRef = useRef(true);

  useEffect(() => () => { montadoRef.current = false; }, []);

  useEffect(() => {
    setSincronizados(null);
    setLocais([]);
    setErroSync(null);
    setModo('lista');
    setTudoAberto(false);
    setFaseFiltro('');
    setOrigemFiltro('');
    setOrdem('recentes');
    setBusca('');
    setAbertoForm(false);
    setErroForm(null);
    setRecemEmitido(null);
    setFaseNova(suggestPhaseForCompany(statusRef.current));
    chaveIdemp.current = crypto.randomUUID();
  }, [e.id]);

  useEffect(() => {
    if (!imprimir) return;
    const t = window.setTimeout(() => {
      window.print();
      setImprimir(null);
    }, 50);
    return () => window.clearTimeout(t);
  }, [imprimir]);

  const atualizar = useCallback(async (silencioso = false) => {
    if (atualizando) return;
    const alvo = e.id;
    if (!silencioso) setAtualizando(true);
    setErroSync(null);
    const res = await ops.listarProtocolos(alvo);
    if (!montadoRef.current || empresaAtivaRef.current !== alvo) return;
    if (!silencioso) setAtualizando(false);
    if (!res.ok) {
      if (!silencioso) setErroSync(res.erro);
      return;
    }
    setSincronizados(res.dados);
  }, [atualizando, ops, e.id]);

  useDomainRealtime(['analyses', 'overview'], () => {
    void atualizar(true);
  });

  const todos = useMemo(() => normalizarProtocolos(l, sincronizados, locais), [l, sincronizados, locais]);

  const porFase = useMemo(() => {
    const mapa = new Map<string, ProtocoloFase[]>();
    for (const p of todos) {
      const list = mapa.get(p.phase);
      if (list) list.push(p);
      else mapa.set(p.phase, [p]);
    }
    return mapa;
  }, [todos]);

  const porOrigem = useMemo(() => {
    let gate = 0, auto = 0, man = 0;
    for (const p of todos) {
      if (p.origin === 'STAGE_GATE') gate++;
      else if (p.origin === 'AUTOMATIC') auto++;
      else man++;
    }
    return { gate, auto, man };
  }, [todos]);

  const fasesCobertas = useMemo(() => PHASE_ORDER.filter((k) => (porFase.get(k)?.length || 0) > 0).length, [porFase]);
  const pctCobertura = Math.round((fasesCobertas / PHASE_ORDER.length) * 100);
  const ultimo = todos[0] || null;

  const termo = busca.trim().toLocaleLowerCase('pt-BR');
  const visiveis = useMemo(() => {
    const filtrados = todos.filter((p) => {
      if (faseFiltro && p.phase !== faseFiltro) return false;
      if (origemFiltro && p.origin !== origemFiltro) return false;
      if (!termo) return true;
      const rotulo = PHASE_PROTOCOLS[p.phase as PhaseProtocolKey]?.label || p.phase;
      return [p.protocol, rotulo, p.summary, p.createdByName, p.metadata?.reference]
        .some((v) => String(v || '').toLocaleLowerCase('pt-BR').includes(termo));
    });
    if (ordem === 'antigos') return [...filtrados].sort((a, b) => Date.parse(a.createdAt) - Date.parse(b.createdAt));
    if (ordem === 'fases') {
      return [...filtrados].sort((a, b) =>
        (INDICE_FASE.get(a.phase) ?? 99) - (INDICE_FASE.get(b.phase) ?? 99) || Date.parse(b.createdAt) - Date.parse(a.createdAt));
    }
    return filtrados;
  }, [todos, faseFiltro, origemFiltro, termo, ordem]);

  const cronologicos = useMemo(
    () => [...visiveis].sort((a, b) => Date.parse(a.createdAt) - Date.parse(b.createdAt)),
    [visiveis],
  );

  const exportarCsv = () => {
    if (!todos.length) return;
    const csv = buildProtocolsCsv(e.name, todos);
    const slug = (e.name || 'empresa').toLowerCase().replace(/[^a-z0-9]+/gi, '-').replace(/^-|-$/g, '') || 'empresa';
    const url = URL.createObjectURL(new Blob([csv], { type: 'text/csv;charset=utf-8' }));
    const a = document.createElement('a');
    a.href = url;
    a.download = `protocolos-${slug}.csv`;
    document.body.append(a);
    a.click();
    a.remove();
    window.setTimeout(() => URL.revokeObjectURL(url), 1000);
  };

  const abrirFormulario = (fasePreferida?: PhaseProtocolKey) => {
    if (fasePreferida) {
      setFaseNova(fasePreferida);
      setErroForm(null);
      setAbertoForm(true);
      return;
    }
    const proximo = !abertoForm;
    if (proximo) {
      setFaseNova(suggestPhaseForCompany(status, [...porFase.keys()]));
      setErroForm(null);
    }
    setAbertoForm(proximo);
  };

  const copiarTexto = async (chaveFeedback: string, texto: string) => {
    try {
      await navigator.clipboard?.writeText(texto);
      setCopiado(chaveFeedback);
      window.setTimeout(() => setCopiado((atual) => (atual === chaveFeedback ? null : atual)), 2000);
    } catch {
      /* Área de transferência indisponível neste navegador. */
    }
  };

  const copiarResumo = (p: ProtocoloFase) =>
    copiarTexto(
      `sum:${p.protocol}`,
      formatProtocolSummaryText(
        { name: e.name, documentType: e.documentType, document: e.document },
        { ...p, dateLabel: dataCurta(p.createdAt) },
      ),
    );

  const enviar = async (ev: FormEvent) => {
    ev.preventDefault();
    if (enviando) return;
    const resumo = resumoNovo.trim();
    if (resumo.length < 10) {
      setErroForm('Descreva o motivo ou evidência do protocolo em pelo menos 10 caracteres.');
      return;
    }
    setEnviando(true);
    setErroForm(null);
    const res = await ops.gerarProtocoloFase(e.id, faseNova, resumo, refNova, chaveIdemp.current);
    setEnviando(false);
    if (!res.ok) {
      setErroForm(res.erro);
      return;
    }
    chaveIdemp.current = crypto.randomUUID();
    setLocais((prev) => (prev.some((x) => x.protocol === res.dados.protocol) ? prev : [res.dados, ...prev]));
    setRecemEmitido(res.dados);
    setResumoNovo('');
    setRefNova('');
    setAbertoForm(false);
    onProtocoloCriado?.(res.dados);
  };

  const n = resumoNovo.trim().length;
  const presets = PHASE_PRESETS[faseNova] || [];
  const faseManualFiltrada = faseFiltro && PHASE_PROTOCOLS[faseFiltro as PhaseProtocolKey]?.manualAllowed ? (faseFiltro as PhaseProtocolKey) : null;

  return (
    <section className="qd psec" id="ev4-q-protocolos" style={css({ '--a': '#14574B', marginTop: 14 })} aria-labelledby="ev4-q-prot-title">
      <div className="qh">
        <div>
          <h2 id="ev4-q-prot-title">Protocolos por fase ({todos.length})</h2>
          <p>Registro completo dos protocolos gerados a cada fase e vinculados permanentemente a {e.name}.</p>
        </div>
        <div className="psec-acts">
          {todos.length > 0 && (
            <div className="psec-seg" role="group" aria-label="Modo de exibição dos protocolos">
              <button type="button" className={modo === 'lista' ? 'on' : ''} onClick={() => setModo('lista')}>Lista</button>
              <button type="button" className={modo === 'timeline' ? 'on' : ''} onClick={() => setModo('timeline')}>Linha do tempo</button>
            </div>
          )}
          <button type="button" className="btn" disabled={atualizando} onClick={() => void atualizar(false)}>
            {atualizando ? 'Atualizando…' : 'Atualizar'}
          </button>
          {todos.length > 0 && (
            <>
              <button type="button" className="btn" onClick={exportarCsv}>Exportar CSV</button>
              <button type="button" className="btn" onClick={() => setImprimir('DOSSIE')}>Imprimir dossiê</button>
            </>
          )}
          {podeGerar && (
            <button
              type="button"
              className={`btn${abertoForm ? '' : ' dk'}`}
              aria-expanded={abertoForm}
              onClick={() => abrirFormulario()}
            >
              {abertoForm ? 'Cancelar' : '+ Gerar protocolo de fase'}
            </button>
          )}
        </div>
      </div>

      <div className="psec-prog">
        <div className="psec-prog-top">
          <span>Cobertura da jornada: <b>{fasesCobertas} de {PHASE_ORDER.length} fases protocoladas</b> ({pctCobertura}%)</span>
          {ultimo && <span>Último: <b className="mono">{ultimo.protocol}</b> · {dataCurta(ultimo.createdAt)}</span>}
        </div>
        <div className="psec-bar" role="progressbar" aria-valuenow={pctCobertura} aria-valuemin={0} aria-valuemax={100} aria-label="Cobertura de fases com protocolo">
          <i style={{ width: `${pctCobertura}%` }} />
        </div>
        {todos.length > 0 && (
          <div className="psec-break">
            <span>Passagens oficiais: <b>{porOrigem.gate}</b></span>
            <span>Automáticos (Central): <b>{porOrigem.auto}</b></span>
            <span>Emitidos no perfil: <b>{porOrigem.man}</b></span>
          </div>
        )}
      </div>

      {erroSync && <div className="notice err" role="alert">{erroSync}</div>}

      {recemEmitido && (
        <div className="psec-ok" role="status">
          <div>
            <strong>Protocolo emitido e vinculado à empresa:</strong>{' '}
            <b className="mono">{recemEmitido.protocol}</b> ({PHASE_PROTOCOLS[recemEmitido.phase as PhaseProtocolKey]?.label || recemEmitido.phase})
          </div>
          <div className="psec-acts">
            <button type="button" className="btn" onClick={() => void copiarTexto(recemEmitido.protocol, recemEmitido.protocol)}>
              {copiado === recemEmitido.protocol ? 'Copiado ✓' : 'Copiar'}
            </button>
            <button type="button" className="btn" onClick={() => void copiarResumo(recemEmitido)}>
              {copiado === `sum:${recemEmitido.protocol}` ? 'Resumo copiado ✓' : 'Copiar resumo'}
            </button>
            <button type="button" className="btn" onClick={() => setImprimir(recemEmitido.protocol)}>Imprimir comprovante</button>
          </div>
        </div>
      )}

      {abertoForm && (
        <form className="psec-form" onSubmit={enviar}>
          <div className="psec-form-grid">
            <label className="psec-field">
              <span>Fase vinculada</span>
              <select
                className="in"
                value={faseNova}
                disabled={enviando}
                onChange={(ev) => setFaseNova(ev.target.value as PhaseProtocolKey)}
              >
                {fasesManuais.map((k) => (
                  <option key={k} value={k}>
                    {PHASE_PROTOCOLS[k].label} ({PHASE_PROTOCOLS[k].code})
                  </option>
                ))}
              </select>
            </label>
            <label className="psec-field">
              <span>Referência ou documento (opcional)</span>
              <input
                type="text"
                className="in"
                maxLength={240}
                disabled={enviando}
                placeholder="Ex.: Parecer DISEC, ata da reunião, CNPJ"
                value={refNova}
                onChange={(ev) => setRefNova(ev.target.value)}
              />
            </label>
          </div>
          {presets.length > 0 && (
            <div className="psec-presets" aria-label="Modelos rápidos de descrição">
              <span>Modelos rápidos:</span>
              {presets.map((modelo) => (
                <button
                  key={modelo}
                  type="button"
                  className="chip"
                  disabled={enviando}
                  onClick={() => setResumoNovo(modelo)}
                >
                  {modelo}
                </button>
              ))}
            </div>
          )}
          <label className="psec-field" style={{ marginTop: 10 }}>
            <span>Descrição do protocolo</span>
            <textarea
              className="mta"
              rows={3}
              maxLength={2000}
              disabled={enviando}
              placeholder="Registre o marco, conferência ou decisão que origina este protocolo (mínimo 10 caracteres)."
              value={resumoNovo}
              onChange={(ev) => setResumoNovo(ev.target.value)}
            />
          </label>
          <div className="psec-form-foot">
            <span className="cnt">{n} / 2000 caracteres {n < 10 ? '(mínimo 10)' : '✓'}</span>
            <button type="submit" className="btn dk" disabled={enviando || n < 10}>
              {enviando ? 'Gerando protocolo…' : 'Emitir e vincular à empresa'}
            </button>
          </div>
          {erroForm && <div className="notice err" role="alert" style={{ marginTop: 8 }}>{erroForm}</div>}
        </form>
      )}

      <div className="psec-chips" role="group" aria-label="Filtrar protocolos por fase">
        <button type="button" className="chip" aria-pressed={!faseFiltro} onClick={() => setFaseFiltro('')}>
          Todas <b>{todos.length}</b>
        </button>
        {PHASE_ORDER.map((k) => {
          const def = PHASE_PROTOCOLS[k];
          const listaFase = porFase.get(k) || [];
          const qtd = listaFase.length;
          const titulo = qtd ? `${def.label}: ${qtd} protocolo(s) · último ${listaFase[0].protocol}` : `${def.label}: ainda sem protocolo`;
          return (
            <button
              key={k}
              type="button"
              className={`chip${qtd ? ' has' : ''}`}
              style={css({ '--pc': def.color })}
              aria-pressed={faseFiltro === k}
              onClick={() => setFaseFiltro(faseFiltro === k ? '' : k)}
              title={titulo}
            >
              <i style={{ background: def.color }} />
              {qtd ? '✓ ' : ''}{def.label} <b>{qtd}</b>
            </button>
          );
        })}
      </div>

      {todos.length >= 2 && (
        <div className="psec-filters">
          <input
            type="search"
            className="in psec-search"
            placeholder="Buscar protocolo, fase, autor ou resumo…"
            aria-label="Buscar protocolo da empresa"
            value={busca}
            onChange={(ev) => setBusca(ev.target.value)}
          />
          <select
            className="in psec-select"
            aria-label="Filtrar por origem do protocolo"
            value={origemFiltro}
            onChange={(ev) => setOrigemFiltro(ev.target.value)}
          >
            <option value="">Todas as origens</option>
            <option value="STAGE_GATE">Passagem oficial</option>
            <option value="AUTOMATIC">Automático · Central</option>
            <option value="MANUAL">Emitido no perfil</option>
          </select>
          {modo === 'lista' && (
            <select
              className="in psec-select"
              aria-label="Ordenar protocolos"
              value={ordem}
              onChange={(ev) => setOrdem(ev.target.value as 'recentes' | 'fases' | 'antigos')}
            >
              <option value="recentes">Mais recentes</option>
              <option value="fases">Ordem das fases</option>
              <option value="antigos">Mais antigos</option>
            </select>
          )}
          {modo === 'lista' && visiveis.length >= 2 && (
            <button type="button" className="btn" onClick={() => setTudoAberto((v) => !v)}>
              {tudoAberto ? 'Recolher todos' : 'Expandir todos'}
            </button>
          )}
        </div>
      )}

      {visiveis.length ? (
        modo === 'timeline' ? (
          <ol className="psec-tl" aria-label="Linha do tempo cronológica de protocolos">
            {cronologicos.map((p, idx) => {
              const def = PHASE_PROTOCOLS[p.phase as PhaseProtocolKey];
              const orig = ORIGEM_SELO[p.origin] || { rotulo: p.origin, cls: 'man' };
              const delta = idx > 0 ? elapsedBetweenProtocols(cronologicos[idx - 1].createdAt, p.createdAt) : '';
              return (
                <li key={p.protocol} className="psec-tl-item" style={css({ '--pc': def?.color || '#14574B' })}>
                  <span className="psec-tl-dot" aria-hidden="true" />
                  <div className="psec-tl-card">
                    <div className="pr-head">
                      <span className="pr-badge" style={css({ '--pc': def?.color || '#14574B' })}>
                        {def?.label || p.phase}
                      </span>
                      <b className="mono">{p.protocol}</b>
                      <span className={`pr-orig ${orig.cls}`}>{orig.rotulo}</span>
                      {delta && <span className="psec-delta" title="Tempo desde o protocolo anterior">{delta}</span>}
                      <span className="pr-meta">{dataCurta(p.createdAt)} · {p.createdByName || '—'}</span>
                    </div>
                    <p className="pr-sum">{p.summary}</p>
                    <div className="pr-actions" style={{ marginTop: 8 }}>
                      <button type="button" className="btn" onClick={() => void copiarTexto(p.protocol, p.protocol)}>
                        {copiado === p.protocol ? 'Copiado ✓' : 'Copiar protocolo'}
                      </button>
                      <button type="button" className="btn" onClick={() => void copiarResumo(p)}>
                        {copiado === `sum:${p.protocol}` ? 'Resumo copiado ✓' : 'Copiar resumo'}
                      </button>
                      <button type="button" className="btn" onClick={() => setImprimir(p.protocol)}>
                        Comprovante
                      </button>
                    </div>
                  </div>
                </li>
              );
            })}
          </ol>
        ) : (
          <div className="psec-list">
            {visiveis.map((p) => {
              const def = PHASE_PROTOCOLS[p.phase as PhaseProtocolKey];
              const orig = ORIGEM_SELO[p.origin] || { rotulo: p.origin, cls: 'man' };
              return (
                <details
                  key={p.protocol}
                  className="pr psec-item"
                  open={tudoAberto || recemEmitido?.protocol === p.protocol ? true : undefined}
                >
                  <summary>
                    <div className="pr-head">
                      <span className="pr-badge" style={css({ '--pc': def?.color || '#14574B' })}>
                        {def?.label || p.phase}
                      </span>
                      <b>{p.protocol}</b>
                      <span className={`pr-orig ${orig.cls}`}>{orig.rotulo}</span>
                      <span className="pr-meta">{dataCurta(p.createdAt)} · {p.createdByName || '—'}</span>
                    </div>
                    <p className="pr-sum">{p.summary}</p>
                  </summary>
                  <div className="pr-actions">
                    <button type="button" className="btn" onClick={() => void copiarTexto(p.protocol, p.protocol)}>
                      {copiado === p.protocol ? 'Copiado ✓' : 'Copiar protocolo'}
                    </button>
                    <button type="button" className="btn" onClick={() => void copiarResumo(p)}>
                      {copiado === `sum:${p.protocol}` ? 'Resumo copiado ✓' : 'Copiar resumo'}
                    </button>
                    <button type="button" className="btn" onClick={() => setImprimir(p.protocol)}>
                      Imprimir comprovante
                    </button>
                  </div>
                  <Comprovante p={p} l={l} alvo={imprimir === p.protocol} />
                </details>
              );
            })}
          </div>
        )
      ) : (
        <div className="pr psec-empty-cta" style={{ color: 'var(--muted)' }}>
          <span>
            {todos.length
              ? 'Nenhum protocolo encontrado para este filtro.'
              : 'Nenhum protocolo emitido ainda para esta empresa. Protocolos são gerados automaticamente ao concluir fases ou manualmente acima.'}
          </span>
          {podeGerar && faseManualFiltrada && !termo && !origemFiltro && (
            <button type="button" className="btn dk" onClick={() => abrirFormulario(faseManualFiltrada)}>
              Emitir protocolo de {PHASE_PROTOCOLS[faseManualFiltrada].label} →
            </button>
          )}
        </div>
      )}

      {todos.length > 0 && (
        <>
          {modo === 'timeline' && imprimir && imprimir !== 'DOSSIE' && (() => {
            const alvo = todos.find((x) => x.protocol === imprimir);
            return alvo ? (
              <div className="dx-print-only dx-print"><Comprovante p={alvo} l={l} alvo /></div>
            ) : null;
          })()}
          <div className={`dx-dossie${imprimir === 'DOSSIE' ? ' dx-print' : ''}`} aria-hidden={imprimir !== 'DOSSIE'}>
            <div className="dx-dos-h">
              <span>ADTIS · DOSSIÊ DE PROTOCOLOS DA EMPRESA</span>
              <h3>{e.name}</h3>
              <p>{[e.documentType && e.document ? `${e.documentType} ${e.document}` : 'Sem documento legal', e.sector, e.city].filter(Boolean).join(' · ')} · {todos.length} protocolo(s)</p>
            </div>
            <table className="dx-dos-t">
              <thead>
                <tr><th>Protocolo</th><th>Fase</th><th>Origem</th><th>Data</th><th>Responsável</th><th>Registro</th></tr>
              </thead>
              <tbody>
                {[...todos].sort((a, b) => Date.parse(a.createdAt) - Date.parse(b.createdAt)).map((p) => (
                  <tr key={p.protocol}>
                    <td><b>{p.protocol}</b></td>
                    <td>{PHASE_PROTOCOLS[p.phase as PhaseProtocolKey]?.label || p.phase}</td>
                    <td>{ORIGEM_SELO[p.origin]?.rotulo || p.origin}</td>
                    <td>{dataCurta(p.createdAt)}</td>
                    <td>{p.createdByName || '—'}</td>
                    <td>{p.summary}{p.metadata?.reference ? ` (Ref.: ${p.metadata.reference})` : ''}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </>
      )}
    </section>
  );
}
