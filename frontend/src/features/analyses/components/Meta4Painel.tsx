/**
 * Meta 4: startups por vertical e etapa comparadas com a meta, e a previsão "faltam X; no ritmo atual chegam Y"
 * com a conta aberta (ritmo = média de admissões por semana nas últimas 8 semanas; admissão = resultado
 * DISEC publicado). Sem meta cadastrada, mostra "meta não definida": nenhum número é inventado.
 */
import { useEffect, useState, type ReactElement } from 'react';
import { lerPrevisaoMeta4, salvarMetasMeta4, type PrevisaoMeta4 } from '../api';
import { avisar } from '../store';

const NOMES: Record<string, string> = { V1: 'V1 · Insumos e medicamentos', V2: 'V2 · Diagnóstico', V3: 'V3 · Equipamentos', V4: 'V4 · Saúde digital', V5: 'V5 · Impacto social', V6: 'V6 · Fronteira' };

export function Meta4Painel({ podeEditar }: { podeEditar: boolean }): ReactElement | null {
  const [p, setP] = useState<PrevisaoMeta4 | null>(null);
  const [erro, setErro] = useState('');
  const [editar, setEditar] = useState(false);
  const [metas, setMetas] = useState<Record<string, string>>({});
  const [versao, setVersao] = useState(0);
  useEffect(() => {
    let vivo = true;
    lerPrevisaoMeta4()
      .then((r) => {
        if (!vivo) return;
        setP(r);
        setMetas({ global: r.previsao.meta == null ? '' : String(r.previsao.meta), ...Object.fromEntries(r.quadro.map((q) => [q.vertical, q.meta == null ? '' : String(q.meta)])) });
      })
      .catch((e: Error) => vivo && setErro(e.message));
    return () => {
      vivo = false;
    };
  }, [versao]);
  const salvar = async () => {
    const inteiro = (t: string) => (/^\d{1,5}$/.test(t.trim()) ? Number(t.trim()) : null);
    const verticais = Object.fromEntries(Object.keys(NOMES).flatMap((k) => (inteiro(metas[k] ?? '') ? [[k, inteiro(metas[k])]] : [])));
    const targets: Record<string, unknown> = { ...(inteiro(metas.global ?? '') ? { global: inteiro(metas.global) } : {}), ...(Object.keys(verticais).length ? { verticais } : {}) };
    try {
      await salvarMetasMeta4(targets);
      avisar('Metas da Meta 4 salvas');
      setEditar(false);
      setVersao((x) => x + 1);
    } catch (e) {
      setErro((e as Error).message);
    }
  };
  if (erro) return <section className="cd meta4" aria-label="Meta 4"><h3>Meta 4</h3><p className="mut">{erro}</p></section>;
  if (!p) return null;
  const v = p.previsao;
  const cel: React.CSSProperties = { padding: '6px 10px', borderBottom: '1px solid #eef1f4', textAlign: 'center' };
  return (
    <section className="cd meta4" aria-label="Meta 4" data-meta4={p.metaDefinida ? 'definida' : 'sem-meta'} style={{ background: '#fff', border: '1px solid #d0d7de', borderRadius: 12, padding: '14px 18px' }}>
      <h3 style={{ margin: '0 0 4px' }}>Meta 4 · previsão e mapa de lacunas</h3>
      <p className="meta4-frase" style={{ margin: '0 0 10px', fontSize: 15 }}>
        {p.metaDefinida ? (
          <>
            <b>Faltam {v.faltam}</b> admissão(ões) para a meta de {v.meta} até {new Date(p.prazo + 'T12:00:00').toLocaleDateString('pt-BR')}; <b>no ritmo atual chegam {v.chegam}</b>
            {v.atinge ? ' (meta atingida no ritmo atual).' : ` (faltariam ${Math.max(0, (v.faltam ?? 0) - v.chegam)}).`}
          </>
        ) : (
          <>
            <b>Meta não definida.</b> No ritmo atual chegam {v.chegam} admissão(ões) até {new Date(p.prazo + 'T12:00:00').toLocaleDateString('pt-BR')}.
            {podeEditar ? ' Cadastre a meta em "Editar metas".' : ' O Superadmin cadastra a meta.'}
          </>
        )}
      </p>
      <details className="meta4-conta" style={{ margin: '0 0 12px' }}>
        <summary>Como a conta é feita</summary>
        <ul style={{ margin: '6px 0 0', paddingLeft: 18 }}>
          <li>Admissão = resultado DISEC publicado. Publicadas até hoje: {p.admitidas}.</li>
          <li>Admissões nas últimas 8 semanas (da mais antiga à mais recente): {p.admissoesPorSemana.join(', ')}.</li>
          {v.explicacao.map((t) => (
            <li key={t}>{t}</li>
          ))}
        </ul>
      </details>
      <div style={{ overflowX: 'auto' }}>
        <table className="meta4-quadro" style={{ width: '100%', borderCollapse: 'collapse', fontSize: 14 }}>
          <thead>
            <tr>
              <th style={{ ...cel, textAlign: 'left' }}>Vertical</th>
              {p.etapas.map((e) => (
                <th key={e} style={cel}>{e}</th>
              ))}
              <th style={cel}>Total</th>
              <th style={cel}>Meta</th>
              <th style={cel}>Falta</th>
            </tr>
          </thead>
          <tbody>
            {p.quadro.map((q) => (
              <tr key={q.vertical} data-vertical={q.vertical} style={q.destaque ? { background: '#fff7e6' } : undefined}>
                <td style={{ ...cel, textAlign: 'left', fontWeight: 600 }}>
                  {NOMES[q.vertical] ?? q.vertical}
                  {q.destaque && <small style={{ display: 'block', color: '#926321', fontWeight: 500 }}>{q.total === 0 ? 'nenhuma candidata' : '1 candidata'}</small>}
                </td>
                {p.etapas.map((e) => (
                  <td key={e} style={cel}>{q.porEtapa[e] ?? 0}</td>
                ))}
                <td style={{ ...cel, fontWeight: 700 }}>{q.total}</td>
                <td style={cel}>{q.meta ?? <span className="mut">meta não definida</span>}</td>
                <td style={cel}>{q.falta ?? '—'}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      {podeEditar && (
        <div className="meta4-editar" style={{ marginTop: 12 }}>
          {!editar ? (
            <button type="button" className="btn" onClick={() => setEditar(true)}>Editar metas</button>
          ) : (
            <div style={{ display: 'flex', flexWrap: 'wrap', gap: 10, alignItems: 'flex-end' }}>
              {(['global', ...Object.keys(NOMES)] as const).map((k) => (
                <label key={k} style={{ display: 'flex', flexDirection: 'column', fontSize: 13, gap: 2 }}>
                  {k === 'global' ? 'Meta total (admissões)' : `Meta ${k}`}
                  <input className="in" data-meta-chave={k} inputMode="numeric" style={{ width: 110 }} value={metas[k] ?? ''} onChange={(e) => setMetas((m) => ({ ...m, [k]: e.target.value }))} />
                </label>
              ))}
              <button type="button" className="btn dk" data-salvar-metas onClick={() => void salvar()}>Salvar metas</button>
              <button type="button" className="btn" onClick={() => setEditar(false)}>Cancelar</button>
            </div>
          )}
        </div>
      )}
      {p.semVertical > 0 && <p className="mut" style={{ margin: '8px 0 0', fontSize: 13 }}>{p.semVertical} análise(s) ainda sem vertical definida (a verificar) não entram no quadro.</p>}
    </section>
  );
}
