/**
 * Detalhe da empresa (layout V4). Dados reais:
 *  - lista (/api/startups): origem, documento, contatos, protocolos, etapas e resultado aprovado;
 *  - análise (GET /api/analyses/{id}): cadastro completo, consulta à Receita, documentos e a N1 (preTriage);
 *  - formulário de origem (childEvidence + /api/filho/diagnosticos) para empresas do Diagnóstico;
 *  - diagnóstico de origem congelado no encaminhamento (onboarding.childOrigin), só para quem lê a captação.
 */
import { useEffect, useState, type CSSProperties, type ReactNode } from 'react';
import { iniciais } from '../../diagnosis/painel/formato';
import { Resultado } from '../../diagnosis/painel/Elegibilidade';
import {
  CAMPOS_RECEITA, ORIGEM, STATUS, dataCivil, datasEtapas, diasNaEtapa, fone, meioDeEntrada, n1DeTriagem, pendenciasEmpresa,
  protocoloDe, resultadoTriagem, triagemConcluida, type N1,
} from '../empresa';
import { PHASE_PROTOCOLS, type PhaseProtocolKey } from '../../../../../shared/phase-protocols.mjs';
import { dataCurta } from '../jornada';
import { BotaoAcao, COR_ETAPA, FaixaOrigem, Protocolo, Ring, StepperCircular, plural } from './componentes';
import { linkCentral } from './modais';
import { OrigemDiagnostico, type ChildOrigin } from './OrigemDiagnostico';
import { ProtocolosEmpresa } from './ProtocolosEmpresa';
import { ETAPAS_DETALHE, GRUPOS_N1, acaoDaEtapa, etapaDe, historico, pctN1, type AcaoEtapa, type LinhaEmpresa } from './modelo';
import type { useEmpresas } from './useEmpresas';

type Ops = ReturnType<typeof useEmpresas>;
const css = (v: Record<string, string | number>) => v as CSSProperties;
const valor = (v: unknown): string => (v == null || v === '' ? '' : Array.isArray(v) ? v.map(valor).filter(Boolean).join(', ') : typeof v === 'object' ? '' : typeof v === 'boolean' ? (v ? 'Sim' : 'Não') : String(v));
const TIPO_DOC: Record<string, string> = { CONSTITUICAO: 'Ato de constituição', VINCULO: 'Vínculo do responsável', CNPJ: 'Comprovante de CNPJ', OUTRO: 'Outro documento' };
const SITUACAO_DOC: Record<string, string> = { VALIDADO: 'Validado', PENDENTE: 'Pendente de conferência', REJEITADO: 'Rejeitado', VENCIDO: 'Vencido' };
const ROTULO_S1: Record<string, string> = { organizacao: 'Organização', responsavel: 'Responsável', setor: 'Setor', porte: 'Porte', cidade: 'Cidade', uf: 'UF', estagio: 'Estágio', cargo: 'Cargo', site: 'Site', fundacao: 'Fundação', colaboradores: 'Colaboradores' };
const humano = (k: string) => ROTULO_S1[k] ?? k.replace(/[_-]+/g, ' ').replace(/^./, (c) => c.toUpperCase());
const corN = (p: number) => (p === 100 ? '#14574B' : p > 0 ? '#D97706' : '#DC4A26');

/** Grade de pares rótulo/valor (vazios ficam de fora). */
function Kvg({ pares, cls = '' }: { pares: Array<[string, ReactNode, boolean?]>; cls?: string }) {
  const com = pares.filter(([, v]) => v !== '' && v != null);
  if (!com.length) return <p className="sub">Não informado.</p>;
  return <div className={`kvg ${cls}`}>{com.map(([k, v, w]) => <div key={k} className={w ? 'w2' : ''}><small>{k}</small><b>{v}</b></div>)}</div>;
}
function Quadro({ titulo, sub, cor, direita, children, id, estilo }: { titulo: ReactNode; sub?: string; cor: string; direita?: ReactNode; children: ReactNode; id: string; estilo?: CSSProperties }) {
  return (
    <section className="qd" style={{ ...css({ '--a': cor }), ...estilo }} aria-labelledby={id}>
      <div className="qh"><div><h2 id={id}>{titulo}</h2>{sub && <p>{sub}</p>}</div>{direita}</div>
      {children}
    </section>
  );
}

