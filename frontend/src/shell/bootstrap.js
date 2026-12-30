// Loads the source controller BEFORE the original React-based UI renderer.
// No demo data or HTML are generated here: they stay in their original modules.
window.adtisShellReady = (async function bootAdtis(){
  try {
    const anchor = document.getElementById('adtis-controller');
    if(!anchor) throw new Error('Controlador da Visão Geral não encontrado');
    const mounted = new Promise(resolve => window.addEventListener('adtis:shell-mounted', resolve, {once:true}));
    const response = await fetch('/src/shell/overview-controller.js');
    if(!response.ok) throw new Error('HTTP ' + response.status);
    anchor.textContent = await response.text();
    await new Promise((resolve,reject)=>{
      const runtime=document.createElement('script');
      runtime.src='/vendor/dc-runtime.js';
      runtime.onload=resolve;runtime.onerror=()=>reject(new Error('Runtime não carregou'));
      document.head.appendChild(runtime);
    });
    await mounted;
    return true;
  } catch(error){
    console.error('ADTIS: falha ao iniciar', error);
    const el=document.createElement('p'); el.setAttribute('role','alert');
    el.style.cssText='padding:20px;font-family:sans-serif;color:#8b2020';
    el.textContent='Falha ao iniciar a aplicação ADTIS. Verifique o console.';
    document.body.prepend(el);
    return false;
  }
})();
