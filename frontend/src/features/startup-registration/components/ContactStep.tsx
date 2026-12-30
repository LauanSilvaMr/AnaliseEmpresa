/** Etapa 2 · Contato: tudo manual (sem sugestão automática). CPF só é pedido quando não há CNPJ. */
import type { ChangeEvent } from 'react';
import { maskCpf, maskPhone } from '../lib/masks';
import { needCpf } from '../lib/validation';
import type { Canal, CheckField, Decide, Horario, TextField } from '../types';
import type { StepCtx } from './context';
import { Chips, describedBy, Field, fid } from './ui';

const DECIDE: ReadonlyArray<readonly [Decide, string]> = [['Não informado', 'Não informado'], ['Sim', 'Sim'], ['Não', 'Não']];
const CANAIS: ReadonlyArray<readonly [Canal, string]> = [['Sem preferência', 'Sem preferência'], ['WhatsApp', 'WhatsApp'], ['E-mail', 'E-mail'], ['Ligação', 'Ligação']];
const HORAS: ReadonlyArray<readonly [Horario, string]> = [['Qualquer período', 'Qualquer'], ['Manhã', 'Manhã'], ['Tarde', 'Tarde'], ['Noite', 'Noite']];

export function ContactStep({ ctx }: { ctx: StepCtx }) {
  const { form, setText, update, isBad, touch } = ctx;
  const t = form.text;
  const field = (k: TextField & CheckField, opts: { mask?: (v: string) => string; placeholder?: string; type?: string; inputMode?: 'numeric' | 'tel' | 'email'; maxLength?: number; autoComplete?: string; icon?: string }) => (
    <div className="in">
      {opts.icon && <span className="ic" aria-hidden="true">{opts.icon}</span>}
      <input
        id={fid(k)} data-k={k} value={t[k]} type={opts.type} inputMode={opts.inputMode} maxLength={opts.maxLength} placeholder={opts.placeholder} autoComplete={opts.autoComplete ?? 'off'}
        onChange={(e: ChangeEvent<HTMLInputElement>) => setText(k, opts.mask ? opts.mask(e.target.value) : e.target.value)}
        onBlur={() => touch(k)} aria-invalid={isBad(k) || undefined} aria-describedby={describedBy(k, false, true)}
      />
    </div>
  );
  return (
    <section className="ph on" data-p="1" aria-labelledby="asm-st1">
      <div className="th"><i>02</i><div><h3 id="asm-st1">Responsável e canais de contato</h3><p>Quem a equipe da ADTIS vai procurar.</p></div></div>
      <div className="cd"><div className="ch"><h4>Responsável pela empresa</h4><span>Preenchimento manual</span></div>
        <div className="gr">
          <Field k="rnome" label="Com quem podemos falar?" required bad={isBad('rnome')} error="Informe o nome do responsável.">{field('rnome', { placeholder: 'Ex.: Marina Souza', maxLength: 100, autoComplete: 'name' })}</Field>
          <Field k="cargo" label="O que essa pessoa faz na empresa?">
            <div className="in"><input id={fid('cargo')} data-k="cargo" value={t.cargo} maxLength={100} placeholder="Ex.: Fundadora, CEO" autoComplete="organization-title" onChange={(e) => setText('cargo', e.target.value)} /></div>
          </Field>
          <Field k="email" label="Qual é o e-mail de contato?" required bad={isBad('email')} error="Informe um e-mail válido.">{field('email', { type: 'email', icon: '@', placeholder: 'contato@empresa.com.br', maxLength: 160, autoComplete: 'email' })}</Field>
          <Field k="tel" label="Telefone ou WhatsApp" required bad={isBad('tel')} error="Informe o telefone com DDD.">{field('tel', { mask: maskPhone, placeholder: '(85) 99999-9999', inputMode: 'tel', maxLength: 15, autoComplete: 'tel' })}</Field>
          <Field k="cpf" wide hidden={!needCpf(form)} label="CPF do responsável" required counter="obrigatório sem CNPJ" bad={isBad('cpf')} error="CPF inválido.">{field('cpf', { mask: maskCpf, placeholder: '000.000.000-00', inputMode: 'numeric', maxLength: 14 })}</Field>
          <Field k="decide" group wide label="Essa pessoa decide pela empresa?">
            <Chips name="decide" options={DECIDE} value={form.decide} onChange={(v) => update({ decide: v })} />
          </Field>
        </div>
      </div>
      <div className="cd"><div className="ch"><h4>Canais e preferências</h4><span>Facilita a primeira abordagem</span></div>
        <div className="gr">
          <Field k="site" wide label="Site ou LinkedIn da empresa" bad={isBad('site')} error="Endereço inválido. Ex.: suaempresa.com.br ou linkedin.com/company/suaempresa">{field('site', { icon: '↗', placeholder: 'https://suaempresa.com.br', maxLength: 250, autoComplete: 'url' })}</Field>
          <Field k="canal" group label="Como prefere ser contatado?"><Chips name="canal" options={CANAIS} value={form.canal} onChange={(v) => update({ canal: v })} /></Field>
          <Field k="hora" group label="Melhor horário para conversar?"><Chips name="hora" options={HORAS} value={form.hora} onChange={(v) => update({ hora: v })} /></Field>
        </div>
      </div>
    </section>
  );
}
