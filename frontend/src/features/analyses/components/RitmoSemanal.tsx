import type { ReactElement } from 'react';
import { escalaY, fmtInt, variacaoSemanal } from '../panorama';
import type { Panorama } from '../types';

const COR_ENTRADAS = '#5a3cc0';
const COR_PUBLICADAS = '#0b8a3e';
// Geometria do layout aprovado: viewBox 1000×246, eixo X de 56 a 980, base em 206 e topo em 24.
const X0 = 56;
const X1 = 980;
const BASE = 206;
const ALTURA = 182;

const dataCurta = (iso: string) => iso.slice(8, 10) + '/' + iso.slice(5, 7);

function Destaque({ rotulo, valor, anterior, cor, semanaAnterior }: { rotulo: string; valor: number; anterior: number; cor: string; semanaAnterior: string }) {
  const v = variacaoSemanal(valor, anterior);
  return (
    <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
      <span style={{ width: 4, height: 34, borderRadius: 3, background: cor }} />
      <div>
        <span style={{ display: 'block', fontSize: 11, fontWeight: 800, letterSpacing: '.06em', textTransform: 'uppercase', color: '#4a625d' }}>{rotulo}</span>
        <span style={{ display: 'flex', alignItems: 'baseline', gap: 8 }}>
          <b style={{ fontSize: 24, lineHeight: 1.1, color: cor }}>{fmtInt(valor)}</b>
          {v === null ? (
            <span className="dl wn" style={{ marginLeft: 0 }}>sem base em {semanaAnterior}</span>
          ) : (
            <span className={`dl ${v > 0 ? 'up' : v < 0 ? 'dn' : 'wn'}`} style={{ marginLeft: 0 }}>
              {v > 0 ? '▲' : v < 0 ? '▼' : '='} {Math.abs(v)}% vs. {semanaAnterior}
            </span>
          )}
        </span>
      </div>
    </div>
  );
}

