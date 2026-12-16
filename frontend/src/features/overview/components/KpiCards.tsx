import type { modeloIndicadores } from '../model';

type Indicadores = ReturnType<typeof modeloIndicadores>;

/** Curvas ilustrativas do layout; só aparecem com dados de exemplo (a sessão real não tem histórico). */
const SPARK = {
  startups: { cor: '#14574b', d: 'M0 26C10 26 10 22 20 22C30 22 30 24 40 24C50 24 50 16 60 16C70 16 70 14 80 14C90 14 90 8 100 8C110 8 110 4 120 4' },
  analises: { cor: '#2f9b83', d: 'M0 20C10 20 10 12 20 12C30 12 30 18 40 18C50 18 50 10 60 10C70 10 70 16 80 16C90 16 90 12 100 12C110 12 110 14 120 14' },
  indice: { cor: '#14574b', d: 'M0 28C12 28 12 22 24 22C36 22 36 18 48 18C60 18 60 14 72 14C84 14 84 9 96 9C108 9 108 6 120 6' },
  aprovacao: { cor: '#c98a2b', d: 'M0 18C10 18 10 22 20 22C30 22 30 14 40 14C50 14 50 20 60 20C70 20 70 10 80 10C90 10 90 16 100 16C110 16 110 12 120 12' },
} as const;

function Sparkline({ id, tipo }: { id: string; tipo: keyof typeof SPARK }) {
  const { cor, d } = SPARK[tipo];
  return (
    <svg aria-hidden="true" viewBox="0 0 120 32" width="100%" height="40" preserveAspectRatio="none">
      <defs>
        <linearGradient id={id} x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" stopColor={cor} stopOpacity=".3" />
          <stop offset="1" stopColor={cor} stopOpacity="0" />
        </linearGradient>
      </defs>
      <path d={`${d}L120 32L0 32Z`} fill={`url(#${id})`} />
      <path d={d} fill="none" stroke={cor} strokeWidth="2.5" strokeLinecap="round" vectorEffect="non-scaling-stroke" />
    </svg>
  );
}

interface CardProps {
  rotulo: string;
  pill: string;
  pillBg: string;
  pillFg: string;
  valor: string | number;
  sufixo?: string;
  spark: keyof typeof SPARK;
  demo: boolean;
}

function Card({ rotulo, pill, pillBg, pillFg, valor, sufixo, spark, demo }: CardProps) {
  return (
    <article className="card" style={{ gap: 12 }}>
      <div className="hd" style={{ flexWrap: 'nowrap' }}>
        <p className="lbl">{rotulo}</p>
        <span className="pill" style={{ background: pillBg, color: pillFg }}>
          {pill}
        </span>
      </div>
      <p className="kpi">
        {valor}
        {sufixo && <span style={{ fontSize: 15, fontWeight: 600, color: '#4a625d' }}> {sufixo}</span>}
      </p>
      {demo ? (
        <Sparkline id={`gs-${spark}`} tipo={spark} />
      ) : (
        <div className="adtis-kpi-spark-empty" role="note">
          Histórico ainda indisponível
        </div>
      )}
    </article>
  );
}

export function KpiCards({ ind, demo }: { ind: Indicadores; demo: boolean }) {
  return (
    <section aria-label="Indicadores" style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit,minmax(min(100%,220px),1fr))', gap: 16 }}>
      <Card rotulo="Startups no ecossistema" pill={ind.startupsPill} pillBg="#dff1ea" pillFg="#0f4a3f" valor={ind.startups} spark="startups" demo={demo} />
      <Card rotulo="Análises em andamento" pill={ind.analisePill} pillBg="#eef3f1" pillFg="#3d5853" valor={ind.emAnalise} spark="analises" demo={demo} />
      <Card rotulo="Índice médio de maturidade" pill={ind.indicePill} pillBg="#dff1ea" pillFg="#0f4a3f" valor={ind.indice} sufixo="/ 100" spark="indice" demo={demo} />
      <Card rotulo="Aguardando aprovação" pill="Admin" pillBg="#fbead5" pillFg="#7a4a0c" valor={ind.pendentes} spark="aprovacao" demo={demo} />
    </section>
  );
}
