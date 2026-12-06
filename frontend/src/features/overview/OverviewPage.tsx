import { useMemo, useState } from 'react';
import { BottomRow } from './components/BottomRow';
import { EcosystemAnalysis } from './components/EcosystemAnalysis';
import { HeroSection, PageHeader } from './components/HeroSection';
import { KpiCards } from './components/KpiCards';
import { PrioritiesSection } from './components/PrioritiesSection';
import { abrirPainel, emitir, useHospedeiro } from './host';
import {
  modeloAtividades,
  modeloDimensoes,
  modeloEvolucao,
  modeloFunil,
  modeloIndicadores,
  modeloMapaFaixas,
  modeloRanking,
  modeloTrilhas,
} from './model';
import { analisarOndeAgir, mesclarRegras } from './motor';
import { amostra } from './sample';
import type { AcaoOndeAgir, DadosVisaoGeral, Periodo, RegrasOndeAgir, RegrasParciais } from './types';

interface EstadoLocal {
  periodo: Periodo;
  comparar: boolean;
  resolvidas: string[];
  dispensadas: string[];
  aberto: string;
  regrasAbertas: boolean;
  regras: RegrasOndeAgir | null;
  mensagem: string;
}

const INICIAL: EstadoLocal = {
  periodo: '6m',
  comparar: true,
  resolvidas: [],
  dispensadas: [],
  aberto: '',
  regrasAbertas: false,
  regras: null,
  mensagem: '',
};

export interface OverviewPageProps {
  /** Dados fixos (testes/integração direta); sem isso usa o hospedeiro e, por fim, a amostra. */
  dados?: DadosVisaoGeral;
  regras?: RegrasParciais;
}

export function OverviewPage(props: OverviewPageProps) {
  const host = useHospedeiro();
  const [amostraFixa] = useState(() => amostra());
  const [s, setS] = useState<EstadoLocal>(INICIAL);
  const set = (p: Partial<EstadoLocal>) => setS((v) => ({ ...v, ...p }));

  const dados = props.dados ?? host.dados ?? amostraFixa;
  const real = host.real;
  const demo = !real;

  const regras = mesclarRegras(dados.configuracao?.regras, props.regras, host.regras, s.regras);
  const dispensadas = [...new Set([...(dados.configuracao?.dispensadas ?? []), ...s.dispensadas])];

  const ev = useMemo(() => modeloEvolucao(dados, s.periodo, real), [dados, s.periodo, real]);
  const tr = useMemo(() => modeloTrilhas(dados, s.periodo), [dados, s.periodo]);
  const dm = useMemo(() => modeloDimensoes(dados), [dados]);
  const ind = modeloIndicadores(dados, s.resolvidas);
  const acoes = analisarOndeAgir(dados, regras, { resolvidas: s.resolvidas, dispensadas });

  const agir = (a: AcaoOndeAgir) => {
    const primaria = a.acao.tipo === 'aprovar';
    // Na sessão real a aprovação acontece na Central de Análises; aqui nada é simulado.
    if (primaria && real) {
      abrirPainel('analises');
      return;
    }
    if (primaria) {
      const n = a.acao.alvos.length;
      set({
        resolvidas: [...s.resolvidas, ...a.acao.alvos],
        mensagem: `${n}${n > 1 ? ' avaliações aprovadas.' : ' avaliação aprovada.'}`,
      });
    } else {
      set({ aberto: s.aberto === a.id ? '' : a.id });
    }
    emitir('acao', { tipo: a.acao.tipo, acaoId: a.id, alvos: a.acao.alvos });
  };

  const alterarRegra = <K extends keyof RegrasOndeAgir>(k: K, campo: keyof RegrasOndeAgir[K], v: boolean | number) => {
    const nova = mesclarRegras(regras, { [k]: { [campo]: v } } as RegrasParciais);
    set({ regras: nova });
    emitir('regras', nova);
  };

  return (
    <>
      <PageHeader demo={demo} />
      <HeroSection heroi={ind.heroi} />
      <KpiCards ind={ind} demo={demo} />
      <PrioritiesSection
        acoes={acoes}
        regras={regras}
        real={real}
        aberto={s.aberto}
        regrasAbertas={s.regrasAbertas}
        mensagem={s.mensagem}
        dispensadas={s.dispensadas.length}
        alternarRegras={() => set({ regrasAbertas: !s.regrasAbertas })}
        alterarRegra={alterarRegra}
        alternarDetalhe={(id) => set({ aberto: s.aberto === id ? '' : id })}
        agir={agir}
        dispensar={(a) => {
          set({ dispensadas: [...s.dispensadas, a.id], aberto: '' });
          emitir('acao', { tipo: 'dispensar', acaoId: a.id, alvos: [] });
        }}
        desfazer={() => {
          set({ resolvidas: [], mensagem: '' });
          emitir('acao', { tipo: 'desfazer', acaoId: '', alvos: [] });
        }}
        restaurar={() => set({ dispensadas: [] })}
      />
      <EcosystemAnalysis
        periodo={s.periodo}
        comparar={s.comparar}
        demo={demo}
        ev={ev}
        tr={tr}
        dm={dm}
        setPeriodo={(periodo) => set({ periodo })}
        alternarComparar={() => set({ comparar: !s.comparar })}
        redefinir={() => setS(INICIAL)}
      />
      <BottomRow
        ranking={modeloRanking(dados, real)}
        funil={modeloFunil(dados)}
        mapa={modeloMapaFaixas(dados)}
        atividades={modeloAtividades(dados)}
      />
    </>
  );
}
