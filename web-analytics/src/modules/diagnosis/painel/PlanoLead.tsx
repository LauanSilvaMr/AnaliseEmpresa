/**
 * Plano de ação do lead: o mesmo resultado que o respondente viu no fim do formulário (práticas, ações em
 * ordem de prioridade, distância até o próximo nível) e a trilha provável até a N1 medir o Alinhamento.
 * Calculado das respostas gravadas, com o catálogo compartilhado (shared/diagnostico-plano.mjs).
 */
import type { CSSProperties, ReactElement } from 'react';
import { versaoComPlano, planoDeAcao, trilhaProvavel, type RespostaDiagnostico, type NivelMaturidade } from '../../../../../shared/diagnostico-plano.mjs';
import { TR_C, type Trilha } from './dadosCaptacao';

const COR_NIVEL: Record<NivelMaturidade, string> = { Inicial: '#64748B', 'Em desenvolvimento': '#B45309', Estruturada: '#047857', Avançada: '#0369A1' };
export function MaturidadePill({ nivel }: { nivel: NivelMaturidade | null }): ReactElement | null {
  return nivel ? <span className="trl" style={{ background: COR_NIVEL[nivel] }} title="Nível de maturidade calculado no resultado final do formulário">{nivel}</span> : null;
}

const COR_PRIORIDADE: Record<string, string> = { Alta: '#B42318', Média: '#B45309', Baixa: '#14574B' };

/** Respostas das etapas 2 a 4 do detalhe do diagnóstico. */
export function respostasDoDetalhe(det: any): RespostaDiagnostico[] {
  return [2, 3, 4].flatMap((n) => {
    const dados: any[] = Array.isArray(det?.etapas?.[String(n)]?.dados) ? det.etapas[String(n)].dados : [];
    return dados.map((r) => ({ indice: Number(r?.indice), valores: Array.isArray(r?.valores) ? r.valores.map(String) : [] }));
  });
}

/** Etiqueta da trilha provável (estimada só pela Maturidade do formulário). */
export function TrilhaProvavel({ percentual, trilha }: { percentual: number | string | null | undefined; trilha?: Trilha | null }): ReactElement | null {
  if (trilha) {
    return (
      <span className="trl" style={{ background: '#fff', color: TR_C[trilha], border: `1px dashed ${TR_C[trilha]}` }}
        title="Trilha provável: Maturidade do formulário + Alinhamento da N1. A trilha oficial vem só das notas da avaliação DISEC.">
        Provável: {trilha}
      </span>
    );
  }
  const par = trilhaProvavel(percentual ?? null);
  if (!par) return null;
  return (
    <span
      className="trl"
      style={{ background: '#fff', color: TR_C[par[0] as Trilha], border: `1px dashed ${TR_C[par[0] as Trilha]}` }}
      title={`Estimativa pelo formulário: Maturidade ${percentual}% (${Number(percentual ?? 0) >= 60 ? '≥' : '<'} 60). O formulário define a Maturidade antes do encaminhamento. Depois, o Alinhamento da N1 define a trilha.`}
    >
      N1 pendente: {par[0]} ou {par[1]}
    </span>
  );
}

export function PlanoLead({ det, trilha, alinhamento }: { det: any; trilha?: Trilha | null; alinhamento?: number | null }): ReactElement | null {
  const res = det?.resultado;
  if (!res) return null;
  if (!versaoComPlano(det?.form_versao)) {
    return <p className="sub" style={{ margin: 0 }}>Este diagnóstico usou um questionário personalizado: o plano de ação automático vale só para o formulário padrão.</p>;
  }
  const p = planoDeAcao(respostasDoDetalhe(det));
  const par = trilhaProvavel(res.percentual);
  const caixa: CSSProperties = { border: '1px solid var(--line)', borderRadius: 12, padding: '10px 14px', display: 'flex', flexDirection: 'column', gap: 2 };
  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit,minmax(180px,1fr))', gap: 10 }}>
        <div style={caixa}><span className="sub">Práticas implantadas</span><b style={{ fontSize: 22 }}>{p.praticas.feitas} de {p.praticas.total}</b></div>
        <div style={caixa}><span className="sub">Ações recomendadas</span><b style={{ fontSize: 22 }}>{p.acoes.length}</b></div>
        <div style={caixa}>
          <span className="sub">Próximo nível</span>
          <b style={{ fontSize: 16 }}>{res.proximo_nivel ? `${res.proximo_nivel} · faltam ${res.pontos_ate_proximo_nivel} pts` : 'Já no nível mais alto'}</b>
        </div>
        {par && (
          <div style={caixa} title="O formulário vem antes do encaminhamento; o alinhamento é medido depois na N1.">
            <span className="sub">{trilha ? 'Trilha após N1' : 'Possibilidades após encaminhamento e N1'}</span>
            <b style={{ fontSize: 16 }}>{trilha ? <span style={{ color: TR_C[trilha] }}>{trilha} · alinhamento {alinhamento}%</span> : <><span style={{ color: TR_C[par[0] as Trilha] }}>{par[0]}</span> ou <span style={{ color: TR_C[par[1] as Trilha] }}>{par[1]}</span></>}</b>
          </div>
        )}
      </div>
      <div>
        <div className="sub" style={{ marginBottom: 6 }}>O que fazer agora · em ordem de prioridade</div>
        {p.primeiras.length ? (
          <ol style={{ margin: 0, paddingLeft: 20, display: 'flex', flexDirection: 'column', gap: 8 }}>
            {p.primeiras.map((a) => (
              <li key={`${a.indice}-${a.texto}`}>
                <span className="sub" style={{ fontSize: 12 }}>{a.quando} · {a.dimensao}</span>
                <div style={{ fontSize: 14 }}>{a.texto}</div>
              </li>
            ))}
          </ol>
        ) : <p className="sub" style={{ margin: 0 }}>Nenhuma ação pendente: todas as práticas declaradas estão implantadas.</p>}
      </div>
      {p.acoes.length > 4 && (
        <details className="pkjson">
          <summary>Todas as ações recomendadas ({p.acoes.length})</summary>
          <div style={{ padding: '6px 14px 12px', display: 'flex', flexDirection: 'column', gap: 6 }}>
            {p.acoes.map((a) => (
              <div key={`${a.indice}-${a.texto}`} style={{ display: 'flex', justifyContent: 'space-between', gap: 14, fontSize: 13, borderTop: '1px solid var(--line)', paddingTop: 6 }}>
                <span>{a.texto} <span className="mut">· {a.dimensao}</span></span>
                <b style={{ whiteSpace: 'nowrap', color: COR_PRIORIDADE[a.prioridade] }}>{a.prioridade}</b>
              </div>
            ))}
          </div>
        </details>
      )}
    </div>
  );
}
