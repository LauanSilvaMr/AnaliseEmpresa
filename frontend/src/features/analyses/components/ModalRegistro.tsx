/** Registro exibido ao concluir a N2: horários, linha do tempo, justificativa e analistas. */
import type { ReactElement } from 'react';
import { duracaoMin, formatarDuracao } from '../../../../../shared/analysis-flow.mjs';
import { CORTE } from '../config';
import { carimbo, composicao, fm1, mediaGeral } from '../lib';
import { abrirModal, fecharModal, useCentral } from '../store';
import type { LinhaFila } from '../types';
import { Chips, Grp, LinhaDoTempo, Modal } from './Comum';
import { useDisecLeitura } from './Painel';

export function ModalRegistro({ l }: { l: LinhaFila }): ReactElement {
  const { pessoas } = useCentral();
  const f = l.fluxo;
  const n = f.data.n2;
  const leitura = useDisecLeitura(l.id);
  const nota = n?.nota ?? null;
  const media = n ? mediaGeral(composicao(f.data.dados?.campos ?? {}, n, leitura.metodo, leitura.notas)) : null;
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
            <b className={nota != null && nota >= CORTE ? 'g' : 'r'}>{fm1(nota)}</b>
            <em>
              {nota != null && nota >= CORTE ? 'acima' : 'abaixo'} do corte de {CORTE}
            </em>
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
            <small>Média geral</small>
            <b>{media ?? '—'}</b>
            <em>maturidade</em>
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
        <div className="cfa">
          <small>Analistas</small>
          <Chips ids={f.analysts} pessoas={pessoas} />
        </div>
      </div>
      <div className="mf">
        <span style={{ flex: 1 }} />
        <button type="button" className="btn" onClick={fecharModal}>
          Fechar
        </button>
        <button type="button" className="btn dk" onClick={() => abrirModal({ tipo: 'revisao', id: l.id })}>
          Iniciar revisão →
        </button>
      </div>
    </Modal>
  );
}
