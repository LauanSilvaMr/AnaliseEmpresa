/**
 * Central de Análises (layout ADTIS2_Central_de_Analise.html) em React.
 * Dados: só o que live.js entrega (sessão real) ou o que for cadastrado na prévia — nenhum dado fictício.
 */
import { useEffect, useMemo, useState, type MouseEvent, type ReactElement } from 'react';
import { papel } from './config';
import { FILTROS_PADRAO, bloqueio, pode, resumo } from './regras';
import {
  abrirAnaliseReal,
  atribuir,
  avancar,
  avisar,
  contexto,
  definirPapelUsuario,
  definirPermissao,
  liberarDisec,
  salvarEtapa,
  sessao,
  useCentral,
} from './store';
import { PanoramaAnalitico } from './PanoramaAnalitico';
import { Dialogo, FormularioEtapa, PainelEmpresa, PermissoesAcesso } from './components/Dialogo';
import { Fila } from './components/Fila';
import { Aviso, MenuLinha, PopDirecionar, PopVisualizacao, posicaoMenu, posicaoPop, type Posicao } from './components/Flutuantes';
import { IconeEscudo } from './components/Icones';
import { Indicadores } from './components/Indicadores';
import type { AcaoTipo, Empresa, Filtros } from './types';

type EstadoDialogo = null | { tipo: 'painel'; id: number } | { tipo: 'form'; id: number; etapa: number } | { tipo: 'permissoes' };
type EstadoFlutuante =
  | null
  | { tipo: 'menu'; id: number; pos: Posicao; origem: HTMLElement }
  | { tipo: 'direcionar'; id: number; pos: Posicao; origem: HTMLElement }
  | { tipo: 'visualizacao'; pos: Posicao; origem: HTMLElement };

/** Relógio da fila: avança a cada 30 s (e ao voltar para a aba) para o contador das etapas correr sozinho. */
function useAgora(intervalo = 30_000): Date {
  const [agora, setAgora] = useState(() => new Date());
  useEffect(() => {
    const tique = () => setAgora(new Date());
    const id = window.setInterval(tique, intervalo);
    const aoVoltar = () => {
      if (document.visibilityState === 'visible') tique();
    };
    document.addEventListener('visibilitychange', aoVoltar);
    return () => {
      window.clearInterval(id);
      document.removeEventListener('visibilitychange', aoVoltar);
    };
  }, [intervalo]);
  return agora;
}

