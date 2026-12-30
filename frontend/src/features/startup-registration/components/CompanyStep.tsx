/** Etapa 1 · Empresa: identificação, situação na Receita, endereço, negócio, solução e marca. */
import { useRef } from 'react';
import type { ChangeEvent } from 'react';
import { isoToBr, maskCep, maskCnpj, maskDate, maskUf, maskYear, shortDateTime } from '../lib/masks';
import type { Lookup } from '../lib/payload';
import { SETORES, situacaoClass, situacaoLabel } from '../lib/registry';
import { segmentosDoSetor } from '../../../../../shared/setores-adtis.mjs';
import type { Estagio, Publico, TextField } from '../types';
import type { UseCnpjLookup } from '../useCnpjLookup';
import type { StepCtx } from './context';
import { Chips, describedBy, Field, fid } from './ui';

export interface Banner {
  kind: 'ok' | 'er';
  text: string;
  tag?: string;
  undo?: boolean;
}

interface Props {
  ctx: StepCtx;
  cnpj: UseCnpjLookup;
  lookup: Lookup | null;
  consulted: boolean;
  banner: Banner | null;
  onUndo: () => void;
  cepBusy: boolean;
  cepMessage: string;
  onCep: () => void;
  logo: string | null;
  initial: string;
  onLogo: (file: File) => void;
  onLogoRemove: () => void;
}

const ESTAGIOS: ReadonlyArray<readonly [Exclude<Estagio, ''>, string]> = [
  ['Ideia / concepção', 'Ideia'],
  ['MVP / protótipo', 'MVP'],
  ['Em operação', 'Em operação'],
  ['Em escala', 'Em escala'],
];
const PUBLICOS: ReadonlyArray<readonly [Publico, string]> = [['Empresas', 'Empresas'], ['Pessoas', 'Pessoas'], ['Governo', 'Governo']];
const CLIENTES = ['Pessoas', 'Empresas', 'Governo', 'Instituições de ensino e saúde'];

