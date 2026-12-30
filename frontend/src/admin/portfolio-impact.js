const routes=['Converter','Desenvolver','Conectar','Nutrir'];
const exclusions={sem_publicacao:'Sem publicação',outra_versao:'Outra versão',sem_identificador:'Sem identificador',nota_incompleta_ou_invalida:'Nota incompleta ou inválida',trilha_incompativel_com_referencia:'Trilha incompatível com a referência',avaliacao_repetida:'Avaliação repetida',metodologia_sem_equivalencia:'Critérios ou escalas sem equivalência comprovada',criterios_sem_evidencia_comparavel:'Evidências insuficientes',notas_historicas_nao_reproduzidas:'Notas publicadas não reproduzidas',pilar_proposto_fora_do_intervalo:'Pilar proposto fora do intervalo'};
const groupNames={setor:'Setor',vertical:'Vertical',faixa_maturidade:'Faixa de maturidade'};
const formatScore = value => Number.isFinite(value) ? value.toLocaleString('pt-BR',{maximumFractionDigits:3}) : '—';

export function createPortfolioImpactPanel({node,label,section,comparisonTable,versions,baseVersion,getProposal,simulate}) {
  const panel=section('Impacto sobre a carteira publicada');
  const form=node('form'),fields=node('div',undefined,'field-grid'),reference=node('select');
  for(const version of versions){const option=node('option','Versão '+version.version);option.value=String(version.version);reference.append(option);}
  reference.value=String(baseVersion);
  const inputs={};
  for(const [key,title,type] of [['q','Empresa, setor ou município','search'],['sector','Setor (nome exato)','text'],['since','Publicada a partir de (UTC)','date'],['until','Publicada até (UTC)','date']]){
    const input=node('input');input.type=type;input.maxLength=120;inputs[key]=input;fields.append(label(title,input));
  }
  const partial=node('input');partial.type='checkbox';
  const reason=node('textarea');reason.required=true;reason.minLength=10;reason.maxLength=2000;
  const submit=node('button','Simular carteira');submit.type='submit';
  const output=node('div');output.setAttribute('aria-live','polite');
  form.append(label('Versão de referência',reference),fields,label('Comparar somente os cortes mesmo quando o cálculo dos critérios mudou',partial),label('Justificativa da simulação',reason),submit);
  panel.append(node('p','A proposta do editor é aplicada à publicação mais recente de cada empresa autorizada. Mudanças de cálculo exigem evidências comparáveis e a reprodução da nota histórica. A simulação não altera os resultados oficiais.'),form,output);
  let generation=0;
  function clear(){generation++;output.replaceChildren();submit.disabled=false;}
  form.oninput=clear;
  form.onchange=clear;
  form.onsubmit=async event=>{
    event.preventDefault();if(submit.disabled)return;
    const run=++generation;submit.disabled=true;output.replaceChildren(node('p','Calculando impacto da carteira…'));
    try{
      const result=await simulate({baseVersion:Number(reference.value),config:getProposal(),filters:Object.fromEntries(Object.entries(inputs).map(([key,input])=>[key,input.value.trim()])),cutoffsOnly:partial.checked,reason:reason.value.trim()});
      if(run!==generation)return;
      const matrix=comparisonTable(['Trilha atual / simulada',...routes]);
      for(const from of routes)matrix.add([from,...routes.map(to=>result.matriz_trilha_atual_para_simulada?.[from]?.[to]??0)]);
      output.replaceChildren(node('p','Registros analisados: '+result.registros_lidos+' · Comparáveis: '+result.avaliacoes_comparaveis+' · Mudam de trilha: '+result.avaliacoes_com_mudanca_de_trilha+' · Sem mudança: '+result.avaliacoes_sem_mudanca_de_trilha),matrix.container);
      if(result.ha_mudancas_de_calculo_fora_da_simulacao)output.append(node('p','Somente os cortes foram comparados. As mudanças no cálculo dos critérios não estão incluídas.'));
      if(result.evidenceReview==='REQUIRED')output.append(node('p','Revalide as evidências históricas: a proposta altera critérios ou escalas de interpretação. A comparação de cortes não comprova equivalência.'));
      else if(result.evidenceReview!=='NO_CHANGE_DETECTED')output.append(node('p','Equivalência das evidências não verificada.'));
      const skipped=Object.entries(result.registros_excluidos||{}).map(([key,value])=>(exclusions[key]||'Outra exclusão')+': '+value);
      if(skipped.length)output.append(node('p','Exclusões: '+skipped.join(' · ')));
      if(result.avaliacoes_com_mudanca_de_nota!==undefined)output.append(node('p','Avaliações com variação de nota: '+result.avaliacoes_com_mudanca_de_nota));
      function addTable(title,headers,records){
        if(!records.length)return;
        const details=node('details'),table=comparisonTable(headers);
        for(const record of records)table.add(record);
        details.append(node('summary',title),table.container);output.append(details);
      }
      for(const [key,entries] of Object.entries(result.grupos||{})){
        addTable('Impacto por '+groupNames[key].toLowerCase(),[groupNames[key],'Avaliações','Mudam de trilha','Variação média'],
          entries.map(r=>[r.nome,r.avaliacoes,r.mudaram_trilha,formatScore(r.variacao_media)]));
      }
      addTable('Empresas com mudança',['Empresa','Trilha atual','Trilha simulada','Nota atual','Nota simulada','Variação'],
        (result.mudancas||[]).map(r=>[r.empresa||r.id,r.trilha_atual,r.trilha_simulada,formatScore(r.nota_atual),formatScore(r.nota_simulada),formatScore(r.variacao)]));
      addTable('Avaliações excluídas',['Avaliação','Motivo'],
        (result.nao_comparaveis||[]).map(r=>[r.id||'—',exclusions[r.motivo]||'Outra exclusão']));
      addTable('Sensibilidade dos critérios',['Critério','Pilar','Amplitude teórica em pontos'],
        (result.sensibilidade||[]).map(r=>[r.id,r.pilar,formatScore(r.amplitude_pontos)]));
      if(result.exportacao){
        const download=node('a','Baixar CSV da simulação');
        download.href='data:text/csv;charset=utf-8,'+encodeURIComponent(result.exportacao.csv);
        download.download=result.exportacao.arquivo;output.append(download);
      }
    }catch(error){if(run===generation)output.replaceChildren(node('p',error.message||'Simulação indisponível.'));}
    finally{if(run===generation)submit.disabled=false;}
  };
  return {panel,clear};
}
