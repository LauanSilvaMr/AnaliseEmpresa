/** Janela Dados: conferência do que veio da origem e preenchimento do que falta. */
import { TermosDaEtapa } from './TermosDaEtapa';
import { useEffect, useRef, useState, type ReactElement } from 'react';
import { CAMPOS, LGPD_CONFIRMADO, MOTIVOS_JUSTIFICATIVA, PORTES, SITUACOES, UFS, campoValido, lerJustificativa, motivoInvalido, progressoDados, type ChaveCampo, type Campos, type DefCampo } from '../../../../../shared/analysis-flow.mjs';
import { lerAnalise, reconfirmarReceita } from '../api';
import { GRUPOS_DADOS, ORIGENS, ROTULOS, SETORES, VERTICAIS } from '../config';
import { segmentoDe, segmentosDoSetor, setorDe } from '../../../../../shared/setores-adtis.mjs';
import { isoDia, origemDe } from '../lib';
import { fecharModal, salvarDados, useCentral } from '../store';
import type { LinhaFila } from '../types';
import { Modal, cor } from './Comum';

const MASCARAS: readonly ChaveCampo[] = ['cnpj', 'cep', 'data_dados', 'data_abertura', 'contato', 'score'];
function mascara(k: ChaveCampo, v: string): string {
  const d = v.replace(/\D/g, '');
  if (k === 'cnpj')
    return d
      .slice(0, 14)
      .replace(/^(\d{2})(\d)/, '$1.$2')
      .replace(/^(\d{2})\.(\d{3})(\d)/, '$1.$2.$3')
      .replace(/\.(\d{3})(\d)/, '.$1/$2')
      .replace(/(\d{4})(\d)/, '$1-$2');
  if (k === 'cep') return d.slice(0, 8).replace(/^(\d{5})(\d)/, '$1-$2');
  if (k === 'data_dados' || k === 'data_abertura') return d.slice(0, 8).replace(/^(\d{2})(\d)/, '$1/$2').replace(/^(\d{2})\/(\d{2})(\d)/, '$1/$2/$3');
  if (k === 'contato') {
    if (/[@a-zA-Z]/.test(v)) return v.replace(/\s/g, '').toLowerCase();
    const x = d.slice(0, 11);
    return x.length < 3 ? (x ? '(' + x : '') : x.length < 7 ? `(${x.slice(0, 2)}) ${x.slice(2)}` : x.length < 11 ? `(${x.slice(0, 2)}) ${x.slice(2, 6)}-${x.slice(6)}` : `(${x.slice(0, 2)}) ${x.slice(2, 7)}-${x.slice(7)}`;
  }
  if (k === 'score') return d.slice(0, 3).replace(/^0+(?=\d)/, '');
  return v;
}

const dataBR = (v: string | undefined) => {
  const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(v ?? '');
  return m ? `${m[3]}/${m[2]}/${m[1]}` : '';
};
/**
 * Data e hora (ISO com fuso) → dia LOCAL dd/mm/aaaa. Antes a data era cortada do texto em UTC: às 21h52 de
 * 13/12 em Fortaleza o UTC já é 14/12, e a validação (dia local) via a data como "no futuro" e travava a conclusão.
 */
const dataLocalBR = (v: string | undefined) => {
  const t = v ? new Date(v) : null;
  if (!t || Number.isNaN(t.getTime())) return dataBR(v);
  const d = (x: number) => String(x).padStart(2, '0');
  return `${d(t.getDate())}/${d(t.getMonth() + 1)}/${t.getFullYear()}`;
};
type Origem = 'Receita' | 'Formulário' | 'Cadastro' | 'Analista';
/** Porte da Receita (ex.: "MICRO EMPRESA", "EMPRESA DE PEQUENO PORTE") → opção da tela; "DEMAIS" fica para o analista. */
const porteDe = (s: string | undefined): string => {
  const t = String(s ?? '').toUpperCase();
  if (/\bMEI\b|MICROEMPREENDEDOR/.test(t)) return PORTES[0];
  if (/MICRO|\bME\b/.test(t)) return PORTES[1];
  if (/PEQUENO|\bEPP\b/.test(t)) return PORTES[2];
  return '';
};
const situacaoDe = (s: string | undefined) => SITUACOES.find((x) => x.toUpperCase() === String(s ?? '').toUpperCase()) ?? '';

