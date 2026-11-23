/* Configuração de código de ativação para novos convites.
   A tela independente de testes de dupla verificação foi removida. */
(function(){
 const $sv=(id)=>document.getElementById(id);
 const rand=(max)=>{const a=new Uint32Array(1);crypto.getRandomValues(a);return a[0]%max};
 const chars='ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnopqrstuvwxyz23456789';
 function updateSecret(){
   const required=$sv('extra').checked;
   $sv('secretConfig').style.opacity=required?'1':'.65';
   $sv('secretMode').textContent=required?'Exigido na ativação':'Não exigido';
   const v=$sv('secretPhrase').value,c=$sv('secretConfirm').value;
   const status=$sv('secretStatus');status.className='sv-status';
   if(!required){status.textContent='Verificação adicional desativada para este convite.';return}
   if(!v){status.textContent='Gere ou digite um código de pelo menos 16 caracteres.';return}
   if(v.length<16){status.textContent='Muito curto: use no mínimo 16 caracteres.';status.className='sv-status error';return}
   if(!c){status.textContent='Agora confirme o código no campo ao lado.';return}
   if(v!==c){status.textContent='Os códigos não coincidem.';status.className='sv-status error';return}
   status.textContent='✓ Código configurado e confirmado para esta demonstração.';status.className='sv-status ok';
 }
 window.validateSecretDemo=()=>{
   if(!$sv('extra').checked)return true;
   const a=$sv('secretPhrase').value,b=$sv('secretConfirm').value;
   if(a.length<16||a!==b){toast('Configure e confirme o código secreto (mínimo de 16 caracteres) para criar este convite.');$sv('secretConfig').scrollIntoView({behavior:'smooth',block:'center'});updateSecret();return false}
   return true;
 };
 $sv('generateSecret').onclick=()=>{let x='';for(let i=0;i<22;i++)x+=chars[rand(chars.length)];$sv('secretPhrase').value=x;$sv('secretConfirm').value=x;updateSecret();toast('Código forte gerado para a demonstração. Compartilhe-o por canal separado do convite.')};
 $sv('showSecret').onclick=()=>{const visible=$sv('secretPhrase').type==='text';$sv('secretPhrase').type=visible?'password':'text';$sv('secretConfirm').type=visible?'password':'text';$sv('showSecret').textContent=visible?'◉ Mostrar código':'◉ Ocultar código';$sv('showSecret').setAttribute('aria-pressed',String(!visible))};
 $sv('copySecret').onclick=async()=>{const code=$sv('secretPhrase').value;if(!code){toast('Gere um código antes de copiar.');return}try{await navigator.clipboard.writeText(code);toast('Código de demonstração copiado. Compartilhe em canal privado separado.')}catch{toast('Selecione e copie manualmente o código.')}};
 for(const k of ['extra','secretPhrase','secretConfirm'])$sv(k).addEventListener(k==='extra'?'change':'input',updateSecret);
 // Compatibilidade com os fluxos de convite e gestão, sem tela de testes.
 window.refreshSecurityUsers=function refreshSecurityUsers(){};
 updateSecret();
})();
