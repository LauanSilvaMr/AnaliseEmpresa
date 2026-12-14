/**
 * 5.7 · Quadro "Saúde do fluxo": tempo da entrada até a publicação (e por grupo), N2b por gatilho, notas que
 * mudaram depois da N2b, desistências na N2 e atrasos por grupo. Só contagens, sem modelo estatístico; grupos
 * com menos de 5 aparecem como "menos de 5". Faixa de referência da N2b configurável no método.
 */
import { useEffect, useState, type ReactElement } from 'react';
import { lerSaudeFluxo } from '../api';
import type { Contagem, Estatistica, Proporcao, SaudeFluxo } from '../../../../../shared/saude-fluxo.mjs';

const GRUPOS: Array<['DADOS' | 'N1' | 'N2' | 'PUBLICACAO', string]> = [['DADOS', 'Dados'], ['N1', 'N1'], ['N2', 'N2'], ['PUBLICACAO', 'Publicação']];
const media = (e: Estatistica) => (e.media == null ? String(e.n) : `${String(e.media).replace('.', ',')} dias (${e.n})`);
const prop = (p: Proporcao) => (p.pct == null ? String(p.n) : `${String(p.pct).replace('.', ',')}% (${p.n} de ${p.de})`);
const cont = (n: Contagem) => String(n);

export function SaudeFluxoPainel(): ReactElement | null {
  const [d, setD] = useState<SaudeFluxo | null>(null);
  useEffect(() => {
    let vivo = true;
    lerSaudeFluxo()
      .then((r) => vivo && setD(r))
      .catch(() => vivo && setD(null));
    return () => {
      vivo = false;
    };
  }, []);
  if (!d) return null;
  const celula = { padding: '4px 8px', borderBottom: '1px solid #e2e8e5', fontSize: 13 } as const;
  return (
    <section className="analysis-report saude-fluxo" aria-label="Saúde do fluxo" data-saude-fluxo>
      <h3 style={{ margin: '0 0 6px' }}>Saúde do fluxo</h3>
      <p style={{ color: '#4b5f58', fontSize: 13, margin: '0 0 8px' }}>Só contagens e médias simples. Grupos com menos de 5 análises aparecem como “menos de 5”.</p>
      {d.dica && (
        <p className="dnote" data-dica-saude={d.dica.tipo} style={{ margin: '0 0 8px' }}>
          {d.dica.texto}
        </p>
      )}
      <table style={{ borderCollapse: 'collapse', width: '100%' }}>
        <tbody>
          <tr>
            <th style={{ ...celula, textAlign: 'left' }}>Entrada até a publicação</th>
            <td style={celula} data-tempo-total>{media(d.tempos.entradaAtePublicacao)}</td>
          </tr>
          {GRUPOS.map(([g, rot]) => (
            <tr key={g}>
              <th style={{ ...celula, textAlign: 'left', fontWeight: 400 }}>Tempo em {rot}</th>
              <td style={celula}>{media(d.tempos.porGrupo[g])}</td>
            </tr>
          ))}
          <tr>
            <th style={{ ...celula, textAlign: 'left' }}>
              Com N2b (referência {d.n2b.faixa[0]}% a {d.n2b.faixa[1]}%)
            </th>
            <td style={celula} data-n2b-pct>{prop(d.n2b)}</td>
          </tr>
          {Object.entries(d.n2b.porGatilho).map(([code, p]) => (
            <tr key={code}>
              <th style={{ ...celula, textAlign: 'left', fontWeight: 400 }}>{code}</th>
              <td style={celula}>{prop(p)}</td>
            </tr>
          ))}
          <tr>
            <th style={{ ...celula, textAlign: 'left' }}>Nota mudou depois da N2b</th>
            <td style={celula}>{prop(d.mudaramDepoisDaN2b)}</td>
          </tr>
          <tr>
            <th style={{ ...celula, textAlign: 'left' }}>Desistências na N2</th>
            <td style={celula}>{cont(d.desistenciasN2)}</td>
          </tr>
          {GRUPOS.map(([g, rot]) => (
            <tr key={`a-${g}`}>
              <th style={{ ...celula, textAlign: 'left', fontWeight: 400 }}>Atrasadas em {rot}</th>
              <td style={celula}>{cont(d.atrasadasPorGrupo[g])}</td>
            </tr>
          ))}
          {d.completa && (
            <>
              <tr>
                <th style={{ ...celula, textAlign: 'left' }}>Diferença média entre Alinhamento preliminar e oficial</th>
                <td style={celula} data-dif-alinhamento>{d.completa.diferencaAlinhamento.media == null ? String(d.completa.diferencaAlinhamento.n) : `${String(d.completa.diferencaAlinhamento.media).replace('.', ',')} pontos (${d.completa.diferencaAlinhamento.n})`}</td>
              </tr>
              <tr>
                <th style={{ ...celula, textAlign: 'left' }}>Prontidão 4 e 5 com data aceita ou decisor registrado (meta 100%)</th>
                <td style={celula} data-prontidao-registro>{prop(d.completa.prontidaoAltaComRegistro)}</td>
              </tr>
              <tr>
                <th style={{ ...celula, textAlign: 'left', fontWeight: 400 }}>Startups que acharam a reunião clara</th>
                <td style={celula}>{prop(d.completa.opiniaoStartup.claro)}</td>
              </tr>
              <tr>
                <th style={{ ...celula, textAlign: 'left', fontWeight: 400 }}>Startups que puderam mostrar o que importa</th>
                <td style={celula}>{prop(d.completa.opiniaoStartup.mostrou)}</td>
              </tr>
            </>
          )}
        </tbody>
      </table>
    </section>
  );
}