/** Valores que vieram do cadastro real (origem), para conferir. */
/** De onde veio cada valor preenchido automaticamente (mostrado ao lado do campo). */
function origens(c: Campos, reg: Record<string, unknown>, perfilSetor: unknown): Partial<Record<ChaveCampo, Origem>> {
  const out: Partial<Record<ChaveCampo, Origem>> = {};
  const daReceita: ChaveCampo[] = ['razao', 'situacao', 'porte', 'natureza', 'municipio', 'uf', 'data_abertura'];
  for (const k of Object.keys(c) as ChaveCampo[]) {
    if (!String(c[k] ?? '').trim()) continue;
    out[k] = daReceita.includes(k) && Object.keys(reg).length ? 'Receita' : (k === 'setor' || k === 'segmento') && perfilSetor ? 'Formulário' : 'Cadastro';
  }
  return out;
}

async function preencher(l: LinhaFila): Promise<{ campos: Campos; origem: Partial<Record<ChaveCampo, Origem>> }> {
  const a = await lerAnalise(l.id);
  const o = a.onboarding ?? {};
  const reg = o.registry ?? {};
  const endereco = [o.address, a.city, o.state].filter(Boolean).join(', ');
  const campos: Campos = {
    // A análise devolve o documento mascarado; o CNPJ completo vem da projeção da fila (GET /api/startups).
    cnpj: mascara('cnpj', String(l.e.dados?.cnpj ?? '')),
    // Protocolo da liberação para a triagem (Dash Empresas).
    doc: String(l.e.dados?.protocolo ?? ''),
    nome: a.name || l.e.n,
    razao: o.legalName || reg.legalName || '',
    responsavel: o.contactName || '',
    contato: o.email || o.phone || '',
    // Setor e segmento da empresa (formulário do Diagnóstico ou cadastro), nunca o código CNAE.
    setor: setorDe(o.childOrigin?.perfil?.setor) || setorDe(o.businessModel) || setorDe(a.sector),
    data_dados: dataLocalBR(a.created_at),
    data_abertura: dataBR(o.foundationDate),
    situacao: situacaoDe(reg.status),
    segmento: segmentoDe(o.childOrigin?.perfil?.setor) || segmentoDe(o.businessModel) || segmentoDe(a.sector),
    cep: mascara('cep', o.postalCode || ''),
    endereco,
    porte: porteDe(reg.companySize),
    natureza: reg.legalNature || '',
    municipio: reg.city || a.city || '',
    uf: UFS.includes(String(reg.state || o.state || '').toUpperCase()) ? String(reg.state || o.state).toUpperCase() : '',
  };
  return { campos, origem: origens(campos, reg as Record<string, unknown>, o.childOrigin?.perfil?.setor) };
}

function Verticais({ v1, v2, mudar }: { v1: string; v2: string; mudar: (v1: string, v2: string, msg: string) => void }): ReactElement {
  const nome = (c: string) => {
    const v = VERTICAIS.find((x) => x.c === c);
    return v ? `${v.c} · ${v.n}` : 'nenhuma';
  };
  const primaria = (c: string) => {
    const n1 = v1 === c ? '' : c;
    let n2 = v2;
    let msg = '';
    if (n2 === c) {
      n2 = '';
      msg = `A ${c} era a secundária e passou a primária: só pode haver 1 de cada.`;
    }
    if (v1 && n1 && v1 !== n1) msg = `Primária trocada de ${v1} para ${n1}: só pode haver 1.`;
    mudar(n1, n2, msg);
  };
  const secundaria = (c: string) => {
    if (v1 === c) return;
    const n2 = v2 === c ? '' : c;
    mudar(v1, n2, v2 && n2 && v2 !== n2 ? `Secundária trocada de ${v2} para ${n2}: só pode haver 1.` : '');
  };
  return (
    <>
      <div className="vwarn">
        <b>Só pode haver 1.</b> Escolha apenas 1 vertical primária e, se quiser, apenas 1 secundária. Ao escolher outra, a anterior é substituída.
      </div>
      <div className="vsum">
        Primária: <b>{nome(v1)}</b> · Secundária: <b>{nome(v2)}</b>
      </div>
      <div className="vgrid">
        {VERTICAIS.map((v) => (
          <div key={v.c} className={`vcard ${v.top ? 'top' : ''} ${v.c === v1 ? 'pri' : ''} ${v.c === v2 ? 'sec' : ''}`} style={cor(v.col)}>
            <div className="vh">
              <b>
                {v.c} · {v.n}
              </b>
              <em className="vb">{v.c === v1 ? 'Primária' : v.c === v2 ? 'Secundária' : ''}</em>
            </div>
            <span className="vs">{v.full}</span>
            <p>{v.mk}</p>
            <span className="vt">{v.tag}</span>
            <div className="vact">
              <button type="button" data-vp={v.c} onClick={() => primaria(v.c)}>
                Primária
              </button>
              <button type="button" data-vs={v.c} disabled={v.c === v1} onClick={() => secundaria(v.c)}>
                Secundária
              </button>
            </div>
          </div>
        ))}
      </div>
    </>
  );
}

