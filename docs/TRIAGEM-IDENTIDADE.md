# Triagem — primeiro passo: CPF ou CNPJ obrigatório

## Cadastro e automação implementados

Ao cadastrar uma startup, informe o tipo e o número do documento:

- **CNPJ da startup**, numérico ou alfanumérico, com 14 posições normalizadas.
- **CPF do responsável legal**, com 11 dígitos.

A interface confere o formato e os dígitos verificadores durante o preenchimento. O servidor repete a validação; o PostgreSQL também aplica uma constraint de validade. Pontuação, espaços e letras minúsculas do CNPJ são normalizados antes de persistir. Valores repetidos e dígitos incorretos são rejeitados.

Neste primeiro passo, um documento identifica um único cadastro. O mesmo CPF/CNPJ não pode ser reutilizado em outra startup, mesmo se a original estiver arquivada. A restrição deve ser revista pelo negócio caso um mesmo responsável precise representar várias startups usando CPF; a solução futura recomendada nesse cenário é separar responsável legal e identificação da pessoa jurídica. O cadastro duplicado retorna 409 sem expor o documento.

Uma startup nova e sua identificação são gravadas na mesma transação. Um trigger diferido impede que uma inserção direta pelo papel da API termine sem CPF/CNPJ. Os locks e a constraint única evitam duplicação em solicitações simultâneas. Chave de idempotência mantém o comportamento de repetição sem duplicar registros.

## O que a validação não comprova

Dígitos corretos **não confirmam** existência do registro, situação ATIVA, titularidade do CPF ou vínculo legal da pessoa com a startup. Nenhuma consulta externa à Receita ou a outro provedor foi integrada nesta etapa. O painel informa explicitamente `NAO_CONSULTADO`; não há aprovação automática por causa do formato.

CPF é documento de uma pessoa e não substitui a comprovação da situação jurídica de uma empresa. A etapa cadastral externa e a revisão dos documentos continuam pendentes. Nenhum documento é enviado a terceiros por este recurso.

## Privacidade e acesso

A identificação tem uma única fonte operacional, a tabela privada `adtis.startup_legal_identity`, com RLS habilitado e forçado. O papel da API pode inserir/consultar conforme a política; não pode alterar nem apagar esses registros. O dado completo não é copiado para payload de startup, auditoria, outbox, ranking, CSV ou localStorage.

A tela da análise recebe apenas tipo, máscara, versão do validador e status. O CPF completo existe somente na tabela restrita e no formulário enquanto é preenchido; as respostas da API não o devolvem. O log de cadastro registra que o formato foi validado e o tipo de documento, sem o número. TLS protege a conexão; criptografia de disco, retenção e bases legais devem ser tratadas na infraestrutura e na governança antes de dados reais em produção.

## Cadastros anteriores

A migração não inventa documentos para startups existentes e não altera notas ou histórico. Um cadastro antigo em EM_TRIAGEM pode completar a identificação pela seção **Identificação e pré-triagem**, se estiver alocado ao usuário atual. Não é possível avançar para EM_AUDITORIA sem completar o documento. Reprovação manual continua possível. Análises que já saíram da triagem mantêm o histórico; sua regularização exige fluxo de revisão.

## Atualizar o servidor Debian já instalado

1. Pare a aplicação local com **Ctrl+C** no terminal em que executa `npm run dev`.
2. Baixe a versão atual do repositório e atualize os arquivos do projeto, preservando `.env.local` e `.local/`. Não publique ou envie sua senha. Se a instalação veio de ZIP, `git pull` não funciona nessa pasta sem checkout Git.
3. Na raiz do projeto atualizado, execute a aplicação das migrações como administrador do PostgreSQL:

```sh
psql -X -h localhost -U postgres -d adtis -f db/self-hosted/10-aplicar-schema.sql
```

A senha solicitada é a de `postgres`. Esse wrapper aplica somente as versões pendentes, incluindo **005_legal_identity**, sem apagar dados ou trocar a senha de app_api. Para validação completa do certificado, use a mesma connection string `sslmode=verify-full` e CA já configurada no seu servidor.

4. Verifique e inicie o aplicativo:

```sh
npm ci
npm run db:check
npm run dev -- --host 127.0.0.1
```

Agora o diagnóstico deve identificar **9/9 tabelas protegidas**. Abra `http://localhost:5173`, no mesmo endereço definido em APP_ORIGIN. A API demonstrativa continua local; esta alteração não ativa autenticação de produção nem conecta o site hospedado ao seu servidor.

## Contrato da API

POST `/api/startups`: name, sector, city, documentType (`CPF`/`CNPJ`) e document são obrigatórios. Retorna id e analysisId, sem o documento. 422 identifica tipo/valor inválido ou ausente; 409 indica duplicidade.

POST `/api/startups/{id}/identity`: documentType e document obrigatórios; apenas completa um cadastro sem identificação, ativo, em triagem e alocado ao autor. Retorna a análise com documento mascarado. Não é uma rota de substituição de documento.

GET `/api/analyses/{id}` inclui legalIdentity: registered, type/masked quando presente, formatStatus, registryStatus e validatorVersion. Os valores completos permanecem no servidor.

Todas as mutações exigem sessão, Origin permitido e Idempotency-Key. Não existe consulta pública de CPF ou endpoint que devolva seu número completo.

## Validação

Testes cobrem CPF, CNPJ numérico e alfanumérico, entradas inválidas, repetição, normalização, privacidade das respostas/auditoria, cadastro obrigatório no banco, negação de inserção em startup de outro responsável, concorrência na duplicidade e regularização de cadastros antigos. O instalador é testado em PostgreSQL descartável, incluindo repetição sem perda de dados. A verificação visual em navegador gerenciado não está disponível nesta sessão.
