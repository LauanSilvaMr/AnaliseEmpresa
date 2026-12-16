/** Registro exibido ao concluir a N2: horários, linha do tempo, justificativa e analistas. */
import type { ReactElement } from 'react';
import { duracaoMin, formatarDuracao } from '../../../../../shared/analysis-flow.mjs';
import { carimbo, composicao, fm1 } from '../lib';
import { abrirModal, fecharModal, podeOperar, useCentral } from '../store';
import type { LinhaFila } from '../types';
import { Chips, Grp, LinhaDoTempo, Modal } from './Comum';
import { useDisecLeitura } from './Painel';

export function ModalRegistro({ l }: { l: LinhaFila }): ReactElement {
  const { pessoas, usuario } = useCentral();
  const f = l.fluxo;
  const n = f.data.n2;
  const leitura = useDisecLeitura(l.id);
  const nota = n?.nota ?? null;
  const cp = composicao(leitura.metodo, leitura.notas);
  const trilha = n?.rota ?? null;
  const protN2 = (f.generatedProtocols ?? []).find((p) => p.phase === 'N2') ?? f.generatedProtocols?.[0] ?? null;
  return (
    <Modal aoFechar={fecharModal} className="mc cfm" rotulo={`Registro da N2 · ${l.e.n}`}>
      <div className="mh rgh">
        <div className="rgk">✓</div>
        <div>
          <small>N2 CONCLUÍDA · REGISTRO</small>
          <h3>{l.e.n} foi para a Revisão</h3>
          <p>A avaliação DISEC foi registrada em {carimbo(f.stageLog['4']) || carimbo(new Date().toISOString())}.</p>
        </div>
      </div>
      <div className="mb">
        <div className="cfg">
          <div>
            <small>Nota final DISEC</small>
            <b className={trilha === 'Converter' ? 'g' : trilha === 'Nutrir' ? 'r' : ''}>{fm1(nota)}</b>
            <em>trilha {trilha ?? '—'}</em>
          </div>
          <div>
            <small>Reunião</small>
            <b>{n?.inicio || '—'}</b>
            <em>até {n?.termino || '—'}</em>
          </div>
          <div>
            <small>Duração</small>
            <b>{formatarDuracao(duracaoMin(n?.inicio, n?.termino))}</b>
            <em>{n ? `${n.convidados.length} participantes` : ''}</em>
          </div>
          <div>
            <small>Maturidade · Alinhamento</small>
            <b>
              {fm1(cp[0].valor)} · {fm1(cp[1].valor)}
            </b>
            <em>Prontidão {fm1(cp[2].valor)} (só ordena)</em>
          </div>
        </div>
        <Grp titulo="Quando cada etapa foi concluída" sub="data e hora do registro">
          <LinhaDoTempo f={f} />
        </Grp>
        {n?.justificativa && (
          <div className="cfj">
            <small>Justificativa final</small>
            <p>{n.justificativa}</p>
          </div>
        )}
        {protN2 && (
          <div className="cfj">
            <small>Protocolo vinculado à empresa</small>
            <p>
              <strong>{protN2.protocol}</strong>
            </p>
          </div>
        )}
        <div className="cfa">
          <small>Analistas</small>
          <Chips ids={f.analysts} pessoas={pessoas} />
        </div>
      </div>
      <div className="mf">
        {typeof l.e.realId === 'string' && l.e.realId && (
          <a className="btn" href={`/#dash-geral?empresa=${encodeURIComponent(l.e.realId)}`} target="_top">
            Protocolos no perfil ↗
          </a>
        )}
        <span style={{ flex: 1 }} />
        <button type="button" className="btn" onClick={fecharModal}>
          Fechar
        </button>
        {podeOperar(usuario) && (
          <button type="button" className="btn dk" onClick={() => abrirModal({ tipo: 'revisao', id: l.id })}>
            Iniciar revisão →
          </button>
        )}
      </div>
    </Modal>
  );
}
