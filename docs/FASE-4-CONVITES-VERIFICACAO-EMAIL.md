# Fase 4 — Convites com verificação por e-mail

## Resultado

Convites administrativos agora exigem a comprovação do controle do e-mail antes da definição de senha. O fluxo público de prospectos e a recuperação de senha continuam compatíveis com seus contratos anteriores.

## Fluxo implementado

1. O Superadmin ou delegante autorizado cria o convite com perfil, escopo, permissões e vigência.
2. A API gera um token de acesso de 256 bits e um código numérico de oito dígitos com a fonte criptográfica do Node.js.
3. O banco recebe somente um verificador HMAC-SHA-256 ligado ao código, ao digest do convite e ao e-mail normalizado.
4. O código fica cifrado com AES-256-GCM apenas na fila privada do worker. A chave permanece fora do banco.
5. O worker reivindica a entrega com lease, desencripta token e código somente em memória e envia a mensagem pelo transporte SMTP existente.
6. A página de ativação solicita e-mail e código. A definição de senha só é exibida depois da verificação.
7. A aceitação é protegida novamente no PostgreSQL, impedindo que outro cliente contorne a etapa HTTP.
8. O consumo do convite torna a verificação inutilizável e revoga as sessões anteriores da conta conforme o fluxo já existente.

## Controles de segurança

- validade configurável entre 5 e 30 minutos, com padrão de 10 minutos;
- código de uso único e limite de cinco tentativas;
- no máximo três reenvios, além do limite de quatro emissões por e-mail em uma hora;
- reenvio gera novo token, novo código e novo identificador de deduplicação, revogando o anterior;
- revogação administrativa remove a entrega pendente e marca a verificação como revogada;
- fila com lease, oito tentativas de entrega, recuo progressivo, deduplicação e estados `QUEUED`, `SENDING`, `DELIVERED`, `FAILED`, `EXPIRED` e `REVOKED`;
- eventos de criação, falha, confirmação, reenvio e revogação na trilha de segurança;
- ausência do código em texto puro nas tabelas, respostas da API e logs operacionais;
- SMTP sem TLS permitido somente para loopback sintético; autenticação SMTP exige TLS.

## Alterações principais

- `db/030_email_verification.sql`: persistência aditiva, funções, gatilhos, limites, auditoria e integração da fila;
- `server/access-api.mjs`: emissão segura, consulta pública mínima, verificação e bloqueio da aceitação antecipada;
- `server/delivery-secrets.mjs`: geração, HMAC, cifra autenticada e entrega em memória;
- `server/smtp.mjs`: mensagem com código e deduplicação própria por envio;
- `src/V2Workspace.jsx`: ativação em duas etapas;
- `src/AccessManager.jsx`: estado de entrega, verificação, tentativas e reenvios visíveis ao administrador;
- instaladores Node e psql atualizados para migrações 001–030.

## Configuração

`ADTIS_EMAIL_CODE_TTL_MINUTES` aceita um inteiro entre 5 e 30. O padrão é 10. `ADTIS_DELIVERY_KEY` continua sendo uma chave hexadecimal aleatória de 32 bytes e deve ser compartilhada somente pela API e pelo worker autorizado.

## Validação isolada

A execução descartável `run-2026-11-13T00-52-28.853Z-fe4d970d` passou integralmente com rede externa desabilitada e banco temporário em memória. Foram validados:

- cenário `EMAIL_VERIFICATION_ONE_TIME_LIMITS_RESEND_AND_REVOCATION`;
- bloqueio antes da verificação, código incorreto, cinco tentativas, confirmação, uso único, reenvio e revogação;
- código cifrado na fila e ausente dos registros persistentes em texto puro;
- migrações 001–030;
- testes unitários e build;
- HTTP, segurança e jornadas dos cinco perfis;
- SMTP local sintético, TLS, falha, retry, lease e deduplicação;
- testes de navegador;
- paridade dos instaladores, com 1.894 objetos comparados.

Nenhuma mensagem real foi enviada. A entrega foi exercitada somente por caixas SMTP locais sintéticas. Nenhum banco real, credencial real, Railway, deploy ou conta protegida foi alterado.
