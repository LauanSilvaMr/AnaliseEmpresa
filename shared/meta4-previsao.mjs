/**
 * Mapa de lacunas por vertical e previsão da Meta 4 (item 4.3). Conta simples e explicada, sem modelo
 * estatístico: o ritmo é a média de admissões por semana nas últimas 8 semanas.
 *
 * As metas (total de março e por vertical) não estão no código: vêm da configuração. Sem meta configurada,
 * o quadro mostra só as contagens e a previsão diz que falta a meta.
 */
export const PREVISAO_VERSAO = "2026.12.1";
export const JANELA_SEMANAS = 8;
export const VERTICAIS = Object.freeze(["V1", "V2", "V3", "V4", "V5", "V6"]);

const inteiro = (v) => (Number.isFinite(Number(v)) && Number(v) > 0 ? Math.floor(Number(v)) : 0);

/** Semanas inteiras de `hoje` até `prazo` (AAAA-MM-DD); 0 se o prazo passou. */
export function semanasAte(hoje, prazo) {
  const ms = Date.parse(prazo + "T23:59:59Z") - new Date(hoje).getTime();
  return ms > 0 ? Math.floor(ms / (7 * 86400000)) : 0;
}

/**
 * Previsão: `admissoesPorSemana` (as mais recentes no fim; usa as últimas 8), `admitidas` até hoje,
 * `meta` total e `semanasRestantes`. Opcional `funil`: `[{ etapa, emAndamento, taxaAteAdmissao }]` com a
 * taxa histórica (0–1) de quem está na etapa chegar à admissão, para mostrar quanto do funil atual vira
 * admissão.
 */
export function previsaoMeta4({ admissoesPorSemana = [], admitidas = 0, meta = null, semanasRestantes = 0, funil = [] }) {
  const janela = admissoesPorSemana.slice(-JANELA_SEMANAS).map(inteiro);
  const ritmo = janela.length ? janela.reduce((a, b) => a + b, 0) / janela.length : 0;
  const semanas = inteiro(semanasRestantes);
  const chegam = Math.floor(ritmo * semanas + 1e-9);
  const doFunil = funil.map((f) => ({
    etapa: f.etapa,
    emAndamento: inteiro(f.emAndamento),
    taxaAteAdmissao: Math.min(1, Math.max(0, Number(f.taxaAteAdmissao) || 0)),
  })).map((f) => ({ ...f, esperadas: Math.floor(f.emAndamento * f.taxaAteAdmissao + 1e-9) }));
  const metaValida = Number.isInteger(meta) && meta > 0 ? meta : null;
  const faltam = metaValida === null ? null : Math.max(0, metaValida - inteiro(admitidas));
  const atinge = faltam === null ? null : chegam >= faltam;
  const ritmoTxt = ritmo.toLocaleString("pt-BR", { maximumFractionDigits: 1 });
  const explicacao = [
    `Ritmo: média de ${ritmoTxt} admissão(ões) por semana nas últimas ${janela.length || JANELA_SEMANAS} semanas.`,
    `Em ${semanas} semana(s) até o prazo, no ritmo atual chegam ${chegam}.`,
    faltam === null ? "Meta da Meta 4 não configurada." : `Faltam ${faltam} admissão(ões) para a meta de ${metaValida}; ${atinge ? "no ritmo atual a meta é atingida" : `no ritmo atual faltariam ${faltam - chegam}`}.`,
  ];
  if (doFunil.length)
    explicacao.push(`Do funil atual, pela taxa histórica de passagem: ${doFunil.map((f) => `${f.esperadas} de ${f.emAndamento} em ${f.etapa}`).join("; ")}.`);
  return { versao: PREVISAO_VERSAO, ritmo, semanas, chegam, faltam, meta: metaValida, atinge, funil: doFunil, explicacao };
}

/**
 * Quadro por vertical e etapa: `linhas` `[{ vertical, etapa, n }]`, `metas` `{ V1: n, ... }` (opcional).
 * Destaca verticais com 0 ou 1 candidata.
 */
export function mapaLacunas(linhas, metas = {}) {
  const etapas = [...new Set(linhas.map((l) => l.etapa))];
  return VERTICAIS.map((vertical) => {
    const porEtapa = Object.fromEntries(etapas.map((e) => [e, linhas.filter((l) => l.vertical === vertical && l.etapa === e).reduce((a, l) => a + inteiro(l.n), 0)]));
    const total = Object.values(porEtapa).reduce((a, b) => a + b, 0);
    const meta = Number.isInteger(metas[vertical]) && metas[vertical] > 0 ? metas[vertical] : null;
    return { vertical, porEtapa, total, meta, falta: meta === null ? null : Math.max(0, meta - total), destaque: total <= 1 };
  });
}

/** Prazo da Meta 4 (março). */
export const PRAZO_META4 = "2027-03-31";
/** Grupos de etapa do quadro (etapas 1 a 8 do fluxo da Central). */
export const GRUPO_QUADRO = Object.freeze({ 1: "Dados", 2: "N1", 3: "N2", 4: "N2", 5: "Revisão", 6: "Revisão", 7: "Revisão", 8: "Publicada" });

/**
 * Monta a resposta da rota de previsão a partir dos dados lidos do banco.
 * - `publicacoes`: datas (ISO) das publicações de resultado DISEC (admissão = resultado publicado);
 * - `linhas`: `[{ vertical, etapa }]` das análises ativas (etapa 1 a 8);
 * - `targets`: metas cadastradas (`global` = meta total; `verticais.V1` ou `V1` = meta por vertical).
 * Sem meta cadastrada, `meta` fica null e a tela mostra "meta não definida".
 */
export function montarPrevisaoMeta4({ publicacoes = [], linhas = [], targets = {}, hoje = new Date(), prazo = PRAZO_META4 }) {
  const agora = new Date(hoje).getTime();
  const semana = 7 * 86400000;
  // Semanas fechadas, da mais antiga à mais recente: [agora-8s, agora-7s) ... [agora-1s, agora).
  const admissoesPorSemana = Array.from({ length: JANELA_SEMANAS }, (_, i) => {
    const ini = agora - (JANELA_SEMANAS - i) * semana, fim = ini + semana;
    return publicacoes.filter((p) => {
      const t = new Date(p).getTime();
      return t >= ini && t < fim;
    }).length;
  });
  const metaTotal = Number.isInteger(targets?.global) && targets.global > 0 ? targets.global : null;
  const metasVert = Object.fromEntries(VERTICAIS.map((v) => [v, targets?.verticais?.[v] ?? targets?.[v]]));
  const previsao = previsaoMeta4({ admissoesPorSemana, admitidas: publicacoes.length, meta: metaTotal, semanasRestantes: semanasAte(hoje, prazo) });
  const quadro = mapaLacunas(
    linhas.filter((l) => VERTICAIS.includes(l.vertical) && GRUPO_QUADRO[l.etapa]).map((l) => ({ vertical: l.vertical, etapa: GRUPO_QUADRO[l.etapa], n: 1 })),
    metasVert,
  );
  const semVertical = linhas.filter((l) => !VERTICAIS.includes(l.vertical)).length;
  return { prazo, admissoesPorSemana, admitidas: publicacoes.length, previsao, quadro, etapas: [...new Set(Object.values(GRUPO_QUADRO))], semVertical, metaDefinida: metaTotal !== null };
}
