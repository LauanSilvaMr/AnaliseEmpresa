# Indicadores institucionais de cadastro

A missão exige indicadores reais de identidade na Administração Avançada. A área existente de integrações já agrega fila, diagnóstico e webhooks, mas não informa o funil de cadastro nem tempo de aprovação. Acrescentar uma seção na mesma área; preservar estilo e módulos existentes.

Escolha: função SQL restrita, sem nova tabela ou eventos paralelos, calculada das solicitações, provas e estados atuais. API GET /api/identity/registration-metrics?days=30 aceita7/30/90. Exige environment.read, account.read e superadmin.manage em contexto INTERNAL. Negar conta externa/delegação parcial, inclusive SQL direto; jamais devolver identificação individual ou razão.

Coorte: solicitações cuja primeira requested_at está dentro da janela e cuja continuação atual usa selfRegistration (SELF ou CAPTURE). Excluir convites administrativos, decoys e solicitações legadas sem perfil inline declarado. Snapshot atual, não reconstrução histórica diária. Verificada significa conta concluída ou prova atual verificada, não revogada e não expirada. Mostrar aguardando verificação, aguardando segurança, aguardando análise, aprovadas, rejeitadas e concluídas (credencial+consentimento). Taxa concluídas/solicitações, null quando denominador zero; média de horas entre verified_at (conclusão da credencial) e reviewed_at apenas de aprovações consistentes, null se nenhuma. Contagens de contas ativas/suspensas/desativadas são globais e rotuladas separadamente da coorte.

UI usa select de período, texto de escopo, dl e estilos integration-stats existentes, sem gráfico decorativo ou novos dashboards. Buscar somente para permissão completa, mostrar indisponível em erro, descartar respostas atrasadas após troca de período/aba. Nenhum zero fabricado quando o contrato está ausente. Reutilizar nodes com textContent e rótulos acessíveis.

Limites: não comprova recebimento externo, não atribui permissão ou muda estados, não calcula conversão histórica baseada em dados inexistentes. Janela baseada na primeira solicitação preserva reinícios sem reescrever datas. Contas legadas entram somente nos totais globais, nunca no funil inline. Sem DDL no banco existente.
