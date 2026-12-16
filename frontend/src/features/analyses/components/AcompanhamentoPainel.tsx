/**
 * 2.7 · Acompanhamento do resultado e painel de equidade. Marcos depois da avaliação (piloto, registro, contrato,
 * investimento, admissão) com data e fonte; cruzamento trilha × marcos em 6 e 12 meses e distribuição de notas e
 * trilhas por vertical, município e porte. Só contagens; grupos com menos de 5 aparecem como "menos de 5".
 */
import { useEffect, useState, type ReactElement } from 'react';
import { lerAcompanhamento, registrarMarco, type AcompanhamentoDisec } from '../api';
import { avisar } from '../store';

const TIPOS: Array<[string, string]> = [['PILOTO', 'Piloto'], ['REGISTRO', 'Registro'], ['CONTRATO', 'Contrato'], ['INVESTIMENTO', 'Investimento'], ['ADMISSAO', 'Admissão']];
const TRILHAS = ['Converter', 'Desenvolver', 'Conectar', 'Nutrir'];
const DIMENSOES: Array<['vertical' | 'municipio' | 'porte', string]> = [['vertical', 'Vertical'], ['municipio', 'Município'], ['porte', 'Porte']];

export function AcompanhamentoPainel({ empresas, podeLancar }: { empresas: Array<{ id: string; nome: string }>; podeLancar: boolean }): ReactElement | null {
  const [d, setD] = useState<AcompanhamentoDisec | null>(null);
  const [versao, setVersao] = useState(0);
  const [marco, setMarco] = useState({ empresa: '', kind: 'PILOTO', occurredOn: '', source: '' });
  useEffect(() => {
    let vivo = true;
    lerAcompanhamento().then((r) => vivo && setD(r)).catch(() => vivo && setD(null));
    return () => {
      vivo = false;
    };
  }, [versao]);
  if (!d) return null;
  const lancar = async () => {
    try {
      await registrarMarco(marco.empresa, { kind: marco.kind, occurredOn: marco.occurredOn, source: marco.source });
      avisar('Marco registrado');
      setMarco((m) => ({ ...m, source: '' }));
      setVersao((x) => x + 1);
    } catch (e) {
      avisar((e as Error).message);
    }
  };
  return (
    <section className="analysis-report acompanhamento" aria-label="Acompanhamento e equidade" data-acompanhamento>
      <h3 style={{ margin: '0 0 6px' }}>Acompanhamento do resultado e equidade</h3>
      <p style={{ color: '#4b5f58', fontSize: 13, margin: '0 0 8px' }}>Só contagens, sem modelo estatístico. Grupos com menos de 5 empresas aparecem como “menos de 5”.</p>
      {podeLancar && (
        <div className="analysis-report-form acompanhamento-form">
          <label className="analysis-report-field">
            Empresa
            <select aria-label="Empresa do marco" value={marco.empresa} onChange={(e) => setMarco({ ...marco, empresa: e.target.value })}>
              <option value="">Escolha</option>
              {empresas.map((e) => (
                <option key={e.id} value={e.id}>
                  {e.nome}
                </option>
              ))}
            </select>
          </label>
          <label className="analysis-report-field">
            Marco
            <select aria-label="Tipo do marco" value={marco.kind} onChange={(e) => setMarco({ ...marco, kind: e.target.value })}>
              {TIPOS.map(([k, n]) => (
                <option key={k} value={k}>
                  {n}
                </option>
              ))}
            </select>
          </label>
          <label className="analysis-report-field">
            Data
            <input className="in" aria-label="Data do marco" type="date" value={marco.occurredOn} onChange={(e) => setMarco({ ...marco, occurredOn: e.target.value })} />
          </label>
          <label className="analysis-report-field">
            Fonte (link ou documento)
            <input className="in" aria-label="Fonte do marco" value={marco.source} onChange={(e) => setMarco({ ...marco, source: e.target.value })} />
          </label>
          <button type="button" className="btn dk" disabled={!marco.empresa || !marco.occurredOn || marco.source.trim().length < 3} onClick={() => void lancar()}>
            Registrar marco
          </button>
        </div>
      )}
      <h4 style={{ margin: '8px 0 0' }}>Trilha DISEC × marcos depois da publicação</h4>
      <div className="analysis-report-table" role="region" aria-label="Marcos por trilha DISEC" tabIndex={0}>
      <table data-cruzamento>
        <thead>
          <tr>
            <th>Trilha</th>
            <th>Empresas</th>
            <th>Com marco em 6 meses</th>
            <th>Com marco em 12 meses</th>
          </tr>
        </thead>
        <tbody>
          {d.cruzamento.map((c) => (
            <tr key={c.trilha} data-trilha={c.trilha}>
              <td>{c.trilha}</td>
              <td>{c.empresas.rotulo}</td>
              <td>{c.meses6.elegiveis.total === null ? c.meses6.elegiveis.rotulo : `${c.meses6.comMarco.rotulo} de ${c.meses6.elegiveis.rotulo}`}</td>
              <td>{c.meses12.elegiveis.total === null ? c.meses12.elegiveis.rotulo : `${c.meses12.comMarco.rotulo} de ${c.meses12.elegiveis.rotulo}`}</td>
            </tr>
          ))}
        </tbody>
      </table>
      </div>
      {DIMENSOES.map(([k, nome]) => (
        <div key={k}>
          <h4 style={{ margin: '12px 0 0' }}>Equidade por {nome.toLowerCase()}</h4>
          <div className="analysis-report-table" role="region" aria-label={`Equidade por ${nome.toLowerCase()}`} tabIndex={0}>
          <table data-equidade={k}>
            <thead>
              <tr>
                <th>{nome}</th>
                <th>Empresas</th>
                <th>Nota média</th>
                {TRILHAS.map((t) => (
                  <th key={t}>{t}</th>
                ))}
              </tr>
            </thead>
            <tbody>
              {d.equidade[k].length === 0 && (
                <tr>
                  <td colSpan={7}>Sem trilhas publicadas.</td>
                </tr>
              )}
              {d.equidade[k].map((g) => (
                <tr key={g.grupo} data-grupo={g.grupo}>
                  <td>{g.grupo}</td>
                  <td>{g.rotulo}</td>
                  <td>{g.notaMedia ?? '—'}</td>
                  {TRILHAS.map((t) => (
                    <td key={t}>{g.porTrilha ? g.porTrilha[t] : '—'}</td>
                  ))}
                </tr>
              ))}
            </tbody>
          </table>
          </div>
        </div>
      ))}
    </section>
  );
}
