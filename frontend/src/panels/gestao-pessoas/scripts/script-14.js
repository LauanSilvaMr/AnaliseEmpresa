(function(){const c=document.getElementById('pgProfileCard'),a=document.getElementById('pgAccess');if(!c||!a)return;
const paint=()=>{const s=c.querySelector('strong');c.dataset.ini=((s&&s.textContent.trim()[0])||'?').toUpperCase();a.querySelectorAll('.pg-access-row').forEach(r=>{const m=(r.querySelector('small')||{textContent:''}).textContent.match(/(\d+)\s*de\s*(\d+)/);r.style.setProperty('--p',m?(+m[1])/(+m[2]||1):0)})};
const mo=new MutationObserver(paint);mo.observe(c,{childList:true,subtree:true});mo.observe(a,{childList:true,subtree:true});paint()})();
