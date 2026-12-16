/**
 * Devolutiva para a startup (aprovada por pessoa). O servidor monta a prévia por modelos fixos
 * (shared/devolutiva.mjs); o analista revisa, edita e salva; o aprovador (evaluation.approve) aprova.
 * Só a aprovação enfileira o envio na fila institucional (identity.communication): salvar não envia nada,
 * e editar depois de aprovada volta o rascunho para "RASCUNHO".
 */
import { useEffect, useState, type ReactElement } from 'react';
import { aprovarDevolutiva, lerDevolutiva, salvarDevolutiva, type DevolutivaPrevia, type DevolutivaRascunho } from '../api';
import { avisar, fecharModal, useCentral } from '../store';
import type { LinhaFila } from '../types';
import { AnRow, Modal } from './Comum';
import { useDisecLeitura } from './Painel';
import { MarcosEContestacao, OpiniaoStartup } from './PosMetodoCompleto';

const ESTADO: Record<DevolutivaRascunho['state'], { rotulo: string; cor: string }> = {
  RASCUNHO: { rotulo: 'Rascunho · não enviado', cor: '#926321' },
  APROVADA: { rotulo: 'Aprovada · envio na fila', cor: '#14574B' },
  ENVIADA: { rotulo: 'Enviada', cor: '#0369A1' },
};
const quando = (v: string | null) => (v ? new Date(v).toLocaleString('pt-BR', { dateStyle: 'short', timeStyle: 'short' }) : '—');

