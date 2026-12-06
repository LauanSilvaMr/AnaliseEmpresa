/**
 * Perfil da empresa no Dash Geral (página inteira): de onde veio, como chegou, documentos de origem,
 * conferência de documentos, pendências, protocolos de cada passagem e todos os dados do cadastro.
 *  - Listagem (/api/startups): origem, documento, contatos, protocolos, resultado aprovado.
 *  - Análise (GET /api/analyses/{id}): cadastro completo, consulta à Receita, documentos e a N1 (preTriage).
 *  - Formulário: diagnóstico original (GET /api/disec/analyses/{id} → childEvidence; GET /api/filho/diagnosticos/…).
 * Cada passagem de etapa é feita pelo modal de protocolo; nada aqui altera a análise.
 */
import { useEffect, useState, type ReactNode } from 'react';
import { iniciais, lerJson } from '../diagnosis/painel/formato';
import { Resultado } from '../diagnosis/painel/Elegibilidade';
import {
  CAMPOS_RECEITA, GRUPOS_CADASTRO, ORIGEM, STATUS, dataCivil, fone, meioDeEntrada, n1DeTriagem, pendenciasEmpresa, progressoN1, protocoloDe, resultadoTriagem,
  type N1, type Passagem,
} from './empresa';
import { N1Selo, textoTriagem, type LinhaEmpresa } from './EmpresasCards';
import { Comprovante, ETAPA_ROTULO } from './ProtocoloModal';
import { dataCurta, etapaEmpresa, rotuloEtapa, type ProtocoloEtapa } from './jornada';

type Api = (path: string, init?: RequestInit) => Promise<Response>;
const ROTULO_S1: Record<string, string> = {
  organizacao: 'Organização', responsavel: 'Responsável', nome: 'Nome', email: 'E-mail', telefone: 'Telefone', setor: 'Setor', tipo: 'Tipo',
  porte: 'Porte', cidade: 'Cidade', uf: 'UF', estagio: 'Estágio', cargo: 'Cargo', site: 'Site', fundacao: 'Fundação', colaboradores: 'Colaboradores', tempo: 'Tempo de atuação',
};
const humano = (k: string) => ROTULO_S1[k] ?? k.replace(/[_-]+/g, ' ').replace(/^./, (c) => c.toUpperCase());
const valor = (v: unknown): string => (v == null || v === '' ? '' : Array.isArray(v) ? v.map(valor).filter(Boolean).join(', ') : typeof v === 'object' ? '' : typeof v === 'boolean' ? (v ? 'Sim' : 'Não') : String(v));
const SITUACAO_DOC: Record<string, string> = { VALIDADO: 'Validado', PENDENTE: 'Pendente de conferência', REJEITADO: 'Rejeitado', VENCIDO: 'Vencido' };
const TIPO_DOC: Record<string, string> = { CONSTITUICAO: 'Ato de constituição', VINCULO: 'Vínculo do responsável', CNPJ: 'Comprovante de CNPJ', OUTRO: 'Outro documento' };

function Dados({ pares, vazio = 'Nenhum dado informado.' }: { pares: Array<[string, ReactNode]>; vazio?: string }) {
  const com = pares.filter(([, v]) => v !== '' && v != null);
  if (!com.length) return <p className="sub" style={{ margin: 0 }}>{vazio}</p>;
  return <div className="dx-dados">{com.map(([k, v]) => <div key={k} className="dx-kv"><span>{k}</span><b>{v}</b></div>)}</div>;
}
const Bloco = ({ titulo, sub, children, id }: { titulo: ReactNode; sub?: string; children: ReactNode; id: string }) => (
  <section className="blk dx-blk" aria-labelledby={id}>
    <div><h3 id={id}>{titulo}</h3>{sub && <p className="sub" style={{ margin: '2px 0 0' }}>{sub}</p>}</div>
    {children}
  </section>
);

