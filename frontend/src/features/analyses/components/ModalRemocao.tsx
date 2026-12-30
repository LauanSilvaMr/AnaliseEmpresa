/**
 * Remover empresa da Central (Arquivar, Lixeira ou Apagar definitivamente) e consultar
 * Arquivadas, Lixeira e Baú (restaurar ou apagar de vez). As regras ficam no servidor.
 */
import { useCallback, useEffect, useState, type CSSProperties, type ReactElement } from 'react';
import { MOTIVOS_SAIDA, type MotivoSaidaCodigo } from '../../../../../shared/motivos-saida.mjs';
import {
  FRASE_DEFINITIVA,
  apagarDefinitivamente,
  arquivar,
  listarGuardadas,
  moverParaLixeira,
  permissoesRetencao,
  recarregarSistema,
  restaurar,
  type EmpresaGuardada,
  type EstadoGuarda,
} from '../remocao';
import { Modal } from './Comum';

const VERMELHO = '#b42318';
const MIN_MOTIVO = 8;
const campo: CSSProperties = { border: '1px solid #d6e3de', borderRadius: 10, padding: '10px 12px', fontSize: 15, width: '100%', fontFamily: 'inherit', background: '#fff' };
const rotulo: CSSProperties = { display: 'block', fontWeight: 700, fontSize: 14, margin: '14px 0 6px', color: '#1f3d37' };
const dica: CSSProperties = { margin: '4px 0 0', color: '#5f746d', fontSize: 13 };
const data = (iso: string | null) => (iso ? new Date(iso).toLocaleDateString('pt-BR') : '—');

type Acao = 'arquivar' | 'lixeira' | 'apagar';
const OPCOES: ReadonlyArray<{ id: Acao; titulo: string; texto: string }> = [
  { id: 'arquivar', titulo: 'Arquivar', texto: 'Sai da fila e dos painéis. Pode ser restaurada em Arquivadas; depois de 30 dias vai para o Baú.' },
  { id: 'lixeira', titulo: 'Mover para a Lixeira', texto: 'Sai da fila. Pode ser restaurada por 15 dias; depois vai para o Baú, só para consulta.' },
  { id: 'apagar', titulo: 'Apagar definitivamente', texto: 'Apaga a empresa, a análise e os registros dela. Não há como restaurar.' },
];

/** Nome, motivo e (para apagar) frase e senha; devolve os valores e se estão completos. */
function useConfirmacao(nome: string, definitiva: boolean) {
  const [digitado, setDigitado] = useState('');
  const [motivo, setMotivo] = useState('');
  const [frase, setFrase] = useState('');
  const [senha, setSenha] = useState('');
  const ok = digitado === nome && motivo.trim().length >= MIN_MOTIVO && (!definitiva || (frase === FRASE_DEFINITIVA && senha.length > 0));
  const campos = (prefixo: string) => (
    <>
      <label style={rotulo} htmlFor={`${prefixo}-motivo`}>
        Motivo
      </label>
      <textarea id={`${prefixo}-motivo`} rows={2} style={campo} value={motivo} placeholder={`Por que esta ação? (mín. ${MIN_MOTIVO} caracteres)`} onChange={(ev) => setMotivo(ev.target.value)} />
      <label style={rotulo} htmlFor={`${prefixo}-nome`}>
        Digite o nome da empresa para confirmar: <b style={{ userSelect: 'all' }}>{nome}</b>
      </label>
      <input id={`${prefixo}-nome`} style={campo} autoComplete="off" value={digitado} onChange={(ev) => setDigitado(ev.target.value)} />
      {definitiva && (
        <>
          <label style={rotulo} htmlFor={`${prefixo}-frase`}>
            Digite <b>{FRASE_DEFINITIVA}</b>
          </label>
          <input id={`${prefixo}-frase`} style={campo} autoComplete="off" value={frase} onChange={(ev) => setFrase(ev.target.value)} />
          <label style={rotulo} htmlFor={`${prefixo}-senha`}>
            Confirme sua senha
          </label>
          <input id={`${prefixo}-senha`} type="password" style={campo} autoComplete="current-password" value={senha} onChange={(ev) => setSenha(ev.target.value)} />
        </>
      )}
    </>
  );
  return { ok, motivo: motivo.trim(), senha, campos };
}

