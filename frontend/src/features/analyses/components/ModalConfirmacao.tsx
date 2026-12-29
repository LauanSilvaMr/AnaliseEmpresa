/**
 * Confirmação (somente admin e superadmin): reveja o painel e decida.
 * "Aprovar e publicar" exige a ciência e a senha (a aprovação DISEC exige autenticação recente);
 * "Não publicar" exige o motivo (mín. 10 caracteres) e devolve a startup para a Validação.
 */
import { TermosDaEtapa } from './TermosDaEtapa';
import { useState, type ReactElement } from 'react';
import { CORTE } from '../config';
import { ehAdmin, fm1 } from '../lib';
import { confirmarPublicacao, fecharModal, naoPublicar, useCentral } from '../store';
import type { LinhaFila } from '../types';
import { AnRow, Chips, Grp, Modal } from './Comum';
import { Painel, useDisecLeitura } from './Painel';

export function ModalConfirmacao({ l }: { l: LinhaFila }): ReactElement {
  const { pessoas, ocupado, usuario } = useCentral();
  const f = l.fluxo;
  const leitura = useDisecLeitura(l.id);
  const [ciente, setCiente] = useState(false);
  const [motivo, setMotivo] = useState('');
  const [senha, setSenha] = useState('');
  // Aprovar ou não publicar exige o Superadmin (evaluation.approve): o Analista só consulta esta etapa.
  const admin = usuario.papel === 'sa' && f.analysts.some((id) => ehAdmin(pessoas, id));
  const fin = f.data.n2?.nota ?? l.e.nota ?? null;
  const rb = f.data.revisao?.blocos ?? {};
  const nAj = [0, 1, 2, 3, 4, 5, 6].filter((i) => rb[i]?.st === 'aj').length;
  const vlAj = Object.values(f.data.validacao?.blocos ?? {}).some((b) => b?.st === 'aj');
  const parecer = (t: string, ids: readonly string[], x: string | undefined, c = '') => (
    <div className={`cfp ${c}`}>
      <small>{t}</small>
      <div className="n2chips" style={{ margin: '6px 0 8px' }}>
        <Chips ids={ids} pessoas={pessoas} />
      </div>
      <p>{x ? x : <em className="rvx">sem parecer registrado</em>}</p>
    </div>
  );
  const sim = ciente && admin && senha.length > 0 && !ocupado;
  const nao = motivo.trim().length >= 10 && admin && !ocupado;
  return (
    <Modal aoFechar={fecharModal} className="mc dm n2m" rotulo={`Confirmação · ${l.e.n}`}>
      <div className="mh">
        <small>CONFIRMAÇÃO · SOMENTE ADMIN E SUPERADMIN</small>
        <h3>Publicar a nota de {l.e.n}?</h3>
        <p>{l.e.s} · decisão final · reveja o painel completo antes de decidir</p>
        <AnRow l={l} />
      </div>
      <div className="mb">
        <div className={`cfx ${fin != null && fin >= CORTE ? 'up' : 'lo'}`}>
          <div>
            <small>Recomendação do sistema</small>
            <b>{fin == null ? 'Sem nota' : fin >= CORTE ? 'Nota acima do corte · apta para publicação' : `Nota abaixo do corte de ${CORTE} · avaliar com cuidado`}</b>
          </div>
          <span>{nAj ? `${nAj} ajuste${nAj === 1 ? '' : 's'} na revisão` : 'revisão sem ajustes'}</span>
          <span>{vlAj ? 'validação com ajustes' : 'validação sem pendências'}</span>
        </div>
        <Painel l={l} leitura={leitura} />
        <div className="n2d2" style={{ marginTop: 14 }}>
          <Grp titulo="Pareceres" sub="o que cada etapa concluiu">
            {parecer('Revisão', f.data.revisao?.analistas ?? [], f.data.revisao?.parecer)}
            {parecer('Validação', f.data.validacao?.analistas ?? [], f.data.validacao?.parecer, 'v')}
          </Grp>
          <Grp titulo="Decisão" sub="somente admin e superadmin">
            <label className="cfk">
              <input type="checkbox" checked={ciente} onChange={(ev) => setCiente(ev.target.checked)} />
              <span>Revi o painel completo e estou ciente de que, ao aprovar, a nota DISEC {fin == null ? '' : `(${fm1(fin)}) `}será publicada.</span>
            </label>
            <div className="fld2" style={{ marginTop: 10 }}>
              <div className="lb">
                <label htmlFor="cfsenha">Confirme sua senha para aprovar</label>
                <span className="bd rq">Obrigatória</span>
              </div>
              <input id="cfsenha" type="password" autoComplete="current-password" value={senha} onChange={(ev) => setSenha(ev.target.value)} />
            </div>
            <p className="n2hint" style={{ margin: '14px 0 6px' }}>
              Se não for publicar, descreva o motivo. A startup volta para a Validação. {l.fluxo.data.workflow === '2026.12.4' && 'Os termos da Validação e da Confirmação serão reabertos com esse motivo.'}
            </p>
            <textarea rows={3} className="rvta" placeholder="Motivo para não publicar (mín. 10 caracteres)" value={motivo} onChange={(ev) => setMotivo(ev.target.value)} />
          </Grp>
        </div>
        {l.fluxo.data.workflow === '2026.12.4' && <TermosDaEtapa analysisId={l.id} stage={7} />}
      </div>
      <div className="mf">
        <span className="dsum" style={{ flex: 1 }}>
          {admin ? 'Marque a ciência para aprovar, ou escreva o motivo para não publicar' : 'A confirmação é feita somente por admin ou superadmin'}
        </span>
        <button type="button" className="btn" onClick={fecharModal}>
          Fechar
        </button>
        <button type="button" className="btn" disabled={!nao} style={{ borderColor: '#b42318', color: '#b42318' }} onClick={() => void naoPublicar(l, motivo.trim())}>
          Não publicar
        </button>
        <button type="button" className="btn dk" disabled={!sim} onClick={() => void confirmarPublicacao(l, senha)}>
          Aprovar e publicar → Publicação
        </button>
      </div>
    </Modal>
  );
}
