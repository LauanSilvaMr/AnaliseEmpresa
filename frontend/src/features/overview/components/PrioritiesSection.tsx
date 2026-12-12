import type { CSSProperties, ReactNode } from 'react';
import type { AcaoOndeAgir, RegrasOndeAgir } from '../types';

const caixa: CSSProperties = {
  display: 'flex',
  flexDirection: 'column',
  gap: 8,
  padding: 12,
  borderRadius: 12,
  background: '#f5f9f7',
  border: '1px solid #e1eae6',
};
const seletor: CSSProperties = {
  font: 'inherit',
  fontSize: 13,
  fontWeight: 600,
  padding: '9px 10px',
  borderRadius: 8,
  border: '1px solid #cfdcd7',
  background: '#fff',
  color: '#0d2925',
};
const linkBotao: CSSProperties = {
  fontSize: 13,
  fontWeight: 600,
  background: 'none',
  border: 0,
  color: '#14574b',
  textDecoration: 'underline',
  padding: 8,
};

interface RegraProps {
  titulo: string;
  ativa: boolean;
  onAtiva: () => void;
  children: ReactNode;
}

function Regra({ titulo, ativa, onAtiva, children }: RegraProps) {
  return (
    <div style={caixa}>
      <label style={{ display: 'flex', alignItems: 'center', gap: 10, fontSize: 13, fontWeight: 700, cursor: 'pointer' }}>
        <input type="checkbox" checked={ativa} onChange={onAtiva} style={{ accentColor: '#14574b', width: 18, height: 18, margin: 0 }} />
        {titulo}
      </label>
      <label style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap', fontSize: 13, color: '#4a625d' }}>{children}</label>
    </div>
  );
}

function PainelRegras({
  regras,
  alterar,
}: {
  regras: RegrasOndeAgir;
  alterar: <K extends keyof RegrasOndeAgir>(k: K, campo: keyof RegrasOndeAgir[K], v: boolean | number) => void;
}) {
  const { aprovacaoPendente: A, gargaloEtapa: G, dimensaoFraca: D } = regras;
  return (
    <div
      role="dialog"
      aria-label="Regras de detecção"
      style={{
        position: 'absolute',
        top: 72,
        right: 20,
        width: 'min(360px,calc(100% - 40px))',
        zIndex: 6,
        display: 'flex',
        flexDirection: 'column',
        gap: 10,
        padding: 14,
        borderRadius: 16,
        background: '#fff',
        border: '1px solid #cfdcd7',
        boxShadow: '0 24px 48px -16px rgba(13,41,37,.35)',
      }}
    >
      <b style={{ fontSize: 14 }}>Regras de detecção</b>
      <Regra titulo="Aprovação pendente" ativa={A.ativa} onAtiva={() => alterar('aprovacaoPendente', 'ativa', !A.ativa)}>
        Avisar após{' '}
        <select value={String(A.horas)} onChange={(e) => alterar('aprovacaoPendente', 'horas', Number(e.target.value))} style={seletor}>
          {[6, 12, 24, 48, 72].map((h) => (
            <option key={h} value={h}>
              {h} horas
            </option>
          ))}
        </select>{' '}
        sem decisão
      </Regra>
      <Regra titulo="Gargalo de etapa" ativa={G.ativa} onAtiva={() => alterar('gargaloEtapa', 'ativa', !G.ativa)}>
        Etapa acima de{' '}
        <select value={String(G.fator)} onChange={(e) => alterar('gargaloEtapa', 'fator', Number(e.target.value))} style={seletor}>
          <option value="1.5">1,5×</option>
          <option value="2">2×</option>
          <option value="3">3×</option>
        </select>{' '}
        o tempo das demais
      </Regra>
      <Regra titulo="Dimensão fraca" ativa={D.ativa} onAtiva={() => alterar('dimensaoFraca', 'ativa', !D.ativa)}>
        Tolerância abaixo da meta:{' '}
        <select value={String(D.tolerancia)} onChange={(e) => alterar('dimensaoFraca', 'tolerancia', Number(e.target.value))} style={seletor}>
          <option value="0">nenhuma</option>
          <option value="2">2 pts</option>
          <option value="5">5 pts</option>
          <option value="10">10 pts</option>
        </select>
      </Regra>
      <p className="sub" style={{ fontSize: 12 }}>
        Marque para ativar cada regra. Os cartões se recalculam na hora.
      </p>
    </div>
  );
}

