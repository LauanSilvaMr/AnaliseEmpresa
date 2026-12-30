/**
 * Pódio: as 3 primeiras publicadas, exibidas como 2º, 1º e 3º.
 * 1º verde institucional (texto branco), 2º verde-água claro, 3º branco. Sem troféu nem medalha.
 */
import { corTrilha } from '../utils/dados';
import { num, setorCidade } from '../utils/formato';
import { Avatar, TrilhaPill } from './ui';

function Card({ d, lugar, onOpen }) {
  return (
    <div role="button" tabIndex={0} className={`pod ${lugar === 1 ? 'p1' : ''}`} data-lugar={lugar} onClick={(e) => onOpen(d.id, e.currentTarget)}
      onKeyDown={(e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); onOpen(d.id, e.currentTarget); } }}
      aria-label={`${lugar}º lugar: ${d.nome}, nota ${num(d.nota)}. Ver detalhes`}>
      <span className="pos">{lugar}º LUGAR</span>
      <div className="who">
        <Avatar nome={d.nome} />
        <div style={{ minWidth: 0 }}><h3>{d.nome}</h3><div className="sub">{setorCidade(d)}</div></div>
      </div>
      <div className="ct">
        <span>📞 {d.telefone || 'Telefone não informado'}</span>
        <span>✉️ {d.email || 'E-mail não informado'}</span>
      </div>
      <div className="s">{num(d.nota)}<small> /100</small></div>
      <div className="base" style={{ background: corTrilha(d.trilha) }} />
      <div style={{ marginTop: 8 }}><TrilhaPill trilha={d.trilha} /></div>
    </div>
  );
}

export default function Podium({ pub, onOpen }) {
  if (pub.length < 3) {
    return (
      <div className="empty">
        <b>O pódio ainda está vazio</b><br />
        A classificação começa quando a primeira avaliação DISEC for confirmada e publicada na Central de Análise.
        {pub.length > 0 && <> Hoje há {pub.length} empresa(s) publicada(s); o pódio aparece a partir de 3.</>}
      </div>
    );
  }
  return (
    <section className="card pad" style={{ marginTop: 14 }} aria-labelledby="rg4-podio">
      <h2 className="h2" id="rg4-podio">Pódio</h2>
      <p className="sub">As três empresas com maior nota DISEC publicada.</p>
      <div className="podium">
        <Card d={pub[1]} lugar={2} onOpen={onOpen} />
        <Card d={pub[0]} lugar={1} onOpen={onOpen} />
        <Card d={pub[2]} lugar={3} onOpen={onOpen} />
      </div>
    </section>
  );
}
