(function(){const pc=document.getElementById('pageCreate'),h=document.getElementById('heroCreate');if(!pc||!h)return;
const sync=()=>{const w=getComputedStyle(pc).display==='none';if(h.hidden!==w)h.hidden=w};const mo=new MutationObserver(sync);mo.observe(pc,{attributes:true});mo.observe(pc.parentElement,{attributes:true,subtree:true,attributeFilter:['hidden','class','style']});sync();
h.querySelectorAll('[data-go]').forEach(b=>b.addEventListener('click',()=>{const x=document.getElementById(b.dataset.go);x&&x.click();window.scrollTo({top:0,behavior:'smooth'})}))})();
