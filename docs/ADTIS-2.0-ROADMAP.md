# ADTIS 2.0 — roadmap e gates de entrega

> Revisão local de implementação autorizada em 11/11/2026: declarações de “somente documentação”, “não iniciar automaticamente” e “APTA” abaixo registram a etapa anterior, não o estado atual. Os bloqueios A/B/C da auditoria prevalecem até validação. Catálogo normativo: [CONTRATOS](ADTIS-2.0-CONTRATOS.md); política referencial: [RETENCAO](ADTIS-2.0-REFERENCIAS-RETENCAO.md); evidências atuais: [PROGRESSO](ADTIS-2.0-PROGRESSO.md). Não há autorização para ambiente real.

Revisão Fase 0.6, 11/11/2026. Referências: [Plano Mestre](PLANO-MESTRE-ADTIS-2.0.md), [baseline](FASE-0-BASELINE.md), [arquitetura](ADTIS-2.0-ARQUITETURA.md), [regressão](ADTIS-2.0-REGRESSAO.md).

Não há datas ou estimativas aprovadas. A ordem abaixo preserva as Fases 1–12; não autoriza sua implementação. Todas as fases devem entregar requisitos/aceites, contratos afetados, decisões técnicas, migrações e plano quando necessárias, frontend/backend, testes, regressão, documentação e recuperação.

## 1. Fase 0 — entrega atual

Worktree isolado na branch `feat/adtis-v2`, saindo de `a5c2074`, e seis documentos incluindo Plano Mestre copiado. Só documentação; nenhuma implementação funcional. A autorização atual permite esse isolamento e esclarece que as quatro trilhas existentes são preservadas.

Critérios desta preparação: origem preservada, baseline identificado, inventário técnico, proteção de lsnADMIN, arquitetura aditiva, roadmap, regressão e especificação de identidade. Verificação por diferenças Git, hashes e links relativos dos documentos.

O gate operacional mais amplo do Plano Mestre continua separado: deploy efetivo da Railway, schema real, autorização de acesso e backup/restauração precisam de evidências antes de operar ambiente existente. Não declarar Railway reconciliada por ter código local correto. Após a revisão Fase 0.6, D01–D09 e F06-01–25 fecham a prontidão documental para solicitar autorização da Fase 1, sem avanço automático. A auditoria anterior NÃO APTA fica superada no aspecto contratual; não é prova de testes executados ou autorização de implantação.

## 2. Fases, dependências e critérios

