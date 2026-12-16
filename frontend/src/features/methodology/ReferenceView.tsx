/** React layout transcribed from the supplied HTML. The chart engine owns only its dynamic slots. */
import type { CSSProperties } from 'react';
export function ReferenceView(){return <div className="panel-surface">

<div hidden={true}><div id={"corte"}></div><div id={"mos"}></div><div id={"hx"}></div><div id={"media"}></div><div id={"rules"}></div><select id={"rc"}></select><div id={"gm"}></div><div id={"chg"}></div><textarea id={"j"}></textarea><button id={"send"}></button></div>
<div className={"app"}>

<section className={"faixa"} aria-label={"Metodologia e perguntas"}>
  <div className={"fx-l"}>
    <span className={"fx-pill"}>{"Governança · metodologia"}</span>
    <h2>{"Metodologia e perguntas da proposta"}</h2>
    <p>{"Revise critérios, pesos e perguntas antes de enviar a proposta para validação técnica."}</p>
  </div>
</section>

<section className={"card c12 r1"} id={"perg"} style={{"--ac": "#2563EB"} as CSSProperties}>
 <h3>{"Perguntas e critérios "}<small id={"qcount"}></small></h3>
 <div className={"form"}>
  <div className={"f"} style={{"flex": "3 1 260px"} as CSSProperties}>{"Nova pergunta"}<input id={"nq"} placeholder={"Enunciado (mín. 5 caracteres)"} /></div>
  <div className={"f"} style={{"flex": "2 1 200px"} as CSSProperties}>{"Critério"}<select id={"nc"}></select></div>
  <div className={"f"} style={{"flex": "0 0 74px"} as CSSProperties}>{"Peso 0–10"}<input id={"nw"} type={"number"} min={"0"} max={"10"} defaultValue={"5"} /></div>
  <button className={"pr"} id={"add"}>{"Criar pergunta"}</button>
 </div>
 <div className={"filters"}>
  <div className={"f"} style={{"flex": "0 0 150px"} as CSSProperties}>{"Pilar"}<select id={"fp"}><option value={"all"}>{"Todos"}</option><option value={"mat"}>{"Maturidade"}</option><option value={"ali"}>{"Alinhamento"}</option><option value={"pro"}>{"Prontidão"}</option></select></div>
  <div className={"f"} style={{"flex": "1 1 220px"} as CSSProperties}>{"Buscar"}<input id={"fq"} placeholder={"código ou texto"} /></div>
  <div className={"f"} style={{"flex": "0 0 130px"} as CSSProperties}>{"Mostrar"}<select id={"ps"}><option value={"5"}>{"5 em 5"}</option><option value={"10"}>{"10 em 10"}</option><option value={"all"}>{"Todas"}</option></select></div>
 </div>
 <div className={"tb"}><table id={"qtab"}></table></div>
 <div className={"pg"} id={"pager"}></div>
 <p className={"note"}>{"Criar, editar o enunciado, mudar o peso ou o critério e arquivar valem no rascunho. Remover pede um segundo clique de confirmação."}</p>
</section>

<section className={"card c12"} id={"vetores"} style={{"--ac": "#0E7C66"} as CSSProperties}>
 <h3>{"Vetores · as seis verticais "}<small>{"o que cada uma é e o que faz"}</small></h3>
 <div style={{"display": "grid", "gridTemplateColumns": "repeat(auto-fit,minmax(260px,1fr))", "gap": "12px", "marginTop": "10px"} as CSSProperties}>
  <div style={{"border": "1px solid #E2E8F0", "borderLeft": "4px solid #0E7C66", "borderRadius": "10px", "padding": "14px"} as CSSProperties}><b style={{"color": "#0E7C66"} as CSSProperties}>{"V1 · IFA"}</b><p style={{"margin": "6px 0 0"} as CSSProperties}><b>{"É:"}</b>{" insumos farmacêuticos ativos, a matéria-prima dos medicamentos."}</p><p style={{"margin": "4px 0 0"} as CSSProperties}><b>{"Faz:"}</b>{" fortalece a soberania produtiva em medicamentos."}</p><p style={{"margin": "4px 0 0", "color": "#64748B"} as CSSProperties}><b>{"Critério:"}</b>{" B1 · Alinhamento · peso 12%"}</p></div>
  <div style={{"border": "1px solid #E2E8F0", "borderLeft": "4px solid #0E7C66", "borderRadius": "10px", "padding": "14px"} as CSSProperties}><b style={{"color": "#0E7C66"} as CSSProperties}>{"V2 · Reativos de diagnóstico "}<span style={{"fontSize": "12px", "background": "#E9F7F2", "color": "#0E7C66", "borderRadius": "999px", "padding": "2px 8px"} as CSSProperties}>{"prioritária"}</span></b><p style={{"margin": "6px 0 0"} as CSSProperties}><b>{"É:"}</b>{" kits e reagentes usados em exames laboratoriais."}</p><p style={{"margin": "4px 0 0"} as CSSProperties}><b>{"Faz:"}</b>{" apoia o diagnóstico na rede de saúde."}</p><p style={{"margin": "4px 0 0", "color": "#64748B"} as CSSProperties}><b>{"Critério:"}</b>{" B1 · Alinhamento · peso 12%"}</p></div>
  <div style={{"border": "1px solid #E2E8F0", "borderLeft": "4px solid #0E7C66", "borderRadius": "10px", "padding": "14px"} as CSSProperties}><b style={{"color": "#0E7C66"} as CSSProperties}>{"V3 · Insumos médico-hospitalares"}</b><p style={{"margin": "6px 0 0"} as CSSProperties}><b>{"É:"}</b>{" dispositivos, equipamentos e materiais médicos, de alta complexidade."}</p><p style={{"margin": "4px 0 0"} as CSSProperties}><b>{"Faz:"}</b>{" abastece hospitais e serviços com tecnologia avançada."}</p><p style={{"margin": "4px 0 0", "color": "#64748B"} as CSSProperties}><b>{"Critério:"}</b>{" B1 · Alinhamento · peso 12%"}</p></div>
  <div style={{"border": "1px solid #E2E8F0", "borderLeft": "4px solid #0E7C66", "borderRadius": "10px", "padding": "14px"} as CSSProperties}><b style={{"color": "#0E7C66"} as CSSProperties}>{"V4 · Soluções digitais"}</b><p style={{"margin": "6px 0 0"} as CSSProperties}><b>{"É:"}</b>{" telessaúde, plataformas e prontuários eletrônicos."}</p><p style={{"margin": "4px 0 0"} as CSSProperties}><b>{"Faz:"}</b>{" organiza o cuidado e a informação clínica, inclusive à distância."}</p><p style={{"margin": "4px 0 0", "color": "#64748B"} as CSSProperties}><b>{"Critério:"}</b>{" B1 · Alinhamento · peso 12%"}</p></div>
  <div style={{"border": "1px solid #E2E8F0", "borderLeft": "4px solid #0E7C66", "borderRadius": "10px", "padding": "14px"} as CSSProperties}><b style={{"color": "#0E7C66"} as CSSProperties}>{"V5 · Inovação social"}</b><p style={{"margin": "6px 0 0"} as CSSProperties}><b>{"É:"}</b>{" soluções para a atenção primária e para o território."}</p><p style={{"margin": "4px 0 0"} as CSSProperties}><b>{"Faz:"}</b>{" amplia o acesso e responde às necessidades da população local."}</p><p style={{"margin": "4px 0 0", "color": "#64748B"} as CSSProperties}><b>{"Critério:"}</b>{" B1 · Alinhamento · peso 12%"}</p></div>
  <div style={{"border": "1px solid #E2E8F0", "borderLeft": "4px solid #0E7C66", "borderRadius": "10px", "padding": "14px"} as CSSProperties}><b style={{"color": "#0E7C66"} as CSSProperties}>{"V6 · Ciência de fronteira"}</b><p style={{"margin": "6px 0 0"} as CSSProperties}><b>{"É:"}</b>{" terapias avançadas, como as células CAR-T."}</p><p style={{"margin": "4px 0 0"} as CSSProperties}><b>{"Faz:"}</b>{" abre novos tratamentos, com retorno de longo prazo."}</p><p style={{"margin": "4px 0 0", "color": "#64748B"} as CSSProperties}><b>{"Critério:"}</b>{" B1 · Alinhamento · peso 12%"}</p></div>
 </div>
<p className={"note"} style={{"marginTop": "10px"} as CSSProperties}>{"Todas as verticais alimentam o critério B1 · Aderência às verticais (peso 12% da nota, dentro de Alinhamento 40%). Régua da triagem: 1 fora das verticais · 2 saúde adjacente · 3 V4 ou V5 com encaixe claro · 4 V3, ou V4 com função clínica · 5 V2 ou V6 com encaixe direto."}</p></section>



<section className={"faixa"} aria-label={"Aplicação da nota final"}>
  <div className={"fx-l"}>
    <span className={"fx-pill"}>{"Aplicação no sistema"}</span>
    <h2>{"Aplicação da nota final para o sistema"}</h2>
    <p>{"Como a nota calculada pelo simulador é usada: pilares, corte, trilha de cada startup e a visão por vertical."}</p>
  </div>
</section>
<div className={"top3"}><section className={"card c4 r2"} style={{"--ac": "#7C3AED"} as CSSProperties}><h3>{"Mapa de influência "}<small>{"pilares · critérios · perguntas"}</small></h3><div className={"ch"} data-k={"sun"}></div></section>
<section className={"card c5 r2"} id={"pesos-card"} style={{"--ac": "#F59E0B"} as CSSProperties}><h3>{"Pesos dos pilares "}<small>{"quanto cada pilar vale na nota"}</small></h3>
 <div className={"wp"} style={{"--c": "#0E7C66"} as CSSProperties}><b className={"wn"}>{"Maturidade"}</b><label className={"wi"}>{"Peso (%)"}<input type={"number"} min={"0"} max={"100"} data-w={"mat"} defaultValue={"40"} /></label><div className={"wb"} data-wb={"mat"}></div><div className={"wd"} data-wd={"mat"}></div></div><div className={"wp"} style={{"--c": "#2563EB"} as CSSProperties}><b className={"wn"}>{"Alinhamento"}</b><label className={"wi"}>{"Peso (%)"}<input type={"number"} min={"0"} max={"100"} data-w={"ali"} defaultValue={"40"} /></label><div className={"wb"} data-wb={"ali"}></div><div className={"wd"} data-wd={"ali"}></div></div><div className={"wp"} style={{"--c": "#7C3AED"} as CSSProperties}><b className={"wn"}>{"Prontidão"}</b><label className={"wi"}>{"Peso (%)"}<input type={"number"} min={"0"} max={"100"} data-w={"pro"} defaultValue={"20"} /></label><div className={"wb"} data-wb={"pro"}></div><div className={"wd"} data-wd={"pro"}></div></div>
 <div id={"pesos"}></div><p className={"note"}>{"O teto é 100%: para aumentar um pilar, reduza outro. A alteração vale só no rascunho."}</p></section>
<section className={"card c3 r2"} id={"histcard"} style={{"--ac": "#64748B"} as CSSProperties}><h3>{"Histórico "}<small>{"esta sessão"}</small></h3><div className={"tb"} id={"hist"} style={{"marginTop": "8px", "border": "none"} as CSSProperties}></div>
 <p className={"note"}>{"A avaliação é manual; o sistema calcula e registra, nunca atribui nota sozinho."}</p></section></div>


<section className={"faixa"} aria-label={"Simulação da nota"}><div className={"fx-l"}><span className={"fx-pill"}>{"Simulação · nota"}</span><h2>{"Simulação da nota"}</h2></div></section>
<div className={"c12 side"}>
 <section className={"card sim"} style={{"--ac": "#4F46E5"} as CSSProperties}>
  <h3>{"Simulador de nota "}<small><button className={"lk"} data-pre={""}>{"↺ Limpar"}</button></small></h3>
  <div className={"sg"}><div>
   <div className={"pre"}><span className={"pl"}>{"Cenários rápidos · não são salvos"}</span><button data-pre={"80,75,70"} style={{"--c": "#10B981"} as CSSProperties}><i></i>{"Converter"}</button><button data-pre={"40,75,60"} style={{"--c": "#F59E0B"} as CSSProperties}><i></i>{"Desenvolver"}</button><button data-pre={"75,40,50"} style={{"--c": "#3B82F6"} as CSSProperties}><i></i>{"Conectar"}</button><button data-pre={"35,30,30"} style={{"--c": "#94A3B8"} as CSSProperties}><i></i>{"Nutrir"}</button></div>
   <div className={"pc"} style={{"--c": "#0E7C66"} as CSSProperties}><div className={"ph"}><b>{"Maturidade"}</b><span className={"chip"} data-wt={"0"}></span><span className={"pv"}><input id={"s0"} type={"number"} min={"0"} max={"100"} step={"0.01"} placeholder={"0"} data-sim={"0"} aria-label={"Maturidade valor"} />{"%"}</span></div><div className={"rw"}><input className={"rg"} type={"range"} min={"0"} max={"100"} step={"1"} data-sim={"0"} aria-label={"Maturidade"} /><u className={"cm"}></u></div><div className={"pf"} data-pts={"0"}></div></div><div className={"pc"} style={{"--c": "#2563EB"} as CSSProperties}><div className={"ph"}><b>{"Alinhamento"}</b><span className={"chip"} data-wt={"1"}></span><span className={"pv"}><input id={"s1"} type={"number"} min={"0"} max={"100"} step={"0.01"} placeholder={"0"} data-sim={"1"} aria-label={"Alinhamento valor"} />{"%"}</span></div><div className={"rw"}><input className={"rg"} type={"range"} min={"0"} max={"100"} step={"1"} data-sim={"1"} aria-label={"Alinhamento"} /><u className={"cm"}></u></div><div className={"pf"} data-pts={"1"}></div></div><div className={"pc"} style={{"--c": "#7C3AED"} as CSSProperties}><div className={"ph"}><b>{"Prontidão"}</b><span className={"chip"} data-wt={"2"}></span><span className={"pv"}><input id={"s2"} type={"number"} min={"0"} max={"100"} step={"0.01"} placeholder={"0"} data-sim={"2"} aria-label={"Prontidão valor"} />{"%"}</span></div><div className={"rw"}><input className={"rg"} type={"range"} min={"0"} max={"100"} step={"1"} data-sim={"2"} aria-label={"Prontidão"} /></div><div className={"pf"} data-pts={"2"}></div></div>
   <div className={"pc"} style={{"--c": "#E11D48"} as CSSProperties}><div className={"ph"}><b>{"Linha de corte"}</b><span className={"chip"}>{"oficial 60"}</span><span className={"pv"}><input id={"cut"} type={"number"} min={"0"} max={"100"} defaultValue={"60"} aria-label={"Corte valor"} />{"%"}</span></div><div className={"rw"}><input className={"rg"} type={"range"} id={"cutr"} min={"0"} max={"100"} step={"1"} defaultValue={"60"} aria-label={"Corte"} /></div></div>
  </div><div className={"sr"} id={"trail"}></div></div>
 <div id={"simExtra"} style={{"marginTop": "12px"} as CSSProperties}></div>
</section>
 <div id={"kpis"} className={"kgrid"}><section className={"card"} id={"hexcard"} style={{"--ac": "#059669", "gridColumn": "span 2"} as CSSProperties}><h3>{"Hexágono · seis verticais "}<small>{"estrutura do DISEC"}</small></h3><div className={"ch"} data-k={"hex"}></div></section><div id={"kpi-cells"} style={{"display": "contents"} as CSSProperties}></div></div>
</div>
<section className={"card c5 r3"} hidden={true} style={{"--ac": "#7C3AED"} as CSSProperties}><h3>{"Ranking de influência "}<small id={"pareto"}></small></h3>
 <p className={"note"} style={{"margin": "4px 0 0"} as CSSProperties}>{"Da pergunta que mais pesa na nota final para a que menos pesa. A cor do código mostra o pilar: "}<b style={{"color": "#0E7C66"} as CSSProperties}>{"Maturidade"}</b>{" · "}<b style={{"color": "#2563EB"} as CSSProperties}>{"Alinhamento"}</b>{" · "}<b style={{"color": "#7C3AED"} as CSSProperties}>{"Prontidão"}</b>{"."}</p>
 <div className={"rk rh"}><span>{"Cód."}</span><span>{"Pergunta"}</span><span>{"Influência"}</span><span className={"v"}>{"% da nota"}</span><span className={"c"}>{"Acumul."}</span></div>
 <div className={"rank"} id={"rank"}></div><div className={"pg"} id={"rankpg"}></div></section>
<section className={"card c4 r3"} hidden={true} style={{"--ac": "#0E7C66"} as CSSProperties}><h3>{"Composição da nota "}<small>{"contribuição por pilar"}</small></h3><div className={"ch"} data-k={"nota"}></div></section>


<section className={"faixa"} aria-label={"Conclusão"}><div className={"fx-l"}><span className={"fx-pill"}>{"Conclusão · nota · metodologia"}</span><h2>{"Conclusão da nota e da metodologia"}</h2></div></section>
<section className={"card c12"} id={"concl-card"} style={{"--ac": "#0E7C66"} as CSSProperties}><h3>{"Conclusão geral "}<small>{"base de dados da metodologia"}</small></h3><div style={{"display": "flex", "alignItems": "center", "gap": "12px", "flexWrap": "wrap", "marginTop": "12px"} as CSSProperties}><label style={{"fontWeight": "800", "fontSize": "14px"} as CSSProperties}>{"Nota de corte do sistema "}<input id={"syscut"} type={"number"} min={"0"} max={"100"} step={"1"} defaultValue={"60"} style={{"width": "120px", "marginLeft": "8px", "fontSize": "20px", "fontWeight": "800", "padding": "8px 10px", "color": "#0D2925", "border": "2px solid #2563EB", "borderRadius": "10px"} as CSSProperties} />{" %"}</label><span style={{"color": "#64748B", "fontSize": "12.5px"} as CSSProperties}>{"Mesmo corte usado pela simulação e pelas trilhas."}</span></div><div id={"concl"}></div></section>
</div>

<div id={"pubModal"} hidden={true} style={{"position": "fixed", "inset": "0", "background": "rgba(13,41,37,.55)", "display": "flex", "alignItems": "center", "justifyContent": "center", "padding": "16px", "zIndex": "50"} as CSSProperties}>
 <div role={"dialog"} aria-modal={"true"} aria-labelledby={"pubtitle"} style={{"background": "#fff", "borderRadius": "18px", "maxWidth": "560px", "width": "100%", "overflow": "hidden", "boxShadow": "0 30px 70px -20px rgba(13,41,37,.6)"} as CSSProperties}>
  <div style={{"background": "linear-gradient(135deg,#0E7C66,#0D4F43)", "color": "#fff", "padding": "20px 24px"} as CSSProperties}>
   <span style={{"display": "inline-block", "fontSize": "11px", "fontWeight": "800", "letterSpacing": ".08em", "textTransform": "uppercase", "background": "rgba(255,255,255,.18)", "padding": "4px 10px", "borderRadius": "999px"} as CSSProperties}>{"Confirmação final"}</span>
   <h2 id={"pubtitle"} style={{"margin": "10px 0 0", "fontSize": "24px", "color": "#fff"} as CSSProperties}>{"Publicar como base do sistema"}</h2>
  </div>
  <div style={{"padding": "22px 24px"} as CSSProperties}>
   <p style={{"margin": "0", "fontSize": "14.5px", "lineHeight": "1.55", "color": "#334155"} as CSSProperties}>{"A versão atual passa a ser a metodologia que o sistema usa para calcular a nota. Cada publicação fica registrada no histórico, e a versão anterior pode ser recuperada."}</p>
   <div id={"pubsum"} style={{"marginTop": "16px", "display": "grid", "gridTemplateColumns": "repeat(2,minmax(0,1fr))", "gap": "10px"} as CSSProperties}></div>
   <label style={{"display": "block", "marginTop": "18px", "fontSize": "14px", "fontWeight": "800", "color": "#0D2925"} as CSSProperties}>{"Justificativa "}<span id={"pubcount"} style={{"float": "right", "fontWeight": "700", "color": "#64748B"} as CSSProperties}>{"0 / mín. 11"}</span>
    <textarea id={"pubjust"} rows={3} placeholder={"Explique o motivo desta publicação"} style={{"width": "100%", "marginTop": "8px", "border": "2px solid #CBD5E1", "borderRadius": "12px", "padding": "12px", "font": "inherit", "fontSize": "14.5px", "resize": "vertical", "outline": "none"} as CSSProperties}></textarea></label>
   <label style={{display:'block',marginTop:'14px',fontSize:'14px',fontWeight:800,color:'#0D2925'}}>Confirme sua senha<input id="pubpassword" type="password" autoComplete="current-password" style={{marginTop:'8px',border:'2px solid #CBD5E1',borderRadius:'12px',padding:'12px'}} /></label>
   <label style={{"display": "flex", "alignItems": "center", "gap": "12px", "marginTop": "14px", "border": "1.5px solid #CBD5E1", "borderRadius": "12px", "padding": "12px 14px", "cursor": "pointer", "fontSize": "14.5px", "color": "#0D2925", "fontWeight": "600"} as CSSProperties}>
    <input id={"pubchk"} type={"checkbox"} style={{"width": "20px", "height": "20px", "accentColor": "#2563EB", "flex": "none", "margin": "0"} as CSSProperties} />{" Confirmo que esta versão passa a valer para o sistema."}</label>
   <p id={"pubhint"} style={{"margin": "10px 0 0", "fontSize": "13px", "fontWeight": "700", "color": "#B45309", "minHeight": "18px"} as CSSProperties}></p>
   <div style={{"display": "flex", "justifyContent": "flex-end", "gap": "10px", "marginTop": "10px"} as CSSProperties}>
    <button id={"pubcancel"} style={{"border": "1.5px solid #CBD5E1", "background": "#fff", "borderRadius": "12px", "padding": "11px 18px", "fontWeight": "700", "color": "#0D2925", "cursor": "pointer", "fontSize": "14.5px"} as CSSProperties}>{"Cancelar"}</button>
    <button id={"pubgo"} disabled={true} style={{"border": "0", "background": "#CBD5E1", "color": "#64748B", "borderRadius": "12px", "padding": "11px 22px", "fontWeight": "800", "cursor": "pointer", "fontSize": "14.5px"} as CSSProperties}>{"Publicar"}</button>
   </div>
  </div>
 </div>
</div>

</div>;}
