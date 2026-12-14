/**
 * Apoio à leitura da N1 (triagem de mesa, antes da entrevista): guia de preenchimento, cartões das
 * verticais DISEC (o que é cada uma e para que serve), explicação dos tipos de encaixe e dicas por seção.
 * Só exibição: a escolha da vertical continua no Enquadramento (CriteriosDisec). Estilos em panels/analises/styles/central.css.
 */
import type { ReactElement, ReactNode } from 'react';
import { criterionPoints, defaultMethod, type CriterioDisec, type MetodoDisec } from '../../../../../shared/disec-method.mjs';
import { VERTICAIS } from '../config';

/** Para que serve cada vertical no DISEC e exemplos do que se encaixa nela. */
const SERVE: Record<string, { serve: string; exemplos: string }> = {
  V1: { serve: 'Reduzir a dependência de importação da matéria-prima dos medicamentos (soberania sanitária).', exemplos: 'síntese de princípios ativos, rotas químicas ou biotecnológicas, insumos farmacêuticos' },
  V2: { serve: 'Produzir no país os kits e reagentes de exames; é a vertical prioritária do Distrito.', exemplos: 'kits de diagnóstico in vitro, reagentes, testes rápidos, insumos de laboratório' },
  V3: { serve: 'Fortalecer a produção de dispositivos e materiais usados no cuidado e no hospital.', exemplos: 'equipamentos médicos, dispositivos, órteses e próteses, materiais hospitalares' },
  V4: { serve: 'Levar tecnologia digital ao cuidado e à gestão em saúde, no físico e no digital.', exemplos: 'telessaúde, IA em saúde, prontuário eletrônico, plataformas e aplicativos' },
  V5: { serve: 'Ampliar o acesso e a qualidade da Atenção Primária e da saúde no território.', exemplos: 'saúde da família, comunidades, educação em saúde, organizações sociais' },
  V6: { serve: 'Apoiar tecnologias emergentes de alto valor e horizonte longo, ligadas à âncora.', exemplos: 'terapias avançadas (CAR-T), genômica, nanotecnologia, medicina de precisão' },
};

/** O que significa cada tipo de encaixe na vertical. */
export const ENCAIXES: ReadonlyArray<readonly [string, string, string]> = [
  ['Direto', 'A solução é o próprio produto ou serviço da vertical.', 'ex.: uma empresa que fabrica kits de diagnóstico, em V2'],
  ['Complementar', 'A solução apoia ou serve a cadeia da vertical, sem ser o produto principal dela.', 'ex.: um software de gestão para laboratórios, em V2'],
  ['Adjacente', 'A solução é ligada à saúde, mas fica na borda da vertical.', 'ex.: capacitação de profissionais, gestão de clínica'],
];

/** Guia do topo: o que é a N1 e como preencher antes da entrevista. */
export function GuiaTriagem(): ReactElement {
  return (
    <section className="g1-guia" aria-label="Como preencher a triagem de mesa">
      <div className="g1-guia-h">
        <span className="g1-ic" aria-hidden="true">i</span>
        <div>
          <b>Triagem de mesa: feita antes da entrevista</b>
          <span>Use só o que está disponível sem falar com a empresa: cadastro, formulário do Diagnóstico, site, redes e documentos públicos.</span>
        </div>
      </div>
      <ol className="g1-passos">
        <li><b>F1 · Entenda antes de pontuar</b><span>Esta fase é só leitura: como a nota é formada, o que cada critério mede, onde pesquisar e o que observar.</span></li>
        <li><b>F2 · Pesquisa e lacunas</b><span>Registre o que encontrou para A1 a A5, B3 e B5. Quando não houver informação, marque “Não localizado na pesquisa” ou “Confirmar na N2”. As anotações detalhadas são opcionais; não invente nota.</span></li>
        <li><b>F3 · Verticais DISEC</b><span>Enquadre a solução numa vertical (V1 a V6), diga o tipo de encaixe e dê a nota do B1.</span></li>
        <li><b>F4 · Preparar a entrevista</b><span>Confira a pesquisa e a pauta gerada para a N2. Lacunas encaminhadas não impedem concluir a N1. A entrevista confirma a solução, demonstração, recursos, equipe e compromissos antes da nota final.</span></li>
      </ol>
    </section>
  );
}

