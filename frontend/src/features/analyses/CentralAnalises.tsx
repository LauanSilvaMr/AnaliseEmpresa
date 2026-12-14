/**
 * Central de Análises (layout ADTIS-V4-Central-de-Analises) em React + TypeScript.
 * Fluxo: Dados → N1 → Agenda → N2 · DISEC → Revisão → Validação → Confirmação → Publicação.
 * Dados reais: a fila vem de live.js e o registro de cada etapa de /api/analysis-flow; as operações
 * oficiais (triagem, avaliação DISEC, transições, aprovação e publicação) usam as rotas existentes.
 * Janelas e popover são controlados pelo estado (store.ts); eventos só pelos manipuladores do React.
 */
import { useEffect, useMemo, useRef, useState, type KeyboardEvent, type MouseEvent, type ReactElement } from 'react';
import { Agenda } from './components/Agenda';
import { PopoverAnalistas } from './components/Comum';
import { Fila } from './components/Fila';
import { Indicadores } from './components/Indicadores';
import { ModalAgendar } from './components/ModalAgendar';
import { ModalConfirmacao } from './components/ModalConfirmacao';
import { ModalDevolutiva } from './components/ModalDevolutiva';
import { ModalDados } from './components/ModalDados';
import { ModalExplorarFase } from './components/ModalExplorarFase';
import { N1Questionario } from './components/N1Questionario';
import { ModalN2 } from './components/ModalN2';
import { ModalRegistro } from './components/ModalRegistro';
import { ModalGuardadas, ModalRemover, type AlvoRemocao } from './components/ModalRemocao';
import { ModalRevisao } from './components/ModalRevisao';
import { Panorama } from './components/Panorama';
import { Meta4Painel } from './components/Meta4Painel';
import { ConcordanciaPainel } from './components/ConcordanciaPainel';
import { AcompanhamentoPainel } from './components/AcompanhamentoPainel';
import { SaudeFluxoPainel } from './components/SaudeFluxoPainel';
import { useDatasPanorama } from './host';
import { PRAZOS_PADRAO, type ConfigPrazos } from '../../../../shared/prazos.mjs';
import { lerConfigPrazos, salvarConfigPrazos } from './api';
import { FILTROS_PADRAO, linha, resumir } from './lib';
import { permissoesRetencao } from './remocao';
import { avisar, acionarLinha, fecharPopover, podeOperar, useCentral } from './store';
import type { EtapaId, Filtros, LinhaFila, ModalAberto } from './types';

/** Relógio da fila: avança a cada 30 s para o tempo nas etapas e a liberação da N2 correrem sozinhos. */
function useAgora(intervalo = 30_000): Date {
  const [agora, setAgora] = useState(() => new Date());
  useEffect(() => {
    const id = window.setInterval(() => setAgora(new Date()), intervalo);
    return () => window.clearInterval(id);
  }, [intervalo]);
  return agora;
}

/** Aviso temporário; cada aviso novo remonta o componente (key = id) e reinicia o tempo. */
function Aviso({ texto }: { texto: string }): ReactElement | null {
  const [visivel, setVisivel] = useState(true);
  useEffect(() => {
    const t = window.setTimeout(() => setVisivel(false), 3200);
    return () => window.clearTimeout(t);
  }, []);
  if (!visivel) return null;
  return (
    <div id="toast" role="status" aria-live="polite" style={{ display: 'block' }}>
      {texto}
    </div>
  );
}

function JanelaAberta({ m, l, todas, agora }: { m: ModalAberto; l: LinhaFila; todas: LinhaFila[]; agora: Date }): ReactElement {
  switch (m.tipo) {
    case 'dados':
      return <ModalDados key={l.id} l={l} />;
    case 'agendar':
      return <ModalAgendar key={l.id} l={l} todas={todas} agora={agora} />;
    case 'n1':
      // N1 · pesquisa de mesa por questionário (TRL + metodologia + prontidão); o DISEC fica na N2.
      return <N1Questionario key={l.id} l={l} />;
    case 'n2':
      return <ModalN2 key={l.id} l={l} />;
    case 'registro':
      return <ModalRegistro key={l.id} l={l} />;
    case 'revisao':
      return <ModalRevisao key={`r${l.id}`} l={l} validacao={false} />;
    case 'validacao':
      return <ModalRevisao key={`v${l.id}`} l={l} validacao />;
    case 'confirmacao':
      return <ModalConfirmacao key={l.id} l={l} />;
    case 'devolutiva':
      return <ModalDevolutiva key={l.id} l={l} />;
  }
}