| Fase | Dependências | Entregas concretas | Critério de conclusão |
| --- | --- | --- | --- |
| 1 — Identidade/permissões | Contratos D01–D09 fechados; autorização explícita e destino de testes descartável guardado | Contas/perfis, fonte única 013, RLS, active canônico, SMTP, capacidades, reauth e replay reautorizado | 25 casos F06 aprovados, todas as células de rotas cobertas, zero alteração de credencial/sessão/histórico de lsnADMIN sintético e zero vazamento entre startups; ativação v2 só depois |
| 2 — Estrutura de captação | Identidade/escopos da 1 | Schemas/tabelas aditivas, APIs-base, integridade, anexos privados e autorização | Migrações reproduzíveis no descartável, integridade entre versões/empresas, nenhum segundo cadastro empresarial |
| 3 — Construtor | Estrutura da 2 e permissões da 1 | Editor, tipos, biblioteca, condições, templates, revisão e publicação | Publicado imutável; condições validadas sem código arbitrário; alteração gera nova versão |
| 4 — Formulários/submissões | Publicações da 3, armazenamento e autorização | Links/convites, rascunhos, autosave, envio, anexos e funil inicial | Submissão fixa versão/autoria; idempotência e concorrência; proteger abuso e links |
| 5 — Triagem/empresas | Submissões da 4 e cadastro atual | Central de captação, verificação, duplicidades sugeridas, vínculos, conversão e atribuição | Original preservado; conversão idempotente; sem fusão automática ou quebra de CPF/CNPJ |
| 6 — Pendências/revisões | Identidade, vínculo e avaliação existente | Solicitações documentais, autorização de reabertura, novas revisões e aprovação | Nenhuma avaliação antiga destravada; histórico/evidências preservados; concorrência e reaprovação |
| 7 — Ranking/maturidade | Resultados/revisões da 6 e contratos DISEC reconciliados | Ranking interno completo, não classificadas, filtros, notas, trilhas e evolução | Preliminar separado de oficial/publicado; tabela/CSV/relatório coerentes; comparação versionada |
| 8 — Acompanhamento | Vínculos/atribuições, solicitações e trilhas | Planos, tarefas, prazos, encontros, encaminhamentos e indicadores | Timeline autorizada; quatro trilhas preservadas; tarefas não alteram notas |
| 9 — Portal empresarial | Identidade e fluxos 3–8 | Cadastro próprio, representantes, questionários, documentos, pendências e resultados liberados | E2E de gestor/colaborador; isolamento por objeto e campo; nenhum resultado reservado exposto |
| 10 — Transição do legado | Portal/contratos novos homologáveis e inventário real | Mapeamento, importação idempotente, validação e substituição gradual de telas | Contagens/referências/versões reconciliadas; originais preservados; rollback de código sem apagar dados |
| 11 — Inteligência/notificações/relatórios | Eventos e dados confiáveis das anteriores | Busca autorizada, filas, métricas, alertas, entrega e exportação controlada | Definições de indicadores, deduplicação/retries, escopo e auditoria de exportação comprovados |
| 12 — Homologação/implantação | Aceites anteriores e autorização operacional | Segurança, carga, regressão completa, documentação, restauração, rollout | Evidência de restauração e recuperação; destino identificado; ativação gradual sem perda de dados |

## 3. Dependências transversais

- Toda alteração de acesso exige teste por papel, ação, recurso, vínculo e estado; interface isolada não encerra fase.
- Integração mínima de e-mail para convites/recuperação pertence à Fase 1; notificações generalizadas ficam na 11. Não anunciar convite funcional sem entrega controlada.
- Proteção e validação de armazenamento são construídas na 2 antes de aceitar anexos na 4; não reutilizar metadados locais como se fossem uploads.
- Portal completo é Fase 9; formulários públicos/por convite da 4 já precisam de autenticação/autorização apropriada, sem esperar a 9 para proteger dados.
- Automação/IA não é requisito implícito; respostas e conclusão de tarefas não alteram nota automaticamente.
- Correções de segurança necessárias a liberar subordinados integram o gate da 1; evolução funcional de ranking continua na 7.
- Funcionalidades atuais de retenção, revisão e aprovação continuam disponíveis, respeitando seus limites; não remover expurgo nem liberar publicação legada por conveniência.

## 4. Registro de riscos e tratamento

| ID | Risco atual | Tratamento planejado/gate |
| --- | --- | --- |
| R01 | Deploy Railway/schema não reconciliados | Evidência operacional somente com autorização; bloqueia operação real, não documentação |
| R02 | Auth de lsnADMIN fixada em JS/SQL | D03 mantém fonte única admin_credential/session; D09 gate legado/v2; F06-01,08–12 antes de expandir contas |
| R03 | ADMIN legado pode conceder acesso global | D01 projeção não autoriza; D02 substitui políticas/guardas e protege app_user; F06-02–07,24 |
| R04 | Diagnóstico e instalador param na 012 | Alinhar 013 e futura 014, testar grants/ownership no descartável |
| R05 | Ranking/relatório usam campos de modelos distintos | Contratos explícitos e testes cruzados de tabela/filtro/exportação |
| R06 | Apenas um administrador não satisfaz revisão legada independente | Preservar bloqueio; novas atribuições reais só após identidade, sem conta artificial ou bypass |
| R07 | Build mantém assets antigos | Compilar futura release em área própria limpa, sem limpeza da origem |
| R08 | Novos anexos aumentam superfície de acesso | Armazenamento privado, inspeção, limites e autorização antes de expor |
| R09 | Expurgo legado conflita com retenção de submissões | Política e testes específicos; não cascatar exclusões silenciosas |
| R10 | Rate limit é local ao processo | Manter limite documentado; coordenação compartilhada antes de réplicas/exposição ampliada |
| R11 | Especificação e código confundidos com implantação | Rotular evidência estática, teste descartável e homologação operacional separadamente |

