/** Etapa 4 · Revisão: cartão de resumo, 5 blocos com "Editar", pendências e confirmações. */
import type { ReactNode } from 'react';
import { isoToBr } from '../lib/masks';
import { situacaoClass, situacaoLabel } from '../lib/registry';
import { fieldOk, missingRequired, needCpf, REQUIRED } from '../lib/validation';
import type { AutoMap, CheckField, FormState, RegistrySnapshot, TextField } from '../types';

interface Props {
  form: FormState;
  auto: AutoMap;
  registry: RegistrySnapshot | null;
  logo: string | null;
  ciente: boolean;
  conf: boolean;
  submitError: string;
  onCiente: (v: boolean) => void;
  onConf: (v: boolean) => void;
  go: (step: number) => void;
}

const REQ_KEYS = new Set<string>(REQUIRED.map(([k]) => k));

export function ReviewStep({ form, auto, registry, logo, ciente, conf, submitError, onCiente, onConf, go }: Props) {
  const t = form.text;
  const miss = missingRequired(form);
  const nm = t.nome.trim() || 'Startup sem nome';
  const nOk = REQUIRED.length - miss.length;
  const pc = Math.round((nOk / REQUIRED.length) * 100);
  const reg = registry;
  const atencao = !!reg && reg.status !== 'ATIVA';
  const loc = [t.cidade.trim(), t.uf.trim()].filter(Boolean).join(' / ');

  const it = (label: string, k: string, v: string, o: { w?: boolean; tx?: boolean; html?: ReactNode } = {}) => {
    const has = !!v;
    const fromReceita = has && auto[k as TextField] === 'cnpj';
    const obrig = !has && REQ_KEYS.has(k);
    return (
      <div className={'it' + (o.w ? ' w' : '')} key={k}>
        <label>{label} {fromReceita && <span className="tg2">RECEITA</span>}{obrig && <span className="tg2 rq">OBRIGATÓRIO</span>}</label>
        <div className={has ? (o.tx ? 'tx' : '') : 'em'}>{has ? (o.html ?? v) : 'Não informado'}</div>
      </div>
    );
  };
  const block = (n: number, title: string, sub: string, step: number, body: ReactNode) => (
    <div className="rb">
      <header><i>{n}</i><h5>{title} <small>{sub}</small></h5><button type="button" onClick={() => go(step)} aria-label={`Editar ${title}`}>Editar</button></header>
      <div className="rg">{body}</div>
    </div>
  );
  const sit = reg ? `${situacaoLabel(reg.status)}${reg.statusDate ? ' desde ' + isoToBr(reg.statusDate) : ''}${reg.status !== 'ATIVA' && reg.statusReason ? ' · ' + reg.statusReason.toLowerCase() : ''}` : '';
  const ok = (k: CheckField) => fieldOk(k, form);

  return (
    <section className="ph on" data-p="3" aria-labelledby="asm-st3">
      <div className="th"><i>04</i><div><h3 id="asm-st3">Conferência final</h3><p>Revise tudo antes de cadastrar. Dá para editar qualquer bloco.</p></div></div>
      {submitError && <div className="snd" role="alert">{submitError}</div>}
      <div className={'pend' + (miss.length ? ' on' : '')} role={miss.length ? 'status' : undefined}>
        {miss.length > 0 && (
          <>
            <b>Faltam {miss.length} campo{miss.length > 1 ? 's' : ''} obrigatório{miss.length > 1 ? 's' : ''}:</b>{' '}
            {miss.map(([k, label, step]) => <a key={k} role="button" tabIndex={0} onClick={() => go(step)} onKeyDown={(e) => { if (e.key === 'Enter') go(step); }}>{label}</a>)}
          </>
        )}
      </div>
      <div id="rvb">
        <div className="rh">
          <div className="lg2">{logo ? <img src={logo} alt="" /> : nm[0].toUpperCase()}</div>
          <div className="tt">
            <h3>{nm}</h3>
            <div className="sb">{[t.setor, t.cnpj, loc].filter(Boolean).join(' · ') || 'Dados ainda não informados'}</div>
            <div className="bd2">
              {reg && <span className={situacaoClass(reg.status)}>Situação: {situacaoLabel(reg.status)}</span>}
              {form.estagio && <span>{form.estagio}</span>}
              <span>Prioridade {form.prio.toLowerCase()}</span>
            </div>
          </div>
          <div className="pg"><b>{pc}%</b>{miss.length ? `faltam ${miss.length} obrigatório${miss.length > 1 ? 's' : ''}` : 'pronto para criar'}</div>
        </div>
        {block(1, 'Empresa', 'Identificação e Receita', 0, <>
          {it('Nome da startup', 'nome', ok('nome') ? t.nome.trim() : '')}
          {it('Setor de atuação', 'setor', t.setor)}
          {it('CNPJ', 'cnpj', t.cnpj)}
          {it('Situação cadastral', 'sit', sit)}
          {it('Razão social', 'razao', t.razao.trim(), { w: true })}
          {it('Data de abertura', 'abertura', t.abertura)}
          {it('Porte', 'porte', t.porte.trim())}
          {it('Natureza jurídica', 'natureza', t.natureza.trim(), { w: true })}
          {it('Logo', 'logo', logo ? 'Prévia (envio depois do cadastro)' : '')}
        </>)}
        {block(2, 'Endereço', 'Localização da empresa', 0, <>
          {it('CEP', 'cep', t.cep)}
          {it('Cidade / UF', 'cidade', ok('cidade') && ok('uf') ? loc : '')}
          {it('Logradouro', 'logr', [t.logr.trim(), t.num.trim()].filter(Boolean).join(', '), { w: true })}
          {it('Bairro', 'bairro', t.bairro.trim())}
          {it('Complemento', 'comp', t.comp.trim())}
        </>)}
        {block(3, 'Negócio e solução', 'Momento, público e proposta', 0, <>
          {it('Momento do produto', 'estagio', form.estagio)}
          {it('Ano de início', 'ano', t.ano)}
          {it('Para quem vende', 'vende', form.vende.join(', '), { html: <div className="chp">{form.vende.map((v) => <span key={v}>{v}</span>)}</div> })}
          {it('Segmento da empresa', 'grupo', t.grupo)}
          {it('Quem usa', 'cliente', t.cliente)}
          {it('Tecnologia', 'tec', t.tec.trim())}
          {it('O que a empresa faz', 'faz', ok('faz') ? t.faz.trim() : '', { w: true, tx: true })}
          {it('Como ajuda o cliente', 'ajuda', ok('ajuda') ? t.ajuda.trim() : '', { w: true, tx: true })}
        </>)}
        {block(4, 'Contato', 'Quem a equipe vai procurar', 1, <>
          {it('Responsável', 'rnome', ok('rnome') ? t.rnome.trim() : '')}
          {it('Cargo', 'cargo', t.cargo.trim())}
          {it('E-mail', 'email', ok('email') ? t.email.trim() : '')}
          {it('Telefone / WhatsApp', 'tel', ok('tel') ? t.tel : '')}
          {needCpf(form) && it('CPF', 'cpf', t.cpf)}
          {it('Decide pela empresa', 'decide', form.decide)}
          {it('Site ou LinkedIn', 'site', t.site.trim(), { w: true })}
          {it('Contato preferido', 'canal', form.canal)}
          {it('Melhor horário', 'hora', form.hora)}
        </>)}
        {block(5, 'Prioridade e observações', 'Uso interno', 2, <>
          {it('Prioridade', 'prio', form.prio)}
          {it('Observação interna', 'obs', t.obs.trim(), { w: true, tx: true })}
        </>)}
      </div>
      {atencao && reg && (
        <label className="cfk" id="cienteL" style={{ marginBottom: 12, borderColor: 'var(--rd)' }}>
          <input type="checkbox" id="ciente" checked={ciente} onChange={(e) => onCiente(e.target.checked)} />
          <span>Estou ciente de que a empresa está {situacaoLabel(reg.status)} na Receita e quero criar mesmo assim.</span>
        </label>
      )}
      <label className="cfk">
        <input type="checkbox" id="conf" checked={conf} onChange={(e) => onConf(e.target.checked)} />
        <span>Conferi os dados e quero cadastrar esta startup no Dash Empresas.</span>
      </label>
    </section>
  );
}
