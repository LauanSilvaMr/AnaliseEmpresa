/**
 * Aba Jornada do Dash Geral: gráficos de linha no tempo, com as datas reais de cada etapa
 * (protocolos, histórico da análise e datas DISEC — ver datasEtapas em empresa.ts).
 *  - Entradas acumuladas em cada etapa, dia a dia (ou semana a semana em períodos longos);
 *  - Tempo desde o cadastro até cada etapa (média e a empresa mais lenta);
 *  - Onde as empresas estão agora (7 etapas).
 */
import { GraficoLinhas } from '../diagnosis/painel/Graficos';
import { ETAPAS_FLUXO, STATUS, datasEtapas, type Status } from './empresa';
import type { LinhaEmpresa } from './v4/modelo';

const DIA = 86400000;
/** Séries de entrada (índice em datasEtapas → rótulo e cor validada). */
const SERIES_ENTRADA: Array<{ i: number; chave: string; rotulo: string; cor: string }> = [
  { i: 0, chave: 'cad', rotulo: 'Cadastradas', cor: '#2F9B83' },
  { i: 1, chave: 'tri', rotulo: 'Entraram na triagem', cor: '#0369A1' },
  { i: 2, chave: 'con', rotulo: 'Triagem concluída', cor: '#7C3AED' },
  { i: 5, chave: 'pub', rotulo: 'Publicadas', cor: '#D97706' },
  { i: 6, chave: 'aco', rotulo: 'Acompanhamento', cor: '#DB2777' },
];

const Vazio = ({ titulo, texto }: { titulo: string; texto: string }) => <div className="empty"><b>{titulo}</b><span>{texto}</span></div>;
const fmtDia = (t: number) => new Date(t).toLocaleDateString('pt-BR', { day: '2-digit', month: '2-digit' });

export function EntradasNoTempo({ linhas }: { linhas: LinhaEmpresa[] }) {
  const datas = linhas.map((l) => datasEtapas(l.e).map((d) => (d ? Date.parse(d) : NaN)));
  const todas = datas.flat().filter(Number.isFinite);
  if (!todas.length) return <Vazio titulo="Sem datas para mostrar" texto="As linhas aparecem quando as empresas tiverem data de cadastro." />;
  const hoje = new Date(); hoje.setHours(23, 59, 59, 999);
  const ini = new Date(Math.min(...todas)); ini.setHours(0, 0, 0, 0);
  const totalDias = Math.max(1, Math.ceil((hoje.getTime() - ini.getTime()) / DIA));
  const semanal = totalDias > 120;
  const passo = semanal ? 7 * DIA : DIA;
  // Pelo menos 7 pontos, para a linha ter forma mesmo com poucas datas.
  const n = Math.max(7, Math.ceil((hoje.getTime() - ini.getTime()) / passo));
  const cortes = Array.from({ length: n }, (_, k) => hoje.getTime() - (n - 1 - k) * passo);
  const rotulos = cortes.map((t) => (semanal ? `sem. ${fmtDia(t - 6 * DIA)}` : fmtDia(t)));
  const series = SERIES_ENTRADA.map((s) => ({
    chave: s.chave, rotulo: s.rotulo, cor: s.cor,
    valores: cortes.map((c) => datas.filter((d) => Number.isFinite(d[s.i]) && d[s.i] <= c).length),
  }));
  return (
    <GraficoLinhas rotulos={rotulos} series={series} altura={230} totais={false} preenchimento={0.06} ticksX={7}
      aria="Empresas acumuladas em cada etapa ao longo do tempo"
      tituloDica={(i) => `Até ${semanal ? 'a semana de ' : ''}${rotulos[i].replace('sem. ', '')}`} />
  );
}

export function TempoPorEtapa({ linhas }: { linhas: LinhaEmpresa[] }) {
  const etapas = ETAPAS_FLUXO.slice(1);
  const medidas = etapas.map((_, k) => {
    const dias = linhas.map((l) => {
      const d = datasEtapas(l.e); const a = Date.parse(d[0] || ''), b = Date.parse(d[k + 1] || '');
      return Number.isFinite(a) && Number.isFinite(b) ? Math.max(0, (b - a) / DIA) : NaN;
    }).filter(Number.isFinite);
    return { n: dias.length, media: dias.length ? dias.reduce((s, v) => s + v, 0) / dias.length : 0, max: dias.length ? Math.max(...dias) : 0 };
  });
  if (!medidas.some((m) => m.n)) return <Vazio titulo="Nenhuma empresa passou do cadastro ainda" texto="O tempo de cada etapa aparece quando houver protocolos e datas de avaliação." />;
  const r1 = (v: number) => Math.round(v * 10) / 10;
  // Só as etapas que alguma empresa já alcançou: uma etapa sem dados não vira "0 dias" no gráfico.
  const com = etapas.map((rot, k) => ({ rot, ...medidas[k] })).filter((m) => m.n);
  const faltam = etapas.filter((_, k) => !medidas[k].n);
  return (
    <>
      <GraficoLinhas rotulos={com.map((m) => m.rot)} series={[
        { chave: 'media', rotulo: 'Média de dias desde o cadastro', cor: '#0369A1', valores: com.map((m) => r1(m.media)) },
        { chave: 'max', rotulo: 'Empresa mais lenta', cor: '#D97706', valores: com.map((m) => r1(m.max)), tracejada: true },
      ]} altura={230} totais={false} preenchimento={0.05} ticksX={6} aria="Dias desde o cadastro até cada etapa"
        extraDica={(i) => <div className="mut" style={{ marginTop: 6 }}>{com[i].n} empresa(s) chegaram aqui</div>} />
      {faltam.length > 0 && <p className="sub" style={{ margin: 0 }}>Sem dados ainda: {faltam.join(', ')}.</p>}
    </>
  );
}

/** Onde as empresas estão agora, nas 7 etapas (+ reprovadas). */
export function DistribuicaoJornada({ linhas }: { linhas: LinhaEmpresa[] }) {
  if (!linhas.length) return <Vazio titulo="Nenhuma empresa cadastrada" texto="As empresas aparecem aqui quando são cadastradas ou encaminhadas pelo Diagnóstico." />;
  const cont = linhas.reduce((m, l) => { m[l.status] = (m[l.status] || 0) + 1; return m; }, {} as Record<string, number>);
  const ordem = (Object.keys(STATUS) as Status[]).sort((a, b) => STATUS[a].ordem - STATUS[b].ordem);
  const max = Math.max(1, ...ordem.map((k) => cont[k] || 0));
  return (
    <ol className="dx-dist">
      {ordem.map((k) => (
        <li key={k} style={{ ['--c' as any]: STATUS[k].cor }} title={STATUS[k].ajuda}>
          <strong>{cont[k] || 0}</strong>
          <div className="dx-dist-col"><span style={{ height: `${((cont[k] || 0) / max) * 100}%` }} /></div>
          <b>{STATUS[k].curto}</b>
        </li>
      ))}
    </ol>
  );
}
