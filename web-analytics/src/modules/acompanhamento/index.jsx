/**
 * Acompanhamento de Empresas — visão essencial das empresas em acompanhamento (após a publicação DISEC).
 * Dados reais, com as permissões do servidor:
 *  - GET /api/startups: empresas, protocolos de etapa e resultado DISEC publicado;
 *  - GET /api/workflow/startups/{id}/plans (workflow.read) e /documents (document.read), por empresa em acompanhamento;
 *  - GET /api/workflow/startups/{id}/timeline e GET /api/v2/reports?mode=history (reports.read), só ao abrir uma empresa.
 * Só leitura: criar planos, tarefas, reuniões e documentos continua na gestão completa (página anterior).
 * Menu lateral, rota (#acompanhamento-empresarial → ?module=acompanhamento) e autenticação são os do sistema.
 */
import { useCallback, useEffect, useMemo, useState } from 'react';
import { hasInternalCapability } from '../../../../shared/hub-access.mjs';
import { lerJson } from '../diagnosis/painel/formato';
import { useModuleFetch } from '../shared/useModuleFetch';
import { useDomainRealtime } from '../shared/useDomainRealtime';
import CartaoEmpresa from './components/CartaoEmpresa';
import DetalheEmpresa from './components/DetalheEmpresa';
import Indicadores from './components/Indicadores';
import { Avatar, Trilha, Vazio } from './components/ui';
import './acompanhamento.css';
import { FILTROS, emAcompanhamento, filtrar, indicadores, ordenar, prontaParaAcompanhar, resultado, resumir, situacao } from './utils/dados';
import { data, hora, num, setorCidade } from './utils/formato';

const workflow = (id, fonte) => `/api/workflow/startups/${encodeURIComponent(id)}/${fonte}`;

/** Busca empresas e, para as que estão em acompanhamento, planos e documentos. Não toca em estado. */
async function buscar(api, permissoes) {
  const itens = async (path) => {
    const r = await api(path);
    if (!r.ok) return null;
    const j = await lerJson(r);
    return Array.isArray(j?.items) ? j.items : null;
  };
  try {
    const r = await api('/api/startups');
    const j = await lerJson(r);
    if (!r.ok) return { erro: j?.detail || `Não foi possível carregar as empresas (${r.status}).` };
    const empresas = Array.isArray(j?.items) ? j.items : [];
    const acompanhadas = empresas.filter(emAcompanhamento);
    const workflows = await Promise.all(acompanhadas.map(async (e) => {
      const [planos, documentos] = await Promise.all([
        permissoes.planos ? itens(workflow(e.id, 'plans')).catch((err) => { if (err?.name === 'AbortError') throw err; return null; }) : null,
        permissoes.documentos ? itens(workflow(e.id, 'documents')).catch((err) => { if (err?.name === 'AbortError') throw err; return null; }) : null,
      ]);
      return [e.id, { planos, documentos }];
    }));
    return { erro: null, empresas, workflows: new Map(workflows) };
  } catch (err) {
    if (err?.name === 'AbortError') return { abortado: true };
    return { erro: 'Erro de rede ao consultar o acompanhamento.' };
  }
}

/** Módulo ainda em desenvolvimento: bloqueado para uso. Para reativar, exporte AcompanhamentoCompleto como padrão. */
export const ACOMPANHAMENTO_LIBERADO = false;

export default function Acompanhamento(props) {
  if (ACOMPANHAMENTO_LIBERADO) return <AcompanhamentoCompleto {...props} />;
  return (
    <div className="ac1">
      <section className="ac-bloq" role="status" aria-live="polite" data-acompanhamento-bloqueado>
        <span className="ac-bloq-ic" aria-hidden="true">
          <svg width="34" height="34" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><rect x="4" y="11" width="16" height="10" rx="2" /><path d="M8 11V7a4 4 0 0 1 8 0v4" /></svg>
        </span>
        <small>Acompanhamento 360°</small>
        <h1>Em desenvolvimento</h1>
        <p>Esta área ainda está sendo construída e está bloqueada para uso. Plano, metas, tarefas, documentos e reuniões das empresas acompanhadas ficarão disponíveis aqui em breve.</p>
        <p className="ac-bloq-n">Enquanto isso, acompanhe as empresas pelo <a href="/#dash-geral" target="_top">Painel de Empresas</a> e pela <a href="/#central-analise" target="_top">Central de Análises</a>.</p>
      </section>
    </div>
  );
}

