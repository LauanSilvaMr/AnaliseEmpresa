import { metodoComAncorasCompletas } from './disec-anchors.mjs';
import { metodoVersao2026122 } from './disec-metodo-2026-12-2.mjs';
import { DECISION_POLICY_VERSION } from './disec-decision-policy.mjs';

/** Proposta para calibração. Só afeta avaliações criadas após uma ativação autorizada. */
export function metodoVersao2026123(base){
  const m=metodoVersao2026122(metodoComAncorasCompletas(base));
  m.name='DISEC — Meta 4 · evidências e decisão 2026.12.3';
  m.release=DECISION_POLICY_VERSION;
  m.decisionPolicy={version:DECISION_POLICY_VERSION};
  m.calibration={status:'pending'};
  m.routes.Converter='Priorizar abordagem conforme a finalidade declarada. Piloto ou parceria exigem comprovação de todas as condições de avanço; a trilha, sozinha, não autoriza execução.';
  // O painel antigo pode conter perguntas de patente/captação; reconstruir a partir dos critérios novos.
  delete m.technicalPanel;
  const a4=m.criteria.find(c=>c.id==='regulatory');
  if(a4){
    a4.name='Condição regulatória do uso pretendido';
    a4.question='As condições regulatórias aplicáveis ao compromisso estão atendidas?';
    a4.guidance='Verificar exigências e situação para a solução e o uso pretendido. Registrar separadamente a propriedade intelectual: patente não atende requisito regulatório. Dispensa exige fundamento e fonte verificável.';
    a4.anchors={1:'Exigências ainda não identificadas',2:'Exigências mapeadas, com pendências relevantes',3:'Regularização em andamento, ainda com condições pendentes para o uso',4:'Condições aplicáveis ao compromisso atendidas e verificadas',5:'Condições atendidas, acompanhamento e controles documentados para operação contínua'};
    a4.keyQuestion={...a4.keyQuestion,text:a4.question,sources:['Formulário','ANVISA','Órgão regulador aplicável'],why:'A situação deve ser compatível com o uso pretendido; PI é registrada separadamente.'};
    a4.questions=[{id:'a4-exigencias',text:'Confira exigências, registro ou dispensa para este uso (fonte oficial).',required:false},{id:'a4-pi-separada',text:'Registre a propriedade intelectual separadamente, sem usá-la para liberar o uso.',required:false}];
  }
  const a5=m.criteria.find(c=>c.id==='capital');
  if(a5){
    a5.name='Sustentabilidade da entrega';
    a5.question='A empresa consegue financiar o compromisso pretendido?';
    a5.guidance='Compare custos, prazo, recursos disponíveis ou comprometidos e contingência. Recursos próprios, receita, fomento e investimento podem sustentar a entrega. Captação passada, sozinha, não comprova capacidade atual.';
    a5.anchors={1:'Custos e recursos da entrega não demonstrados',2:'Custos estimados, com lacuna de financiamento sem solução',3:'Plano financeiro e recursos parciais, com dependências identificadas',4:'Recursos disponíveis ou comprometidos cobrem o custo e o prazo da entrega',5:'Cobertura comprovada de recursos, contingência e acompanhamento financeiro da entrega'};
    a5.keyQuestion={...a5.keyQuestion,text:a5.question,sources:['Plano financeiro','Recursos disponíveis ou comprometidos','Comprovantes'],why:'Capacidade de financiar o compromisso importa mais que captação passada.'};
    a5.questions=[{id:'a5-custos',text:'Compare custos e prazo da entrega com os recursos disponíveis ou comprometidos (plano e comprovantes).',required:false},{id:'a5-dependencias',text:'Identifique dependências e contingências do financiamento (plano financeiro).',required:false}];
  }
  return m;
}