/** Cartões V1 a V6 abaixo do enquadramento; um clique escolhe a vertical principal. */
export function CartoesVerticais({ principal, secundarias, escolher, somenteLeitura = false }: {
  principal: string; secundarias: readonly string[]; escolher: (id: string) => void; somenteLeitura?: boolean;
}): ReactElement {
  return (
    <div className="g1-vt" aria-label="O que é cada vertical">
      <div className="g1-vt-h">
        <b>O que é cada vertical</b>
        <span>Leia antes de escolher. Clique no cartão para marcar como vertical principal.</span>
      </div>
      <div className="g1-vt-g">
        {VERTICAIS.map((v) => {
          const on = principal === v.c, sec = secundarias.includes(v.c);
          return (
            <button key={v.c} type="button" className={`g1-vc${on ? ' on' : ''}${sec ? ' sec' : ''}`} style={{ ['--vc' as string]: v.col }} disabled={somenteLeitura} aria-pressed={on} onClick={() => escolher(v.c)}>
              <span className="g1-vc-h"><i>{v.c}</i><b>{v.n}</b>{on ? <em>Principal</em> : sec ? <em className="s">Secundária</em> : v.top ? <em className="t">Prioritária</em> : null}</span>
              <span className="g1-vc-o"><small>O que é</small>{v.full}</span>
              <span className="g1-vc-o"><small>Para que serve</small>{SERVE[v.c]?.serve}</span>
              <span className="g1-vc-o"><small>Exemplos</small>{SERVE[v.c]?.exemplos}</span>
              {v.mk && <span className="g1-vc-mk"><small>Por que importa no DISEC</small>{v.mk}</span>}
              <span className="g1-vc-t">{v.tag}</span>
            </button>
          );
        })}
      </div>
      <div className="g1-enc">
        <b>Tipo de encaixe</b>
        {ENCAIXES.map(([n, d, ex]) => <div key={n}><i>{n}</i><span>{d} <em>{ex}</em></span></div>)}
        <div><i className="f">Fora</i><span>Sem relação com as verticais: escolha “Fora das verticais” (B1 fica com nota baixa). <em>Saúde adjacente tem opção própria na lista.</em></span></div>
      </div>
    </div>
  );
}

/** As quatro trilhas: regra (corte de Alinhamento e Maturidade) e o que significam na prática. */
export const TRILHAS: ReadonlyArray<{ k: string; nome: string; cor: string; regra: (a: number, m: number) => string; sentido: string }> = [
  { k: 'conv', nome: 'Converter', cor: '#14574b', regra: (a, m) => `Alinhamento ≥ ${a} e Maturidade ≥ ${m}`, sentido: 'Madura e aderente: negociação direta de MOU, LOI ou pré-contrato; candidata ao piloto.' },
  { k: 'des', nome: 'Desenvolver', cor: '#1f4e79', regra: (a, m) => `Alinhamento ≥ ${a} e Maturidade < ${m}`, sentido: 'Perfil certo, produto inicial: entra por mentoria e pitch e pode subir para Converter.' },
  { k: 'con', nome: 'Conectar', cor: '#b8611a', regra: (a, m) => `Alinhamento < ${a} e Maturidade ≥ ${m}`, sentido: 'Madura, mas fora das verticais: parceira, fornecedora ou ponte, fora da carteira principal.' },
  { k: 'nut', nome: 'Nutrir', cor: '#5b6472', regra: (a, m) => `Alinhamento < ${a} e Maturidade < ${m}`, sentido: 'Cadastrada no MVP com contato leve, sem esforço individual da equipe.' },
];

