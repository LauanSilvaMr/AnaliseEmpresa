const states = {
  CONFIGURED: 'Formato validado', CONFIG_INVALID: 'Configuração inválida',
  CONFIG_INCOMPLETE: 'Configuração incompleta', NOT_CONFIGURED: 'Não configurado',
  NOT_APPLICABLE: 'Não se aplica ao provedor selecionado',
};

export function renderEmailPreflight({root, node, report, privileged = false}) {
  if (!report || typeof report !== 'object') return;
  root.append(node('h4', 'Configuração visível ao HTTP'));
  const stats = node('dl', undefined, 'integration-stats');
  for (const [title, key] of [['Transporte', 'transport'], ['Aplicação', 'application'], ['Webhook Resend', 'webhook']]) {
    const item = report[key];
    if (!item) continue;
    const entry = node('div');
    entry.append(node('dt', title), node('dd', Object.hasOwn(states, item.status) ? states[item.status] : 'Indisponível'));
    if (privileged) {
      for (const [label, fields] of [['Ausentes', item.missing], ['Inválidos', item.invalid]]) {
        if (Array.isArray(fields) && fields.length) entry.append(node('dd', label + ': ' + fields.join(', '), 'meta'));
      }
    }
    stats.append(entry);
  }
  root.append(stats, node('p', 'Este diagnóstico não confirma conectividade nem entrega. A configuração do worker pode estar em outro processo; execute npm run email:preflight no serviço de entrega.', 'meta'));
}