export function ModalDados({ l }: { l: LinhaFila }): ReactElement {
  const { ocupado } = useCentral();
  const salvo = l.fluxo.data.dados;
  const o = ORIGENS[origemDe(l.e)];
  const [campos, setCampos] = useState<Campos>(salvo?.campos ?? {});
  const [recebidos, setRecebidos] = useState<ChaveCampo[]>(salvo?.recebidos ?? []);
  const [conferidos, setConferidos] = useState<ChaveCampo[]>(salvo?.conferidos ?? []);
  const [carregando, setCarregando] = useState(!salvo);
  const [flash, setFlash] = useState('');
  // Origem de cada valor nesta sessão (Receita, Formulário, Cadastro ou Analista, quando editado à mão).
  const [origem, setOrigem] = useState<Partial<Record<ChaveCampo, Origem>>>({});
  const [reconf, setReconf] = useState<{ ocupado: boolean; msg: string; erro: boolean }>({ ocupado: false, msg: '', erro: false });

  /** Reconsulta a Receita pelo CNPJ registrado e atualiza os campos públicos (nunca o CNPJ). */
  const reconfirmar = async () => {
    setReconf({ ocupado: true, msg: '', erro: false });
    try {
      const reg = (await reconfirmarReceita(l.id)).onboarding?.registry ?? {};
      const rua = [reg.streetType, reg.street].filter(Boolean).join(' ');
      const novos: Campos = {
        razao: reg.legalName || '',
        situacao: situacaoDe(reg.status),
        data_abertura: dataBR(reg.foundationDate),
        cep: mascara('cep', reg.postalCode || ''),
        endereco: rua ? [rua, reg.streetNumber || 'S/N', reg.neighborhood, reg.city, reg.state].filter(Boolean).join(', ') : '',
        porte: porteDe(reg.companySize),
        natureza: reg.legalNature || '',
        municipio: reg.city || '',
        uf: UFS.includes(String(reg.state ?? '').toUpperCase()) ? String(reg.state).toUpperCase() : '',
      };
      const norm = (v: unknown) => String(v ?? '').normalize('NFD').replace(/[^a-z0-9]/gi, '').toLowerCase();
      const mudou = (Object.keys(novos) as ChaveCampo[]).filter((k) => String(novos[k] ?? '').trim() && norm(novos[k]) !== norm(campos[k]));
      if (mudou.length) {
        setOrigem((x) => ({ ...x, ...Object.fromEntries(mudou.map((k) => [k, 'Receita' as Origem])) }));
        setCampos((c) => ({ ...c, ...Object.fromEntries(mudou.map((k) => [k, novos[k]])) }));
        setRecebidos((r) => [...new Set([...r, ...mudou])]);
        setConferidos((c) => c.filter((k) => !mudou.includes(k)));
      }
      const hora = new Date().toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' });
      setReconf({ ocupado: false, erro: false, msg: mudou.length
        ? `Receita reconsultada às ${hora}: ${mudou.length} campo(s) atualizado(s) — ${mudou.map((k) => ROTULOS[k]?.l ?? k).join(', ')}. Confira de novo.`
        : `Receita reconsultada às ${hora}: os dados conferem com o cadastro.` });
    } catch (e) {
      setReconf({ ocupado: false, erro: true, msg: e instanceof Error && e.message ? e.message : 'Não foi possível reconsultar a Receita.' });
    }
  };
  const temporizador = useRef(0);

  useEffect(() => {
    if (salvo) return;
    let vivo = true;
    preencher(l)
      .catch(() => ({ campos: { nome: l.e.n, setor: setorDe(l.e.s), segmento: segmentoDe(l.e.s), data_dados: dataBR(isoDia(new Date())) } as Campos, origem: {} }))
      .then(({ campos: c, origem: org }) => {
        if (!vivo) return;
        setOrigem(org);
        const rec = o.recebe.filter((k) => String(c[k] ?? '').trim());
        setCampos(c);
        setRecebidos([...rec]);
        setCarregando(false);
      });
    return () => {
      vivo = false;
      window.clearTimeout(temporizador.current);
    };
    // Só na montagem: a janela é montada com key = id da análise.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const mudar = (k: ChaveCampo, v: string) => {
    setOrigem((x) => ({ ...x, [k]: 'Analista' }));
    setCampos((c) => ({ ...c, [k]: MASCARAS.includes(k) ? mascara(k, v) : v }));
  };
  const motivo = (k: ChaveCampo) => motivoInvalido(k, campos[k], campos);
  const preenchido = (k: ChaveCampo) => !!String(campos[k] ?? '').trim();
  // Rodapé: "Corrija" (valor inválido) separado de "Falta" (obrigatório vazio).
  const invalidos = CAMPOS.filter((f) => f.k !== 'vert2' && preenchido(f.k) && motivo(f.k));
  const faltando = CAMPOS.filter((f) => f.k !== 'vert2' && f.r && !preenchido(f.k));
  const irPara = (k: ChaveCampo) => document.querySelector<HTMLElement>(`[data-w="${k}"]`)?.scrollIntoView({ behavior: 'smooth', block: 'center' });
  const conferir = (k: ChaveCampo, on: boolean) => setConferidos((c) => (on ? [...new Set([...c, k])] : c.filter((x) => x !== k)));
  const p = progressoDados(campos, recebidos, conferidos);
  const isR = (k: ChaveCampo) => recebidos.includes(k);
  const ok = (f: DefCampo) => campoValido(f.k, campos[f.k], campos);
  const feito = (f: DefCampo) => (isR(f.k) ? conferidos.includes(f.k) && ok(f) : !!String(campos[f.k] ?? '').trim() && ok(f));
  const limpo = () => Object.fromEntries(Object.entries(campos).map(([k, v]) => [k, String(v ?? '').trim()])) as Campos;

  const controle = (f: DefCampo): ReactElement => {
    const r = ROTULOS[f.k];
    const v = campos[f.k] ?? '';
    const ruim = !!String(v).trim() && !ok(f);
    if (f.t === 'sel') {
      const opcoes = f.k === 'situacao' ? SITUACOES : f.k === 'setor' ? SETORES : f.k === 'segmento' ? segmentosDoSetor(String(campos.setor ?? '')) : f.k === 'porte' ? PORTES : f.k === 'uf' ? UFS : VERTICAIS.map((x) => x.c);
      return (
        <select className={ruim ? 'bad' : ''} value={v} onChange={(ev) => mudar(f.k, ev.target.value)} aria-label={r.l}>
          <option value="">{f.r ? 'Selecione' : '— nenhuma —'}</option>
          {opcoes.map((x) => (
            <option key={x} value={x}>
              {x}
            </option>
          ))}
        </select>
      );
    }
    if (f.t === 'lgpd')
      return (
        <label className="dsc-lgpd">
          <input type="checkbox" checked={v === LGPD_CONFIRMADO} onChange={(ev) => mudar(f.k, ev.target.checked ? LGPD_CONFIRMADO : '')} aria-label={r.l} />
          A empresa foi informada e confirmou o tratamento dos seus dados para a avaliação DISEC (LGPD).
        </label>
      );
    if (f.k === 'just') {
      // Justificativa concreta: motivo da lista + complemento quando o motivo pede (divergência, outro).
      const j = lerJustificativa(v);
      const m = MOTIVOS_JUSTIFICATIVA.find((x) => x.id === j.motivo);
      const compor = (id: string, comp: string) => {
        const mm = MOTIVOS_JUSTIFICATIVA.find((x) => x.id === id);
        mudar('just', mm ? (comp.trim() ? `${mm.texto}: ${comp}` : `${mm.texto}.`) : comp);
      };
      return (
        <div style={{ display: 'grid', gap: 6 }}>
          <select aria-label="Motivo da justificativa" value={j.motivo} onChange={(ev) => compor(ev.target.value, j.complemento)}>
            <option value="">Texto livre</option>
            {MOTIVOS_JUSTIFICATIVA.map((x) => (
              <option key={x.id} value={x.id}>
                {x.texto}
              </option>
            ))}
          </select>
          {(!m || m.complemento || j.complemento) && (
            <textarea
              className={ruim ? 'bad' : ''}
              rows={2}
              aria-label={r.l}
              placeholder={m ? (m.id === 'divergencia' ? 'O que estava diferente e qual valor ficou (ex.: razão social atualizada pela Receita).' : 'Explique em uma frase.') : 'O que foi conferido e onde (ex.: dados conferidos na Receita em 13/12).'}
              value={j.complemento}
              onChange={(ev) => compor(j.motivo, ev.target.value)}
            />
          )}
        </div>
      );
    }
    if (f.t === 'area') return <textarea className={ruim ? 'bad' : ''} rows={3} placeholder={r.ph} value={v} onChange={(ev) => mudar(f.k, ev.target.value)} aria-label={r.l} />;
    const numerico = f.t === 'date' || f.t === 'cnpj' || f.t === 'cep';
    return (
      <input
        className={ruim ? 'bad' : ''}
        type="text"
        inputMode={numerico ? 'numeric' : f.k === 'contato' ? 'email' : f.k === 'score' ? 'numeric' : undefined}
        maxLength={f.t === 'date' ? 10 : f.k === 'contato' ? 80 : undefined}
        autoCapitalize={f.k === 'contato' ? 'off' : undefined}
        placeholder={f.t === 'date' ? 'dd/mm/aaaa' : r.ph}
        value={v}
        onChange={(ev) => mudar(f.k, ev.target.value)}
        aria-label={r.l}
      />
    );
  };

  const campo = (k: ChaveCampo): ReactElement | null => {
    if (k === 'vert2') return null;
    const f = CAMPOS.find((x) => x.k === k) as DefCampo;
    const r = isR(k);
    const rot = ROTULOS[k];
    return (
      <div key={k} className={`fld2 ${rot.w ? 'w' : ''} ${r ? 'rc' : ''} ${feito(f) ? 'done' : ''}`} data-w={k}>
        <div className="lb">
          <label>{rot.l}</label>
          {r ? (
            // Conferência compacta, ao lado do rótulo (antes era um cartão grande embaixo de cada campo).
            <label style={{ display: 'inline-flex', alignItems: 'center', gap: 6, cursor: 'pointer' }} title="Marque depois de conferir o valor com a origem">
              <input type="checkbox" data-c={k} checked={conferidos.includes(k)} onChange={(ev) => conferir(k, ev.target.checked)} style={{ width: 15, height: 15, margin: 0, accentColor: '#15803d' }} />
              <span className="bd cf" style={conferidos.includes(k) ? { background: '#15803d' } : undefined}>{conferidos.includes(k) ? 'Conferido' : 'Conferir'}</span>
            </label>
          ) : (
            <span className={`bd ${f.r ? 'rq' : 'op'}`}>{f.r ? 'Preencher' : 'Opcional'}</span>
          )}
        </div>
        {f.t === 'vert' ? (
          <Verticais
            v1={campos.vert1 ?? ''}
            v2={campos.vert2 ?? ''}
            mudar={(a, b, msg) => {
              setCampos((c) => ({ ...c, vert1: a, vert2: b }));
              setFlash(msg);
              window.clearTimeout(temporizador.current);
              if (msg) temporizador.current = window.setTimeout(() => setFlash(''), 4000);
            }}
          />
        ) : (
          controle(f)
        )}
        {f.t === 'vert' && flash && (
          <div className="vflash" style={{ display: 'block' }}>
            {flash}
          </div>
        )}
        {f.t !== 'vert' && (motivo(k) && String(campos[k] ?? '').trim() ? (
          <small role="alert" data-invalido={k} style={{ color: '#b42318', fontSize: 12 }}>{motivo(k)}</small>
        ) : origem[k] ? (
          <small data-origem={k} style={{ color: '#64748b', fontSize: 11.5 }}>Origem: {origem[k]}</small>
        ) : null)}
      </div>
    );
  };

  return (
    <Modal aoFechar={fecharModal} className="mc dm" rotulo={`Dados · ${l.e.n}`}>
      <div className="mh">
        <small>DADOS · ORIGEM: {o.nome.toUpperCase()}</small>
        <h3>Conferência e preenchimento</h3>
        <p>
          {l.e.n} · {l.e.s}
        </p>
        <div className="dp">
          <div className="dpb">
            <i style={{ width: `${p.pct}%` }} />
          </div>
          <span>
            {p.feitos} de {p.total} itens · {p.pct}%
          </span>
        </div>
      </div>
      <div className="mb">
        {carregando ? (
          <div className="empty">Carregando os dados do cadastro…</div>
        ) : (
          <>
            <div className="dnote">
              <span className="tg">{o.curto}</span>
              <p>{o.desc}</p>
              {recebidos.length > 0 && (
                <button type="button" className="btn" onClick={() => setConferidos([...recebidos])}>
                  Marcar todos como conferidos
                </button>
              )}
            </div>
            {GRUPOS_DADOS.map(([t, ks]) => {
              const nc = ks.filter(isR).length;
              return (
                <section key={t} className="grp">
                  <div className="gh">
                    <h4>{t}</h4>
                    {t === 'Registro e situação cadastral' && (
                      <button type="button" className="btn rcf" disabled={reconf.ocupado || !campoValido('cnpj', campos.cnpj)} title={campoValido('cnpj', campos.cnpj) ? 'Consulta de novo a Receita pelo CNPJ e atualiza os dados públicos' : 'Informe o CNPJ para reconsultar'} onClick={() => void reconfirmar()}>
                        {reconf.ocupado ? 'Reconsultando…' : 'Reconfirmar na Receita'}
                      </button>
                    )}
                    <span>
                      {nc} a conferir · {ks.length - nc} a preencher
                    </span>
                  </div>
                  {t === 'Registro e situação cadastral' && reconf.msg && (
                    <div className={`rcfmsg ${reconf.erro ? 'err' : ''}`} role="status">{reconf.msg}</div>
                  )}
                  <div className={`gg ${['Classificação', 'Contato', 'Localização'].includes(t) ? 'c2' : ''}`}>{ks.map(campo)}</div>
                </section>
              );
            })}
          </>
        )}
        {l.fluxo.data.workflow === '2026.12.4' && <TermosDaEtapa analysisId={l.id} stage={1} />}
      </div>
      <div className="mf">
        <span className="dsum" data-pendencias-dados style={{ flex: '1 1 auto', minWidth: 0 }}>
          Conferidos {p.conferidos} de {p.aConferir}
          {([['Corrija', invalidos, '#b42318'], ['Falta', faltando, '#b45309']] as const).map(([rot, lista, tom]) =>
            lista.length > 0 ? (
              <span key={rot}>
                {` · ${rot}: `}
                {lista.map((f, i) => (
                  <button key={f.k} type="button" onClick={() => irPara(f.k)} title={motivo(f.k) ?? ''} style={{ border: 0, background: 'none', padding: 0, color: tom, textDecoration: 'underline', cursor: 'pointer', font: 'inherit' }}>
                    {(i ? ', ' : '') + (ROTULOS[f.k]?.l ?? f.k)}
                  </button>
                ))}
              </span>
            ) : null,
          )}
        </span>
        <button type="button" className="btn" onClick={fecharModal}>
          Cancelar
        </button>
        <button type="button" className="btn" disabled={ocupado || carregando} onClick={() => void salvarDados(l, limpo(), recebidos, conferidos, false)}>
          Salvar rascunho
        </button>
        <button type="button" className="btn dk" disabled={ocupado || carregando || !p.concluivel} onClick={() => void salvarDados(l, limpo(), recebidos, conferidos, true)}>
          Concluir dados → N1
        </button>
      </div>
    </Modal>
  );
}