function Erro({ texto }: { texto: string }): ReactElement | null {
  if (!texto) return null;
  return (
    <p role="alert" style={{ margin: '14px 0 0', padding: '10px 12px', borderRadius: 10, background: '#fef3f2', color: VERMELHO, fontSize: 14 }}>
      {texto}
    </p>
  );
}

export interface AlvoRemocao {
  startupId: string;
  nome: string;
  setor: string;
  revisao: number;
}

/** Janela "Remover empresa", aberta pelo botão da linha da fila. */
export function ModalRemover({ alvo, aoFechar, avisar }: { alvo: AlvoRemocao; aoFechar: () => void; avisar: (t: string) => void }): ReactElement {
  const p = permissoesRetencao();
  const disponiveis = OPCOES.filter((o) => (o.id === 'arquivar' ? p.arquivar : o.id === 'lixeira' ? p.lixeira : p.apagar && p.lixeira));
  const [acao, setAcao] = useState<Acao>(disponiveis[0]?.id ?? 'arquivar');
  const [motivoSaida, setMotivoSaida] = useState<'' | MotivoSaidaCodigo>('');
  const [ocupado, setOcupado] = useState(false);
  const [erro, setErro] = useState('');
  const definitiva = acao === 'apagar';
  const c = useConfirmacao(alvo.nome, definitiva);

  const executar = async () => {
    setOcupado(true);
    setErro('');
    const conf = {
      nome: alvo.nome,
      motivo: c.motivo,
      revisao: alvo.revisao,
      ...(acao === 'arquivar' && motivoSaida ? { exitReason: { motivo: motivoSaida, texto: c.motivo.slice(0, 280) } } : {}),
    };
    try {
      if (acao === 'arquivar') await arquivar(alvo.startupId, conf);
      else if (acao === 'lixeira') await moverParaLixeira(alvo.startupId, conf);
      else await apagarDefinitivamente(alvo.startupId, 'ACTIVE', conf, c.senha);
      avisar(acao === 'arquivar' ? `${alvo.nome} foi arquivada` : acao === 'lixeira' ? `${alvo.nome} foi para a Lixeira` : `${alvo.nome} foi apagada`);
      recarregarSistema();
      aoFechar();
    } catch (e) {
      setErro(e instanceof Error ? e.message : 'Falha ao falar com o servidor.');
      if (definitiva) recarregarSistema();
    } finally {
      setOcupado(false);
    }
  };

  return (
    <Modal aoFechar={aoFechar} className="mc" rotulo={`Remover ${alvo.nome}`}>
      <div className="mh">
        <small>REMOVER EMPRESA</small>
        <h3>Remover {alvo.nome}?</h3>
        <p>{alvo.setor}</p>
      </div>
      <div className="mb" data-remocao>
        {!disponiveis.length ? (
          <p>Sua conta não tem permissão para remover empresas.</p>
        ) : (
          <>
            <div role="radiogroup" aria-label="O que fazer" style={{ display: 'grid', gap: 8 }}>
              {disponiveis.map((o) => {
                const on = acao === o.id;
                const cor = o.id === 'apagar' ? VERMELHO : '#14574b';
                return (
                  <label
                    key={o.id}
                    style={{ display: 'flex', gap: 12, alignItems: 'flex-start', padding: '12px 14px', borderRadius: 12, cursor: 'pointer', border: `1.5px solid ${on ? cor : '#d6e3de'}`, background: on ? (o.id === 'apagar' ? '#fef3f2' : '#eef6f2') : '#fff' }}
                  >
                    <input type="radio" name="remocao-acao" value={o.id} checked={on} onChange={() => setAcao(o.id)} style={{ marginTop: 3, accentColor: cor }} />
                    <span>
                      <b style={{ color: o.id === 'apagar' ? VERMELHO : '#1f3d37' }}>{o.titulo}</b>
                      <span style={{ ...dica, display: 'block' }}>{o.texto}</span>
                    </span>
                  </label>
                );
              })}
            </div>
            {acao === 'arquivar' && (
              <>
                <label style={rotulo} htmlFor="rm-exit-reason">
                  Categoria de saída (opcional · estatística anonimizada)
                </label>
                <select id="rm-exit-reason" style={campo} value={motivoSaida} onChange={(ev) => setMotivoSaida(ev.target.value as '' | MotivoSaidaCodigo)}>
                  <option value="">Não classificado</option>
                  {(Object.entries(MOTIVOS_SAIDA) as Array<[MotivoSaidaCodigo, string]>).map(([k, v]) => (
                    <option key={k} value={k}>
                      {v}
                    </option>
                  ))}
                </select>
              </>
            )}
            {c.campos('rm')}
            <Erro texto={erro} />
          </>
        )}
      </div>
      <div className="mf">
        <span className="dsum" style={{ flex: 1 }}>
          {definitiva ? 'Esta ação não pode ser desfeita.' : 'Pode ser restaurada depois.'}
        </span>
        <button type="button" className="btn" onClick={aoFechar}>
          Cancelar
        </button>
        <button
          type="button"
          className="btn dk"
          data-confirmar-remocao
          disabled={!c.ok || ocupado || !disponiveis.length}
          style={definitiva ? { background: VERMELHO, borderColor: VERMELHO } : undefined}
          onClick={() => void executar()}
        >
          {ocupado ? 'Aguarde…' : OPCOES.find((o) => o.id === acao)?.titulo}
        </button>
      </div>
    </Modal>
  );
}

