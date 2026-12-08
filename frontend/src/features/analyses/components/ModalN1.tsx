/**
 * Janela N1 · triagem de mesa (metodologia DISEC — Meta 4). Só pesquisa de mesa: a equipe enquadra a
 * vertical (B1, pela régua), avalia o impacto no SUS (B3), o território (B5) e o que der da Maturidade
 * (A1 a A5). O que não souber fica em branco (fora da conta, não vale zero). Gera a nota e a trilha
 * PRELIMINARES, nunca a final; B2, B4 e a Prontidão ficam para a entrevista (N2).
 */
import { useEffect, useMemo, useState, type ReactElement } from 'react';
import { calculatePreliminary, isMeta4, phaseCriteria, type MetodoDisec, type NotaCriterio, type PayloadDisec } from '../../../../../shared/disec-method.mjs';
import { lerAnalise, lerDisec, type AvaliacaoDisec, type RespostaFormulario } from '../api';
import { CORTE } from '../config';
import { fm1, perguntasRespondidas, respostaCompleta } from '../lib';
import { fecharModal, salvarN1, useCentral } from '../store';
import type { LinhaFila } from '../types';
import { AnRow, Barra, Grp, Modal, cor } from './Comum';
import { EnquadramentoVertical, ListaCriterios, notasIniciais, type Enquadramento } from './CriteriosDisec';

