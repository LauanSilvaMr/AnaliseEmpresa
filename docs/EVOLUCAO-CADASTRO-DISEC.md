# Evolução do cadastro e da metodologia DISEC

| Fase | Escopo | Critério de aceite |
| --- | --- | --- |
| Cadastro e identidade | Consultar CNPJ e CEP, coletar o responsável e confirmar a posse do e-mail no fluxo de ativação. | Testar preenchimento manual, consulta sem resultado, campos editados e ativação com código válido, expirado ou reutilizado. |
| Metodologia e histórico | Conferir critérios, pesos, entrevista, verticais e evidências antes de publicar. | Validar pendências, preservar a versão de avaliações publicadas e comprovar a trilha atribuída. |
| Operação do e-mail | Configurar o provedor no servidor e acompanhar a fila de entrega. | Confirmar recebimento em caixa de homologação e verificar os estados de falha e reenvio. |
| Novas verificações | Avaliar fontes oficiais para situação cadastral e validação de endereço. | Documentar finalidade, cobertura, termos de uso e procedimento quando a fonte estiver indisponível. |

O indicador de completude ajuda a identificar informações faltantes na triagem. Ele não altera a pontuação nem a trilha DISEC.

## Simular o impacto dos cortes sobre a carteira

Use Python 3 com a biblioteca padrão. A simulação é local e funciona com dois arquivos do ADTIS.

1. Em **Administração Avançada → Metodologia DISEC**, altere os cortes, clique em **Revisar proposta**, informe a justificativa e selecione **Baixar proposta para análise em lote**. O JSON registra a versão ativa usada como referência.
2. Em **Relatórios DISEC**, filtre a mesma versão, selecione **Publicados** e exporte o CSV. Use **Resultado mais recente por versão** para evitar que várias avaliações históricas da mesma empresa sejam contadas.
3. Na raiz do repositório, execute:

```sh
python3 scripts/impacto-disec.py adtis-proposta-disec.json relatorio-disec.csv --detalhes mudancas-de-trilha.csv
```

O JSON no terminal mostra as transições entre trilhas, a quantidade de avaliações comparáveis e os motivos de exclusão. O CSV opcional lista apenas as avaliações que mudariam de trilha, identificadas pelo código da avaliação. Se o arquivo de detalhes já existir, indique outro nome.

A simulação reutiliza as notas publicadas da versão de referência e compara os cortes sem arredondar. Se a proposta também mudar o cálculo dos pilares, o comando pede `--somente-cortes` para identificar explicitamente a análise parcial. O editor do Sites usa a configuração inicial para propostas locais. Para analisar uma carteira oficial, baixe o JSON da versão ativa na Administração Avançada.

Para rodar os testes de paridade com o mecanismo DISEC:

```sh
python3 -B -m unittest discover -s tests -p 'test_impacto_disec.py' -v
```
