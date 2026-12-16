import { useState, type ReactElement } from 'react';

/** Resposta de GET /api/disec/analyses/:id/explicacao (shared/disec-explanation.mjs). */
interface Explicacao {
  metodo: { versao: number; nome: string | null };
  concluidaEm: string | null;
  sugestoes: Array<{
    tipo: string; codigo: string; nome: string; sugerida: number | string; final: number | string | null;
    situacao: 'confirmada' | 'alterada' | 'pendente' | 'removida'; justificativaPropria: boolean;
    origem: { regra: string; versao: string; fonte: string; dataFonte: string | null };
  }>;
  evidencias: Array<{ codigo: string; nome: string; tipo: string; estado: string }>;
  resumo: { sugestoes: number; confirmadas: number; alteradas: number; pendentes: number };
  nota: string;
}

const COR: Record<string, string> = { confirmada: '#0f766e', alterada: '#9a5b00', pendente: '#b42318', removida: '#475569' };
const data = (v: string | null) => (v ? new Date(v).toLocaleDateString('pt-BR') : '—');

/** Painel "Por que este resultado?" (LGPD art. 20): sugestões automáticas, o que o analista fez e a versão do método. */
export function PorQueResultado({ analysisId }: { analysisId: string }): ReactElement {
  const [aberto, setAberto] = useState(false);
  const [exp, setExp] = useState<Explicacao | null>(null);
  const [erro, setErro] = useState('');
  const abrir = () => {
    setAberto((x) => !x);
    if (exp || !window.adtisApiReal) return;
    window.adtisApiReal
      .request<Explicacao>(`/api/disec/analyses/${encodeURIComponent(analysisId)}/explicacao`)
      .then(setExp)
      .catch((e: { message?: string }) => setErro(e?.message || 'Não foi possível carregar a explicação.'));
  };
  return (
    <section className="pq-resultado" style={{ marginTop: 16, border: '1px solid #d0d7de', borderRadius: 10, padding: '10px 14px', background: '#fff' }}>
      <button type="button" className="btn ghost" aria-expanded={aberto} onClick={abrir}>
        {aberto ? '▾' : '▸'} Por que este resultado?
      </button>
      {aberto && (
        <div style={{ marginTop: 10, fontSize: 14 }}>
          {erro && <p role="alert">{erro}</p>}
          {!exp && !erro && <p>Carregando…</p>}
          {exp && (
            <>
              <p style={{ margin: '0 0 8px' }}>
                Método DISEC v{exp.metodo.versao}{exp.metodo.nome ? ` · ${exp.metodo.nome}` : ''}. {exp.resumo.sugestoes} sugestão(ões) automática(s):{' '}
                {exp.resumo.confirmadas} confirmada(s), {exp.resumo.alteradas} alterada(s), {exp.resumo.pendentes} pendente(s). Mostra o que está gravado na avaliação; salve o rascunho para ver mudanças recentes.
              </p>
              {exp.sugestoes.length === 0 ? (
                <p>Nenhuma sugestão automática nesta avaliação: todas as notas foram dadas pelo analista.</p>
              ) : (
                <table className="pq-tb" style={{ width: '100%', borderCollapse: 'collapse' }}>
                  <thead>
                    <tr style={{ textAlign: 'left', borderBottom: '1px solid #d0d7de' }}>
                      <th>Critério</th><th>Sugerida</th><th>Final</th><th>Situação</th><th>Regra e fonte</th>
                    </tr>
                  </thead>
                  <tbody>
                    {exp.sugestoes.map((s) => (
                      <tr key={s.tipo + s.codigo} data-situacao={s.situacao} style={{ borderBottom: '1px solid #eef1f4', verticalAlign: 'top' }}>
                        <td>{s.codigo === s.nome ? s.nome : `${s.codigo} · ${s.nome}`}</td>
                        <td>{s.sugerida}</td>
                        <td>{s.final ?? '—'}</td>
                        <td style={{ color: COR[s.situacao], fontWeight: 600 }}>
                          {s.situacao}{s.situacao === 'alterada' && s.justificativaPropria ? ' (com justificativa)' : ''}
                        </td>
                        <td>
                          <small>{s.origem.regra} · v{s.origem.versao}<br />{s.origem.fonte}<br />Dado de {data(s.origem.dataFonte)}</small>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              )}
              {exp.evidencias.length > 0 && (
                <p style={{ margin: '8px 0 0' }}>
                  Evidências revistas: {exp.evidencias.map((e) => `${e.codigo} · ${e.tipo} (${e.estado})`).join('; ')}.
                </p>
              )}
              <p style={{ margin: '8px 0 0', color: '#475569' }}>{exp.nota}</p>
            </>
          )}
        </div>
      )}
    </section>
  );
}
