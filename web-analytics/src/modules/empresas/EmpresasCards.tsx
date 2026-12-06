/** Visão em cards de todas as empresas: origem (interno ou formulário), N1, contatos, pendências e a próxima passagem. */
import { useMemo, useState } from 'react';
import { iniciais } from '../diagnosis/painel/formato';
import {
  ORIGEM, STATUS, fone, meioDeEntrada, n1Empresa, ordenarEmpresas, origemEmpresa, pendenciasEmpresa, protocoloDe, proximaPassagem, progressoN1, resultadoTriagem, statusEmpresa,
  type N1, type Origem, type Passagem, type Pendencia, type Status,
} from './empresa';
import { dataCurta, rotuloEtapa, etapaEmpresa, type Empresa } from './jornada';

export interface LinhaEmpresa { e: Empresa; origem: Origem; n1: N1; status: Status; pend: Pendencia[]; passagem: Passagem | null }
export const montarLinhas = (lista: Empresa[], leCadastro = true): LinhaEmpresa[] => ordenarEmpresas(lista).map((e) => {
  const n1 = n1Empresa(e), status = statusEmpresa(e);
  return { e, origem: origemEmpresa(e), n1, status, pend: pendenciasEmpresa(e, n1, leCadastro), passagem: proximaPassagem(e, status) };
});

/** Selo da triagem: progresso da N1 em círculo; ✓ quando a triagem terminou (nota aprovada). */
export function N1Selo({ n1, grande, concluida }: { n1: N1; grande?: boolean; concluida?: boolean }) {
  const ok = concluida || n1.status === 'OK';
  const cor = ok ? '#059669' : n1.status === 'IMPEDIMENTO' || n1.status === 'SEM_DADOS' ? '#E5484D' : n1.status === 'CONCLUIDA' ? '#0284C7' : '#D97706';
  const titulo = concluida ? 'Triagem concluída' : n1.status === 'OK' ? 'N1 com todas as conferências' : n1.status === 'IMPEDIMENTO' ? 'N1 com impedimento' : n1.status === 'SEM_DADOS' ? 'N1 sem cadastro legal' : n1.status === 'CONCLUIDA' ? 'N1 concluída; triagem em andamento' : `N1 em andamento: ${progressoN1(n1)}`;
  const p = concluida || n1.status === 'OK' || n1.status === 'CONCLUIDA' ? 100 : n1.completion;
  return (
    <span className={`dx-n1${grande ? ' big' : ''}${ok ? ' done' : ''}`} style={{ ['--c' as any]: cor, ['--p' as any]: `${p}%` }} title={titulo} aria-label={titulo} role="img">
      <i>{ok ? '✓' : n1.status === 'IMPEDIMENTO' || n1.status === 'SEM_DADOS' ? '!' : 'N1'}</i>
    </span>
  );
}

/** Texto do bloco N1/triagem no topo do card. */
export function textoTriagem(l: LinhaEmpresa): { titulo: string; sub: string } {
  const res = resultadoTriagem(l.e);
  if (l.status === 'ACOMPANHAMENTO' || l.status === 'TRIAGEM_CONCLUIDA') return { titulo: 'Triagem concluída ✓', sub: res ? `Nota ${res.nota ?? '—'} · maturidade ${res.maturidade ?? '—'} · ${res.trilha || '—'}` : 'Resultado aprovado' };
  if (l.status === 'REPROVADA') return { titulo: 'Triagem encerrada', sub: 'Reprovada na Central de Análise' };
  if (l.status === 'CADASTRADA') return { titulo: 'N1 · triagem não iniciada', sub: l.n1.status === 'SEM_DADOS' ? 'Sem cadastro legal' : `Prévia: ${progressoN1(l.n1)}` };
  return { titulo: 'N1 · triagem inicial', sub: l.n1.status === 'CONCLUIDA' ? `Central de Análise: ${rotuloEtapa(etapaEmpresa(l.e))}` : progressoN1(l.n1) };
}

const Tag = ({ cor, children, cheia }: { cor: string; children: React.ReactNode; cheia?: boolean }) => (
  <span className="tag" style={cheia ? { background: cor, color: '#fff' } : { background: `color-mix(in srgb, ${cor} 13%, #fff)`, color: cor }}>{children}</span>
);