export function RitmoSemanal({ panorama }: { panorama: Panorama }): ReactElement {
  const sem = panorama.semanas;
  const n = sem.length;
  const ultima = sem[n - 1];
  const penultima = sem[n - 2];
  const { passo, topo } = escalaY(Math.max(0, ...sem.flatMap((s) => [s.entradas, s.publicadas])));
  const x = (i: number) => X0 + (i * (X1 - X0)) / (n - 1);
  const y = (v: number) => BASE - (v / topo) * ALTURA;
  const pontos = (campo: 'entradas' | 'publicadas') => sem.map((s, i) => `${x(i).toFixed(1)} ${y(s[campo]).toFixed(1)}`);
  const linha = (campo: 'entradas' | 'publicadas') => pontos(campo).map((p, i) => (i ? 'L' : 'M') + p).join(' ');
  const area = (campo: 'entradas' | 'publicadas') => `${linha(campo)} L${X1} ${BASE} L${X0} ${BASE} Z`;
  const yE = y(ultima.entradas);
  const yP = y(ultima.publicadas);
  // Evita que os rótulos finais se sobreponham quando as duas séries terminam juntas.
  const yRotuloP = Math.abs(yE - yP) < 18 ? Math.min(BASE - 4, yP + 22) : yP - 12;
  const descricao = 'Entradas e publicações por semana nas últimas 12 semanas';

  return (
    <div className="card gp" style={{ gridArea: 'a' }} data-testid="analysis-weekly">
      <div className="gh">
        <div>
          <b>Ritmo semanal</b>
          <span className="gs">
            Entradas e publicações · últimas 12 semanas
             · publicações pela última publicação válida de cada startup
          </span>
        </div>
        <div className="lg">
          <span><i style={{ background: COR_ENTRADAS }} />Entradas</span>
          <span><i style={{ background: COR_PUBLICADAS }} />Publicadas</span>
        </div>
      </div>
      <div style={{ display: 'flex', gap: 28, flexWrap: 'wrap' }}>
        <Destaque rotulo="Entradas na semana" valor={ultima.entradas} anterior={penultima.entradas} cor={COR_ENTRADAS} semanaAnterior={penultima.rotulo} />
        <Destaque rotulo="Publicadas na semana" valor={ultima.publicadas} anterior={penultima.publicadas} cor={COR_PUBLICADAS} semanaAnterior={penultima.rotulo} />
      </div>
      <svg viewBox="0 0 1000 246" width="100%" role="img" aria-label={descricao}>
        <defs>
          <linearGradient id="adtis-ritmo-ga" x1="0" y1="0" x2="0" y2="1">
            <stop offset="0" stopColor={COR_ENTRADAS} stopOpacity=".26" />
            <stop offset="1" stopColor={COR_ENTRADAS} stopOpacity="0" />
          </linearGradient>
          <linearGradient id="adtis-ritmo-gb" x1="0" y1="0" x2="0" y2="1">
            <stop offset="0" stopColor={COR_PUBLICADAS} stopOpacity=".28" />
            <stop offset="1" stopColor={COR_PUBLICADAS} stopOpacity="0" />
          </linearGradient>
        </defs>
        {[0, 1, 2, 3, 4].map((k) => {
          const yy = BASE - (k * ALTURA) / 4;
          return (
            <g key={k}>
              <line x1={X0} x2={X1} y1={yy.toFixed(1)} y2={yy.toFixed(1)} stroke="#d9e5e2" strokeDasharray={k ? '3 4' : '0'} />
              <text x="46" y={(yy + 4).toFixed(1)} textAnchor="end" fontSize="12" fill="#5b706b">{fmtInt(k * passo)}</text>
            </g>
          );
        })}
        {sem.map((s, i) => (
          <text key={s.rotulo} x={x(i).toFixed(1)} y="234" textAnchor="middle" fontSize="12" fill={i === n - 1 ? '#1c2f2b' : '#5b706b'} fontWeight={i === n - 1 ? 800 : 500}>
            {s.rotulo}
          </text>
        ))}
        <path d={area('entradas')} fill="url(#adtis-ritmo-ga)" />
        <path d={area('publicadas')} fill="url(#adtis-ritmo-gb)" />
        <path d={linha('entradas')} fill="none" stroke={COR_ENTRADAS} strokeWidth="3" strokeLinejoin="round" strokeLinecap="round" />
        <path d={linha('publicadas')} fill="none" stroke={COR_PUBLICADAS} strokeWidth="3" strokeLinejoin="round" strokeLinecap="round" />
        {(['entradas', 'publicadas'] as const).map((campo) =>
          sem.map((s, i) => (
            <circle key={campo + i} cx={x(i).toFixed(1)} cy={y(s[campo]).toFixed(1)} r="3.2" fill="#fff" stroke={campo === 'entradas' ? COR_ENTRADAS : COR_PUBLICADAS} strokeWidth="2" />
          )),
        )}
        <circle cx={X1} cy={yE.toFixed(1)} r="6" fill={COR_ENTRADAS} stroke="#fff" strokeWidth="2.5" />
        <text x={X1 - 12} y={(yE - 12).toFixed(1)} textAnchor="end" fontSize="14" fontWeight="800" fill={COR_ENTRADAS}>{fmtInt(ultima.entradas)}</text>
        <circle cx={X1} cy={yP.toFixed(1)} r="6" fill={COR_PUBLICADAS} stroke="#fff" strokeWidth="2.5" />
        {/* Valores finais iguais: um só rótulo, para não sobrepor os números. */}
        {ultima.publicadas !== ultima.entradas && (
          <text x={X1 - 12} y={yRotuloP.toFixed(1)} textAnchor="end" fontSize="14" fontWeight="800" fill={COR_PUBLICADAS}>{fmtInt(ultima.publicadas)}</text>
        )}
        {sem.map((s, i) => (
          <circle key={'t' + i} cx={x(i).toFixed(1)} cy={y(s.entradas).toFixed(1)} r="9" fill="transparent">
            <title>
              {s.rotulo}
              {s.inicio ? ` (semana de ${dataCurta(s.inicio)})` : ''}: {s.entradas} entradas · {s.publicadas} publicadas
            </title>
          </circle>
        ))}
      </svg>
    </div>
  );
}