/** Os três pilares da nota e a regra da trilha, como no Termo Aditivo DISEC (Meta 4). Valores da metodologia. */
export function ComoAvaliamos(): ReactElement {
  const w = defaultMethod.weights, m = defaultMethod.thresholds.maturity, a = defaultMethod.thresholds.alignment;
  const pilares: ReadonlyArray<readonly [string, number, string, string, string]> = [
    ['p-mat', w.maturity, 'Maturidade', 'Tecnologia, tração, equipe, regulatório e PI, capital', 'A1 a A5 · em parte na N1'],
    ['p-ali', w.alignment, 'Alinhamento ao DISEC', 'Verticais, sinergia com a âncora, impacto no SUS, Persona, território', 'B1, B3 e B5 na N1 · B2 e B4 na entrevista'],
    ['p-pro', w.readiness, 'Prontidão', 'Intenção declarada, agenda e decisor envolvido', 'só na entrevista (N2)'],
  ];
  const trilhas = TRILHAS.map((t) => [t.k, t.nome, t.regra(a, m), t.sentido] as const);
  return (
    <section className="g1-av" aria-label="Como a nota e a trilha são definidas">
      <small className="g1-av-k">Como avaliamos</small>
      <b className="g1-av-t">Como são definidas a nota e a trilha de cada startup</b>
      <div className="g1-pil">
        {pilares.map(([k, p, n, d, fase]) => (
          <div key={k} className={`g1-pi ${k}`}><strong>{p}% da nota</strong><b>{n}</b><span>{d}</span><em>{fase}</em></div>
        ))}
      </div>
      <b className="g1-av-t s">Maturidade e Alinhamento decidem a trilha</b>
      <table className="g1-tr">
        <thead><tr><th>Trilha</th><th>Regra</th><th>O que significa na prática</th></tr></thead>
        <tbody>
          {trilhas.map(([k, n, r, d]) => <tr key={k} className={k}><td><b>{n}</b></td><td>{r}</td><td>{d}</td></tr>)}
        </tbody>
      </table>
      <p className="g1-av-n">A Prontidão ({w.readiness}%) não muda a trilha: define a ordem de abordagem dentro de cada uma. Na N1 a trilha é <b>preliminar</b>; a final sai depois da entrevista.</p>
    </section>
  );
}

/** Onde pesquisar e o que perceber em cada critério de mesa (apoio ao analista; não muda a nota). */
const PESQUISA: Record<string, { onde: string; perceber: string }> = {
  vertical: { onde: 'Site, deck, cadastro e descrição do produto', perceber: 'O produto é da vertical ou só serve a ela? Há linha de produto em saúde?' },
  sus: { onde: 'Site, notícias, estudos, contratos públicos e portais de transparência', perceber: 'Qual problema do SUS resolve, em que nível de atenção e se há evidência de reduzir custo ou ampliar acesso.' },
  territory: { onde: 'Endereço do CNPJ, site, LinkedIn e parcerias anunciadas', perceber: 'Sede e operação no Ceará, vínculo com universidade, hospital, Fiocruz Ceará, Sesa ou incubadora.' },
  technology: { onde: 'Site, demonstrações, vídeos, artigos e pedidos de registro', perceber: 'Estágio real: ideia, protótipo, produto inicial ou em operação; testes e validação (TRL).' },
  traction: { onde: 'Clientes no site, notícias, LinkedIn e lojas de aplicativos', perceber: 'Clientes, usuários ativos, pilotos, receita recorrente ou contrato institucional.' },
  team: { onde: 'LinkedIn e Lattes dos sócios, página "quem somos"', perceber: 'Competências técnica, de saúde, regulatória e comercial; dedicação da equipe.' },
  regulatory: { onde: 'Consultas da ANVISA, busca do INPI e site', perceber: 'Precisa de registro na ANVISA? Está em processo? Há patente, marca ou software registrado?' },
  capital: { onde: 'Notícias, resultados de editais (Centelha, Finep, Funcap) e bases de investimento', perceber: 'Fomento recebido, rodada de investimento e fôlego para financiar um piloto.' },
};

