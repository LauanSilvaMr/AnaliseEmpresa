(function(){
  'use strict';
  function ativar(){
    const coluna=document.querySelector('#pageCreate > aside.sidebar');
    const painel=coluna && coluna.querySelector('.summary');
    if(!painel || !coluna || coluna.dataset.adtisResumoSticky==='1') return;
    coluna.dataset.adtisResumoSticky='1';
    let agendado=false;
    function medir(){
      agendado=false;
      // Se o resumo for mais alto que a tela, o deslocamento negativo permite
      // alcançar os botões finais rolando a PÁGINA, sem cortar o conteúdo.
      const limite=Math.min(84,window.innerHeight-painel.getBoundingClientRect().height-18);
      const valor=Math.round(limite)+'px';
      if(coluna.style.getPropertyValue('--adtis-resumo-sticky-top')!==valor)
        coluna.style.setProperty('--adtis-resumo-sticky-top',valor);
    }
    function programar(){if(!agendado){agendado=true;requestAnimationFrame(medir);}}
    if(typeof ResizeObserver==='function'){
      const observer=new ResizeObserver(programar);
      observer.observe(painel);
    }
    window.addEventListener('resize',programar,{passive:true});
    programar();
  }
  // A tela já está no DOM neste ponto do HTML: não dependemos de scripts posteriores.
  ativar();
})();
