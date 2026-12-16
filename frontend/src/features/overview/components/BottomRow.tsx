import type { modeloAtividades, modeloFunil, modeloMapaFaixas, modeloRanking } from '../model';
import { RankingHighlights, RecentActivity, StageFunnel, TrailHeatmap } from './BottomSections';

interface Props {
  ranking: ReturnType<typeof modeloRanking>;
  funil: ReturnType<typeof modeloFunil>;
  mapa: ReturnType<typeof modeloMapaFaixas>;
  atividades: ReturnType<typeof modeloAtividades>;
}

const linha = { display: 'flex', gap: 16, flexWrap: 'wrap', alignItems: 'stretch' } as const;

export function BottomRow({ ranking, funil, mapa, atividades }: Props) {
  return (
    <>
      <div style={linha}>
        <RankingHighlights ranking={ranking} />
        <StageFunnel funil={funil} />
      </div>
      <div style={linha}>
        <TrailHeatmap mapa={mapa} />
        <RecentActivity atividades={atividades} />
      </div>
      <footer style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 16, flexWrap: 'wrap', fontSize: 13, color: '#4a625d', marginTop: 'auto' }}>
        <p style={{ margin: 0 }}>O ranking indica maturidade auditada e não substitui a decisão do comitê.</p>
        <nav aria-label="Rodapé" style={{ display: 'flex', gap: 22 }}>
          <a href="#sobre" style={{ fontSize: 13, fontWeight: 600 }}>
            Sobre a plataforma
          </a>
          <a href="#privacidade" style={{ fontSize: 13, fontWeight: 600 }}>
            Privacidade e segurança
          </a>
        </nav>
      </footer>
    </>
  );
}
