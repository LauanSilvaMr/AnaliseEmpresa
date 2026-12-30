/**
 * Ranking Geral (V4) — conversão para React de ADTIS-V4-Ranking-Geral.html (referência oficial de layout).
 * Dados reais:
 *  - GET /api/v2/ranking: posição, nota, pilares, trilha e situação (calculados pelo servidor, com RLS);
 *  - GET /api/startups (só com startup.read): telefone, e-mail, pendências e conclusão da N1;
 *  - GET /api/v2/ranking/history: variação de posição, pedida só para as linhas visíveis da tabela.
 * Menu lateral, rota (#ranking-geral → ?module=ranking) e autenticação continuam os do sistema.
 */
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { hasInternalCapability } from '../../../../shared/hub-access.mjs';
import { lerJson } from '../diagnosis/painel/formato';
import { useModuleFetch } from '../shared/useModuleFetch';
import { useDomainRealtime } from '../shared/useDomainRealtime';
import CompareTab from './components/CompareTab';
import DetailsDrawer from './components/DetailsDrawer';
import Pagination from './components/Pagination';
import PanoramaTab from './components/PanoramaTab';
import PendingCompanies from './components/PendingCompanies';
import Podium from './components/Podium';
import RankingFilters from './components/RankingFilters';
import RankingHero from './components/RankingHero';
import RankingTable from './components/RankingTable';
import { TrilhaPill, ValidadeTag } from './components/ui';
import { useRankingState } from './hooks/useRankingState';
import './ranking-geral.css';
import { baixarCsv, gerarCsv } from './utils/csv';
import { montarEmpresas, publicadas, variacaoDoHistorico } from './utils/dados';
import { contar, filtrar, ordenar, paginar, setoresDe } from './utils/filtros';

/** GET /api/v2/ranking, com startup.read GET /api/startups e com evaluation.read GET /api/analysis-flow. Não toca em estado. */
async function buscarRanking(api, leStartups, leFluxo) {
  try {
    const [r, e, f] = await Promise.all([
      api('/api/v2/ranking'),
      leStartups ? api('/api/startups').catch(() => null) : Promise.resolve(null),
      leFluxo ? api('/api/analysis-flow').catch(() => null) : Promise.resolve(null),
    ]);
    const d = await lerJson(r);
    if (!r.ok) return { erro: d?.detail || d?.message || `Não foi possível carregar o ranking (${r.status}).`, itens: [], startups: new Map() };
    const j = e?.ok ? await lerJson(e) : null;
    const fl = f?.ok ? await lerJson(f) : null;
    return {
      erro: null,
      itens: Array.isArray(d?.items) ? d.items : [],
      startups: new Map((Array.isArray(j?.items) ? j.items : []).map((x) => [x.id, x])),
      // Etapa da Central (1–8) por empresa: o mesmo registro que alimenta a fila de análises.
      etapas: new Map((Array.isArray(fl?.items) ? fl.items : []).map((x) => [x.startupId, x.stage])),
    };
  } catch (err) {
    if (err?.name === 'AbortError') return { abortado: true };
    return { erro: 'Erro de rede ao consultar o ranking.', itens: null };
  }
}

