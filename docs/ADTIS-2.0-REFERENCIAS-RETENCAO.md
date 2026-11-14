# Política referencial de novos dados

Contrato local anterior ao DDL; sem aplicação em banco existente. Complementa 011 sem editá-la. Arquivamento/lixeira/restauração conservam todas as linhas novas; empresa arquivada fica somente leitura operacional. Expurgo antigo permanece disponível, sujeito a bloqueios explícitos abaixo. Nenhuma cascata nova para startup/analysis/app_user.

| Origem → destino | FK | Expurgo autorizado | Histórico/órfãos | Retenção | Teste |
| --- | --- | --- | --- | --- | --- |
| identity.principal → app_user | RESTRICT | usuário não é eliminado pelo expurgo empresarial | identidade/autoria preservadas | permanente até procedimento próprio | T03 |
| identity.assignment → startup | SET NULL + trigger revoga antes | retirar capacidade; guardar scope_reference UUID | grant revogado nunca vira GLOBAL | metadados mínimos | T03/T06 |
| identity.membership → startup | SET NULL + trigger revoga antes | desativar vínculo e guardar reference | nulo nunca é vínculo global | sem PII empresarial | T03 |
| identity.team → startup | SET NULL + trigger desativa | desativar; memberships de equipe não concedem capacidade | referência histórica | sem PII empresarial | T03 |
| captacao.submission → startup | SET NULL | desvincular, conservar submissão original | UUID histórico separado, estado UNLINKED | conteúdo tem retenção própria; bloqueio quando retenção ativa proibir expurgo | T03/T04 |
| workflow.document_request → startup/analysis | SET NULL | desvincular; impedir novos envios após expurgo | UUID históricos e estado desligado | original permanece; conteúdo com hold bloqueia | T03/T04 |
| workflow.evaluation_revision → startup/disec_evaluation | SET NULL | preservar IDs históricos; não recalcular | vínculo morto não libera edição | apenas metadados/reason mínimos | T03 |
| workflow.followup_plan → startup | SET NULL | fechar plano, sem apagar tarefas/interações | referência histórica | sem dados cadastrais duplicados | T03 |
| workflow.task/interaction → plan | RESTRICT | plano sobrevive, nenhuma exclusão | autoria/estados preservados | política própria, sem expurgo automático | T03 |
| workflow.notification → usuário | RESTRICT | payload mínimo sem dados de submissão; referente startup é UUID sem FK | visibilidade revalidada, sem dados privados no alerta | sem exclusão automática | T03/T05 |
| workflow.legal_hold → startup | RESTRICT | BEFORE DELETE rejeita com LEGAL_HOLD e motivo codificado | nenhum órfão | até liberação explícita auditada | T04 |
| captacao.answer/draft/attachment → submission | RESTRICT | submissão sobrevive, não apagar respostas ou objetos privados | autoria e versão fixadas | remoção por procedimento próprio ainda desabilitado | T03/T04 |
| captacao.publication/version/question → questionnaire/version | RESTRICT | não participam do expurgo empresarial | versão publicada imutável | histórico preservado | T03 |
| identity.access_token.template.startupId → startup | referência JSON histórica, sem FK; revogação explícita | cancelar convite, sem reintrodução de vínculo | hash e eventos mínimos | segredo cifrado eliminado por expiração/entrega | T03 |
| identity.session_security → admin_session | CASCADE limitado ao token efêmero | somente limpeza de sessão, não expurgo empresarial | sessão canônica preservada | expiração 15min | F06-09 |

Nenhum conteúdo de resposta é copiado para startup/audit/outbox. Histórico de referência não é autorização. Dados da submissão original não são anonimizados silenciosamente: esse tratamento exige procedimento específico e política aprovada, ainda desabilitado. Anexos/quarentena não são eliminados pelo expurgo legado. Preservar não autoriza acesso: após desvinculação, somente captacao.read GLOBAL pode consultar submissão histórica, sem acesso empresarial.

Toda obrigação de retenção que impeça o expurgo exige legal_hold ativo com código de motivo. Trigger verifica hold antes de desvincular referências; como 011 remove filhos primeiro, eventual exceção deve desfazer toda a transação, incluindo audit/outbox/cache e gerações antigas da mesma identidade. Não fazer commit parcial por cópia. Restaurar antes de expurgo retoma vínculos ainda ativos; restaurar não ressuscita concessões revogadas.

Aceite: T03 mede contagens antes/depois em cada relação e revogação dos grants, inexistência de startup/analysis e presença das submissões/evidências originais. T04 compara snapshot completo após erro 409 LEGAL_HOLD, incluindo todas as cópias purgáveis e cache; zero diferenças. Archive/restore conserva IDs e contagens, não concede leitura de nota privada a empresa.

## Correspondência com o DDL preparado

As entidades conceituais dos seis documentos foram consolidadas no DDL: identity.principal/assignment/membership/team/team_member/access_token/session_security; captacao.questionnaire/version/publication/library/submission/submission_event/attachment; workflow.document_request/document_evidence/evaluation_revision/plan/task/interaction/notification/legal_hold. Definition/answers estão em JSONB validado pelo servidor; não foram criadas tabelas separadas para cada pergunta/resposta. Isso reduz a superfície inicial, mas a integridade semântica de tipos/condições ainda depende da API; a versão/publicação usa FK composta.

| Relação adicional efetiva | Política e comportamento |
| --- | --- |
| identity.review_assignment → analysis | SET NULL; reference histórico permanece. Sem analysis_id não autoriza; marcador active não reconstitui vínculo |
| identity.session_security → startup | SET NULL; contexto ENTERPRISE sem empresa nega capacidades; nunca muda para GLOBAL |
| identity.delivery_secret → access_token | RESTRICT; consumo remove segredo; expiração/entrega precisam do worker ainda pendente |
| workflow.legal_hold → startup | SET NULL somente após liberação; hold ativo gera erro antes de desvincular e desfaz toda a transação |

T03/T04 executados cobrem startup/análise, submissão original, plano, solicitação documental e hold. Não significam cobertura de todas as linhas da matriz: grants/equipes, anexos reais, notificações e gerações anteriores da mesma identidade ainda precisam de fixtures dedicadas. Não executar expurgo dos novos históricos por iniciativa própria.