export function CentralAnalises(): ReactElement {
  const s = useCentral();
  const agora = useAgora();
  const todas = useMemo(() => s.empresas.map((e) => linha(e, s.registros, s.pessoas, agora)), [s.empresas, s.registros, s.pessoas, agora]);
  const r = useMemo(() => resumir(todas), [todas]);
  const datas = useDatasPanorama(s);
  const dica = useRef<HTMLDivElement>(null);
  const dicaInfo = useRef<{ texto: string; largura: number }>({ texto: '', largura: 0 });
  const [filtros, setFiltros] = useState<Filtros>(FILTROS_PADRAO);
  const [ajuste, setAjuste] = useState(false);
  const [compacto, setCompacto] = useState(false);
  const [mostrarPanorama, setMostrarPanorama] = useState(true);
  const mudar = (parcial: Partial<Filtros>) => setFiltros((f) => ({ ...f, ...parcial }));
  const [remover, setRemover] = useState<AlvoRemocao | null>(null);
  const [guardadas, setGuardadas] = useState(false);
  const [faseInspecao, setFaseInspecao] = useState<EtapaId | null>(null);
  const [configPrazos, setConfigPrazos] = useState<ConfigPrazos>(PRAZOS_PADRAO);
  const [evidenciasPendentes, setEvidenciasPendentes] = useState<Record<string, number>>({});
  useEffect(() => {
    if (s.previa || s.usuario.id === 'pendente') return;
    let vivo = true;
    lerConfigPrazos()
      .then((res) => {
        if (!vivo) return;
        if (res.config) setConfigPrazos(res.config);
        setEvidenciasPendentes(res.pendingEvidencesByStartup ?? {});
      })
      .catch(() => undefined);
    return () => {
      vivo = false;
    };
  }, [s.previa, s.usuario.id]);
  const aoSalvarPrazos = async (cfg: ConfigPrazos) => {
    const salvo = await salvarConfigPrazos(cfg);
    setConfigPrazos(salvo);
    avisar('Prazos por etapa atualizados.');
  };
  // Remover e Lixeira dependem das permissões de retenção da sessão (recalculadas a cada sessão/fila nova).
  const ret = useMemo(() => (s.previa ? null : permissoesRetencao()), [s.previa, s.usuario.id, s.empresas]);
  const podeRemover = !!ret && (ret.arquivar || ret.lixeira);
  const aoRemover = (l: LinhaFila) => setRemover({ startupId: l.e.realId!, nome: l.e.n, setor: l.e.s, revisao: l.e.archiveRevision ?? 0 });

  // Um cadastro novo limpa os filtros (ajuste de estado durante a renderização, sem efeito).
  const [reinicio, setReinicio] = useState(s.reinicioFiltros);
  if (reinicio !== s.reinicioFiltros) {
    setReinicio(s.reinicioFiltros);
    setFiltros(FILTROS_PADRAO);
  }
  useEffect(() => {
    document.body.classList.toggle('cmp', compacto);
  }, [compacto]);

  const linhaDe = (id: string | undefined) => (id ? todas.find((l) => l.id === id) : undefined);
  const lm = s.modal ? linhaDe(s.modal.id) : undefined;
  const lp = s.popover ? linhaDe(s.popover.id) : undefined;

  /** Dica dos gráficos e barras (data-tip), sem reflow em cada pixel movido. */
  const mover = (ev: MouseEvent<HTMLDivElement>) => {
    const el = dica.current;
    if (!el) return;
    const alvo = (ev.target as Element).closest?.('[data-tip]');
    const texto = alvo?.getAttribute('data-tip') || '';
    if (!texto) {
      if (dicaInfo.current.texto !== '') {
        dicaInfo.current.texto = '';
        el.style.display = 'none';
      }
      return;
    }
    if (dicaInfo.current.texto !== texto) {
      dicaInfo.current.texto = texto;
      el.textContent = texto;
      el.style.display = 'block';
      dicaInfo.current.largura = el.offsetWidth;
    }
    const w = dicaInfo.current.largura;
    el.style.left = `${ev.clientX + 14 + w > window.innerWidth ? ev.clientX - w - 14 : ev.clientX + 14}px`;
    el.style.top = `${ev.clientY + 14}px`;
  };
  /** Clique fora do popover de analistas ou do ajuste de visualização fecha-os. */
  const baixar = (ev: MouseEvent<HTMLDivElement>) => {
    const t = ev.target as Element;
    if (s.popover && !t.closest('.anpop') && !t.closest('[data-anp]')) fecharPopover();
    if (ajuste && !t.closest('.ajuste')) setAjuste(false);
  };
  const tecla = (ev: KeyboardEvent<HTMLDivElement>) => {
    if (ev.key !== 'Escape') return;
    if (s.popover) {
      ev.stopPropagation();
      fecharPopover();
    } else if (ajuste) setAjuste(false);
  };

  const pendente = s.usuario.id === 'pendente';
  const ehSuperadmin = s.usuario.papel === 'sa';
  const selo = pendente ? 'Verificando sessão…' : s.previa ? 'Prévia local · sem servidor' : s.usuario.papel === 'sa' ? 'Superadmin · nível 1' : s.usuario.papel === 'analista' ? 'Analista' : 'Consulta';

  return (
    <div className="wrap" onMouseMove={mover} onMouseDownCapture={baixar} onKeyDownCapture={tecla} onWheel={(ev) => s.popover && !(ev.target as Element).closest('.anpop') && fecharPopover()}>
      <header className="ban">
        <div>
          <h1>Central de Análises</h1>
          <p>Dados, N1, agenda, N2 (DISEC), revisão, validação, confirmação e publicação em um único fluxo.</p>
        </div>
        <div className="r">
          {ehSuperadmin && (
            <button type="button" className="btn w" data-explorar-fases onClick={() => setFaseInspecao(filtros.etapa === 0 ? 1 : filtros.etapa)}>
              Explorar fases
            </button>
          )}
          {ret?.ler && (
            <button type="button" className="btn w" data-abrir-guardadas onClick={() => setGuardadas(true)}>
              Arquivadas e Lixeira
            </button>
          )}
          <span className="pill" id="rolechip">
            {selo}
          </span>
          <div className="ajuste">
            <button type="button" className="btn w" aria-expanded={ajuste} aria-haspopup="true" onClick={() => setAjuste(!ajuste)}>
              Ajustar visualização
            </button>
            {ajuste && (
              <div className="ajuste-pop" role="dialog" aria-label="Ajustar visualização">
                <label>
                  <input type="checkbox" checked={compacto} onChange={(ev) => setCompacto(ev.target.checked)} />
                  Modo compacto
                </label>
                <label>
                  <input type="checkbox" checked={mostrarPanorama} onChange={(ev) => setMostrarPanorama(ev.target.checked)} />
                  Mostrar agenda e panorama
                </label>
              </div>
            )}
          </div>
        </div>
      </header>

      <Indicadores r={r} />

      <Fila
        todas={todas}
        filtros={filtros}
        mudar={mudar}
        pessoas={s.pessoas}
        carregado={s.carregado}
        agora={agora}
        ocupado={s.ocupado}
        somenteLeitura={!podeOperar(s.usuario)}
        aoRemover={podeRemover ? aoRemover : undefined}
        usuarioId={s.usuario.id}
        configPrazos={configPrazos}
        evidenciasPendentes={evidenciasPendentes}
        podeEditarPrazos={!s.previa && ehSuperadmin}
        aoSalvarPrazos={aoSalvarPrazos}
        aoExplorarFase={ehSuperadmin ? (et) => setFaseInspecao(et) : undefined}
      />

      <section id="an" className="pilha" aria-label="Agenda e panorama analítico" hidden={!mostrarPanorama}>
        <Agenda todas={todas} agora={agora} ocupado={s.ocupado} somenteLeitura={!podeOperar(s.usuario)} />
        {/* live.js oculta este contêiner quando a carga real falha; o React não controla o atributo hidden dele. */}
        <div id="adtis-analysis-panorama" className="pilha">
          <Panorama todas={todas} r={r} datas={datas} agora={agora} />
        </div>
        {!s.previa && <Meta4Painel podeEditar={s.usuario.papel === 'sa'} />}
        {!s.previa && <ConcordanciaPainel superadmin={s.usuario.papel === 'sa'} pessoas={s.pessoas} />}
        {!s.previa && <SaudeFluxoPainel />}
        {!s.previa && (
          <AcompanhamentoPainel
            empresas={todas.flatMap((l) => (typeof l.e.realId === 'string' ? [{ id: l.e.realId, nome: l.e.n }] : []))}
            podeLancar={podeOperar(s.usuario)}
          />
        )}
      </section>

      {s.modal && lm && <JanelaAberta m={s.modal} l={lm} todas={todas} agora={agora} />}
      {s.popover && lp && <PopoverAnalistas pop={s.popover} l={lp} />}
      {remover && <ModalRemover alvo={remover} aoFechar={() => setRemover(null)} avisar={avisar} />}
      {guardadas && <ModalGuardadas aoFechar={() => setGuardadas(false)} avisar={avisar} />}
      {faseInspecao !== null && ehSuperadmin && (
        <ModalExplorarFase
          etapaInicial={faseInspecao}
          todas={todas}
          agora={agora}
          configPrazos={configPrazos}
          aoFechar={() => setFaseInspecao(null)}
          aoAbrirReal={(l) => void acionarLinha(l, agora)}
        />
      )}
      <div id="tip" ref={dica} role="tooltip" />
      {s.toast && <Aviso key={s.toast.id} texto={s.toast.texto} />}
    </div>
  );
}