export default function RankingGeral({ session }) {
  const api = useModuleFetch();
  const leStartups = hasInternalCapability(session, 'startup.read');
  const leFluxo = hasInternalCapability(session, 'evaluation.read');
  const st = useRankingState();
  const [itens, setItens] = useState(/** @type {any[]|null} */ (null));
  const [startups, setStartups] = useState(() => new Map());
  const [etapas, setEtapas] = useState(() => new Map());
  const [variacoes, setVariacoes] = useState(() => new Map());
  const pedidas = useRef(new Set());
  const [erro, setErro] = useState(/** @type {string|null} */ (null));
  const [carregando, setCarregando] = useState(true);
  const [atualizadoEm, setAtualizadoEm] = useState(/** @type {Date|null} */ (null));
  const [origem, setOrigem] = useState(/** @type {HTMLElement|null} */ (null));

  // A busca só devolve dados; o estado muda no callback da promessa (sem renderização em cascata no efeito).
  const aplicar = useCallback((res) => {
    if (res.abortado) return;
    setCarregando(false);
    setErro(res.erro);
    if (!res.itens) return;
    pedidas.current = new Set();
    setVariacoes(new Map());
    setStartups(res.startups);
    setEtapas(res.etapas ?? new Map());
    setItens(res.itens);
    setAtualizadoEm(new Date());
  }, []);
  useEffect(() => { buscarRanking(api, leStartups, leFluxo).then(aplicar); }, [api, leStartups, leFluxo, aplicar]);
  useDomainRealtime(['ranking', 'analyses', 'overview', 'portfolio', 'methodology'], () => {
    buscarRanking(api, leStartups, leFluxo).then(aplicar);
  });
  const atualizar = () => { setCarregando(true); buscarRanking(api, leStartups, leFluxo).then(aplicar); };

  const empresas = useMemo(() => (itens ? montarEmpresas(itens, startups, variacoes, etapas) : []), [itens, startups, variacoes, etapas]);
  const pub = useMemo(() => publicadas(empresas), [empresas]);
  const contagens = useMemo(() => contar(empresas), [empresas]);
  const setores = useMemo(() => setoresDe(empresas), [empresas]);
  const lista = useMemo(() => ordenar(filtrar(empresas, st.filtros), st.ordem), [empresas, st.filtros, st.ordem]);
  const noRanking = lista.filter((d) => d.situacao === 'No ranking');
  const aCaminho = lista.filter((d) => d.situacao !== 'No ranking');
  const pag = paginar(noRanking, st.pagina, st.porPagina);

  // Variação de posição: histórico só das linhas visíveis, uma vez por empresa.
  const visiveis = pag.itens.map((d) => d.id).join(',');
  useEffect(() => {
    const novos = (visiveis ? visiveis.split(',') : []).filter((id) => !pedidas.current.has(id));
    if (!novos.length) return;
    novos.forEach((id) => pedidas.current.add(id));
    void Promise.all(novos.map(async (id) => {
      try {
        const r = await api(`/api/v2/ranking/history?startupId=${encodeURIComponent(id)}`);
        return [id, r.ok ? variacaoDoHistorico((await lerJson(r))?.items) : null];
      } catch (err) { if (err?.name === 'AbortError') pedidas.current.delete(id); return [id, null]; }
    })).then((res) => {
      if (res.every(([, v]) => v == null)) return;
      setVariacoes((m) => { const n = new Map(m); for (const [id, v] of res) if (v != null) n.set(id, v); return n; });
    });
  }, [visiveis, api]);

  const { setAberta } = st;
  const abrir = useCallback((id, el) => { setOrigem(el || null); setAberta(id); }, [setAberta]);
  const fechar = useCallback(() => setAberta(null), [setAberta]);
  const aberta = st.aberta ? empresas.find((d) => d.id === st.aberta) : null;
  const selecionadas = st.comparar.map((id) => empresas.find((d) => d.id === id)).filter(Boolean);

  return (
    <div className="rg4" data-dashboard="ranking">
      <main className="main">
        <RankingHero aba={st.aba} setAba={st.setAba} publicadas={itens ? pub.length : null} selecionadas={st.comparar.length}
          carregando={carregando} atualizadoEm={atualizadoEm} onAtualizar={atualizar}
          onExportar={() => baixarCsv(gerarCsv(lista))} podeExportar={lista.length > 0} />
        {erro && <div className="erro" role="alert">{erro}</div>}
        <div id="rg4-view" role="tabpanel" aria-labelledby={`rg4-tab-${st.aba}`}>
          {itens == null && !erro
            ? <div className="card pad" style={{ marginTop: 14 }}><p className="sub" role="status">Carregando o ranking…</p></div>
            : <>
              {st.aba === 'ranking' && <>
                <Podium pub={pub} onOpen={abrir} />
                <section className="card pad" style={{ marginTop: 14 }} aria-labelledby="rg4-class">
                  <h2 className="h2" id="rg4-class">Classificação</h2>
                  <p className="sub">{pub.length} publicada(s) · {empresas.length - pub.length} a caminho do ranking. Clique numa empresa para ver os detalhes.</p>
                  <RankingFilters filtros={st.filtros} setFiltro={st.setFiltro} ordem={st.ordem} setOrdem={st.setOrdem} setores={setores} contagens={contagens} />
                  {!lista.length
                    ? <div className="empty">{empresas.length ? 'Nenhuma empresa corresponde aos filtros.' : 'Nenhuma empresa no seu escopo de acesso.'}</div>
                    : <>
                      {noRanking.length > 0 && <>
                        <RankingTable itens={pag.itens} comparar={st.comparar} alternarComparar={st.alternarComparar} onOpen={abrir} />
                        <Pagination pag={pag} porPagina={st.porPagina} setPorPagina={st.setPorPagina} setPagina={st.setPagina} />
                      </>}
                      {aCaminho.length > 0 && <PendingCompanies itens={aCaminho} onOpen={abrir} />}
                    </>}
                </section>
              </>}
              {st.aba === 'panorama' && <PanoramaTab pub={pub} aguardando={contagens.situacao.Confirmada + contagens.situacao.Avaliada} />}
              {st.aba === 'comparar' && <CompareTab selecionadas={selecionadas} modo={st.modoComparar} setModo={st.setModoComparar} onLimpar={st.limparComparar} irRanking={() => st.setAba('ranking')} />}
            </>}
        </div>
      </main>
      <DetailsDrawer open={!!aberta} onClose={fechar} origem={origem} titulo={aberta ? `Detalhes de ${aberta.nome}` : 'Detalhes da empresa'}>
        {/* O conteúdo do painel será preenchido pelo sistema. */}
        {aberta && (
          <section className="fic" aria-label="Trilha publicada">
            <p><TrilhaPill trilha={aberta.trilha} /> <ValidadeTag validade={aberta.validade} motivo={aberta.validadeMotivo} /></p>
            <p>Nota DISEC: <b>{aberta.nota ?? '—'}</b></p>
            {aberta.validadeAte && <p>Validade da trilha até {new Date(aberta.validadeAte).toLocaleDateString('pt-BR')}.</p>}
            {aberta.validadeMotivo && <p className="fic-mot">{aberta.validadeMotivo}</p>}
          </section>
        )}
      </DetailsDrawer>
    </div>
  );
}