export function ModalN1({ l }: { l: LinhaFila }): ReactElement {
  const { ocupado } = useCentral();
  const [metodo, setMetodo] = useState<MetodoDisec | null>(null);
  const [base, setBase] = useState<AvaliacaoDisec | null>(null);
  const [notas, setNotas] = useState<NotaCriterio[]>([]);
  const [enq, setEnq] = useState<Enquadramento>({ primaryVertical: '', secondaryVerticals: [], verticalFit: '', verticalReason: '' });
  const [erro, setErro] = useState('');
  const [formulario, setFormulario] = useState<RespostaFormulario[]>([]);

  useEffect(() => {
    let vivo = true;
    // Respostas do formulário de origem (quando a empresa veio do Diagnóstico e a sessão pode ler a captação).
    lerAnalise(l.id)
      .then((a) => vivo && setFormulario(a.onboarding?.childOrigin?.respostas ?? []))
      .catch(() => undefined);
    lerDisec(l.id)
      .then((h) => {
        if (!vivo) return;
        const atual = h.items.find((x) => !x.completed_at) ?? null;
        const m = (atual?.method ?? h.methods.find((x) => x.version === atual?.method_version)?.config ?? h.methods[0]?.config) as MetodoDisec | undefined;
        if (!m || !isMeta4(m)) {
          setErro('A metodologia DISEC Meta 4 ainda não está ativa. Peça ao administrador para ativá-la em Metodologia DISEC.');
          return;
        }
        setMetodo(m);
        setBase(atual);
        const p = atual?.payload;
        setNotas(notasIniciais(m, p?.scores ?? []));
        if (p) setEnq({ primaryVertical: p.primaryVertical ?? '', secondaryVerticals: p.secondaryVerticals ?? [], verticalFit: p.verticalFit ?? '', verticalReason: p.verticalReason ?? '' });
      })
      .catch((e: Error) => vivo && setErro(e.message));
    return () => {
      vivo = false;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const payload = (): PayloadDisec => ({
    scores: notas,
    phase: 'desk',
    priority: base?.payload.priority ?? '',
    primaryVertical: enq.primaryVertical,
    secondaryVerticals: enq.secondaryVerticals,
    verticalFit: enq.verticalFit,
    verticalReason: enq.verticalReason.trim(),
    interviewDate: base?.payload.interviewDate ?? '',
    participants: base?.payload.participants ?? '',
    strengths: base?.payload.strengths ?? '',
    limitations: base?.payload.limitations ?? '',
    ...(base?.payload.evidenceValidations ? { evidenceValidations: base.payload.evidenceValidations } : {}),
  });

  const previa = useMemo(() => {
    if (!metodo) return null;
    try {
      return { r: calculatePreliminary(payload(), metodo), erro: '' };
    } catch (e) {
      return { r: null, erro: (e as Error).message };
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [metodo, notas, enq]);

  const mudarNota = (id: string, p: Partial<NotaCriterio>) => setNotas((ns) => ns.map((s) => (s.id === id ? { ...s, ...p } : s)));
  const mesa = metodo ? phaseCriteria(metodo, 'desk') : [];
  const alinhamento = mesa.filter((c) => c.pillar === 'alignment');
  const maturidade = mesa.filter((c) => c.pillar === 'maturity');
  const pronta = !!previa?.r?.complete && !previa.erro;
  const faltas = previa?.r ? [...previa.r.pending.map((id) => metodo?.criteria.find((c) => c.id === id)?.code ?? id), ...previa.r.missingContext] : [];
  const salvar = (concluir: boolean) => void salvarN1(l, payload(), concluir);
  const pre = previa?.r;
  const resp = metodo ? perguntasRespondidas(metodo, notas, metodo.phases.desk) : 0;
  const okMesa = metodo ? mesa.filter((c) => respostaCompleta(metodo, notas.find((s) => s.id === c.id))).length : 0;

  return (
    <Modal aoFechar={fecharModal} className="mc dm n2m" rotulo={`N1 · ${l.e.n}`}>
      <div className="mh">
        <small>N1 · TRIAGEM DE MESA · DISEC META 4</small>
        <h3>Triagem de mesa · {l.e.n}</h3>
        <p>{l.e.s} · só pesquisa de mesa: B1, B3, B5 e o que der da Maturidade (A1 a A5)</p>
        <AnRow l={l} />
      </div>
      <div className="mb">
        {erro && (
          <div className="dnote">
            <span className="tg" style={cor('#b42318')}>Avaliação DISEC</span>
            <p>{erro}</p>
          </div>
        )}
        {metodo && (
          <>
            <section className="dsc-pre">
              <div className="dsc-preh">
                <span className="dsc-badge">PRELIMINAR</span>
                <b>Nota da triagem de mesa</b>
                <em>Não é a nota final: B2, B4 e a Prontidão (C1 a C3) são avaliados na entrevista (N2).</em>
              </div>
              <div className="dsc-preg">
                <div>
                  <small>Alinhamento preliminar</small>
                  <b>{pre?.notes.alignment == null ? '—' : fm1(pre.notes.alignment)}</b>
                  <Barra a={pre?.notes.alignment ?? 0} b={100} />
                </div>
                <div>
                  <small>Maturidade preliminar</small>
                  <b>{pre?.notes.maturity == null ? '—' : fm1(pre.notes.maturity)}</b>
                  <Barra a={pre?.notes.maturity ?? 0} b={100} />
                </div>
                <div>
                  <small>Trilha preliminar</small>
                  <b>{pre?.route ?? '—'}</b>
                  <em>{pre?.route ? `corte ${metodo.thresholds.maturity}/${metodo.thresholds.alignment}` : 'precisa de Maturidade e Alinhamento'}</em>
                </div>
                <div>
                  <small>Critérios de mesa</small>
                  <b>
                    {resp}/{mesa.length}
                  </b>
                  <em>{okMesa} completos · em branco fica fora da conta</em>
                </div>
              </div>
              {previa?.erro && <p className="dsc-err">{previa.erro}</p>}
            </section>
            <EnquadramentoVertical e={enq} mudar={(p) => setEnq((x) => ({ ...x, ...p }))} metodo={metodo} />
            <Grp titulo="Alinhamento ao DISEC · obrigatórios na N1" sub={`corte ${CORTE} · B2 e B4 ficam para a entrevista`}>
              <ListaCriterios metodo={metodo} criterios={alinhamento} notas={notas} mudarNota={mudarNota} enquadramento={enq} formulario={formulario} />
            </Grp>
            <Grp titulo="Maturidade · o que a mesa permitir" sub="o que não souber fica em branco (não vale zero)">
              <ListaCriterios metodo={metodo} criterios={maturidade} notas={notas} mudarNota={mudarNota} enquadramento={enq} formulario={formulario} />
            </Grp>
          </>
        )}
      </div>
      <div className="mf">
        <span className="dsum">{!metodo ? 'Carregando a metodologia…' : pronta ? 'Triagem de mesa pronta para concluir' : `Falta: ${faltas.join(', ') || 'revisar os critérios'}`}</span>
        <span style={{ flex: 1 }} />
        <button type="button" className="btn" onClick={fecharModal}>
          Cancelar
        </button>
        <button type="button" className="btn" disabled={!metodo || ocupado || !!previa?.erro} onClick={() => salvar(false)}>
          Salvar rascunho
        </button>
        <button type="button" className="btn dk" disabled={!pronta || ocupado} onClick={() => salvar(true)}>
          Concluir N1 → Agenda
        </button>
      </div>
    </Modal>
  );
}
