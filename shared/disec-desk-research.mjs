/** N1 pesquisa o que existe; respostas da startup e confirmação técnica pertencem à N2. */
export const DESK_RESEARCH_GUIDE = Object.freeze({
  technology: { question: 'O que as fontes disponíveis mostram sobre a solução e seu estágio?', sources: ['Site', 'Documentação pública', 'Material já recebido'], meetingQuestion: 'Vocês podem demonstrar a solução e explicar seus testes e limitações?' },
  traction: { question: 'Há clientes, contratos ou pilotos citados em fontes disponíveis?', sources: ['Site', 'PNCP', 'Notícias', 'Material já recebido'], meetingQuestion: 'Quais clientes e pilotos estão ativos e quais resultados vocês conseguem comprovar?' },
  team: { question: 'Quais funções da equipe são identificáveis publicamente?', sources: ['Site', 'Perfis profissionais públicos', 'Material já recebido'], meetingQuestion: 'Quem executará a entrega e quais competências ou parceiros ainda são necessários?' },
  regulatory: { question: 'Há registros, exigências ou informações regulatórias publicamente verificáveis?', sources: ['ANVISA', 'Órgão regulador aplicável', 'Site'], meetingQuestion: 'Que requisitos se aplicam a este uso e quais documentos demonstram atendimento ou dispensa?' },
  capital: { question: 'Há informações publicadas sobre recursos ou financiamento da operação?', sources: ['Resultados de editais', 'Notícias', 'Material já recebido'], meetingQuestion: 'Quais custos e prazos da entrega estão cobertos pelos recursos disponíveis ou comprometidos?' },
  vertical: { question: 'Qual produto e aplicação em saúde permitem enquadrar a solução na vertical?', sources: ['Site', 'Receita', 'CNAE', 'Material já recebido'], meetingQuestion: 'Qual caso de uso confirma o enquadramento e o que vocês entregam diretamente?' },
  sus: { question: 'Qual problema e benefício ao SUS são descritos nas fontes disponíveis?', sources: ['Site', 'Publicações', 'PNCP', 'Material já recebido'], meetingQuestion: 'Qual benefício ao SUS vocês conseguem demonstrar e como será medido no piloto?' },
  territory: { question: 'Que sede, operação ou vínculo territorial aparece nos cadastros e publicações?', sources: ['Receita', 'Município IBGE', 'Site', 'Publicações institucionais'], meetingQuestion: 'Que atuação e compromissos no território vocês podem confirmar?' },
});

export function deskResearchValid(value) {
  return value === undefined || (value !== null && typeof value === 'object' && !Array.isArray(value) &&
    Object.keys(value).every(k=>['status','note'].includes(k)) && ['not_found','confirm_n2'].includes(value.status) &&
    typeof value.note === 'string' && value.note.length <= 1000);
}

export function isDeferredDeskScore(score) {
  return score?.value == null && deskResearchValid(score?.deskResearch) &&
    Boolean(score?.deskResearch?.note.trim().length >= 10);
}

export function deskResearchRecord(criterionId, status, previous) {
  const question=DESK_RESEARCH_GUIDE[criterionId]?.meetingQuestion ?? 'Que informação e documento permitem confirmar este critério?';
  const note=previous?.note?.trim() ? previous.note : status==='not_found' ? `Não localizado nas fontes disponíveis. Confirmar na N2: ${question}` : `Confirmar na N2: ${question}`;
  return {status,note};
}

/** Ação explícita do analista. Preserva notas, respostas e motivos já registrados. B1 não é dispensado. */
export function deferMissingDeskScores(scores, method) {
  return scores.map(s=> {
    if(s.value != null || s.id==='vertical' || !method.phases.desk.includes(s.id) || isDeferredDeskScore(s))return {...s};
    return {...s,filledBy:'analyst',deskResearch:deskResearchRecord(s.id,'confirm_n2',s.deskResearch)};
  });
}
