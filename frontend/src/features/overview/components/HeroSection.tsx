import { abrirPainel } from '../host';
import type { modeloIndicadores } from '../model';

type Heroi = ReturnType<typeof modeloIndicadores>['heroi'];

export function PageHeader({ demo }: { demo: boolean }) {
  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
      <p
        style={{
          margin: 0,
          fontSize: 12,
          letterSpacing: '.14em',
          fontWeight: 700,
          color: '#14574b',
          display: 'flex',
          alignItems: 'center',
          gap: 12,
          flexWrap: 'wrap',
        }}
      >
        INTELIGÊNCIA DO ECOSSISTEMA
        {demo && (
          <span className="pill" style={{ letterSpacing: 0, background: '#fbead5', color: '#7a4a0c' }}>
            Dados de exemplo
          </span>
        )}
      </p>
      <h1 style={{ margin: 0, fontSize: 30, lineHeight: 1.1, fontWeight: 800, letterSpacing: '-.03em' }}>
        Uma visão clara da inovação.
      </h1>
      <p className="sub" style={{ fontSize: 15 }}>
        Acompanhe a maturidade, descubra potencial e transforme evidências em direção.
      </p>
    </div>
  );
}

export function HeroSection({ heroi }: { heroi: Heroi }) {
  return (
    <section
      aria-labelledby="proxima"
      style={{
        position: 'relative',
        overflow: 'hidden',
        borderRadius: 24,
        padding: '22px 28px',
        color: '#fff',
        background: 'radial-gradient(600px 300px at 100% 0%,#1f7a67 0%,rgba(31,122,103,0) 60%),#0e3a34',
        boxShadow: '0 24px 44px -20px rgba(14,58,52,.55)',
        display: 'flex',
        justifyContent: 'space-between',
        alignItems: 'center',
        gap: 28,
        flexWrap: 'wrap',
      }}
    >
      <div style={{ position: 'relative', display: 'flex', flexDirection: 'column', gap: 12, maxWidth: 520 }}>
        <span
          style={{
            alignSelf: 'flex-start',
            fontSize: 12,
            fontWeight: 700,
            letterSpacing: '.1em',
            color: '#a8e8d4',
            background: 'rgba(127,212,189,.14)',
            borderRadius: 999,
            padding: '6px 12px',
          }}
        >
          PRÓXIMA AÇÃO
        </span>
        <h2 id="proxima" style={{ margin: 0, fontSize: 28, lineHeight: 1.15, fontWeight: 700, letterSpacing: '-.02em' }}>
          {heroi.titulo}
        </h2>
        <p style={{ margin: 0, fontSize: 15, lineHeight: 1.6, color: '#cfe4de' }}>
          Confira as evidências antes de as avaliações seguirem para publicação no ranking.
        </p>
        <button
          type="button"
          onClick={() => abrirPainel('analises')}
          style={{
            alignSelf: 'flex-start',
            marginTop: 6,
            display: 'inline-flex',
            alignItems: 'center',
            gap: 8,
            fontSize: 15,
            fontWeight: 700,
            background: '#fff',
            color: '#0e3a34',
            border: 0,
            borderRadius: 12,
            padding: '13px 22px',
          }}
        >
          Revisar agora
          <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="#0e3a34" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
            <path d="M5 12h14M13 6l6 6-6 6" />
          </svg>
        </button>
      </div>
      <div
        style={{
          position: 'relative',
          flex: '0 1 320px',
          minWidth: 'min(100%,240px)',
          background: 'rgba(255,255,255,.08)',
          border: '1px solid rgba(255,255,255,.14)',
          borderRadius: 20,
          padding: '22px 24px',
          display: 'flex',
          flexDirection: 'column',
          gap: 12,
        }}
      >
        <p style={{ margin: 0, fontSize: 13, fontWeight: 600, color: '#cfe4de' }}>Startups publicadas</p>
        <p style={{ margin: 0, fontSize: 34, fontWeight: 800, letterSpacing: '-.02em' }}>
          {heroi.publicadas} <span style={{ fontSize: 16, fontWeight: 600, color: '#cfe4de' }}>de {heroi.total}</span>
        </p>
        <div aria-hidden="true" style={{ height: 8, borderRadius: 4, background: 'rgba(255,255,255,.18)', overflow: 'hidden' }}>
          <span style={{ display: 'block', width: `${heroi.pct}%`, height: '100%', background: '#7fd4bd', borderRadius: 4 }} />
        </div>
        <p style={{ margin: 0, fontSize: 13, color: '#cfe4de' }}>
          {heroi.meta !== null ? `Meta do período: ${heroi.meta} publicadas` : 'Dados das publicações registradas'}
        </p>
      </div>
    </section>
  );
}