const ABAS: ReadonlyArray<{ id: EstadoGuarda; nome: string; texto: string }> = [
  { id: 'ARCHIVED', nome: 'Arquivadas', texto: 'Fora da fila. Vão para o Baú 30 dias depois de arquivadas.' },
  { id: 'TRASH', nome: 'Lixeira', texto: 'Restauráveis por 15 dias. Depois vão para o Baú.' },
  { id: 'VAULT', nome: 'Baú', texto: 'Cópias inativas. As que vieram da Lixeira são só para consulta.' },
];

function Acoes({ e, aoConcluir }: { e: EmpresaGuardada; aoConcluir: (texto: string) => void }): ReactElement {
  const p = permissoesRetencao();
  const restauravel = p.restaurar && !(e.storageState === 'VAULT' && e.deletedAt);
  const apagavel = p.apagar && (e.storageState === 'TRASH' || e.storageState === 'VAULT');
  const [modo, setModo] = useState<'' | 'restaurar' | 'apagar'>('');
  const [ocupado, setOcupado] = useState(false);
  const [erro, setErro] = useState('');
  const c = useConfirmacao(e.name, modo === 'apagar');
  if (!restauravel && !apagavel) return <span style={dica}>Somente consulta</span>;
  const executar = async () => {
    setOcupado(true);
    setErro('');
    try {
      if (modo === 'restaurar') await restaurar(e, c.motivo);
      else await apagarDefinitivamente(e.id, e.storageState, { nome: e.name, motivo: c.motivo, revisao: e.archiveRevision }, c.senha);
      recarregarSistema();
      aoConcluir(modo === 'restaurar' ? `${e.name} voltou para a fila` : `${e.name} foi apagada`);
    } catch (x) {
      setErro(x instanceof Error ? x.message : 'Falha ao falar com o servidor.');
    } finally {
      setOcupado(false);
    }
  };
  if (!modo)
    return (
      <div style={{ display: 'flex', gap: 8, justifyContent: 'flex-end' }}>
        {restauravel && (
          <button type="button" className="btn" onClick={() => setModo('restaurar')}>
            Restaurar
          </button>
        )}
        {apagavel && (
          <button type="button" className="btn" style={{ borderColor: VERMELHO, color: VERMELHO }} onClick={() => setModo('apagar')}>
            Apagar
          </button>
        )}
      </div>
    );
  return (
    <div style={{ gridColumn: '1 / -1', background: modo === 'apagar' ? '#fef3f2' : '#eef6f2', borderRadius: 12, padding: '4px 14px 14px' }}>
      {c.campos(`g-${e.id}`)}
      <Erro texto={erro} />
      <div style={{ display: 'flex', gap: 8, justifyContent: 'flex-end', marginTop: 12 }}>
        <button type="button" className="btn" onClick={() => setModo('')}>
          Cancelar
        </button>
        <button type="button" className="btn dk" disabled={!c.ok || ocupado} style={modo === 'apagar' ? { background: VERMELHO, borderColor: VERMELHO } : undefined} onClick={() => void executar()}>
          {ocupado ? 'Aguarde…' : modo === 'restaurar' ? 'Restaurar para a fila' : 'Apagar definitivamente'}
        </button>
      </div>
    </div>
  );
}