export function CardEmpresa({ l, abrir, passar, podePassar }: { l: LinhaEmpresa; abrir: () => void; passar: (p: Passagem) => void; podePassar: (p: Passagem) => boolean }) {
  const { e, origem, n1, status, pend, passagem } = l;
  const st = STATUS[status];
  const tri = textoTriagem(l);
  const bloqueia = pend.some((p) => p.bloqueia);
  const prot = protocoloDe(e, 'ACOMPANHAMENTO') || protocoloDe(e, 'TRIAGEM');
  const concluida = status === 'TRIAGEM_CONCLUIDA' || status === 'ACOMPANHAMENTO';
  return (
    <article className={`dx-card dx-o-${origem.toLowerCase()}`} style={{ ['--k' as any]: st.cor, ['--o' as any]: ORIGEM[origem].cor }}>
      <div className="dx-origem" title={ORIGEM[origem].como}>
        <b>{ORIGEM[origem].rotulo}</b><span>{meioDeEntrada(e)}</span>
      </div>
      <div className="dx-card-top">
        <div className="dx-card-n1"><N1Selo n1={n1} concluida={concluida} /><div><b>{tri.titulo}</b><span className="mut">{tri.sub}</span></div></div>
        <Tag cor={st.cor} cheia>{st.rotulo}</Tag>
      </div>
      <header className="dx-card-head">
        <span className="av" style={{ ['--c' as any]: ORIGEM[origem].cor }}>{iniciais(e.name || '?')}</span>
        <div>
          <h3 title={e.name}>{e.name}</h3>
          <span className="mut">{[e.sector, e.city].filter(Boolean).join(' · ') || '—'}</span>
        </div>
      </header>
      <dl className="dx-card-contato">
        <div><dt>{e.documentType === 'CPF' ? 'CPF' : 'CNPJ'}</dt><dd className={e.document ? '' : 'falta'}>{e.document || (e.documentType ? '—' : 'Não cadastrado')}</dd></div>
        <div><dt>E-mail</dt><dd className={e.contactEmail ? '' : 'falta'} title={e.contactEmail || ''}>{e.contactEmail || 'Não informado'}</dd></div>
        <div><dt>Telefone</dt><dd className={e.contactPhone ? '' : 'falta'}>{fone(e.contactPhone) || 'Não informado'}</dd></div>
        <div><dt>Contato</dt><dd>{e.contactName || '—'}</dd></div>
      </dl>
      <dl className="dx-card-dl">
        <div><dt>Responsável na análise</dt><dd>{e.assignedName || e.responsible || '—'}</dd></div>
        <div><dt>Cadastrada em</dt><dd>{dataCurta(e.registeredAt || e.createdAt)}</dd></div>
        <div className="dx-card-next">
          <dt>Pendências</dt>
          <dd className={pend.length ? (bloqueia ? 'falta' : 'aviso') : 'ok'} title={pend.map((p) => p.rotulo).join('\n')}>
            {pend.length ? `${pend.length} · ${pend[0].rotulo}${pend.length > 1 ? ` (+${pend.length - 1})` : ''}` : 'Nenhuma'}
          </dd>
        </div>
        {prot && <div className="dx-card-next"><dt>Protocolo</dt><dd>{prot.protocol} · {dataCurta(prot.createdAt)}</dd></div>}
      </dl>
      <footer className="dx-card-foot">
        <button type="button" className="btn sm" onClick={abrir} aria-label={`Ver empresa ${e.name}`}>Ver empresa</button>
        {passagem && (podePassar(passagem)
          ? <button type="button" className="btn-lead" onClick={() => passar(passagem)} title={passagem.ajuda} aria-label={`${passagem.rotulo}: ${e.name}`}>{passagem.rotulo} →</button>
          : <span className="mut dx-sem-perm" title={`Requer a permissão ${passagem.permissao}`}>{passagem.rotulo}: sem permissão</span>)}
      </footer>
    </article>
  );
}