/** As quatro etapas do fluxo do Dash Geral, cada uma com a prova (protocolo ou resultado) que a sustenta. */
function Fluxo({ l }: { l: LinhaEmpresa }) {
  const { e, status } = l;
  const tri = protocoloDe(e, 'TRIAGEM'), aco = protocoloDe(e, 'ACOMPANHAMENTO'), res = resultadoTriagem(e);
  const passos: Array<{ rotulo: string; feito: boolean; info: string }> = [
    { rotulo: 'Cadastrada no sistema', feito: true, info: `${dataCurta(e.registeredAt || e.createdAt)}${e.registeredByName ? ` · ${e.registeredByName}` : ''}` },
    { rotulo: 'Triagem', feito: !!tri || status !== 'CADASTRADA', info: tri ? `${tri.protocol} · ${dataCurta(tri.createdAt)}` : status === 'CADASTRADA' ? 'Aguardando decisão' : 'Sem protocolo (anterior ao Dash Geral)' },
    { rotulo: 'Triagem concluída', feito: !!res, info: res ? `Nota ${res.nota ?? '—'} · ${res.trilha || '—'}` : status === 'REPROVADA' ? 'Reprovada' : 'Nota, maturidade e trilha pendentes' },
    { rotulo: 'Acompanhamento', feito: !!aco, info: aco ? `${aco.protocol} · ${dataCurta(aco.createdAt)}` : 'Não enviada' },
  ];
  const atual = passos.findIndex((p) => !p.feito);
  return (
    <ol className="dx-fluxo" aria-label="Fluxo da empresa no Dash Geral">
      {passos.map((p, i) => (
        <li key={p.rotulo} className={p.feito ? 'done' : i === atual ? 'now' : ''}>
          <i>{p.feito ? '✓' : i + 1}</i>
          <div><b>{p.rotulo}</b><small>{p.info}</small></div>
        </li>
      ))}
    </ol>
  );
}

