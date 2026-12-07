/**
 * Gráfico de colunas (uma série por dia) com dica ao passar o mouse — mesmo visual dos gráficos de
 * linha do painel (.lc). Colunas finas com topo arredondado, ancoradas na base, 2px de folga entre elas.
 */
import { useState } from 'react';

export function GraficoColunas({ rotulos, valores, cor, rotulo, aria, altura = 200, ticksX = 6, dica }: {
  rotulos: string[]; valores: number[]; cor: string; rotulo: string; aria: string; altura?: number; ticksX?: number;
  dica?: (i: number) => string | null;
}) {
  const [ativo, setAtivo] = useState<number | null>(null);
  const N = valores.length;
  const maxV = Math.max(4, ...valores);
  const passo = Math.ceil(maxV / 4), MAX = passo * 4;
  const total = valores.reduce((a, b) => a + b, 0);
  const marcas = N <= ticksX ? rotulos.map((_, i) => i) : Array.from({ length: ticksX }, (_, k) => Math.round((k / (ticksX - 1)) * (N - 1)));
  const esq = ativo == null ? 0 : ((ativo + 0.5) / N) * 100;
  return (
    <div className="dx-bar-chart">
      <div className="lc">
        <div className="lc-y" style={{ height: altura }}>
          {[0, 1, 2, 3, 4].map((k) => <span key={k} style={{ top: `${100 - k * 25}%` }}>{(passo * k).toLocaleString('pt-BR')}</span>)}
        </div>
        <div className="lc-plot" style={{ height: altura }} onMouseLeave={() => setAtivo(null)} role="img" aria-label={`${aria}. Total: ${total}.`}>
          <div className="lc-grid"><span /><span /><span /><span /><span /></div>
          <div className="dx-bars" style={{ ['--n' as any]: N }}>
            {valores.map((v, i) => (
              <div key={i} className={`dx-bar${ativo === i ? ' on' : ''}`} onMouseEnter={() => setAtivo(i)} onFocus={() => setAtivo(i)} tabIndex={-1}>
                <span style={{ height: `${(v / MAX) * 100}%`, background: cor, minHeight: v ? 3 : 0 }} />
              </div>
            ))}
          </div>
          {ativo != null && (
            <div className="lc-tip" style={esq > 55 ? { right: `${100 - esq + 2}%` } : { left: `${esq + 2}%` }}>
              <div style={{ fontWeight: 700, marginBottom: 6 }}>{rotulos[ativo]}</div>
              <div className="tr"><span><span className="sw" style={{ background: cor }} />{rotulo}</span><strong>{valores[ativo].toLocaleString('pt-BR')}</strong></div>
              {dica?.(ativo) && <div className="mut" style={{ marginTop: 6, maxWidth: 240, whiteSpace: 'normal' }}>{dica(ativo)}</div>}
            </div>
          )}
        </div>
        <span />
        <div className="dx-bars-x" style={{ ['--n' as any]: N }}>
          {marcas.map((i) => <span key={i} style={{ gridColumn: i + 1 }}>{rotulos[i]}</span>)}
        </div>
      </div>
    </div>
  );
}

/** Últimos `n` dias (do mais antigo a hoje), com rótulo dd/mm e a chave AAAA-MM-DD local. */
export function ultimosDias(n: number, hoje = new Date()): Array<{ chave: string; rotulo: string }> {
  return Array.from({ length: n }, (_, k) => {
    const d = new Date(hoje.getFullYear(), hoje.getMonth(), hoje.getDate() - (n - 1 - k));
    return { chave: chaveDia(d), rotulo: d.toLocaleDateString('pt-BR', { day: '2-digit', month: '2-digit' }) };
  });
}
export function chaveDia(v: Date | string | null | undefined): string {
  const d = v instanceof Date ? v : new Date(v || '');
  if (!Number.isFinite(d.getTime())) return '';
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}
/** Quantos itens caíram em cada dia. */
export function porDia<T>(itens: T[], data: (x: T) => string | null | undefined, dias: Array<{ chave: string }>): number[] {
  const m = new Map(dias.map((d) => [d.chave, 0]));
  for (const x of itens) { const k = chaveDia(data(x)); if (m.has(k)) m.set(k, m.get(k)! + 1); }
  return dias.map((d) => m.get(d.chave) || 0);
}
