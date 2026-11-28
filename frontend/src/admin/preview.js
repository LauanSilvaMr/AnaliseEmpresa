// Visual examples only. No API, session, credential or mutation is created here.
const examples={
 methods:{title:'Metodologia e versões',columns:['Versão','Situação','Composição'],rows:[['2','Exemplo em vigor','Maturidade 40% · Alinhamento 40% · Prontidão 20%'],['1','Exemplo anterior','Preservada no histórico das avaliações']]},
 audit:{title:'Histórico de auditoria',columns:['Evento','Responsável fictício','Objeto'],rows:[['Avaliação publicada','Marina Exemplo','Aurora Agro'],['Cadastro revisado','Rafael Exemplo','Horizonte Social'],['Versão metodológica ativada','Marina Exemplo','Versão 2']]},
 health:{title:'Diagnóstico da aplicação',columns:['Componente','Situação ilustrativa'],rows:[['Aplicação','Disponível no exemplo'],['Banco de dados','Sem conexão nesta prévia'],['Fila de notificações','4 exemplos aguardando envio']]},
 integrations:{title:'APIs e integrações',columns:['Serviço','Situação ilustrativa'],rows:[['Consulta de CEP','Exemplo disponível'],['Consulta de CNPJ','Exemplo aguardando configuração'],['E-mail transacional','Nenhum envio nesta prévia']]},
 mailboxes:{title:'Caixas institucionais',columns:['Protocolo fictício','Solicitante fictício','Situação'],rows:[['DEMO-001','Marina Exemplo','Em análise'],['DEMO-002','Rafael Exemplo','Complemento solicitado'],['DEMO-003','Beatriz Exemplo','Encaminhado ao responsável']]},
 institution:{title:'Configuração institucional',columns:['Campo','Exemplo'],rows:[['Instituição','ADTIS — ambiente demonstrativo'],['Atendimento','atendimento@example.invalid']]},
 reports:{title:'Relatórios DISEC',columns:['Empresa fictícia','Nota ilustrativa','Situação'],rows:[['Aurora Agro','82','Publicado'],['Horizonte Social','68','Em revisão'],['Nexo Educação','54','Em análise']]},
 child:{title:'Analítica do Sistema Filho',columns:['Indicador','Exemplo'],rows:[['Visitas','120'],['Diagnósticos iniciados','48'],['Diagnósticos concluídos','24'],['Aguardando triagem','6']]},
};
export function renderAdminPreview({tab,panel,node}){
 const sample=examples[tab],root=panel(sample.title);
 root.append(node('p','Dados fictícios para visualização. As operações administrativas ficam disponíveis no sistema autenticado.'));
 const table=node('table');table.setAttribute('aria-label',sample.title);table.className='admin-preview-table';
 const head=node('thead'),header=node('tr');for(const label of sample.columns){const th=node('th',label);th.scope='col';header.append(th);}head.append(header);
 const body=node('tbody');for(const row of sample.rows){const tr=node('tr');for(const value of row)tr.append(node('td',value));body.append(tr);}
 table.append(head,body);const scroll=node('div');scroll.className='admin-preview-scroll';scroll.append(table);root.append(scroll);
}
