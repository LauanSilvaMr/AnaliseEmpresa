// "Recolher menu": alterna a barra lateral entre completa e compacta (ícones e siglas) e lembra a
// escolha neste navegador. Os estilos de cada modo já existem em .adtis-workspace.adtis-is-collapsed.
// O clique é delegado no documento: funciona mesmo que outro script recrie o botão.
(function(){
 if(window.ADTIS_SIDEBAR_TOGGLE)return;
 window.ADTIS_SIDEBAR_TOGGLE=true;
 const KEY='adtis.sidebar.collapsed';
 const workspace=()=>document.getElementById('adtis-workspace');
 function apply(collapsed){
  const ws=workspace();if(!ws)return;
  ws.classList.toggle('adtis-is-collapsed',collapsed);
  const text=collapsed?'Expandir menu':'Recolher menu';
  for(const toggle of document.querySelectorAll('.adtis-sidebar-toggle')){
   toggle.setAttribute('aria-expanded',String(!collapsed));
   toggle.setAttribute('aria-label',text);toggle.title=text;
   const label=toggle.querySelector('.adtis-toggle-label');if(label)label.textContent=text;
  }
 }
 let saved=false;
 try{saved=localStorage.getItem(KEY)==='1';}catch{}
 if(document.readyState==='loading')document.addEventListener('DOMContentLoaded',()=>apply(saved),{once:true});else apply(saved);
 document.addEventListener('click',event=>{
  const toggle=event.target instanceof Element&&event.target.closest('.adtis-sidebar-toggle');
  if(!toggle||!workspace())return;
  event.preventDefault();
  const collapsed=!workspace().classList.contains('adtis-is-collapsed');
  apply(collapsed);
  try{localStorage.setItem(KEY,collapsed?'1':'0');}catch{}
 });
})();