export function PerfilEmpresa({ api, linha: l, podeAnalise, podeCaptacao, podePassar, passar, fechar }: {
  api: Api; linha: LinhaEmpresa; podeAnalise: boolean; podeCaptacao: boolean;
  podePassar: (p: Passagem) => boolean; passar: (p: Passagem) => void; fechar: () => void;
}) {
  const { e, origem, status, passagem } = l;
  const [analise, setAnalise] = useState<any>(null);
  const [form, setForm] = useState<{ det: any; evid: any } | null>(null);
  const [aviso, setAviso] = useState<string | null>(null);
  const [imprimir, setImprimir] = useState<string | null>(null);

  useEffect(() => { window.scrollTo?.({ top: 0 }); }, [e.id]);
  useEffect(() => {
    const esc = (ev: KeyboardEvent) => { if (ev.key === 'Escape' && !document.querySelector('.dx-protocolo')) fechar(); };
    window.addEventListener('keydown', esc);
    return () => window.removeEventListener('keydown', esc);
  }, [fechar]);
  useEffect(() => {
    if (!imprimir) return;
    const t = window.setTimeout(() => { window.print(); setImprimir(null); }, 50);
    return () => window.clearTimeout(t);
  }, [imprimir]);

  useEffect(() => {
    if (!e.analysisId || !podeAnalise) return;
    let vivo = true;
    (async () => {
      try {
        const r = await api(`/api/analyses/${encodeURIComponent(e.analysisId!)}`);
        if (vivo && r.ok) setAnalise(await lerJson(r));
        if (origem !== 'FORMULARIO' || !podeCaptacao) return;
        const d = await api(`/api/disec/analyses/${encodeURIComponent(e.analysisId!)}`);
        const dj = d.ok ? await lerJson(d) : null;
        const evid = Array.isArray(dj?.childEvidence) ? dj.childEvidence[0] : null;
        if (!evid?.instanceId || !evid?.personId) { if (vivo) setForm({ det: null, evid: null }); return; }
        const f = await api(`/api/filho/diagnosticos/${encodeURIComponent(evid.instanceId)}/${encodeURIComponent(evid.personId)}`);
        if (vivo) setForm({ det: f.ok ? await lerJson(f) : null, evid });
      } catch (err: any) { if (vivo && err?.name !== 'AbortError') setAviso('Não foi possível carregar todos os dados da empresa.'); }
    })();
    return () => { vivo = false; };
  }, [api, e.analysisId, origem, podeAnalise, podeCaptacao]);

  const perfil = analise?.onboarding || {};
  const reg = perfil.registry || {};
  const n1: N1 = perfil.preTriage ? n1DeTriagem(perfil.preTriage) : l.n1;
  const st = STATUS[status];
  const pend = pendenciasEmpresa(e, n1, podeAnalise);
  const res = resultadoTriagem(e);
  const tri = textoTriagem({ ...l, n1 });
  const concluida = status === 'TRIAGEM_CONCLUIDA' || status === 'ACOMPANHAMENTO';
  const evidencias: any[] = Array.isArray(perfil.evidence) ? perfil.evidence.filter((x: any) => !x.archivedAt) : [];
  const s1 = form?.det?.etapas?.['1']?.dados || {};
  const ident = form?.det?.identificacao || {};
  const protocolos: ProtocoloEtapa[] = e.stageEntries || [];
  const humanas = n1.checks.filter((c) => c.automatic === false), automaticas = n1.checks.filter((c) => c.automatic !== false);
  const link = (v: string) => <a href={/^https?:\/\//.test(v) ? v : `https://${v}`} target="_blank" rel="noreferrer noopener">{v}</a>;

  return (
    <div className="dx-pagina" data-empresa={e.id}>
      <div className="dx-pagina-nav">
        <button type="button" className="btn ghost" onClick={fechar}>← Voltar ao Dash Geral</button>
        <span className="mut">Dash Geral de Empresas / {e.name}</span>
      </div>

      <header className="dx-ph" style={{ ['--o' as any]: ORIGEM[origem].cor }}>
        <div className="dx-origem grande" title={ORIGEM[origem].como}><b>{ORIGEM[origem].rotulo}</b><span>{meioDeEntrada(e)}</span></div>
        <div className="dx-ph-main">
          <span className="av">{iniciais(e.name || '?')}</span>
          <div className="dx-ph-id">
            <h2 id="dxPerfil">{e.name}</h2>
            <div className="sub">{[reg.legalName || perfil.legalName, e.sector, e.city].filter(Boolean).join(' · ') || '—'}</div>
            <div className="dx-ph-chips">
              <span><small>{e.documentType === 'CPF' ? 'CPF' : 'CNPJ'}</small>{e.document || (e.documentType ? '—' : 'não cadastrado')}</span>
              <span><small>E-mail</small>{e.contactEmail || 'não informado'}</span>
              <span><small>Telefone</small>{fone(e.contactPhone) || 'não informado'}</span>
              {e.contactName && <span><small>Contato</small>{e.contactName}</span>}
            </div>
          </div>
          <div className="dx-ph-side">
            <span className="tag" style={{ background: '#fff', color: st.cor }}>{st.rotulo}</span>
            <div className="dx-card-n1 claro"><N1Selo n1={n1} concluida={concluida} grande /><div><b>{tri.titulo}</b><span>{tri.sub}</span></div></div>
          </div>
        </div>
        <div className="dx-ph-acoes">
          {passagem && (podePassar(passagem)
            ? <button type="button" className="btn-lead big" onClick={() => passar(passagem)} title={passagem.ajuda}>{passagem.rotulo} →</button>
            : <span className="dx-sem-perm claro">{passagem.rotulo}: sua sessão não tem a permissão {passagem.permissao}</span>)}
          <a className="btn sm" href="/#central-analise" target="_top">Central de Análise ↗</a>
          <a className="btn sm" href={`/pages/acompanhamento-360.html#empresa/${encodeURIComponent(e.id)}`} target="_top">Acompanhamento 360° ↗</a>
        </div>
      </header>

      {aviso && <div className="notice err" role="alert">{aviso}</div>}
      <Fluxo l={l} />

      <div className="dx-perfil-grid">
        <div className="dx-col">
          <Bloco titulo="Como a empresa chegou" id="dx-b-origem" sub={ORIGEM[origem].como}>
            <Dados pares={[
              ['Origem', <span className="dx-ori-chip" style={{ ['--o' as any]: ORIGEM[origem].cor }}>{ORIGEM[origem].rotulo}</span>],
              ['Meio de entrada', meioDeEntrada(e)],
              ['Cadastrada em', dataCurta(e.registeredAt || e.createdAt)],
              ['Cadastrada por', e.registeredByName || ''],
              ['Campanha', e.campaignOrigin || ''],
              ['Justificativa do encaminhamento', origem === 'FORMULARIO' ? valor(perfil.intakeNotes) || (podeAnalise && analise ? 'Não registrada (encaminhamento anterior a esta versão)' : '') : ''],
              ['Responsável na análise', e.assignedName || ''],
              ['Etapa na Central de Análise', e.analysisId ? rotuloEtapa(etapaEmpresa(e)) : 'Sem análise aberta'],
            ]} />
          </Bloco>

          <Bloco titulo="Documentos de origem" id="dx-b-docs" sub="O que comprova a identidade da empresa e de onde vieram os dados.">
            <Dados pares={[
              ['Documento legal', e.documentType ? `${e.documentType} ${e.document || analise?.legalIdentity?.masked || ''}` : 'Não cadastrado'],
              ['Formato e dígitos', analise?.legalIdentity?.formatStatus === 'VALIDADO' ? 'Validados pelo sistema' : e.documentType ? '' : 'Sem documento para validar'],
              ['Consulta à Receita', reg.status ? `${reg.status}${reg.queriedAt ? ` · consultada em ${dataCurta(reg.queriedAt)}` : ''}` : e.documentType === 'CNPJ' ? (analise ? 'Não consultada' : '') : e.documentType ? 'Não se aplica (CPF)' : ''],
              ['Origem dos dados', origem === 'FORMULARIO' ? 'Formulário público do Diagnóstico Empresarial + encaminhamento da equipe' : 'Preenchidos pela equipe no cadastro'],
            ]} />
            {evidencias.length > 0
              ? <ul className="dx-docs">{evidencias.map((x) => (
                <li key={x.id} className={x.status === 'VALIDADO' ? 'ok' : 'pend'}>
                  <i>{x.status === 'VALIDADO' ? '✓' : '•'}</i>
                  <div><b>{TIPO_DOC[x.type] || x.type || 'Documento'}</b><span>{x.title || x.reference || '—'}{x.validUntil ? ` · válido até ${dataCivil(x.validUntil)}` : ''}</span></div>
                  <span className="tag">{SITUACAO_DOC[x.status] || x.status || '—'}</span>
                </li>))}</ul>
              : podeAnalise && analise && <div className="note a">Nenhum documento comprobatório registrado ainda (ato de constituição, vínculo do responsável).</div>}
          </Bloco>

          <Bloco titulo="Conferência de documentos" id="dx-b-conf" sub="Checklist da triagem inicial (N1). Os itens de conferência humana são feitos pelos analistas e registrados na triagem da Central de Análise.">
            {!podeAnalise ? <p className="sub" style={{ margin: 0 }}>Disponível para quem pode ler a análise da empresa.</p>
              : n1.status === 'CONCLUIDA' ? <p className="sub" style={{ margin: 0 }}>Conferência encerrada: a empresa já saiu da triagem inicial na Central de Análise.</p>
                : n1.status === 'SEM_DADOS' ? <div className="note r">Sem cadastro legal (CNPJ ou CPF), não há o que conferir. Complete o cadastro primeiro.</div>
                  : !n1.checks.length ? <p className="sub" style={{ margin: 0 }}>{analise ? 'Checklist indisponível.' : 'Carregando o checklist…'}</p>
                    : <>
                      {humanas.length > 0 && <><h4 className="dx-h4">Conferência humana (analistas)</h4><ul className="dx-checks">{humanas.map((c) => <li key={c.code} className={c.ok ? 'ok' : c.blocking ? 'bloq' : 'pend'}><i>{c.ok ? '✓' : c.blocking ? '!' : '•'}</i>{c.label}<small className="mut"> · {c.ok ? 'conferido' : 'a conferir'}</small></li>)}</ul></>}
                      <h4 className="dx-h4">Conferências automáticas</h4>
                      <ul className="dx-checks">{automaticas.map((c) => <li key={c.code} className={c.ok ? 'ok' : c.blocking ? 'bloq' : 'pend'}><i>{c.ok ? '✓' : c.blocking ? '!' : '•'}</i>{c.label}</li>)}</ul>
                      <div className="row" style={{ justifyContent: 'space-between' }}>
                        <span className="mut">{progressoN1(n1)}</span>
                        <a className="btn sm" href="/#central-analise" target="_top">Conferir na Central de Análise ↗</a>
                      </div>
                    </>}
          </Bloco>
        </div>

        <div className="dx-col">
          <Bloco titulo={`Pendências (${pend.length})`} id="dx-b-pend" sub="Tudo o que falta para a empresa andar.">
            {pend.length
              ? <ul className="dx-pend">{pend.map((p) => <li key={p.rotulo} className={p.bloqueia ? 'bloq' : ''}><i>{p.bloqueia ? '!' : '•'}</i><span>{p.rotulo}</span>{p.bloqueia && <span className="tag">bloqueante</span>}</li>)}</ul>
              : <p className="sub" style={{ margin: 0 }}>Nenhuma pendência registrada.</p>}
            {n1.nextActions.length > 0 && !['OK', 'CONCLUIDA'].includes(n1.status) && <div className="note a" style={{ display: 'block' }}><b>Próximos passos da N1:</b><ul className="dx-next">{n1.nextActions.slice(0, 5).map((t) => <li key={t}>{t}</li>)}</ul></div>}
          </Bloco>

          <Bloco titulo="Resultado da triagem" id="dx-b-res" sub="Nota, maturidade e trilha aprovadas (DISEC).">
            {res
              ? <div className="dx-res">
                <div><span>Nota</span><strong>{res.nota ?? '—'}</strong></div>
                <div><span>Maturidade</span><strong>{res.maturidade ?? '—'}</strong></div>
                <div><span>Trilha</span><strong>{res.trilha || '—'}</strong></div>
                <small className="mut">Aprovado em {dataCurta(res.aprovadaEm)}</small>
              </div>
              : <p className="sub" style={{ margin: 0 }}>{status === 'CADASTRADA' ? 'A triagem ainda não começou.' : 'Ainda sem resultado aprovado: a triagem está em andamento na Central de Análise.'}</p>}
          </Bloco>

          <Bloco titulo={`Protocolos (${protocolos.length})`} id="dx-b-prot" sub="Cada passagem de etapa, com justificativa, data e responsável.">
            {protocolos.length
              ? <div className="dx-prots">{protocolos.map((p) => (
                <details key={p.protocol} className="dx-prot">
                  <summary><b>{p.protocol}</b><span>{ETAPA_ROTULO[p.stage] ?? p.stage} · {dataCurta(p.createdAt)} · {p.createdByName || '—'}</span></summary>
                  <Comprovante p={p} l={l} alvo={imprimir === p.protocol} />
                  <button type="button" className="btn sm" onClick={() => setImprimir(p.protocol)}>Imprimir comprovante</button>
                </details>))}</div>
              : <p className="sub" style={{ margin: 0 }}>Nenhum protocolo emitido. A empresa está "zerada": a primeira passagem é sempre a triagem.</p>}
          </Bloco>
        </div>
      </div>

      {!podeAnalise ? <div className="note a">Os dados do cadastro aparecem para quem pode ler a análise da empresa (permissão de avaliação).</div>
        : !analise ? <p className="sub" style={{ margin: 0 }}>{e.analysisId ? 'Carregando os dados do cadastro…' : 'Empresa sem análise aberta: não há dados de cadastro vinculados.'}</p> : (
          <Bloco titulo={origem === 'FORMULARIO' ? 'Dados gravados no encaminhamento' : 'Dados do cadastro'} id="dx-b-cad">
            <div className="dx-grupos">
              {GRUPOS_CADASTRO.map((g) => (
                <div key={g.titulo} className="dx-grupo">
                  <h4 className="dx-h4">{g.titulo}</h4>
                  <Dados vazio="Não informado." pares={g.campos.map(([k, r]) => [r, k === 'phone' ? fone(perfil[k]) : k === 'website' && perfil[k] ? link(perfil[k]) : k === 'foundationDate' ? dataCivil(perfil[k]) : valor(perfil[k])])} />
                </div>
              ))}
            </div>
          </Bloco>
        )}

      {Object.keys(reg).length > 0 && (
        <Bloco titulo="Consulta à Receita (CNPJ)" id="dx-b-receita">
          <Dados pares={CAMPOS_RECEITA.map(([k, r]) => [r, k === 'queriedAt' ? dataCurta(reg[k]) : k === 'foundationDate' ? dataCivil(reg[k]) : valor(reg[k])])} />
        </Bloco>
      )}

      {origem === 'FORMULARIO' && (
        <Bloco titulo="Respostas do formulário (Diagnóstico)" id="dx-b-form">
          {!podeCaptacao ? <p className="sub" style={{ margin: 0 }}>Sua sessão não pode ler o formulário de origem.</p>
            : !form ? <p className="sub" style={{ margin: 0 }}>Carregando o formulário…</p>
              : !form.det ? <p className="sub" style={{ margin: 0 }}>Formulário de origem indisponível (o diagnóstico precisa estar concluído e vinculado a esta empresa).</p>
                : <>
                  <Dados pares={[['Organização', valor(ident.organizacao)], ['Respondente', valor(ident.nome)], ['E-mail', valor(ident.email)], ['Telefone', fone(ident.telefone)],
                    ...Object.entries(s1).filter(([k]) => !['organizacao', 'nome', 'email', 'telefone', 'aceite_termo', 'declaracao_veracidade'].includes(k)).map(([k, v]) => [humano(k), valor(v)] as [string, string])]} />
                  <Resultado det={form.det} etapa={Number(form.det?.etapa) || 5} comRespostas />
                </>}
        </Bloco>
      )}
    </div>
  );
}
