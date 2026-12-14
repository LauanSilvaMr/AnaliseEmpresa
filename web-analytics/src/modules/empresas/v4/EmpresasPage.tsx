/** Aba Empresas do Dash Geral (layout V4): KPIs, busca e filtros, e os cartões em duas colunas. */
import { useMemo, useState } from 'react';
import type { Origem, Status } from '../empresa';
import { EmpresaCard, FiltrosBusca, KpiStrip, type Filtros } from './componentes';
import type { AcaoEtapa, LinhaEmpresa } from './modelo';
import './empresas-v4.css';

export function EmpresasPage({ linhas, erro, abrir, agir, pode, remover }: {
  linhas: LinhaEmpresa[]; erro: string | null; abrir: (l: LinhaEmpresa) => void; agir: (l: LinhaEmpresa, a: AcaoEtapa) => void; pode: (permissao: string) => boolean;
  /** Abre "Remover empresa" (só com permissão de retenção). */
  remover?: (l: LinhaEmpresa) => void;
}) {
  const [f, setF] = useState<Filtros>({ busca: '', soCnpj: false, soPend: false, origem: '', status: '' });
  const set = (p: Partial<Filtros>) => setF((x) => ({ ...x, ...p }));
  const termo = f.busca.trim().toLocaleLowerCase('pt-BR');
  const digitos = termo.replace(/\D/g, '');
  const vis = linhas.filter((l) => (!f.origem || l.origem === f.origem) && (!f.status || l.status === f.status) && (!f.soCnpj || l.e.documentType === 'CNPJ') && (!f.soPend || l.pend.length > 0)
    && (!termo || [l.e.name, l.e.sector, l.e.city, l.e.assignedName, l.e.contactEmail, l.e.contactName, ...(l.e.stageEntries || []).map((p) => p.protocol), ...(l.e.phaseProtocols || []).map((p) => p.protocol)].some((v) => String(v || '').toLocaleLowerCase('pt-BR').includes(termo))
      || (digitos.length >= 3 && String(l.e.document || '').replace(/\D/g, '').includes(digitos))));
  const conta = useMemo(() => {
    const c = (k: (l: LinhaEmpresa) => string) => linhas.reduce((m, l) => { m[k(l)] = (m[k(l)] || 0) + 1; return m; }, {} as Record<string, number>);
    return { origem: c((l) => l.origem), status: c((l) => l.status) };
  }, [linhas]);
  const s = (k: Status) => conta.status[k] || 0, o = (k: Origem) => conta.origem[k] || 0;
  const comPend = linhas.filter((l) => l.pend.length).length;
  return (
    <div className="ev4">
      <KpiStrip itens={[
        { rotulo: 'Todas as empresas', valor: linhas.length, sub: `${o('INTERNO')} internas · ${o('FORMULARIO')} do formulário`, cor: '#14574B' },
        { rotulo: 'Aguardando liberação', valor: s('CADASTRADA'), sub: 'sem protocolo de triagem', cor: '#5D6F69' },
        { rotulo: 'Em triagem', valor: s('EM_TRIAGEM'), sub: 'com protocolo de triagem', cor: '#0B73A8' },
        { rotulo: 'Na DISEC', valor: s('EM_AVALIACAO') + s('AVALIADA') + s('CONFIRMADA'), sub: 'avaliação, confirmação ou publicação', cor: '#7C3AED' },
        { rotulo: 'Publicadas', valor: s('PUBLICADA'), sub: 'resultado publicado no ranking', cor: '#2F9B83' },
        { rotulo: 'Em acompanhamento', valor: s('ACOMPANHAMENTO'), sub: `${comPend} empresa(s) com pendências`, cor: '#C2570C' },
      ]} />
      <section className="card pad lista" aria-label="Empresas">
        <FiltrosBusca f={f} set={set} total={linhas.length} vis={vis.length} contaOrigem={conta.origem} contaStatus={conta.status} comPend={comPend} />
        {erro && <div className="notice err" role="alert">{erro}</div>}
        {vis.length
          ? <div className="grid">{vis.map((l) => <EmpresaCard key={l.e.id} l={l} abrir={() => abrir(l)} agir={(a) => agir(l, a)} pode={pode} remover={remover ? () => remover(l) : undefined} />)}</div>
          : !erro && <div className="empty">{linhas.length ? 'Nenhuma empresa corresponde aos filtros.' : 'Nenhuma empresa cadastrada. Cadastre pela Visão Geral (Cadastrar startup) ou encaminhe pelo Diagnóstico Empresarial.'}</div>}
      </section>
    </div>
  );
}
