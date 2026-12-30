import type { Triagem } from '../../../../shared/triagem-pontos.mjs';
import { conferir } from '../../../../shared/triagem-pontos.mjs';
import { perguntas } from '../../../../shared/triagem-catalogo.mjs';
import { N2SC, STATUS } from '../../../../shared/triagem-config.mjs';

export function Resumo({ triagem }: { triagem?: Triagem }) {
  if (!triagem?.n1?.concluida) return null;
  const n2 = triagem.n2?.concluida ? triagem.n2.ficha : null;
  const d = n2 ? conferir(triagem.n1.ficha, n2) : triagem.n1.ficha;
  return (
    <details style={{ background: '#e3f1eb', color: '#0e3a34', padding: 16, borderRadius: 12, marginBottom: 14 }}>
      <summary style={{ cursor: 'pointer', fontWeight: 700 }}>
        Consultar respostas e fontes da {n2 ? 'entrevista N2' : 'pesquisa N1'}
      </summary>
      <p>Confira os registros antes de assinar. As escalas provisórias não substituem a avaliação oficial.</p>
      {n2 && (
        <>
          <p>
            {n2.notas.part} · {n2.enc}
          </p>
          {Object.entries(n2.sc).map(([k, v]) => (
            <p key={k}>
              {k} · {N2SC[k][0]} · Nível {v} · {n2.notas[k]}
            </p>
          ))}
          <p>
            {n2.notas.comp} {n2.notas.docs}
          </p>
        </>
      )}
      {perguntas.map((q) => {
        const a = d.ans[q.id];
        if (!a) return null;
        return (
          <p key={q.id}>
            <b>
              {q.id} · {q.texto}
            </b>
            <br />
            {a.alt?.map((i) => q.opcoes[i].rotulo).join(', ')} · {STATUS.find((s) => s[0] === a.st)?.[1]}
            <br />
            {[a.just, a.links, a.doc, ...(a.ev ?? []).map((i) => d.evs[i])].filter(Boolean).join(' · ')}
          </p>
        );
      })}
    </details>
  );
}
