# Exportação dos dados retidos do Sistema Filho

Escopo autorizado: concluir 10.02 da matriz, na branch atual, preservando migrações já aplicadas, dados e credenciais existentes, sem alterar DNS ou enviar mensagens reais. A única alteração de schema local é a nova migração 079, após backup e ensaio de restauração.

O titular é autenticado pelo cookie HttpOnly existente. Recuperar a sessão exige o link de uso único ou a comprovação do e-mail existente; um e-mail ou UUID informado não autoriza exportação. O navegador não escolhe pessoa, visitantes ou cursor. A chamada ao Pai usa o protocolo V2 assinado e vincula a instância da credencial. Consentimento revogado não impede exercício de acesso aos dados.

A exportação reúne diagnóstico, revisões, catálogos correspondentes, consentimentos, sessões e sinais detalhados ainda retidos no Pai, com rascunhos, resumos e cargas ainda pendentes no Filho. Não inclui hashes de autenticação, códigos, links, chaves, recibos técnicos ou dados administrativos de terceiros. A paginação por chave não trunca resultados. Falha do Pai interrompe a exportação integral com erro explícito; modo sem Pai declara seu alcance local. A leitura cobre o intervalo de geração, não promete um snapshot transacional distribuído. Limites explícitos de recursos rejeitam exportações grandes em vez de entregar arquivo incompleto.

1. RED: testes de isolamento entre titulares/instâncias, ausência de segredos, dados pendentes e falha externa; integração com mais de uma página e navegador baixando arquivo.
2. GREEN: migração 079 com função privada e grant mínimo; rota V2 autenticada; cliente Python com resposta limitada, exportação composta e validação da sessão ao concluir; botão existente sem redesenho.
3. Verificação: suíte Python, npm test, integração Filho e Chromium em bancos descartáveis; paridade dos instaladores PG16/18 em sequência com builds.
4. Uma revisão independente final, correção de achados importantes, documentação da evidência e commit na branch autorizada. Aplicar ao banco local existente somente após novo backup, restauração descartável e conferência de preservação. Isso foi concluído com 112 tabelas/251 linhas preservadas, sem rotacionar credenciais.

Foco da revisão: vínculos pessoa/visitante antes e depois da retomada; visitante já associado a outro titular; credencial de outra instância; revogação/expiração/exclusão concorrente; paginação sem vazamento; respostas grandes, indisponibilidade e ausência de download parcial.

## Conclusão local — 28/11/2026

Implementação e revisão independente concluídas, sem achados. 339 testes Node e 11 Python aprovados; integração com 57 sinais em múltiplas páginas e Chromium com mais de 60 sinais, retomada, revogação e exclusão aprovados. Instaladores PG16/18 equivalentes (2549/3250 objetos). Quatro execuções finais descartáveis concluídas com `disposed=true`; nenhuma mensagem real enviada. Banco local em 079, backup restaurado e comparado antes da aplicação; servidor local iniciado sem worker de e-mail. Evidências detalhadas em ADTIS-ID-PROGRESSO.md, avanço 18. O limite permanece o escopo 10.02, não a conclusão das 35 fases.
