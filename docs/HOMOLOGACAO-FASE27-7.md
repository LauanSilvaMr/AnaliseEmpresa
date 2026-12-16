# Fase 27.7 — Homologação funcional ampliada

## Baseline confirmado

Commit 8352948a0a90a64fb5032b1ba1681f2289caf393. [Execução 45380427612](https://github.com/LauanSilvaMr/AnaliseEmpresa/actions/runs/45380427612): cinco jobs aprovados; 136 testes Node.js, zero falhas e zero ignorados. [Job UI 138397716496](https://github.com/LauanSilvaMr/AnaliseEmpresa/actions/runs/45380427612/job/138397716496) confirma PASS_BROWSER_LIVE nas cinco páginas, PASS_PROFILE_SCOPE, PASS_BROWSER_INTELLIGENCE_RELATIONSHIP, PASS_BROWSER_BIDIRECTIONAL_CHAT, PASS_PRIVATE_FILE_RECOVERY, PASS_ONBOARDING_DECLARATIONS, PASS_BROWSER_ANALYSIS_OPERATIONS e PASS_BACKUP_RESTORE (14 tabelas, constraints, índices, RLS, ACL, políticas e funções). Todos em dados sintéticos. O ensaio físico é separado do lógico e usa scanner simulado.

## Ampliação de cobertura

O comando `npm run test:journey:isolated` seleciona a suíte existente `tests/v2-complete-journey.mjs` em um contêiner novo, com build e bootstrap sintético. Não compartilha dados com outras suítes. O executor existente valida ID, rede desativada, ausência de volumes/portas e destrói apenas o alvo descartável. O comando também passa a integrar `npm run test:homologacao`. Novo job no CI chama essa suíte sem substituir os cinco jobs atuais.

A jornada contém 13 checkpoints declarados no código, incluindo ativação/convites, verificação de e-mail e delegação, ciclo da conta, campanha, complementação, entrevista, decisão, admissão, tarefas/documentos, metas/mentoria, avaliação DISEC, aprovação/publicação/reavaliação, segurança, navegação por perfis e transferência de carteira. O cenário histórico denominado FIVE_PROFILES inclui o colaborador subordinado; os quatro perfis de produto não mudam. A existência dos checkpoints não prova sua aprovação.

## Critérios e pendências

| Área | Evidência de baseline | Gate adicional |
| --- | --- | --- |
| Cadastro e análise | Declarações persistidas e operações de análise | Jornada DISEC, publicação e reavaliação |
| Pessoas e acesso | Perfis/escopos e delegação nos cenários atuais | Ciclo integral de conta, sessão, expiração e recuperação |
| Acompanhamento e portal | Chat, documentos, tarefas, radar, exportações | Admissão, metas, mentoria, transferência |
| Recuperação | 14 tabelas e um anexo sintético | Restauração conjunta independente e RPO/RTO |
| Interface | Cinco páginas autenticadas e portal móvel | Revisão visual/teclado/contraste com usuários reais |
| Integrações externas | Contratos e diagnósticos | Provedores reais, orçamento, scanner, segurança e LGPD |
| Implantação | Não autorizada | Homologação integral, aceite institucional e rollback |

Verificação desta rodada: seleção anterior não possuía modo journey-only (RED); nova seleção tem exatamente build, bootstrap e jornada (GREEN); 13 modos anteriores preservados em comparação isolada. A nova suíte de 13 checkpoints não foi executada neste ambiente de conexão; verificar novo CI por SHA e corrigir falhas reais, não reduzir asserções. Context7: isolamento de BrowserContext e asserções Playwright. Superpowers: regressão e evidência. Impeccable: revisão do escopo visual; sem execução do launcher local, captura ou mudança de layout. Nenhum acesso ao banco operacional ou deploy.

A fase 28 deve concluir funcionalidades parciais e corrigir os bloqueios de homologação ainda existentes. Não iniciar produção antes de validação integral.