/** Janela "Arquivadas e Lixeira", aberta pelo botão do cabeçalho da Central. */
export function ModalGuardadas({ aoFechar, avisar }: { aoFechar: () => void; avisar: (t: string) => void }): ReactElement {
  const [aba, setAba] = useState<EstadoGuarda>('TRASH');
  const [itens, setItens] = useState<EmpresaGuardada[] | null>(null);
  const [erro, setErro] = useState('');
  const [versao, setVersao] = useState(0);
  const carregar = useCallback(() => {
    setItens(null);
    setErro('');
    setVersao((v) => v + 1);
  }, []);
  useEffect(() => {
    let vivo = true;
    listarGuardadas(aba)
      .then((r) => vivo && setItens(r))
      .catch((e: Error) => vivo && (setErro(e.message), setItens([])));
    return () => {
      vivo = false;
    };
  }, [aba, versao]);
  const atual = ABAS.find((a) => a.id === aba)!;
  return (
    <Modal aoFechar={aoFechar} className="mc" rotulo="Arquivadas e Lixeira">
      <div className="mh">
        <small>EMPRESAS REMOVIDAS</small>
        <h3>Arquivadas, Lixeira e Baú</h3>
        <p>{atual.texto}</p>
      </div>
      <div className="mb" data-guardadas>
        <div role="tablist" aria-label="Lista" style={{ display: 'flex', gap: 8, marginBottom: 14 }}>
          {ABAS.map((a) => (
            <button key={a.id} type="button" role="tab" aria-selected={aba === a.id} className={`btn ${aba === a.id ? 'dk' : ''}`} onClick={() => { setAba(a.id); carregar(); }}>
              {a.nome}
            </button>
          ))}
        </div>
        <Erro texto={erro} />
        {itens === null ? (
          <p style={dica}>Carregando…</p>
        ) : !itens.length ? (
          !erro && <p style={dica}>Nenhuma empresa em {atual.nome}.</p>
        ) : (
          <div style={{ display: 'grid', gap: 10 }}>
            {itens.map((e) => (
              <div key={e.id} data-guardada={e.name} style={{ display: 'grid', gridTemplateColumns: '1fr auto', gap: 10, alignItems: 'center', border: '1px solid #d6e3de', borderRadius: 12, padding: '12px 14px' }}>
                <div style={{ minWidth: 0 }}>
                  <b style={{ display: 'block' }}>{e.name}</b>
                  <span style={dica}>
                    {e.sector || 'Setor não informado'} · {e.deletedAt ? `na Lixeira desde ${data(e.deletedAt)}` : `arquivada em ${data(e.archivedAt)}`}
                    {aba !== 'VAULT' && e.vaultAt ? ` · vai para o Baú em ${data(e.vaultAt)}` : ''}
                  </span>
                </div>
                <Acoes
                  e={e}
                  aoConcluir={(t) => {
                    avisar(t);
                    carregar();
                  }}
                />
              </div>
            ))}
          </div>
        )}
      </div>
      <div className="mf">
        <span className="dsum" style={{ flex: 1 }} />
        <button type="button" className="btn" onClick={aoFechar}>
          Fechar
        </button>
      </div>
    </Modal>
  );
}