/** F1: mapa dos critérios de mesa — o que é, para que serve, onde pesquisar, o que perceber e como pontuar. */
export function MapaCriterios({ metodo, criterios, faseDe }: { metodo: MetodoDisec; criterios: readonly CriterioDisec[]; faseDe: (c: CriterioDisec) => string }): ReactElement {
  const grupos: ReadonlyArray<readonly [string, string, CriterioDisec[]]> = [
    ['g-ali', 'Alinhamento ao DISEC', criterios.filter((c) => c.pillar === 'alignment')],
    ['g-mat', 'Maturidade', criterios.filter((c) => c.pillar === 'maturity')],
  ];
  return (
    <section className="g1-mapa" aria-label="O que observar em cada critério">
      <small className="g1-av-k">O que observar</small>
      <b className="g1-av-t">Cada critério: o que é, onde pesquisar e como pontuar</b>
      <p className="g1-mapa-i">Nota de {metodo.scaleMin} a {metodo.scaleMax}. Acima de {metodo.evidenceAboveScore} exige evidência. O que não souber fica em branco e sai da conta, não vale zero.</p>
      <div className="g1-mr-h" aria-hidden="true">
        <span>Critério</span><span>O que é e para que serve</span><span>Onde pesquisar e o que perceber</span><span>Como pontuar</span>
      </div>
      {grupos.map(([k, titulo, lista]) => (
        <div key={k} className={`g1-mg ${k}`}>
          <b className="g1-mg-t">{titulo}<small>{lista.length} critérios</small></b>
          {lista.map((c) => (
            <article key={c.id} className="g1-mr">
              <div className="g1-mr-c">
                <i>{c.code}</i>
                <b>{c.name}</b>
                <small>{criterionPoints(metodo, c).toLocaleString('pt-BR', { maximumFractionDigits: 1 })} pts · {c.required ? 'obrigatório' : 'opcional na mesa'}</small>
                <em>{faseDe(c)}</em>
              </div>
              <div className="g1-mr-q">
                <p className="g1-mr-pq" data-r="O que é">{c.question}</p>
                {c.guidance && <p data-r="Para que serve">{c.guidance}</p>}
              </div>
              <div className="g1-mr-o">
                {PESQUISA[c.id] && <p data-r="Onde pesquisar">{PESQUISA[c.id].onde}</p>}
                {PESQUISA[c.id] && <p className="g1-mr-pc" data-r="O que perceber">{PESQUISA[c.id].perceber}</p>}
              </div>
              <ul className="g1-mr-a" data-r="Como pontuar">
                {Object.entries(c.anchors).map(([n, t]) => <li key={n}><b>{n}</b>{t}</li>)}
              </ul>
            </article>
          ))}
        </div>
      ))}
    </section>
  );
}

export interface FaseN1 { n: 1 | 2 | 3 | 4; titulo: string; sub: string; status: string; ok: boolean }

/** Abas das fases da N1 (F1 informativo, F2 perguntas, F3 verticais, resultado). */
export function FasesN1({ fases, atual, ir, children }: { fases: readonly FaseN1[]; atual: number; ir: (n: 1 | 2 | 3 | 4) => void; children?: ReactNode }): ReactElement {
  return (
    <div className="g1-fases" role="tablist" aria-label="Fases da triagem de mesa">
      {fases.map((f) => (
        <button key={f.n} type="button" role="tab" aria-selected={atual === f.n} className={`g1-fa${atual === f.n ? ' on' : ''}${f.ok ? ' ok' : ''}`} onClick={() => ir(f.n)}>
          <i>F{f.n}</i>
          <span><b>{f.titulo}</b><small>{f.sub}</small></span>
          <em>{f.status}</em>
        </button>
      ))}
      {children}
    </div>
  );
}

/** Índice dos critérios da fase: código, nome curto e situação; um clique leva ao cartão. */
export function IndiceCriterios({ grupos, ir }: { grupos: ReadonlyArray<{ titulo: string; itens: ReadonlyArray<{ id: string; code: string; nome: string; nota: number | null; ok: boolean; pendente: boolean }> }>; ir: (id: string) => void }): ReactElement {
  return (
    <nav className="g1-idx" aria-label="Critérios desta fase">
      {grupos.map((g) => (
        <div key={g.titulo} className="g1-idx-g">
          <small>{g.titulo}</small>
          {g.itens.map((c) => (
            <button key={c.id} type="button" className={`g1-idx-c${c.ok ? ' ok' : ''}${c.pendente ? ' pend' : ''}`} title={c.nome} onClick={() => ir(c.id)}>
              <i>{c.code}</i>
              <span>{c.nome}</span>
              <b>{c.nota == null ? '—' : c.nota}</b>
            </button>
          ))}
        </div>
      ))}
    </nav>
  );
}

/** Dica curta de uma seção da N1. */
export function Dica({ titulo, children }: { titulo: string; children: ReactNode }): ReactElement {
  return (
    <div className="g1-dica" role="note">
      <span aria-hidden="true">💡</span>
      <p><b>{titulo}</b> {children}</p>
    </div>
  );
}