export function CompanyStep({ ctx, cnpj, lookup, consulted, banner, onUndo, cepBusy, cepMessage, onCep, logo, initial, onLogo, onLogoRemove }: Props) {
  const { form, auto, setText, update, isBad, touch } = ctx;
  const t = form.text;
  const file = useRef<HTMLInputElement>(null);
  const on = (k: TextField, mask?: (v: string) => string) => (e: ChangeEvent<HTMLInputElement | HTMLSelectElement | HTMLTextAreaElement>) =>
    setText(k, mask ? mask(e.target.value) : e.target.value);
  const a = (k: TextField) => !!auto[k];
  const reg = lookup?.registry ?? null;
  const sit = reg?.status ?? '';
  const loading = cnpj.status === 'loading';
  const errBanner = ['error', 'invalid', 'unavailable'].includes(cnpj.status) && cnpj.message ? ({ kind: 'er', text: cnpj.message } as Banner) : null;
  const shown = errBanner ?? banner;

  const input = (k: TextField, opts: { mask?: (v: string) => string; placeholder?: string; inputMode?: 'numeric' | 'tel' | 'email'; maxLength?: number; type?: string; check?: boolean; hint?: boolean; error?: boolean; autoComplete?: string } = {}) => (
    <input
      id={fid(k)}
      data-k={k}
      value={t[k]}
      onChange={on(k, opts.mask)}
      onBlur={opts.check ? () => touch(k as Parameters<typeof touch>[0]) : undefined}
      placeholder={opts.placeholder}
      inputMode={opts.inputMode}
      maxLength={opts.maxLength}
      type={opts.type}
      autoComplete={opts.autoComplete ?? 'off'}
      aria-invalid={opts.check ? isBad(k as Parameters<typeof isBad>[0]) || undefined : undefined}
      aria-describedby={describedBy(k, opts.hint, opts.error)}
    />
  );

  return (
    <section className="ph on" data-p="0" aria-labelledby="asm-st0">
      <div className="th"><i>01</i><div><h3 id="asm-st0">Identificação da empresa</h3><p>Comece pelo CNPJ: ao digitar, buscamos os dados cadastrais para você.</p></div></div>
      <div className={'banner' + (shown ? ' on ' + shown.kind : '')} role="status" aria-live="polite">
        {shown && (
          <>
            <span aria-hidden="true">{shown.kind === 'ok' ? '✓' : '!'}</span>
            <span>
              {shown.text}
              {shown.undo && <> <a role="button" tabIndex={0} onClick={onUndo} onKeyDown={(e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); onUndo(); } }}>Desfazer preenchimento</a></>}
            </span>
            <span className="tg">{shown.tag ?? ''}</span>
          </>
        )}
      </div>

      <div className="cd"><div className="ch"><h4>Dados da startup</h4><span>Identificação e características do negócio</span></div>
        <div className="gr">
          <Field k="cnpj" wide label="A empresa tem CNPJ?" counter="Opcional" bad={isBad('cnpj')} hint="Sem CNPJ ainda? Deixe vazio; na etapa 2 pedimos o CPF do responsável." error="CNPJ inválido. Confira os números.">
            <div className={'in' + (loading ? ' ld' : '')}>
              <span className="ic" aria-hidden="true">#</span>
              {input('cnpj', { mask: maskCnpj, placeholder: '00.000.000/0000-00', inputMode: 'numeric', maxLength: 18, check: true, hint: true, error: true })}
              <button type="button" className="ib" id="bcnpj" disabled={loading} onClick={cnpj.run}>{loading ? 'Consultando…' : consulted ? 'Consultar de novo' : 'Consultar CNPJ'}</button>
            </div>
          </Field>
          <Field k="nome" label="Como a startup se chama?" required autoTag="AUTO" auto={a('nome')} bad={isBad('nome')} hint="Use o nome pelo qual a empresa é conhecida." error="Informe o nome da startup.">
            <div className="in">{input('nome', { placeholder: 'Nome conhecido no mercado', check: true, hint: true, error: true, autoComplete: 'organization' })}</div>
          </Field>
          <Field k="setor" label="Em qual setor a startup atua?" required autoTag="SUGERIDO" auto={a('setor')} bad={isBad('setor')} hint="Saúde ou Desenvolvimento tecnológico e inovação. O segmento é escolhido logo abaixo." error="Escolha o setor.">
            <div className="in">
              <select id={fid('setor')} data-k="setor" value={t.setor} onChange={on('setor')} onBlur={() => touch('setor')} aria-invalid={isBad('setor') || undefined} aria-describedby={describedBy('setor', true, true)}>
                <option value="">Selecione o setor</option>
                {SETORES.map((s) => <option key={s}>{s}</option>)}
              </select>
            </div>
          </Field>
        </div>
      </div>

      <div className="cd" id="cdRec"><div className="ch"><h4>Situação cadastral e dados da Receita</h4><span>{loading ? 'Consultando a Receita…' : reg ? 'BrasilAPI · dados da Receita (defasagem de até ~30 dias)' : 'Digite o CNPJ e preenchemos tudo automaticamente'}</span></div>
        <div className="sit">
          <span className={'sitb ' + situacaoClass(sit)} aria-label={reg ? 'Situação cadastral: ' + situacaoLabel(reg.status) : 'Situação cadastral não consultada'}><i aria-hidden="true" />{reg ? 'Situação: ' + situacaoLabel(reg.status) : 'Não consultada'}</span>
          <div className="m">
            {reg ? (
              <>
                {reg.statusDate && <>desde <b>{isoToBr(reg.statusDate)}</b> · </>}
                {reg.status !== 'ATIVA' && reg.statusReason && <>motivo: <b>{reg.statusReason.toLowerCase()}</b> · </>}
                consultado em {shortDateTime(reg.queriedAt)}
              </>
            ) : 'A situação aparece aqui assim que você digitar o CNPJ.'}
          </div>
          {reg && <button type="button" className="ib sc" id="bref" disabled={loading} onClick={cnpj.run}>Atualizar situação</button>}
        </div>
        <div className="gr g3">
          <Field k="razao" wide label="Razão social" autoTag="AUTO" auto={a('razao')}><div className="in">{input('razao', { maxLength: 160 })}</div></Field>
          <Field k="abertura" label="Data de abertura" autoTag="AUTO" auto={a('abertura')} bad={isBad('abertura')} error="Data inválida ou futura.">
            <div className="in">{input('abertura', { mask: maskDate, placeholder: 'dd/mm/aaaa', inputMode: 'numeric', maxLength: 10, check: true, error: true })}</div>
          </Field>
          <Field k="porte" label="Porte" autoTag="AUTO" auto={a('porte')}><div className="in">{input('porte', { maxLength: 60 })}</div></Field>
          <Field k="natureza" label="Natureza jurídica" autoTag="AUTO" auto={a('natureza')}><div className="in">{input('natureza', { maxLength: 120 })}</div></Field>
        </div>
      </div>

      <div className="cd" id="cdCad"><div className="ch"><h4>Endereço</h4><span>Preenchido por CNPJ ou CEP; você pode ajustar</span></div>
        <div className="gr g3">
          <Field k="cep" label="CEP" autoTag="AUTO" auto={a('cep')} bad={isBad('cep')} error="Informe um CEP com 8 dígitos.">
            <div className="in">
              {input('cep', { mask: maskCep, placeholder: '00000-000', inputMode: 'numeric', maxLength: 9, check: true, error: true, autoComplete: 'postal-code' })}
              <button type="button" className="ib sc" id="bcep" disabled={cepBusy} onClick={onCep}>{cepBusy ? '…' : 'Buscar'}</button>
            </div>
            {cepMessage && <div className="sg er" role="status">{cepMessage}</div>}
          </Field>
          <Field k="num" label="Número" autoTag="AUTO" auto={a('num')}><div className="in">{input('num', { placeholder: 'S/N', maxLength: 20 })}</div></Field>
          <Field k="comp" label="Complemento" autoTag="AUTO" auto={a('comp')}><div className="in">{input('comp', { placeholder: 'Sala, bloco…', maxLength: 120 })}</div></Field>
          <Field k="logr" wide label="Logradouro" autoTag="AUTO" auto={a('logr')}><div className="in">{input('logr', { placeholder: 'Rua, avenida…', maxLength: 160 })}</div></Field>
          <Field k="bairro" label="Bairro" autoTag="AUTO" auto={a('bairro')}><div className="in">{input('bairro', { maxLength: 100 })}</div></Field>
          <Field k="cidade" label="Cidade" required autoTag="AUTO" auto={a('cidade')} bad={isBad('cidade')} error="Informe a cidade.">
            <div className="in">{input('cidade', { maxLength: 80, check: true, error: true })}</div>
          </Field>
          <Field k="uf" label="UF" required autoTag="AUTO" auto={a('uf')} bad={isBad('uf')} error="UF inválida.">
            <div className="in">{input('uf', { mask: maskUf, maxLength: 2, check: true, error: true })}</div>
          </Field>
        </div>
      </div>

      <div className="cd"><div className="ch"><h4>Momento do negócio</h4><span>Obrigatório · não pode ser pulado</span></div>
        <div className="gr">
          <Field k="estagio" group wide label="A ideia já virou produto?" required bad={isBad('estagio')} error="Escolha em que momento está o produto.">
            <Chips name="estagio" options={ESTAGIOS} value={form.estagio} onChange={(v) => update({ estagio: form.estagio === v ? '' : v })} />
          </Field>
          <Field k="ano" label="Em que ano a empresa começou?" autoTag="AUTO" auto={a('ano')} bad={isBad('ano')} error="Ano inválido.">
            <div className="in">{input('ano', { mask: maskYear, placeholder: '2020', inputMode: 'numeric', maxLength: 4, check: true, error: true })}</div>
          </Field>
          <Field k="vende" group label="Para quem a empresa vende?" required bad={isBad('vende')} error="Escolha ao menos um público.">
            <Chips name="vende" multi options={PUBLICOS} value={form.vende} onChange={(v) => update({ vende: form.vende.includes(v) ? form.vende.filter((x) => x !== v) : PUBLICOS.map(([p]) => p).filter((p) => p === v || form.vende.includes(p)) })} />
          </Field>
        </div>
      </div>

      <div className="cd"><div className="ch"><h4>Solução e propósito</h4><span>Obrigatório · não pode ser pulado</span></div>
        <div className="gr">
          <Field k="grupo" label="Qual o segmento da empresa?" required bad={isBad('grupo')} error={t.setor ? 'Escolha o segmento dentro do setor escolhido.' : 'Escolha primeiro o setor.'}>
            <div className="in">
              <select id={fid('grupo')} data-k="grupo" value={t.grupo} onChange={on('grupo')} onBlur={() => touch('grupo')} aria-invalid={isBad('grupo') || undefined} aria-describedby={describedBy('grupo', false, true)}>
                <option value="">{t.setor ? 'Selecione o segmento' : 'Escolha o setor primeiro'}</option>
                {segmentosDoSetor(t.setor).map((g) => <option key={g}>{g}</option>)}
              </select>
            </div>
          </Field>
          <Field k="cliente" label="Quem usa o produto ou serviço?">
            <div className="in">
              <select id={fid('cliente')} data-k="cliente" value={t.cliente} onChange={on('cliente')}>
                <option value="">Selecione (opcional)</option>
                {CLIENTES.map((c) => <option key={c}>{c}</option>)}
              </select>
            </div>
          </Field>
          <Field k="faz" label="O que a empresa faz?" required counter={`${t.faz.length}/160`} bad={isBad('faz')} error="Descreva em pelo menos 10 caracteres.">
            <textarea id={fid('faz')} data-k="faz" maxLength={160} rows={3} placeholder="Em uma frase: o produto ou serviço." value={t.faz} onChange={on('faz')} onBlur={() => touch('faz')} aria-invalid={isBad('faz') || undefined} aria-describedby={describedBy('faz', false, true)} />
          </Field>
          <Field k="ajuda" label="Como ela ajuda o cliente?" required counter={`${t.ajuda.length}/160`} bad={isBad('ajuda')} error="Descreva em pelo menos 10 caracteres.">
            <textarea id={fid('ajuda')} data-k="ajuda" maxLength={160} rows={3} placeholder="Qual dificuldade o produto resolve." value={t.ajuda} onChange={on('ajuda')} onBlur={() => touch('ajuda')} aria-invalid={isBad('ajuda') || undefined} aria-describedby={describedBy('ajuda', false, true)} />
          </Field>
          <Field k="tec" wide label="Que tecnologia a empresa usa?">
            <div className="in">{input('tec', { placeholder: 'Aplicativo, equipamento ou processo de fabricação', maxLength: 300 })}</div>
          </Field>
        </div>
      </div>

      <div className="cd"><div className="ch"><h4>Identidade visual</h4><span>Marca da startup</span></div>
        <div className="logo">
          <div className="lg" id="lg" aria-hidden="true">{logo ? <img src={logo} alt="" /> : initial}</div>
          <div>
            <div className="chips">
              <button type="button" className="ib" id="blogo" onClick={() => file.current?.click()}>Enviar logo</button>
              {logo && <button type="button" className="ib sc" id="blogoX" onClick={() => { if (file.current) file.current.value = ''; onLogoRemove(); }}>Remover</button>}
            </div>
            <div className="h" style={{ marginTop: 8 }}>PNG, JPG ou SVG até 2 MB. Sem logo, usamos a inicial do nome. A logo serve de prévia agora e poderá ser enviada depois do cadastro.</div>
            <input ref={file} type="file" id="fl" accept="image/png,image/jpeg,image/svg+xml" hidden aria-label="Arquivo da logo" onChange={(e) => { const f = e.target.files?.[0]; if (f) onLogo(f); }} />
          </div>
        </div>
      </div>
    </section>
  );
}
