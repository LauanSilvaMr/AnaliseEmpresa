# Portal empresarial — plano de correção

Execução inline com Superpowers; decisões de segurança já autorizadas pela missão e branch exclusiva preservadas.

- [x] Alinhar seletores dos testes ao portal atual e comprovar RED para401/troca de identidade.
- [x] Reutilizar política de autoridade existente, limpar estado privado e proteger carregamentos por geração/slot; erros acessíveis e retorno ao login.
- [x] GREEN navegador focado e aceitação integral; npm test/build e regressões afetadas, em sequência devido ao dist compartilhado.
- [x] Revisão independente, evidências/matrizes e commit/push incremental, sem deploy ou DDL no banco existente.

Não relaxar MFA, scanner, autorização, isolamento ou privacidade para satisfazer fixtures antigas. Código de teste de sessão forte pode usar fixture factor2 existente; não equivale a matrícula real. Confirmação final depende de execução limpa.

Evidências finais: principal325/325; foco12grupos run-2026-11-27T11-39-03.577Z-34f41b7c; integral32PASS+scannerLIMITED run-2026-11-27T11-43-08.131Z-d251a14a; UI ampla run-2026-11-27T11-46-48.053Z-e4cbbc0c, incluindo backup/restore22tabelas e cadastro manual. Todos runners finais descartaram seus próprios contêineres. Revisão independente de código/documentação sem achados pendentes. Revogação explícita de campo inclui versão global; limites de revisão/expiração/bfcache detalhados na spec. Publicação a66c4b4d8a3268bb7b5df07f687ac4ca4f249e44 confirmada no remoto, árvore331a4faeeaf7ec79a84703cb98dfe0195c8e5589, após os testes.