export function EmpresasCards({ linhas, erro, abrir, passar, podePassar }: { linhas: LinhaEmpresa[]; erro: string | null; abrir: (e: Empresa) => void; passar: (l: LinhaEmpresa, p: Passagem) => void; podePassar: (p: Passagem) => boolean }) {
  const [busca, setBusca] = useState('');
  const [origem, setOrigem] = useState<Origem | ''>('');
  const [status, setStatus] = useState<Status | ''>('');
  const [soCnpj, setSoCnpj] = useState(false);
  const [soPend, setSoPend] = useState(false);
  const termo = busca.trim().toLocaleLowerCase('pt-BR');
  const digitos = termo.replace(/\D/g, '');
  const vis = linhas.filter((l) => (!origem || l.origem === origem) && (!status || l.status === status) && (!soCnpj || l.e.documentType === 'CNPJ') && (!soPend || l.pend.length > 0)
    && (!termo || [l.e.name, l.e.sector, l.e.city, l.e.assignedName, l.e.contactEmail, l.e.contactName].some((v) => String(v || '').toLocaleLowerCase('pt-BR').includes(termo))
      || (digitos.length >= 3 && String(l.e.document || '').replace(/\D/g, '').includes(digitos))));
  const conta = useMemo(() => {
    const c = (f: (l: LinhaEmpresa) => string) => linhas.reduce((m, l) => { const k = f(l); m[k] = (m[k] || 0) + 1; return m; }, {} as Record<string, number>);
    return { origem: c((l) => l.origem), status: c((l) => l.status) };
  }, [linhas]);
  const statusPresentes = (Object.keys(STATUS) as Status[]).filter((k) => conta.status[k]).sort((a, b) => STATUS[a].ordem - STATUS[b].ordem);
  const kpi = (rotulo: string, valor: number, sub: string, cor: string) => (
    <div className="ck" style={{ ['--k' as any]: cor }}><span className="l">{rotulo}</span><strong>{valor}</strong><span className="s">{sub}</span></div>
  );
  const comPend = linhas.filter((l) => l.pend.length).length;
  return (
    <>
      <div className="cks cks6">
        {kpi('Todas as empresas', linhas.length, `${linhas.filter((l) => l.e.documentType === 'CNPJ').length} com CNPJ`, '#0E3A34')}
        {kpi('Sistema interno', conta.origem.INTERNO || 0, 'cadastradas pela equipe', ORIGEM.INTERNO.cor)}
        {kpi('Sistema formulário', conta.origem.FORMULARIO || 0, 'vindas do Diagnóstico', ORIGEM.FORMULARIO.cor)}
        {kpi('Aguardando decisão', conta.status.CADASTRADA || 0, 'cadastradas, sem triagem', STATUS.CADASTRADA.cor)}
        {kpi('Em triagem', conta.status.EM_TRIAGEM || 0, `${conta.status.TRIAGEM_CONCLUIDA || 0} com triagem concluída`, STATUS.EM_TRIAGEM.cor)}
        {kpi('Em acompanhamento', conta.status.ACOMPANHAMENTO || 0, `${comPend} empresa(s) com pendências`, STATUS.ACOMPANHAMENTO.cor)}
      </div>
      <div className="card">
        <div className="between">
          <div><h2>Empresas</h2><p className="sub">{vis.length} de {linhas.length} · empresas com CNPJ aparecem primeiro. Toda passagem de etapa exige justificativa e gera protocolo.</p></div>
          <div className="row">
            <label className="sr" htmlFor="dx-busca-cards">Buscar empresa</label>
            <input id="dx-busca-cards" className="in" type="search" placeholder="Empresa, CNPJ, e-mail, setor, cidade…" value={busca} onChange={(ev) => setBusca(ev.target.value)} style={{ minWidth: 280 }} />
            <button type="button" className="chipb" aria-pressed={soCnpj} onClick={() => setSoCnpj(!soCnpj)}>Só com CNPJ</button>
            <button type="button" className="chipb" aria-pressed={soPend} onClick={() => setSoPend(!soPend)}>Com pendências <b>{comPend}</b></button>
          </div>
        </div>
        <div className="row" role="group" aria-label="Filtrar por origem">
          <span className="mut" style={{ fontWeight: 600 }}>Origem</span>
          <button type="button" className="chipb" aria-pressed={!origem} onClick={() => setOrigem('')}>Todas <b>{linhas.length}</b></button>
          {(Object.keys(ORIGEM) as Origem[]).map((k) => <button key={k} type="button" className="chipb" aria-pressed={origem === k} onClick={() => setOrigem(k)}><span className="sw" style={{ background: ORIGEM[k].cor }} />{ORIGEM[k].rotulo} <b>{conta.origem[k] || 0}</b></button>)}
        </div>
        <div className="row" role="group" aria-label="Filtrar por etapa">
          <span className="mut" style={{ fontWeight: 600 }}>Etapa</span>
          <button type="button" className="chipb" aria-pressed={!status} onClick={() => setStatus('')}>Todas</button>
          {statusPresentes.map((k) => <button key={k} type="button" className="chipb" aria-pressed={status === k} onClick={() => setStatus(k)}>{STATUS[k].rotulo} <b>{conta.status[k]}</b></button>)}
        </div>
        {erro && <div className="notice err" role="alert">{erro}</div>}
        {vis.length
          ? <div className="dx-cards">{vis.map((l) => <CardEmpresa key={l.e.id} l={l} abrir={() => abrir(l.e)} passar={(p) => passar(l, p)} podePassar={podePassar} />)}</div>
          : !erro && <div className="empty"><b>{linhas.length ? 'Nenhuma empresa com estes filtros' : 'Nenhuma empresa cadastrada'}</b><span>{linhas.length ? 'Limpe a busca ou escolha outro filtro.' : 'Cadastre pela Visão Geral (Cadastrar startup) ou encaminhe pelo Diagnóstico Empresarial.'}</span></div>}
      </div>
    </>
  );
}