function CartaoAcao({
  acao,
  aberto,
  real,
  alternar,
  agir,
  dispensar,
}: {
  acao: AcaoOndeAgir;
  aberto: boolean;
  real: boolean;
  alternar: () => void;
  agir: () => void;
  dispensar: () => void;
}) {
  const primaria = acao.acao.tipo === 'aprovar';
  const tagBg = acao.severidade === 'baixa' ? '#dff1ea' : '#fbead5';
  const tagFg = acao.severidade === 'baixa' ? '#0f4a3f' : '#7a4a0c';
  const rotulo = primaria && real ? 'Revisar na Central' : !primaria && aberto ? 'Ocultar' : acao.acao.rotulo;
  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 8, padding: 14, borderRadius: 16, background: '#f5f9f7', border: '1px solid #e1eae6' }}>
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 10, flexWrap: 'wrap' }}>
        <span className="pill" style={{ background: tagBg, color: tagFg }}>
          {acao.etiqueta}
        </span>
        <button type="button" onClick={dispensar} style={{ fontSize: 12, fontWeight: 600, background: 'none', border: 0, color: '#4a625d', padding: 8, textDecoration: 'underline' }}>
          Dispensar
        </button>
      </div>
      <b style={{ fontSize: 15, lineHeight: 1.35 }}>{acao.titulo}</b>
      <span className="sub" style={{ lineHeight: 1.5 }}>
        {acao.texto}
      </span>
      <span className="sub" style={{ fontSize: 12, fontStyle: 'italic' }}>
        {acao.regra}
      </span>
      {aberto && (
        <div style={{ display: 'flex', flexDirection: 'column', gap: 10, padding: 12, borderRadius: 12, background: '#fff', border: '1px solid #e1eae6' }}>
          {acao.detalhes.map((d) => (
            <div key={d.rotulo}>
              <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: 13, marginBottom: 6 }}>
                <span style={{ fontWeight: 600 }}>{d.rotulo}</span>
                <span>{d.valor}</span>
              </div>
              <div className="bar">
                <i style={{ width: `${d.percentual}%`, background: d.destaque ? '#d99a38' : '#14574b' }} />
              </div>
            </div>
          ))}
        </div>
      )}
      <div style={{ display: 'flex', alignItems: 'center', gap: 12, marginTop: 'auto', paddingTop: 4, flexWrap: 'wrap' }}>
        <button
          type="button"
          onClick={agir}
          style={{
            fontSize: 13,
            fontWeight: 700,
            borderRadius: 10,
            padding: '13px 18px',
            background: primaria ? '#14574b' : '#fff',
            color: primaria ? '#fff' : '#0d2925',
            border: primaria ? 0 : '1px solid #d3e0db',
          }}
        >
          {rotulo} →
        </button>
        {primaria && (
          <button type="button" onClick={alternar} aria-expanded={aberto} style={{ ...linkBotao, fontWeight: 700, padding: '12px 4px' }}>
            {aberto ? 'Ocultar lista' : 'Ver lista'}
          </button>
        )}
      </div>
    </div>
  );
}

export interface PrioritiesProps {
  acoes: AcaoOndeAgir[];
  regras: RegrasOndeAgir;
  real: boolean;
  aberto: string;
  regrasAbertas: boolean;
  mensagem: string;
  dispensadas: number;
  alternarRegras: () => void;
  alterarRegra: <K extends keyof RegrasOndeAgir>(k: K, campo: keyof RegrasOndeAgir[K], v: boolean | number) => void;
  alternarDetalhe: (id: string) => void;
  agir: (a: AcaoOndeAgir) => void;
  dispensar: (a: AcaoOndeAgir) => void;
  desfazer: () => void;
  restaurar: () => void;
}

export function PrioritiesSection(p: PrioritiesProps) {
  return (
    <section className="card" aria-labelledby="prio" style={{ position: 'relative' }}>
      <div className="hd" style={{ flexWrap: 'nowrap', alignItems: 'center' }}>
        <div style={{ display: 'flex', flexDirection: 'column', gap: 4 }}>
          <h2 id="prio" className="h2">
            Onde agir primeiro
          </h2>
          <p className="sub">Identificadas automaticamente a partir dos dados</p>
        </div>
        <button
          type="button"
          onClick={p.alternarRegras}
          aria-expanded={p.regrasAbertas}
          style={{ fontSize: 13, fontWeight: 700, background: '#fff', color: '#0d2925', border: '1px solid #d3e0db', borderRadius: 10, padding: '11px 14px' }}
        >
          Regras
        </button>
      </div>
      {p.regrasAbertas && <PainelRegras regras={p.regras} alterar={p.alterarRegra} />}
      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit,minmax(min(100%,300px),1fr))', gap: 12, alignItems: 'stretch' }}>
        {p.acoes.map((a) => (
          <CartaoAcao
            key={a.id}
            acao={a}
            real={p.real}
            aberto={p.aberto === a.id}
            alternar={() => p.alternarDetalhe(a.id)}
            agir={() => p.agir(a)}
            dispensar={() => p.dispensar(a)}
          />
        ))}
      </div>
      {p.acoes.length === 0 && (
        <div style={{ padding: 22, borderRadius: 16, background: '#e6f3ee', textAlign: 'center' }}>
          <b style={{ fontSize: 15 }}>Tudo em dia</b>
          <p className="sub" style={{ margin: '6px 0 0' }}>
            Nenhuma regra disparou com os limites atuais.
          </p>
        </div>
      )}
      {p.mensagem && (
        <p role="status" style={{ margin: 0, fontSize: 13, display: 'flex', gap: 10, alignItems: 'center', flexWrap: 'wrap' }}>
          <b style={{ color: '#14574b' }}>✓ {p.mensagem}</b>
          <button type="button" onClick={p.desfazer} style={linkBotao}>
            Desfazer
          </button>
        </p>
      )}
      {p.dispensadas > 0 && (
        <button type="button" onClick={p.restaurar} style={{ ...linkBotao, alignSelf: 'flex-start' }}>
          Restaurar {p.dispensadas} dispensada(s)
        </button>
      )}
    </section>
  );
}
