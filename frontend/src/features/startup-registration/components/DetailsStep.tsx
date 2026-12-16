/** Etapa 3 · Detalhes: prioridade e observação interna (sem etapa inicial nem analista). */
import type { RegistrySnapshot, Prioridade } from '../types';
import { isoToBr } from '../lib/masks';
import { situacaoLabel } from '../lib/registry';
import type { StepCtx } from './context';
import { Chips, Field, fid } from './ui';

const PRIOS: ReadonlyArray<readonly [Prioridade, string, string]> = [['Baixa', 'Baixa', 'p1'], ['Normal', 'Normal', 'p2'], ['Alta', 'Alta', 'p3'], ['Urgente', 'Urgente', 'p4']];

export function DetailsStep({ ctx, registry }: { ctx: StepCtx; registry: RegistrySnapshot | null }) {
  const { form, setText, update } = ctx;
  const attn = registry && registry.status !== 'ATIVA';
  return (
    <section className="ph on" data-p="2" aria-labelledby="asm-st2">
      <div className="th"><i>03</i><div><h3 id="asm-st2">Prioridade e observações</h3><p>Contexto interno para a equipe.</p></div></div>
      <div className={'attn' + (attn ? ' on' : '')} role={attn ? 'alert' : undefined}>
        {attn && registry && (
          <>
            <b>Atenção: empresa {situacaoLabel(registry.status)}</b> na Receita{registry.statusDate ? ' desde ' + isoToBr(registry.statusDate) : ''}
            {registry.statusReason ? ` (${registry.statusReason.toLowerCase()})` : ''}. Confirme a regularidade da empresa antes de seguir com o cadastro.
          </>
        )}
      </div>
      <div className="cd"><div className="ch"><h4>Prioridade e observações</h4><span>Opcional</span></div>
        <div className="gr">
          <Field k="prio" group wide label="Prioridade"><Chips name="prio" options={PRIOS} value={form.prio} onChange={(v) => update({ prio: v })} /></Field>
          <Field k="obs" wide label="Observação interna" counter={`${form.text.obs.length}/300`}>
            <textarea id={fid('obs')} data-k="obs" maxLength={300} rows={3} placeholder="Contexto para a equipe (não aparece para a startup)." value={form.text.obs} onChange={(e) => setText('obs', e.target.value)} />
          </Field>
        </div>
      </div>
    </section>
  );
}
