import { fmtDias } from './model';
import type {
  AcaoOndeAgir,
  DadosVisaoGeral,
  Etapa,
  RegrasOndeAgir,
  RegrasParciais,
} from './types';

/** Limites padrão de "Onde agir primeiro". O sistema pode sobrescrever qualquer campo. */
export const REGRAS_PADRAO: RegrasOndeAgir = {
  aprovacaoPendente: { ativa: true, horas: 24 },
  gargaloEtapa: { ativa: true, fator: 2 },
  dimensaoFraca: { ativa: true, tolerancia: 0 },
};

/** Mescla regras em dois níveis (regra → campo); entradas ausentes são ignoradas. */
export function mesclarRegras(...partes: Array<RegrasParciais | null | undefined>): RegrasOndeAgir {
  const out = {
    aprovacaoPendente: { ...REGRAS_PADRAO.aprovacaoPendente },
    gargaloEtapa: { ...REGRAS_PADRAO.gargaloEtapa },
    dimensaoFraca: { ...REGRAS_PADRAO.dimensaoFraca },
  };
  for (const parte of partes) {
    if (!parte) continue;
    for (const chave of Object.keys(out) as Array<keyof RegrasOndeAgir>) {
      if (parte[chave]) Object.assign(out[chave], parte[chave]);
    }
  }
  return out;
}

const lista = (a: string[]) =>
  a.length < 2 ? a.join('') : `${a.slice(0, -1).join(', ')} e ${a[a.length - 1]}`;
const dec = (n: number | string) => String(n).replace('.', ',');

export interface EstadoOndeAgir {
  resolvidas?: string[];
  dispensadas?: string[];
}

/**
 * Função pura: devolve as ações de "Onde agir primeiro" ordenadas por prioridade (1 = mais urgente).
 * Não lê DOM nem rede; `agora` pode ser fixado nos testes.
 */
export function analisarOndeAgir(
  dados: DadosVisaoGeral,
  regras: RegrasParciais | RegrasOndeAgir | null | undefined,
  estado: EstadoOndeAgir = {},
  agora: Date | number = Date.now(),
): AcaoOndeAgir[] {
  const R = mesclarRegras(regras as RegrasParciais);
  const t = agora instanceof Date ? agora.getTime() : agora;
  const resolvidas = estado.resolvidas ?? [];
  const dispensadas = estado.dispensadas ?? [];
  const meta = typeof dados.meta === 'number' ? dados.meta : 70;
  const livre = (id: string) => !dispensadas.includes(id);
  const acoes: AcaoOndeAgir[] = [];

  // 1) Aprovação pendente: concluída há mais de X horas sem decisão do administrador.
  if (R.aprovacaoPendente.ativa && livre('aprovacaoPendente')) {
    const pend = (dados.avaliacoesPendentes ?? [])
      .filter((a) => !resolvidas.includes(a.id))
      .map((a) => ({ id: a.id, startup: a.startup, horas: (t - Date.parse(a.concluidaEm)) / 36e5 }))
      .filter((a) => Number.isFinite(a.horas) && a.horas >= R.aprovacaoPendente.horas)
      .sort((x, y) => y.horas - x.horas);
    if (pend.length) {
      const n = pend.length;
      acoes.push({
        id: 'aprovacaoPendente',
        tipo: 'aprovacaoPendente',
        prioridade: 1,
        severidade: 'alta',
        etiqueta: 'Alta prioridade',
        titulo: `Aprovar ${n}${n > 1 ? ' avaliações pendentes' : ' avaliação pendente'}`,
        texto: 'Concluídas e aguardando a decisão do administrador.',
        regra: `Regra: concluída há mais de ${R.aprovacaoPendente.horas} h sem aprovação.`,
        detalhes: pend.map((a) => ({
          rotulo: a.startup,
          valor: `${Math.round(a.horas)} h aguardando`,
          percentual: Math.min(100, Math.round((a.horas / 72) * 100)),
          destaque: true,
        })),
        acao: { tipo: 'aprovar', rotulo: 'Aprovar agora', alvos: pend.map((a) => a.id) },
      });
    }
  }

  // 2) Gargalo de etapa: tempo médio acima de `fator` vezes a média das demais etapas.
  const et = (dados.etapas ?? []).filter(
    (e): e is Etapa & { diasMedios: number } => typeof e.diasMedios === 'number' && Number.isFinite(e.diasMedios),
  );
  if (R.gargaloEtapa.ativa && livre('gargaloEtapa') && et.length > 1) {
    const max = Math.max(...et.map((e) => e.diasMedios));
    let g: { e: (typeof et)[number]; m: number } | null = null;
    for (const e of et) {
      const outras = et.filter((x) => x !== e);
      const m = outras.reduce((s, x) => s + x.diasMedios, 0) / outras.length;
      if (m > 0 && e.diasMedios > R.gargaloEtapa.fator * m && (!g || e.diasMedios > g.e.diasMedios)) g = { e, m };
    }
    if (g) {
      const alvo = g;
      acoes.push({
        id: 'gargaloEtapa',
        tipo: 'gargaloEtapa',
        prioridade: 2,
        severidade: 'media',
        etiqueta: 'Gargalo',
        titulo: `Reduzir o tempo de ${alvo.e.nome}`,
        texto: `Leva ${fmtDias(alvo.e.diasMedios)}, ${dec((alvo.e.diasMedios / alvo.m).toFixed(1))}× a média das outras etapas.`,
        regra: `Regra: etapa acima de ${dec(R.gargaloEtapa.fator)}× o tempo das demais.`,
        detalhes: et.map((e) => ({
          rotulo: e.nome,
          valor: fmtDias(e.diasMedios),
          percentual: Math.round((e.diasMedios / max) * 100),
          destaque: e === alvo.e,
        })),
        acao: { tipo: 'detalhar', rotulo: 'Ver etapas', alvos: [alvo.e.id] },
      });
    }
  }

  // 3) Dimensão fraca: média da dimensão abaixo de (meta − tolerância).
  if (R.dimensaoFraca.ativa && livre('dimensaoFraca')) {
    const dw = (dados.dimensoes ?? [])
      .filter((d) => d.valor < meta - R.dimensaoFraca.tolerancia)
      .sort((a, b) => a.valor - b.valor);
    if (dw.length) {
      const gaps = dw.map((d) => String(Math.round((meta - d.valor) * 10) / 10));
      acoes.push({
        id: 'dimensaoFraca',
        tipo: 'dimensaoFraca',
        prioridade: 3,
        severidade: 'baixa',
        etiqueta: 'Atenção',
        titulo: `Reforçar ${lista(dw.map((d) => d.nome))}`,
        texto: `${lista(gaps)}${gaps.length === 1 && gaps[0] === '1' ? ' ponto' : ' pontos'} abaixo da meta de ${meta}.`,
        regra: `Regra: dimensão com índice abaixo da meta${
          R.dimensaoFraca.tolerancia ? ` menos ${R.dimensaoFraca.tolerancia} pts de tolerância` : ''
        }.`,
        detalhes: dw.map((d) => ({
          rotulo: d.nome,
          valor: `${Math.round(d.valor)} · −${Math.round((meta - d.valor) * 10) / 10}`,
          percentual: d.valor,
          destaque: true,
        })),
        acao: { tipo: 'filtrarStartups', rotulo: 'Ver dimensões', alvos: dw.map((d) => d.id) },
      });
    }
  }
  return acoes.sort((a, b) => a.prioridade - b.prioridade);
}
