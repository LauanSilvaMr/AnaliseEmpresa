/** Quatro indicadores essenciais do acompanhamento; null = sem acesso à fonte (mostra "—"). */
export default function Indicadores({ k, prontas }) {
  const v = (x) => (x === null || x === undefined ? '—' : x);
  const itens = [
    { rotulo: 'Em acompanhamento', valor: k.empresas, nota: prontas ? `${prontas} pronta(s) para entrar` : 'empresas com protocolo', cor: '#14574B' },
    { rotulo: 'Tarefas abertas', valor: v(k.abertas), nota: k.atrasadas ? `${k.atrasadas} atrasada(s)` : k.atrasadas === 0 ? 'nenhuma atrasada' : 'sem acesso aos planos', cor: k.atrasadas ? '#E5484D' : '#0B73A8', alerta: k.atrasadas > 0 },
    { rotulo: 'Documentos pendentes', valor: v(k.docsPendentes), nota: k.docsPendentes === null ? 'sem acesso aos documentos' : 'solicitados ou em análise', cor: '#D97706' },
    { rotulo: 'Reuniões em 30 dias', valor: v(k.reunioes), nota: 'agendadas', cor: '#7C3AED' },
  ];
  return (
    <section className="kpis" aria-label="Indicadores do acompanhamento">
      {itens.map((i) => (
        <div key={i.rotulo} className={'kpi card' + (i.alerta ? ' alerta' : '')} style={{ '--c': i.cor }}>
          <span className="kr"><i aria-hidden="true" />{i.rotulo}</span>
          <b>{i.valor}</b>
          <small>{i.nota}</small>
        </div>
      ))}
    </section>
  );
}
