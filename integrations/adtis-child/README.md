# Sistema Filho do ADTIS

Formulário externo de cinco etapas com o HTML original, SQLite privado e envio ao ADTIS 2.0 pelo protocolo Pai–Filho V2. O endereço do formulário e seu armazenamento são independentes do painel institucional.

## Executar

Use Python 3.9 ou posterior. Configure as variáveis do [modelo](.env.example) no ambiente do processo, usando o gerenciador de segredos do serviço. Para gerar `FILHO_CHALLENGE_KEY` localmente, use `openssl rand -hex 32`. Mantenha a mesma chave entre reinicializações. A configuração opcional de SMTP usa TLS e uma identidade de envio autorizada. Sem SMTP, o fluxo sem e-mail segue disponível e a verificação de e-mail retorna indisponibilidade.

```sh
python3 -B integrations/adtis-child/server.py
```

Localmente, abra `http://127.0.0.1:8000`. Fora de loopback, configure um proxy HTTPS que preserve `Host` e `Origin`, com `FILHO_ORIGIN` correspondente ao endereço público. Use um diretório privado persistente para `FILHO_DB_PATH`. A rota `GET /api/saude` apresenta contagens da fila mediante `X-Admin-Token`. O serviço não lê arquivos de ambiente automaticamente.

Para a migração do ZIP legado, mantenha o arquivo SQLite anterior em armazenamento restrito, escolha um novo arquivo para a instalação atual e configure o mesmo par de credenciais do lado do Pai. Os registros legados precisam de uma decisão institucional sobre titularidade e retenção antes de qualquer importação. A instalação atual preserva o código e o desenho do formulário e usa exclusivamente o protocolo V2. [Contrato do Pai](../../docs/SISTEMA-FILHO-INTEGRACAO.md)

## Identidade e privacidade

- O cookie HttpOnly é emitido após o aceite. O formulário retoma o rascunho nesse navegador, preserva a conclusão original das etapas e calcula a nota a partir das respostas.
- Um e-mail informado exige verificação por código de oito dígitos, válido por dez minutos. Cinco tentativas e limites de reenvio são aplicados. O endereço e o telefone digitados, sozinhos, não vinculam registros.
- A retomada em outro navegador exige um link de uso único com validade de 24 horas ou nova verificação da posse do e-mail. O link usa fragmento de URL e é removido do endereço ao abrir o formulário. Sem e-mail verificado, o diagnóstico é excluído quando expiram os navegadores autorizados e os links de retomada.
- Antes do consentimento há apenas um evento anônimo por visita, sem identificador de navegador, pessoa ou sessão. Depois do aceite, são registrados tipos de eventos, etapas, ações enumeradas e tempos ativos. A revogação interrompe a coleta e remove telemetria pendente do navegador.
- **Meus dados** reúne diagnóstico, rascunhos, resumos e cargas pendentes do Filho com diagnóstico, revisões, catálogo, consentimentos, sessões e sinais detalhados ainda retidos no Pai (migração 079). A identidade vem da sessão HttpOnly; informar UUID ou e-mail não autoriza consultar outro titular. O acesso continua disponível após revogar a coleta. Se o Pai estiver indisponível, nenhum arquivo integral é entregue e a interface permite tentar novamente. Sem integração configurada, o arquivo declara o alcance exclusivamente local. Chaves, códigos, links, verificadores e recibos técnicos não entram no arquivo. A exclusão invalida os acessos, remove os dados pessoais locais e enfileira a exclusão no Pai.
- Em falhas transitórias, a fila mantém a entrega pendente com atraso crescente até uma hora. Respostas inválidas ou conflitos definitivos ficam disponíveis como contagem de falhas. A confirmação do Pai elimina o corpo, a rota individual e os vínculos dos recibos locais.

## Verificar

`npm run test:child:python` verifica armazenamento, recuperação, e-mail sintético, retenção e retomada da fila. `npm run test:child:browser` percorre o formulário no Chromium, retoma em outra sessão de navegador, compara o resultado com o PostgreSQL e confere revogação e exclusão. A configuração `CHROMIUM_PATH` permite usar um Chromium local na suíte do formulário.

## Limites da exportação

O Pai responde em páginas de até 50 registros por chave, com autenticação e proteção de replay V2 em cada página. O Filho reúne todas as páginas antes de autorizar o download JSON. A geração representa o intervalo `inicio_em`–`concluido_em`, não um snapshot transacional entre bancos. Dados já eliminados pela retenção não são reconstruídos; registros administrativos de terceiros não integram a telemetria do formulário.

A exportação interativa limita cada resposta do Pai a 8 MiB, o arquivo a 32 MiB, a coleta a 100 páginas e 30 segundos (além do timeout de até 8 segundos da chamada em andamento). Mais de 200 navegadores vinculados exige atendimento institucional. Esses limites retornam erro explícito; nunca um arquivo truncado com aparência de sucesso. Nenhum novo consentimento é exigido para acessar dados já retidos após revogação. O cookie deve continuar válido e pertencente ao mesmo titular ao concluir.