export function CentralAnalises(): ReactElement {
  const s = useCentral();
  const agora = useAgora();
  const ctx = useMemo(() => contexto(s, agora), [s, agora]);
  const usuario = sessao(s);
  const r = useMemo(() => resumo(s.empresas, ctx.hoje), [s.empresas, ctx.hoje]);

  const [filtros, setFiltros] = useState<Filtros>(FILTROS_PADRAO);
  const [dialogo, setDialogo] = useState<EstadoDialogo>(null);
  const [flutuante, setFlutuante] = useState<EstadoFlutuante>(null);
  const [compacto, setCompacto] = useState(false);
  const [mostrarPanorama, setMostrarPanorama] = useState(true);

  const mudar = (parcial: Partial<Filtros>) => setFiltros((f) => ({ ...f, ...parcial }));

  // Um cadastro novo volta a fila para "todas", ordenada pelas mais recentes.
  useEffect(() => {
    if (s.reinicioFiltros) setFiltros({ ...FILTROS_PADRAO, ordem: 'rec' });
  }, [s.reinicioFiltros]);

  useEffect(() => {
    document.body.classList.toggle('cmp', compacto);
  }, [compacto]);

  // Escape fecha primeiro o menu/popover e depois o diálogo; clique fora fecha o menu/popover.
  useEffect(() => {
    const tecla = (ev: KeyboardEvent) => {
      if (ev.key !== 'Escape') return;
      if (flutuante) setFlutuante(null);
      else if (dialogo) setDialogo(null);
    };
    const fora = (ev: globalThis.MouseEvent) => {
      if (!flutuante) return;
      const alvo = ev.target as Node;
      if (flutuante.origem.contains(alvo) || (alvo instanceof Element && alvo.closest('#menu,#pop'))) return;
      setFlutuante(null);
    };
    document.addEventListener('keydown', tecla);
    document.addEventListener('mousedown', fora);
    return () => {
      document.removeEventListener('keydown', tecla);
      document.removeEventListener('mousedown', fora);
    };
  }, [flutuante, dialogo]);

  const empresa = (id: number) => s.empresas.find((e) => e.id === id);

  const abrirPainel = (e: Empresa) => {
    if (abrirAnaliseReal(e)) return;
    setDialogo({ tipo: 'painel', id: e.id });
  };

  const onAcao = (e: Empresa, tipo: AcaoTipo) => {
    setFlutuante(null);
    if (abrirAnaliseReal(e)) return;
    if (tipo === 'adv') return avancar(e);
    if (tipo === 'view') return abrirPainel(e);
    const etapa = tipo === 'pubf' ? 3 : e.k;
    const b = bloqueio(e, tipo, ctx);
    if (b) return avisar(b.m);
    setDialogo({ tipo: 'form', id: e.id, etapa });
  };

  const alternar = (novo: NonNullable<EstadoFlutuante>) =>
    setFlutuante((atual) => (atual && atual.tipo === novo.tipo && ('id' in atual ? atual.id : -1) === ('id' in novo ? novo.id : -1) ? null : novo));

  const onDirecionar = (e: Empresa, ev: MouseEvent<HTMLButtonElement>) => {
    if (ctx.live && e._real) return atribuir(e, '');
    const origem = ev.currentTarget;
    alternar({ tipo: 'direcionar', id: e.id, pos: posicaoPop(origem.getBoundingClientRect()), origem });
  };

  const onMenu = (e: Empresa, ev: MouseEvent<HTMLButtonElement>) => {
    const origem = ev.currentTarget;
    alternar({ tipo: 'menu', id: e.id, pos: posicaoMenu(origem.getBoundingClientRect()), origem });
  };

  const verPanorama = pode(ctx, 'ver_analitico');
  const p = papel(usuario.papel);
  const pendente = usuario.id === 'pendente';
  const emDialogo = dialogo && dialogo.tipo !== 'permissoes' ? empresa(dialogo.id) : undefined;
  const emFlutuante = flutuante && flutuante.tipo !== 'visualizacao' ? empresa(flutuante.id) : undefined;

  return (
    <div style={{ minHeight: '100vh' }}>
      <main className="wrap">
        <section className="intro" aria-label="Apresentação e ações da central">
          <div>
            <h1>Central de Análises</h1>
            <div style={{ color: 'var(--mut)', fontSize: 15 }}>Triagem, auditoria e DISEC em um único fluxo de acompanhamento.</div>
          </div>
          <div className="row">
            <span className="chip" id="rolechip" title={pendente ? undefined : p.d} style={{ background: 'var(--cor-superficie)', border: '1px solid var(--cor-borda-botao)', color: 'var(--br)' }}>
              {pendente ? 'Verificando sessão…' : `${p.n} · nível ${p.nv}`}
            </span>
            {pode(ctx, 'gerenciar_acessos') && (
              <button className="btn btn-outline" id="bperm" type="button" onClick={() => setDialogo({ tipo: 'permissoes' })}>
                <IconeEscudo />
                Gerenciar acessos
              </button>
            )}
            <button
              className="btn p"
              id="bview"
              type="button"
              aria-haspopup="true"
              onClick={(ev) => {
                const origem = ev.currentTarget;
                alternar({ tipo: 'visualizacao', pos: posicaoPop(origem.getBoundingClientRect()), origem });
              }}
            >
              Ajustar visualização
            </button>
          </div>
        </section>

        <Indicadores r={r} />

        <Fila
          empresas={s.empresas}
          r={r}
          filtros={filtros}
          mudar={mudar}
          ctx={ctx}
          analistas={s.analistas}
          carregado={s.carregado}
          onAcao={onAcao}
          onDirecionar={onDirecionar}
          onMenu={onMenu}
        />

        <section id="an" aria-label="Painel analítico" hidden={!(mostrarPanorama && verPanorama)}>
          {/* live.js oculta este contêiner quando a carga real falha; o React não controla o atributo hidden dele. */}
          <div id="adtis-analysis-panorama" style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
            <PanoramaAnalitico />
          </div>
        </section>
      </main>

      {dialogo?.tipo === 'permissoes' && (
        <Dialogo titulo="Permissões de acesso" rotulo="Permissões de acesso" largo fechar={() => setDialogo(null)}>
          <PermissoesAcesso matriz={s.matriz} usuarios={s.usuarios} mudarPermissao={definirPermissao} mudarPapel={definirPapelUsuario} />
        </Dialogo>
      )}
      {dialogo?.tipo === 'painel' && emDialogo && (
        <Dialogo titulo="Painel da empresa" rotulo={emDialogo.n} fechar={() => setDialogo(null)}>
          <PainelEmpresa e={emDialogo} ctx={ctx} analistas={s.analistas} onAcao={onAcao} onResponsavel={(e, chave) => atribuir(e, chave)} />
        </Dialogo>
      )}
      {dialogo?.tipo === 'form' && emDialogo && (
        <Dialogo titulo={`${dialogo.etapa === 3 ? 'Publicação' : 'Preenchimento'} · ${['Triagem', 'Auditoria', 'DISEC', 'Publicada'][dialogo.etapa]}`} rotulo={emDialogo.n} fechar={() => setDialogo(null)}>
          <FormularioEtapa
            key={`${emDialogo.id}-${dialogo.etapa}`}
            e={emDialogo}
            etapa={dialogo.etapa}
            salvar={(dados, concluir) => {
              const erros = salvarEtapa(emDialogo, dialogo.etapa, dados, concluir);
              if (concluir && !erros.length) setDialogo(null);
              return erros;
            }}
          />
        </Dialogo>
      )}

      {flutuante?.tipo === 'menu' && emFlutuante && (
        <MenuLinha
          pos={flutuante.pos}
          e={emFlutuante}
          podeLiberar={!ctx.live && pode(ctx, 'liberar_disec')}
          abrir={() => {
            setFlutuante(null);
            abrirPainel(emFlutuante);
          }}
          liberar={() => {
            setFlutuante(null);
            liberarDisec(emFlutuante.id);
          }}
        />
      )}
      {flutuante?.tipo === 'direcionar' && emFlutuante && (
        <PopDirecionar
          pos={flutuante.pos}
          e={emFlutuante}
          analistas={s.analistas}
          escolher={(chave) => {
            setFlutuante(null);
            atribuir(emFlutuante, chave);
          }}
        />
      )}
      {flutuante?.tipo === 'visualizacao' && (
        <PopVisualizacao
          pos={flutuante.pos}
          compacto={compacto}
          mudarCompacto={setCompacto}
          podeVerPanorama={verPanorama}
          mostrarPanorama={mostrarPanorama}
          mudarPanorama={setMostrarPanorama}
        />
      )}
      <Aviso toast={s.toast} />
    </div>
  );
}