export function AcompanhamentoCompleto({ session, reportCompanyId = null, onClearReportCompany }) {
  const api = useModuleFetch();
  const permissoes = useMemo(() => ({
    planos: hasInternalCapability(session, 'workflow.read'),
    documentos: hasInternalCapability(session, 'document.read'),
    relatorios: hasInternalCapability(session, 'reports.read'),
  }), [session]);
  const [dados, setDados] = useState(/** @type {any} */ (null));
  const [erro, setErro] = useState(/** @type {string|null} */ (null));
  const [carregando, setCarregando] = useState(true);
  const [atualizadoEm, setAtualizadoEm] = useState(/** @type {Date|null} */ (null));
  const [filtro, setFiltro] = useState('todas');
  const [busca, setBusca] = useState('');
  // ?empresa=<id> (link contextual de outro módulo) abre direto o detalhe daquela empresa.
  const [aberta, setAberta] = useState(/** @type {{id:string}|null} */ (reportCompanyId ? { id: reportCompanyId } : null));
  const [timelines, setTimelines] = useState(() => new Map());
  const [evolucoes, setEvolucoes] = useState(() => new Map());

  const aplicar = useCallback((res) => {
    if (res.abortado) return;
    setCarregando(false);
    setErro(res.erro);
    if (res.erro) return;
    setDados({ empresas: res.empresas, workflows: res.workflows });
    setTimelines(new Map());
    setEvolucoes(new Map());
    setAtualizadoEm(new Date());
  }, []);
  useEffect(() => { buscar(api, permissoes).then(aplicar); }, [api, permissoes, aplicar]);
  useDomainRealtime(['portfolio', 'analyses', 'overview', 'ranking'], () => {
    buscar(api, permissoes).then(aplicar);
  });
  const atualizar = () => { setCarregando(true); buscar(api, permissoes).then(aplicar); };

  const linhas = useMemo(() => {
    if (!dados) return [];
    return ordenar(dados.empresas.filter(emAcompanhamento).map((e) => {
      const w = dados.workflows.get(e.id);
      const resumo = w ? resumir(w.planos, w.documentos) : null;
      return { e, resultado: resultado(e), resumo, situacao: situacao(resumo) };
    }));
  }, [dados]);
  const prontas = useMemo(() => (dados ? dados.empresas.filter(prontaParaAcompanhar) : []), [dados]);
  const k = useMemo(() => indicadores(linhas), [linhas]);
  const contagem = useMemo(() => Object.fromEntries(FILTROS.map((f) => [f.id, f.id === 'todas' ? linhas.length : linhas.filter((l) => l.situacao.chave === f.id).length])), [linhas]);
  const visiveis = useMemo(() => filtrar(linhas, filtro, busca), [linhas, filtro, busca]);
  const selecionada = aberta ? linhas.find((l) => l.e.id === aberta.id) ?? null : null;

  // Linha do tempo: só ao abrir a empresa, uma vez por carga.
  const idAberto = selecionada?.e.id ?? null;
  useEffect(() => {
    if (!idAberto || timelines.has(idAberto)) return;
    let vivo = true;
    const fim = (valor) => { if (vivo) setTimelines((m) => new Map(m).set(idAberto, valor)); };
    if (!permissoes.planos) { Promise.resolve(null).then(fim); return () => { vivo = false; }; }
    api(workflow(idAberto, 'timeline'))
      .then(async (r) => (r.ok ? (await lerJson(r))?.items ?? [] : null))
      .then(fim, (err) => { if (err?.name !== 'AbortError') fim(null); });
    return () => { vivo = false; };
  }, [api, idAberto, timelines, permissoes.planos]);

  // Evolução entre avaliações (GET /api/v2/reports?mode=history): a variação só é calculada pelo servidor
  // entre avaliações publicadas da MESMA versão de metodologia.
  useEffect(() => {
    if (!idAberto || evolucoes.has(idAberto)) return;
    let vivo = true;
    const fim = (valor) => { if (vivo) setEvolucoes((m) => new Map(m).set(idAberto, valor)); };
    if (!permissoes.relatorios) { Promise.resolve(null).then(fim); return () => { vivo = false; }; }
    api('/api/v2/reports?' + new URLSearchParams({ mode: 'history', ids: idAberto }))
      .then(async (r) => (r.ok ? (await lerJson(r))?.items ?? [] : null))
      .then(fim, (err) => { if (err?.name !== 'AbortError') fim(null); });
    return () => { vivo = false; };
  }, [api, idAberto, evolucoes, permissoes.relatorios]);

  const abrir = (id) => { setAberta({ id }); window.scrollTo?.({ top: 0 }); };
  // A lista é recriada ao voltar: o foco volta ao botão "Abrir" da mesma empresa, localizado pelo id.
  const voltar = () => {
    const id = aberta?.id;
    setAberta(null);
    if (reportCompanyId) onClearReportCompany?.();
    requestAnimationFrame(() => document.querySelector(`.ac1 [data-abrir="${CSS.escape(id || '')}"]`)?.focus());
  };

  return (
    <div className="ac1">
      <main className="main">
        <header className="hero">
          <div className="htop">
            <div>
              <h1>Acompanhamento de Empresas</h1>
              <p>Plano, metas, tarefas e reuniões das empresas que já passaram pela avaliação DISEC.</p>
            </div>
            <div className="hact">
              <span className="live" role="status">{carregando ? 'Atualizando…' : atualizadoEm ? `Atualizado às ${hora(atualizadoEm)}` : 'Sem dados'}</span>
              <button type="button" className="hb" onClick={atualizar} disabled={carregando}>Atualizar</button>
            </div>
          </div>
        </header>

        {erro && <p className="erro" role="alert">{erro} <button type="button" onClick={atualizar}>Tentar de novo</button></p>}
        {!dados && carregando && <div className="esqueleto" role="status" aria-label="Carregando acompanhamento"><i /><i /><i /><i /></div>}

        {dados && aberta && !selecionada && (
          <p className="erro" role="alert">Esta empresa não está em acompanhamento ou sua conta não pode vê-la. <button type="button" onClick={voltar}>Ver empresas em acompanhamento</button></p>
        )}

        {dados && selecionada && (
          <DetalheEmpresa l={selecionada} timeline={timelines.has(selecionada.e.id) ? timelines.get(selecionada.e.id) : undefined} evolucao={evolucoes.has(selecionada.e.id) ? evolucoes.get(selecionada.e.id) : undefined} onVoltar={voltar} />
        )}

        {dados && !aberta && (
          <>
            <Indicadores k={k} prontas={prontas.length} />

            <section className="card pad lista" aria-labelledby="ac-empresas">
              <div className="lista-h">
                <div>
                  <h2 id="ac-empresas" className="h2">Empresas em acompanhamento</h2>
                  <p className="sub">Primeiro as que pedem atenção: tarefas atrasadas e empresas sem plano ativo.</p>
                </div>
                <input className="in" type="search" placeholder="Buscar empresa, setor, cidade ou responsável…" aria-label="Buscar empresa" value={busca} onChange={(ev) => setBusca(ev.target.value)} />
              </div>
              <div className="chips" role="group" aria-label="Filtrar por situação">
                {FILTROS.map((f) => (
                  <button key={f.id} type="button" className={'chip' + (filtro === f.id ? ' on' : '')} aria-pressed={filtro === f.id} data-filtro={f.id} onClick={() => setFiltro(f.id)}>
                    {f.rotulo} <b>{contagem[f.id]}</b>
                  </button>
                ))}
              </div>
              {linhas.length === 0 ? (
                <Vazio titulo="Nenhuma empresa em acompanhamento">
                  A empresa entra aqui quando recebe o protocolo de acompanhamento no Painel de Empresas, depois da publicação do resultado DISEC.
                </Vazio>
              ) : visiveis.length === 0 ? (
                <Vazio titulo="Nenhuma empresa com esses filtros" />
              ) : (
                <div className="grade">{visiveis.map((l) => <CartaoEmpresa key={l.e.id} l={l} onAbrir={abrir} />)}</div>
              )}
            </section>

            {prontas.length > 0 && (
              <section className="card pad" aria-labelledby="ac-prontas">
                <h2 id="ac-prontas" className="h2">Prontas para entrar no acompanhamento</h2>
                <p className="sub">Resultado DISEC publicado, ainda sem protocolo de acompanhamento. O envio é feito no Painel de Empresas.</p>
                <ul className="prontas">
                  {prontas.map((e) => {
                    const r = resultado(e);
                    return (
                      <li key={e.id}>
                        <Avatar nome={e.name} />
                        <div><b>{e.name}</b><small>{setorCidade(e) || 'Setor não informado'} · publicada em {data(r?.publicadoEm)}</small></div>
                        <Trilha nome={r?.trilha} />
                        <span className="pn">{r?.nota === null || r?.nota === undefined ? '—' : num(r.nota)}</span>
                        <a className="btn sec" href={'/#dash-geral?empresa=' + encodeURIComponent(e.id)} target="_top" aria-label={`Enviar ${e.name} para acompanhamento no Painel de Empresas`}>Enviar</a>
                      </li>
                    );
                  })}
                </ul>
              </section>
            )}
          </>
        )}
      </main>
    </div>
  );
}