export function ModalDevolutiva({ l }: { l: LinhaFila }): ReactElement {
  const { pessoas, usuario } = useCentral();
  const [draft, setDraft] = useState<DevolutivaRascunho | null>(null);
  const [previa, setPrevia] = useState<DevolutivaPrevia | null>(null);
  const [titulo, setTitulo] = useState('');
  const [texto, setTexto] = useState('');
  const [erro, setErro] = useState('');
  const [carregado, setCarregado] = useState(false);
  const [ocupado, setOcupado] = useState(false);
  const id = l.e.analysisId ?? l.id;
  const { metodo } = useDisecLeitura(l.id);

  useEffect(() => {
    let vivo = true;
    lerDevolutiva(id)
      .then((r) => {
        if (!vivo) return;
        setDraft(r.draft);
        setPrevia(r.preview);
        setTitulo(r.draft?.title ?? r.preview?.titulo ?? '');
        setTexto(r.draft?.body_text ?? r.preview?.texto ?? '');
        setCarregado(true);
      })
      .catch((e: Error) => {
        if (!vivo) return;
        setErro(e.message);
        setCarregado(true);
      });
    return () => {
      vivo = false;
    };
  }, [id]);

  const nome = (uid: string | null) => (uid ? pessoas.find((p) => p.id === uid)?.nome ?? 'pessoa da equipe' : '—');
  const alterado = !!draft && (titulo !== draft.title || texto !== draft.body_text);
  const semAvaliacao = carregado && !previa && !draft;
  const podeAprovar = usuario.papel === 'sa';
  const valido = titulo.trim().length >= 3 && texto.trim().length >= 10;

  const salvar = async (): Promise<DevolutivaRascunho | null> => {
    setOcupado(true);
    setErro('');
    try {
      const d = await salvarDevolutiva(id, { title: titulo.trim(), bodyText: texto });
      setDraft(d);
      avisar('Rascunho da devolutiva salvo (nada foi enviado)');
      return d;
    } catch (e) {
      setErro((e as Error).message);
      return null;
    } finally {
      setOcupado(false);
    }
  };
  const aprovar = async () => {
    if (!draft || alterado) {
      if (!(await salvar())) return;
    }
    setOcupado(true);
    setErro('');
    try {
      const d = await aprovarDevolutiva(id);
      setDraft(d);
      avisar('Devolutiva aprovada: o envio entrou na fila institucional');
    } catch (e) {
      setErro((e as Error).message);
    } finally {
      setOcupado(false);
    }
  };

  const est = draft ? ESTADO[draft.state] : null;
  return (
    <Modal aoFechar={fecharModal} className="mc dm n2m" rotulo={`Devolutiva · ${l.e.n}`}>
      <div className="mh">
        <small>DEVOLUTIVA · APROVADA POR PESSOA</small>
        <h3>Devolutiva para {l.e.n}</h3>
        <p>{l.e.s} · montada por modelos fixos a partir da avaliação publicada · revise, edite e aprove</p>
        <AnRow l={l} />
      </div>
      <div className="mb" data-devolutiva={draft?.state ?? (semAvaliacao ? 'sem-avaliacao' : 'previa')}>
        {!carregado && <p>Carregando a devolutiva…</p>}
        {erro && (
          <p role="alert" style={{ color: '#b42318', margin: '0 0 10px' }}>
            {erro}
          </p>
        )}
        {semAvaliacao && <p>Esta análise ainda não tem avaliação DISEC registrada: a devolutiva é montada depois dela.</p>}
        {carregado && !semAvaliacao && (
          <>
            <div className="dvl-st" style={{ display: 'flex', flexWrap: 'wrap', gap: 12, alignItems: 'center', margin: '0 0 12px', fontSize: 14 }}>
              <span
                className="dvl-estado"
                style={{ fontWeight: 700, color: '#fff', background: est?.cor ?? '#475569', borderRadius: 999, padding: '3px 12px' }}
              >
                {est?.rotulo ?? 'Prévia · ainda não salva'}
              </span>
              {draft?.approved_at && (
                <span className="dvl-aprov">
                  Aprovada por <b>{nome(draft.approved_by)}</b> em {quando(draft.approved_at)}
                </span>
              )}
              {draft && <span style={{ color: '#475569' }}>Preparada por {nome(draft.prepared_by)} · revisão {draft.revision}</span>}
            </div>
            <label style={{ display: 'block', fontWeight: 600, margin: '0 0 4px' }}>
              Título
              <input className="in" style={{ display: 'block', width: '100%', marginTop: 4 }} value={titulo} maxLength={200} onChange={(e) => setTitulo(e.target.value)} />
            </label>
            <label style={{ display: 'block', fontWeight: 600, margin: '12px 0 4px' }}>
              Texto da devolutiva
              <textarea
                className="rvta"
                aria-label="Texto da devolutiva"
                rows={18}
                maxLength={30000}
                style={{ display: 'block', width: '100%', marginTop: 4, fontFamily: 'inherit', fontSize: 14, lineHeight: 1.5 }}
                value={texto}
                onChange={(e) => setTexto(e.target.value)}
              />
            </label>
            <p style={{ color: '#475569', fontSize: 13, margin: '8px 0 0' }}>
              Sem notas de outras startups nem dados de pessoas. Salvar não envia nada; só a aprovação coloca o envio na fila. Editar depois de
              aprovada volta para rascunho e exige nova aprovação.
            </p>
          </>
        )}
        <div style={{ display: 'grid', gap: 12, marginTop: 14 }}>
          <MarcosEContestacao l={l} metodo={metodo} />
          <OpiniaoStartup l={l} />
        </div>
      </div>
      <div className="mf">
        <span className="dsum" style={{ flex: 1 }}>
          {podeAprovar ? 'Revise o texto, salve e aprove para enfileirar o envio' : 'A aprovação é feita por admin ou superadmin; o analista revisa e salva'}
        </span>
        <button type="button" className="btn" onClick={fecharModal}>
          Fechar
        </button>
        <button type="button" className="btn" disabled={ocupado || semAvaliacao || !valido || (!!draft && !alterado)} onClick={() => void salvar()}>
          Salvar rascunho
        </button>
        <button type="button" className="btn dk" disabled={ocupado || semAvaliacao || !valido || !podeAprovar || (draft?.state !== 'RASCUNHO' && !alterado && !!draft)} onClick={() => void aprovar()}>
          Aprovar e enfileirar envio
        </button>
      </div>
    </Modal>
  );
}
