# Cadastro com e-mail próprio — migração 080

A solicitação de cadastro aceita o endereço completo de e-mail, inclusive de outros domínios. Não há sufixo obrigatório na tela. O fluxo permanece: identificação, código por e-mail, consentimento, senha, protocolo, conta suspensa até revisão administrativa e concessão explícita de acesso.

A política de aliases institucionais, convites administrativos e caixas institucionais permanece restrita. A nova política é específica para autoinscrição; a migração 080 preserva as contas existentes. A renovação do acompanhamento aceita o e-mail usado no cadastro. Não se deve confundir o domínio do destinatário com a autorização do domínio remetente (Resend/Brevo/SMTP). A entrega real exige provedor configurado.

Aplicar o instalador oficial ao banco local após backup, usando a configuração já existente; não recriar o banco. Executar npm run build. Antes de homologar, executar a suíte de registro inline, identidade, continuidade, captação e sessões no banco descartável. A migração e os testes de integração não foram executados neste ambiente de edição remota.

Os componentes React fornecidos como referência não substituem o fluxo de autenticação existente: o cliente FastAPI apontava para localhost:8000 (porta do Sistema Filho) e pressupunha criação/entrada imediata; a aplicação real usa Node, cookies e aprovação.