## 5. Gates de autorização

1. Fase 0.6: analisar e editar somente os seis documentos no worktree — autorização concedida; sem código funcional.
2. Fase 1: aguardar autorização do usuário antes de qualquer código funcional.
3. PostgreSQL de teste: identificar e isolar expressamente o destino antes de criar recursos/migrar; nenhuma conexão por fallback de `.env.local`.
4. Bancos existentes, credenciais, rede, GitHub, Railway e implantação: não abrangidos pela preparação atual; exigir autorização operacional concreta.

Não foram iniciadas as Fases 1–12. Não há push, deploy ou migração agendados automaticamente.

## 6. Encerramento dos bloqueios — Fase 0.6

Problema → auditoria apontou falta de mapeamento e coexistência auth. Alternativas → iniciar código escolhendo esses contratos implicitamente ou fechá-los documentalmente primeiro. Decisão → [D01–D09](FASE-1-IDENTIDADE-PERMISSOES.md) são a fonte normativa, com [F06-01–25](ADTIS-2.0-REGRESSAO.md) como aceites. Justificativa → elimina ambiguidades que poderiam elevar subordinados ou invalidar lsnADMIN. Impacto → FASE 0 APTA para solicitar autorização de implementação isolada. Testes de aceite → dez critérios rastreados na matriz; testes dinâmicos permanecem futuros.

Sequência operacional futura obrigatória: 014 em LEGACY_ADMIN_ONLY, sem rotacionar credenciais técnicas existentes → servidor novo compatível → regressão completa → ativação explícita ENFORCED_V2 por operador. Rollback de servidor exige gate legado antes, mantendo dados/credenciais/sessões e fechando acesso dos novos perfis. Nenhuma dessas ações foi executada.

## 7. Pendências não bloqueantes com prazo de decisão

| Pendência | Gate em que precisa estar resolvida | Tratamento até lá |
| --- | --- | --- |
| Ranking/relatórios misturam legado e DISEC | Antes de concluir Fase 7 | Não alterar resultados históricos; registrar defeitos; manter toda autorização na Fase 1 |
| Reabertura versionada e escolha do resultado oficial durante revisão | Antes de iniciar implementação da Fase 6 | Não destravar avaliação antiga; quatro trilhas intactas |
| Fórmulas e fixtures dos indicadores | Antes de iniciar Fase 11 | Especificar população, numerador, denominador, período e esperado exato; não publicar KPI sem definição |
| Carga, p95/p99, taxa de erros, RPO e RTO | Antes de iniciar Fase 12 | Aprovar volume/concorrência/duração/limites e medir em homologação descartável; nenhum alvo de produção inventado |
| Retenção/legal hold de dados novos | Antes de habilitar expurgo desses dados | Nenhum expurgo automático novo/cascade; manter operações legadas sob política existente |
| Servidor SMTP e eventual suporte MFA reais | Antes de integrar/ativar respectivos serviços reais | SMTP capturado em testes; senha recente obrigatória e MFA quando já habilitada; sem downgrade de fator |
| Railway/schema, backup/restauração e credenciais técnicas | Antes de qualquer execução em ambiente existente | Nenhum acesso ou alteração autorizado pela Fase 0.6 |

As pendências não reabrem mapeamento de papéis, fonte de credenciais/sessões, active, RLS, confirmação crítica, frontend ou replay: esses contratos estão decididos. Provedor operacional não pode mudar as garantias D01–D09. Não iniciar Fase 1 automaticamente.