export function EmpresaDetalhe({ l, ops, podeAnalise, podeCaptacao, pode, agir, fechar, onAtualizar, avisar }: {
  l: LinhaEmpresa; ops: Ops; podeAnalise: boolean; podeCaptacao: boolean; pode: (permissao: string) => boolean; agir: (a: AcaoEtapa) => void; fechar: () => void;
  onAtualizar?: () => void; avisar?: (texto: string) => void;
}) {
  const { e, origem, status } = l;
  const [analise, setAnalise] = useState<any>(null);
  const [form, setForm] = useState<{ det: any; evid: any } | null>(null);
  const [aviso, setAviso] = useState<string | null>(null);

  useEffect(() => { window.scrollTo?.({ top: 0 }); }, [e.id]);
  useEffect(() => {
    const esc = (ev: KeyboardEvent) => { if (ev.key === 'Escape' && !document.querySelector('.mdl')) fechar(); };
    window.addEventListener('keydown', esc);
    return () => window.removeEventListener('keydown', esc);
  }, [fechar]);
  useEffect(() => {
    if (!e.analysisId || !podeAnalise) return;
    let vivo = true;
    (async () => {
      try {
        const a = await ops.lerAnalise(e.analysisId!);
        if (vivo) setAnalise(a);
        if (origem === 'FORMULARIO' && podeCaptacao) { const f = await ops.lerFormulario(e.analysisId!); if (vivo) setForm(f); }
      } catch (err) { if (vivo && (err as { name?: string } | null)?.name !== 'AbortError') setAviso('Não foi possível carregar todos os dados da empresa.'); }
    })();
    return () => { vivo = false; };
  }, [ops, e.analysisId, origem, podeAnalise, podeCaptacao]);

  const perfil = analise?.onboarding || {};
  const reg = perfil.registry || {};
  const n1: N1 = perfil.preTriage ? n1DeTriagem(perfil.preTriage) : l.n1;
  const linha = { ...l, n1: triagemConcluida(status) ? l.n1 : n1 };
  const p = pctN1(linha);
  const st = STATUS[status], et = etapaDe(status);
  const pend = pendenciasEmpresa(e, n1, podeAnalise);
  const res = resultadoTriagem(e);
  const dias = diasNaEtapa(e, status);
  const datas = datasEtapas(e);
  const tri = protocoloDe(e, 'TRIAGEM');
  const codigosUnicos = new Set([...(e.stageEntries || []).map((x) => x.protocol), ...(e.phaseProtocols || []).map((x) => x.protocol)]);
  const fasesUnicas = [...new Set([...(e.stageEntries || []).map((x) => x.stage), ...(e.phaseProtocols || []).map((x) => x.phase)])];
  const resumoFases = fasesUnicas.map((k) => PHASE_PROTOCOLS[k as PhaseProtocolKey]?.label || k).join(' · ');
  const hist = historico(e);
  const evid: any[] = Array.isArray(perfil.evidence) ? perfil.evidence.filter((x: any) => !x.archivedAt) : [];
  const acao = acaoDaEtapa(l);
  const concluida = triagemConcluida(status);
  // Checklist: as conferências reais do servidor, agrupadas como no triage-3.
  const grupos = GRUPOS_N1.map((g) => ({ ...g, itens: n1.checks.filter((c) => g.codigos.includes(c.code)) })).filter((g) => g.itens.length);
  const tot = n1.checks.length, okN = n1.checks.filter((c) => c.ok).length, pc = tot ? Math.round((okN / tot) * 100) : (concluida ? 100 : 0);
  const pendC = pend.length ? '#D97706' : '#14574B';
  const sub = (i: number): ReactNode => {
    if (i + 1 === et.numero && status !== 'ACOMPANHAMENTO') return i === 0 ? 'Aguardando decisão' : i === 1 ? 'Em triagem' : i === 3 ? 'Em avaliação pela DISEC' : i === 4 ? 'Aguardando confirmação' : i === 5 ? 'Aguardando publicação' : 'Decidir acompanhamento';
    if (i >= et.concluidas) return i === 6 ? 'Não enviada' : 'Pendente';
    if (i === 1 && tri) return <>{tri.protocol}<br />{dataCurta(tri.createdAt)}</>;
    return datas[i] ? dataCurta(datas[i]) : 'Concluída';
  };
  const link = (v: string) => <a href={/^https?:\/\//.test(v) ? v : `https://${v}`} target="_blank" rel="noreferrer noopener">{v}</a>;
  const s1 = form?.det?.etapas?.['1']?.dados || {};
  const ident = form?.det?.identificacao || {};

  return (
    <div className="ev4 det" data-empresa={e.id}>
      <nav className="back" aria-label="Navegação do detalhe">
        <button type="button" className="bk" onClick={fechar}>← Voltar para Empresas</button>
        <span className="crumb">Dash Geral / Empresas / <b>{e.name}</b></span>
      </nav>

      <header className="dh">
        <FaixaOrigem l={l} />
        <div className="bd">
          <div>
            <div className="who"><span className="av" aria-hidden="true">{iniciais(e.name || '?')}</span><div><h2 id="dxPerfil">{e.name}</h2><p>{[reg.legalName || perfil.legalName, e.sector, e.city].filter(Boolean).join(' · ') || '—'}</p></div></div>
            <div className="cp">
              <div><small>{e.documentType === 'CPF' ? 'CPF' : 'CNPJ'}</small><b>{e.document || (e.documentType ? '—' : 'não cadastrado')}</b></div>
              <div><small>E-MAIL</small><b>{e.contactEmail || 'não informado'}</b></div>
              <div><small>TELEFONE</small><b>{fone(e.contactPhone) || 'não informado'}</b></div>
              {e.contactName && <div><small>CONTATO</small><b>{e.contactName}</b></div>}
            </div>
          </div>
          <div className="rg">
            <Ring pct={p} cor={p >= 100 ? '#7FD4BD' : '#F5A524'} rotulo="N1" />
            <b className={`t${p >= 100 ? '' : ' w'}`}>{p >= 100 ? 'Triagem concluída ✓' : status === 'CADASTRADA' ? 'Triagem não iniciada' : 'Triagem inicial'}</b>
            <span>{e.analysisId ? `Central de Análise: ${concluida ? 'Em análise' : 'Em triagem'}` : 'Sem análise aberta'}</span>
          </div>
        </div>
        <div className="row2">
          <div className="cur" style={css({ '--c': COR_ETAPA[status] })}>
            <small>ETAPA ATUAL · {et.numero} DE 7</small><b>{st.rotulo}</b>
            <span>{st.ajuda}{dias != null ? ` · ${dias === 0 ? 'desde hoje' : `há ${plural(dias, 'dia', 'dias')}`}` : ''}</span>
          </div>
          <Protocolo l={l} escuro />
          <div className="acts">
            <BotaoAcao acao={acao} nome={e.name} pode={pode} abrir={agir} />
            {e.analysisId && <a className="btn" href={linkCentral(e.id)} target="_top">Central de Análise ↗</a>}
            <a className="btn" href={`/#acompanhamento-empresarial?empresa=${encodeURIComponent(e.id)}`} target="_top">Acompanhamento 360° ↗</a>
            {origem === 'FORMULARIO' && <button type="button" className="btn" onClick={() => document.getElementById('ev4-form')?.scrollIntoView({ behavior: 'smooth', block: 'start' })}>Diagnóstico de origem ↓</button>}
          </div>
        </div>
      </header>

      {aviso && <div className="notice err" role="alert">{aviso}</div>}
      <section className="card pad" style={{ marginTop: 16 }} aria-label="Jornada da empresa em 7 etapas">
        <StepperCircular status={status} rotulos={ETAPAS_DETALHE} sub={sub} grande />
      </section>

      <div className="kqs">
        <div className="kq" style={css({ '--a': '#14574B' })}><small>Conferências</small><b>{okN}<em>/{tot || '—'}</em></b><span>{tot ? `${pc}% concluídas` : 'checklist indisponível'}</span><div className="bar"><i style={{ width: `${pc}%` }} /></div></div>
        <div className="kq" style={css({ '--a': pendC })}><small>Pendências</small><b>{pend.length}</b><span>{pend.length ? pend[0].rotulo : 'nada em aberto'}</span></div>
        <div className="kq" style={css({ '--a': '#2F9B83' })}><small>Etapa atual</small><b>{et.numero}<em>/7</em></b><span>{st.curto}</span></div>
        <button
          type="button"
          className="kq kq-btn"
          style={css({ '--a': '#1F7A66' })}
          onClick={() => document.getElementById('ev4-q-protocolos')?.scrollIntoView({ behavior: 'smooth', block: 'start' })}
        >
          <small>Protocolos</small>
          <b>{codigosUnicos.size}</b>
          <span>{codigosUnicos.size ? resumoFases : 'a gerar nas fases'}</span>
        </button>
        <div className="kq" style={css({ '--a': '#0E3A34' })}><small>Resultado DISEC</small><b>{res?.nota ?? '—'}</b><span>{res ? `${res.maturidade ?? '—'} · ${res.trilha || '—'}` : 'Nota · Maturidade · Trilha'}</span></div>
      </div>

      <div className="tri">
        <Quadro id="ev4-q-conf" titulo="Análise das conferências" sub={concluida ? 'Estado atual das conferências da N1 (a triagem já foi concluída na Central).' : status === 'CADASTRADA' ? 'Prévia: a N1 só começa depois da liberação para a triagem.' : 'Quanto da triagem inicial (N1) já foi conferido.'} cor="#14574B">
          {!podeAnalise ? <p className="sub">Disponível para quem pode ler a análise da empresa.</p> : !tot ? <p className="sub">{analise ? 'Checklist indisponível.' : e.analysisId ? 'Carregando o checklist…' : 'Empresa sem análise aberta.'}</p> : <>
            <div className="an">
              <span className="donut" role="img" aria-label={`${pc}% das conferências`} style={css({ '--p': pc, '--rc': corN(pc) })}><b>{pc}%</b><small>{okN} de {tot}</small></span>
              <div className="gbs">{grupos.map((g) => { const k = g.itens.filter((c) => c.ok).length, q = Math.round((k / g.itens.length) * 100); return <div key={g.titulo} className="gb"><div className="gt"><b style={{ color: g.cor }}>{g.titulo}</b><span>{k} de {g.itens.length}</span></div><div className="bar"><i style={{ width: `${q}%`, background: corN(q) }} /></div></div>; })}</div>
            </div>
            <div className="sumr"><div><small>Conferidas</small><b style={{ color: '#14574B' }}>{okN}</b></div><div><small>Pendentes</small><b style={{ color: '#D97706' }}>{tot - okN}</b></div><div><small>Total</small><b>{tot}</b></div></div>
          </>}
        </Quadro>
        <Quadro id="ev4-q-pend" titulo={`Pendências (${pend.length})`} sub="O que falta para a empresa andar." cor={pendC}>
          {pend.length ? <>
            <div className="pdq"><b>{pend.length}</b><span>{plural(pend.length, 'pendência registrada', 'pendências registradas')}</span></div>
            <ul className="nx">{pend.map((x) => <li key={x.rotulo} className={x.bloqueia ? 'bl' : ''}>{x.rotulo}{x.bloqueia ? ' (bloqueante)' : ''}</li>)}{!concluida && status !== 'CADASTRADA' && n1.nextActions.slice(0, 4).map((t) => <li key={t}>{t}</li>)}</ul>
          </> : <div className="okbox">✓ Sem pendências em aberto</div>}
        </Quadro>
        <Quadro id="ev4-q-res" titulo="Resultado e histórico" sub="Resultado DISEC e marcos da análise." cor="#0E3A34"
          direita={<button type="button" className="btn" onClick={() => document.getElementById('ev4-q-protocolos')?.scrollIntoView({ behavior: 'smooth', block: 'start' })}>Protocolos ({codigosUnicos.size}) ↓</button>}>
          <div className="rs"><div><small>NOTA</small><b>{res?.nota ?? '—'}</b></div><div><small>MATURIDADE</small><b>{res?.maturidade ?? '—'}</b></div><div><small>TRILHA</small><b className={res?.trilha ? 'txt' : ''}>{res?.trilha || '—'}</b></div></div>
          {hist.length ? hist.map((h) => <div key={`${h.tipo}${h.quando}`} className={`lib${h.excecao || /^\[Exceção/.test(h.justificativa) ? ' exc' : ''}`}><b>{h.tipo} · {h.de} → {h.para}{/^\[Exceção/.test(h.justificativa) ? ' (exceção)' : ''}</b><span>{dataCurta(h.quando)} · {h.responsavel}</span><div>{h.justificativa}</div></div>)
            : <div className="pr" style={{ color: 'var(--muted)' }}>Nenhuma movimentação registrada ainda.</div>}
        </Quadro>
      </div>

      <ProtocolosEmpresa
        l={l}
        ops={ops}
        pode={pode}
        onProtocoloCriado={(prot) => {
          avisar?.(`${e.name}: protocolo ${prot.protocol} salvo no perfil`);
          onAtualizar?.();
        }}
      />

      <Quadro id="ev4-q-check" titulo="Checklist de conferências" sub="Verde = conferido · laranja = pendente." cor="#1F7A66" estilo={{ marginTop: 14 }}
        direita={e.analysisId ? <a className="btn" href={linkCentral(e.id)} target="_top">Conferir na Central ↗</a> : undefined}>
        {grupos.length
          ? <div className="gqs">{grupos.map((g) => <div key={g.titulo} className="gq" style={css({ '--a': g.cor })}><h4>{g.titulo}</h4><ul>{g.itens.map((c) => <li key={c.code} className={c.ok ? 'ok' : 'no'}><i aria-hidden="true">{c.ok ? '✓' : '!'}</i>{c.label}<span className="sr">{c.ok ? ' (conferido)' : ' (pendente)'}</span></li>)}</ul></div>)}</div>
          : <p className="sub">{!podeAnalise ? 'Disponível para quem pode ler a análise da empresa.' : n1.status === 'SEM_DADOS' ? 'Sem cadastro legal (CNPJ ou CPF), não há o que conferir.' : 'Checklist indisponível.'}</p>}
      </Quadro>

      <div className="two">
        <div className="col">
          <Quadro id="ev4-q-ori" titulo="Origem e documentos" sub={ORIGEM[origem].como} cor="#1F7A66">
            <Kvg cls="b c3" pares={[
              ['Origem', <span className="pill" style={css({ '--c': '#14574B' })}>{ORIGEM[origem].rotulo}</span>],
              ['Meio de entrada', meioDeEntrada(e)],
              ['Cadastrada em', dataCurta(e.registeredAt || e.createdAt)],
              ['Cadastrada por', e.registeredByName || ''],
              ['Documento legal', e.documentType ? `${e.documentType} ${e.document || analise?.legalIdentity?.masked || ''}` : 'Não cadastrado'],
              ['Consulta à Receita', reg.status ? `${reg.status}${reg.queriedAt ? ` · ${dataCurta(reg.queriedAt)}` : ''}` : e.documentType === 'CNPJ' ? (analise ? 'Não consultada' : '') : e.documentType ? 'Não se aplica (CPF)' : ''],
              ['Campanha', e.campaignOrigin || ''],
              ['Justificativa do encaminhamento', origem === 'FORMULARIO' ? valor(perfil.intakeNotes) : '', true],
            ]} />
            {evid.length > 0
              ? <ul className="ck">{evid.map((x) => <li key={x.id} className={x.status === 'VALIDADO' ? 'ok' : 'no'}><i aria-hidden="true">{x.status === 'VALIDADO' ? '✓' : '!'}</i><span><b>{TIPO_DOC[x.type] || x.type || 'Documento'}</b> · {x.title || x.reference || '—'}{x.validUntil ? ` · válido até ${dataCivil(x.validUntil)}` : ''} · {SITUACAO_DOC[x.status] || x.status || '—'}</span></li>)}</ul>
              : podeAnalise && analise && <div className="note">Nenhum documento comprobatório registrado ainda (ato de constituição, vínculo do responsável).</div>}
            {origem === 'FORMULARIO' && form && !form.det && <div className="note verde">Formulário de origem indisponível: o diagnóstico precisa estar concluído e vinculado à empresa.</div>}
          </Quadro>
          <Quadro id="ev4-q-resp" titulo="Responsável e contato" cor="#2F9B83">
            <Kvg cls="b c2" pares={[
              ['Nome', e.contactName || valor(perfil.contactName)], ['Cargo', valor(perfil.contactRole)], ['Telefone', fone(e.contactPhone || perfil.phone)],
              ['Canal preferido', valor(perfil.preferredChannel)], ['Responsável na análise', e.assignedName || ''], ['E-mail', e.contactEmail || valor(perfil.email), true],
            ]} />
          </Quadro>
        </div>
        <div className="col">
          <Quadro id="ev4-q-cad" titulo={origem === 'FORMULARIO' ? 'Dados gravados no encaminhamento' : 'Dados do cadastro'} sub="Empresa" cor="#14574B">
            {!podeAnalise ? <p className="sub">Os dados do cadastro aparecem para quem pode ler a análise da empresa.</p> : !analise ? <p className="sub">{e.analysisId ? 'Carregando os dados do cadastro…' : 'Empresa sem análise aberta: não há dados de cadastro vinculados.'}</p> : (
              <Kvg cls="g c2" pares={[
                ['Razão social', valor(perfil.legalName || reg.legalName), true], ['Site', perfil.website ? link(perfil.website) : ''], ['Estágio', valor(perfil.stage)],
                ['Fundação', dataCivil(perfil.foundationDate) || valor(perfil.foundationYear)], ['UF / CEP', [perfil.state, perfil.postalCode].filter(Boolean).join(' · ')], ['Endereço', valor(perfil.address), true],
              ]} />
            )}
          </Quadro>
          <Quadro id="ev4-q-neg" titulo="Negócio e entrada" cor="#0E3A34">
            {!podeAnalise || !analise ? <p className="sub">{!podeAnalise ? 'Disponível para quem pode ler a análise da empresa.' : 'Carregando…'}</p> : (
              <Kvg cls="p" pares={[
                ['Solução', valor(perfil.summary), true], ['Problema', valor(perfil.problemStatement), true], ['Mercado / público', valor(perfil.market)],
                ['Modelo de negócio', valor(perfil.businessModel)], ['Principal necessidade', valor(perfil.primaryNeed)], ['Justificativa', valor(perfil.intakeNotes) || 'Não informado.', true],
              ]} />
            )}
          </Quadro>
        </div>
      </div>

      {Object.keys(reg).length > 0 && (
        <Quadro id="ev4-q-receita" titulo="Consulta à Receita (CNPJ)" cor="#14574B" estilo={{ marginTop: 14 }}>
          <Kvg cls="g" pares={CAMPOS_RECEITA.map(([k, r]) => [r, k === 'queriedAt' ? dataCurta(reg[k]) : k === 'foundationDate' ? dataCivil(reg[k]) : valor(reg[k])] as [string, string])} />
        </Quadro>
      )}

      {podeCaptacao && perfil.childOrigin && <OrigemDiagnostico o={perfil.childOrigin as ChildOrigin} comRespostas={!form?.det} />}

      {origem === 'FORMULARIO' && (
        <section id="ev4-form" className="qd" style={{ ...css({ '--a': '#0B73A8' }), marginTop: 14 }} aria-labelledby="ev4-q-form">
          <div className="qh"><div><h2 id="ev4-q-form">Respostas do formulário (Diagnóstico)</h2><p>O diagnóstico original, como a empresa respondeu.</p></div></div>
          {!podeCaptacao ? <p className="sub">Sua sessão não pode ler o formulário de origem.</p>
            : !form ? <p className="sub">Carregando o formulário…</p>
              : !form.det ? <p className="sub">Formulário de origem indisponível (o diagnóstico precisa estar concluído e vinculado a esta empresa).</p>
                : <>
                  <Kvg cls="b" pares={[['Organização', valor(ident.organizacao)], ['Respondente', valor(ident.nome)], ['E-mail', valor(ident.email)], ['Telefone', fone(ident.telefone)],
                    ...Object.entries(s1).filter(([k]) => !['organizacao', 'nome', 'email', 'telefone', 'aceite_termo', 'declaracao_veracidade'].includes(k)).map(([k, v]) => [humano(k), valor(v)] as [string, string])]} />
                  <Resultado det={form.det} etapa={Number(form.det?.etapa) || 5} comRespostas />
                </>}
        </section>
      )}
    </div>
  );
}
