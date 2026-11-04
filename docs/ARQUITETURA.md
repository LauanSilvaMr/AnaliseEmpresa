# Arquitetura ADTIS — proposta v1

Premissas: aplicação inicial para dados fictícios; 1.000 startups e 100 usuários simultâneos como cenário de dimensionamento, sujeito à validação. Este documento descreve a **arquitetura alvo**, não certifica controles implantados. Nenhum dado de paciente é admitido. Faixas e critérios são ilustrativos, pesos e limiares de recomendação aguardam aprovação. O MVP local e a prévia hospedada são distintos (README).

## 1. Camadas, fluxos e limites de confiança

```mermaid
flowchart LR
  U[Perfis ADMIN / ANALISTA / USUÁRIO] --> EDGE[WAF · HTTPS · Rate limit]
  EDGE --> API[API Node · OIDC · RBAC · Schemas]
  API --> PG[(PostgreSQL 16 · fonte operacional · RLS)]
  API --> CACHE[(Redis · somente derivados)]
  API --> OBJ[Objetos privados · quarentena]
  PG --> OUT[Outbox transacional · SKIP LOCKED]
  OUT --> SCAN[Antimalware]
  SCAN --> EX[Extração isolada · sem rede e sem credenciais]
  EX --> RED[Redação de identificadores pessoais]
  RED --> AI[Modelo fixado · saída JSON não confiável]
  AI --> VER[Verificador e motor determinístico]
  VER --> HUM[Revisão humana independente · comitê]
  HUM --> PG
  PG --> SNAP[Snapshots imutáveis de publicação]
  SNAP --> CACHE
  PG --> REP[Réplica de relatórios]
  PG --> WAL[WAL · PITR · backup independente]
  OBJ --> LOCK[Object Lock · conta de auditoria]
```

Borda, API, workers isolados, provedor de IA e contas de backup são limites de confiança distintos. Documentos, APIs externas e respostas de IA nunca se tornam instruções. Frontend exibe os resultados do servidor; IA apenas sugere evidências/notas, sem acesso de escrita ou ferramentas com efeitos colaterais. Evidência ausente zera nota positiva.

## 2. Registros de decisão (ADR)

| Decisão proposta                                  | Motivo                                                                      | Custo / trade-off                                                                 | Alternativa descartada                                                                                                   |
| ------------------------------------------------- | --------------------------------------------------------------------------- | --------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------ |
| PostgreSQL 16 operacional                         | ACID, constraints, triggers, RLS, JSONB e snapshots reproduzíveis           | Operação de réplicas e migrações; índices exigem medição                          | MySQL tem menos recursos nativos de RLS; MongoDB dificulta integridade relacional; warehouse será cópia analítica futura |
| Redis apenas cache                                | Ranking e agregados reconstruíveis; ACL/TLS e namespaces                    | Serviço adicional e risco de stampede                                             | Memcached atende cache simples, mas tem estruturas/ACL menos adequadas; Redis de cache não é fila                        |
| Outbox PostgreSQL e jobs                          | Evento e mudança atômicos; SKIP LOCKED distribui execução                   | Contenção e manutenção do banco com volume alto                                   | Broker dedicado só após métricas de backlog e custo justificarem                                                         |
| S3 privado em São Paulo                           | Região brasileira, SSE-KMS, versionamento e Object Lock                     | Egress e replicação elevam custo                                                  | R2 depende de decisão formal de residência; MinIO exige operação própria                                                 |
| OIDC gerenciado (Entra ID se ADTIS usa Microsoft) | MFA, revogação e governança centralizados                                   | Licenciamento e dependência do provedor                                           | Login próprio amplia responsabilidade sobre senhas; Keycloak é alternativa se houver equipe de operação                  |
| API Node.js com domínio separado                  | Mesmo ecossistema da interface, contratos e validação tipada como evolução  | API atual usa HTTP nativo e precisa evoluir para schemas compartilhados e OpenAPI | Framework completo não substitui regras no domínio e no banco                                                            |
| IA com versão fixada por configuração             | Extração assistida sem poder de decisão; temperatura zero quando disponível | Avaliação, custo de tokens e aprovação de transferência de dados                  | Modelo/latest sem versão prejudica reprodução; nenhum provedor está contratado                                           |
| AWS São Paulo como proposta                       | RDS Multi-AZ, S3, KMS, Secrets Manager, WAF e CloudWatch integráveis        | Custo gerenciado e dependência; região secundária depende de decisão LGPD         | Infraestrutura própria e multicloud aumentam carga operacional inicial                                                   |

Cada mudança destas decisões deve ter proprietário, data e aprovação em ADR versionado. Sites hospeda apenas a prévia fictícia; não representa a nuvem/região aprovada para os dados de produção.

## 3. Matriz de dados e fonte única

Retenções abaixo são propostas, não prazos legais definidos; confirmar com jurídico/DPO. Política de exclusão deve respeitar bloqueio legal e Object Lock.

| Dado                                                          | Fonte / camada                                    | Vida proposta                                       | Proteção                                       | Acesso                                                           |
| ------------------------------------------------------------- | ------------------------------------------------- | --------------------------------------------------- | ---------------------------------------------- | ---------------------------------------------------------------- |
| Startup, análise, 33 notas, evidências referenciais, decisões | PostgreSQL primário                               | Relação ativa + 5 anos                              | TLS verify-full, disco KMS, RLS                | Admin; analista conforme atribuição; usuário só resumo publicado |
| Identidade e papéis                                           | IdP (identidade); PostgreSQL (atribuições locais) | Conta ativa + retenção mínima aprovada              | OIDC/MFA; sem senha local                      | Admin; próprio usuário para sessão                               |
| Ranking publicado                                             | Snapshot imutável no PostgreSQL                   | 5 anos após publicação                              | Versões, hash e timestamp                      | Perfis autorizados; público só após decisão explícita            |
| Cache de ranking/filtros/agregados                            | Redis derivado                                    | TTL 5 min ±20%                                      | TLS, ACL, allkeys-lru, persistência desativada | API/worker; nunca navegador direto                               |
| Consulta CNPJ mínima                                          | Derivado com origem e timestamp                   | Até 24h                                             | Allowlist, TLS e limites                       | Serviço de triagem                                               |
| Documentos e atas                                             | S3 privado; metadados no PostgreSQL               | 5 anos propostos; quarentena 7 dias                 | UUID, SHA-256, SSE-KMS; finais com Object Lock | Worker; analista autorizado; usuário nunca bruto                 |
| Logs operacionais                                             | Plataforma de observabilidade                     | 30 dias online / 90 dias arquivo                    | Mascarados na origem, sem PII/documentos       | Operação autorizada                                              |
| Auditoria                                                     | PostgreSQL append-only; cópia WORM                | 5 anos propostos                                    | Partições mensais, conta separada, Object Lock | Admin restrito, sem UPDATE/DELETE                                |
| Segredos                                                      | Secrets Manager / Vault                           | Rotação 90 dias                                     | KMS e privilégios mínimos                      | Identidades de serviço específicas                               |
| Jobs / idempotência                                           | PostgreSQL operacional                            | Jobs 30 dias; chave/resultado 7 dias após conclusão | RLS, resultado mínimo                          | API/worker                                                       |

Cache nunca recebe PII, tokens, documentos ou respostas personalizadas. Não guardar dados de pacientes em qualquer camada; detectar dado de saúde identificável gera alerta de integridade e descarte do trecho bruto antes de persistência. Nome original do arquivo é metadado escapado; binários nunca vão ao banco. pg_trgm atende busca inicial; OpenSearch somente após medição demonstrar necessidade.

## 4. Matriz de permissões alvo

Legenda: A = permitido com regra; L = leitura limitada; — = negado. Toda autorização é aplicada no backend e no banco; ocultar botão não concede segurança.

| Recurso                     | Ação               | ADMIN | ANALISTA | USUÁRIO | Regra                                                                |
| --------------------------- | ------------------ | ----- | -------- | ------- | -------------------------------------------------------------------- |
| Usuários e convites         | Gerenciar          | A     | —        | —       | Revogar sessões imediatamente ao desativar                           |
| Papéis                      | Alterar            | A     | —        | —       | Privilégio mínimo, justificativa e auditoria                         |
| Critérios/versões           | Propor/aprovar     | A     | L        | —       | Dois ADMIN distintos aprovam, proponente excluído                    |
| Pesos e faixas              | Propor/aprovar     | A     | L        | L       | Dupla aprovação, nova versão; não reescrever histórico               |
| Startups                    | Criar/arquivar     | A     | A        | —       | Analista arquiva; não apaga histórico                                |
| Startups                    | Consultar          | A     | A        | L       | Usuário somente publicadas                                           |
| Documentos                  | Enviar             | A     | A        | —       | Atribuição, assinatura binária, limite e antimalware                 |
| Documentos                  | Baixar bruto       | A     | A        | —       | Permissão por objeto, URL 5 min e log de acesso                      |
| Análises                    | Editar             | A     | A        | —       | Atribuição e estado; admin reatribui, não contorna congelamento      |
| Notas/evidências            | Editar             | A     | A        | —       | 0–5, origem HUMANO e justificativa; evidência obrigatória            |
| Red flags                   | Criar/resolver     | A     | A        | —       | Severidade e resolução justificada, nunca exclusão silenciosa        |
| Pontos fortes               | Editar             | A     | A        | —       | Somente análise alocada e editável                                   |
| Visões e gráficos           | Criar              | A     | A        | —       | Métricas/tipos fixos, JSON validado; sem SQL/código livre            |
| Painéis publicados          | Ler                | A     | A        | L       | Escopo autorizado; revisão independente para agregados extensos      |
| Ranking                     | Publicar snapshot  | A     | —        | —       | Revisão humana concluída, regras aprovadas, transação no primário    |
| Ranking                     | Consultar/comparar | A     | A        | L       | Somente PUBLICADAS; até 3 startups por comparação proposta           |
| Reprovadas na triagem       | Consultar          | A     | A        | —       | Lista interna separada; nunca ranking                                |
| Comentários                 | Criar/ler          | A     | A        | —       | Análise acessível; registrar autor e horário                         |
| Auditoria                   | Ler/exportar       | A     | —        | —       | Busca limitada; exportação restrita e auditada                       |
| Auditoria                   | Alterar/excluir    | —     | —        | —       | Revogar UPDATE/DELETE dos papéis de aplicação                        |
| Exportação                  | Gerar              | A     | L        | L       | Usuário somente agregado liberado; sempre registrar e limitar volume |
| Configurações e integrações | Alterar            | A     | —        | —       | Funções de domínio, sem SQL/JSON livre                               |
| Backup e saúde              | Consultar          | A     | —        | —       | Sem segredos, restauração por operador separado                      |

Exceções individuais precisam de justificativa, expiração e registro. Analista lê startups internas, mas só edita suas análises. Revisão não pode ser realizada pelo autor. Contas break-glass separadas ficam no cofre e exigem aprovação, prazo e alerta.

## 5. Segurança por camada e alvo ASVS nível 2

Mapeamento por capítulos ASVS 4.0.3; não constitui avaliação de conformidade. Nova versão do ASVS exige remapeamento.

| Camada / ameaça                       | Controle técnico alvo                                                                                        | Controle processual                                               | ASVS       | Situação                                                         |
| ------------------------------------- | ------------------------------------------------------------------------------------------------------------ | ----------------------------------------------------------------- | ---------- | ---------------------------------------------------------------- |
| Borda / abuso e DDoS                  | WAF, limites IP/usuário, TLS≥1.2, HSTS                                                                       | Runbook de abuso                                                  | V9/V12     | Pendente produção                                                |
| Aplicação / injeção e XSS             | CSP restritiva, nosniff, Referrer-Policy, frame-ancestors, CORS fechado, CSRF e escape                       | Revisão de schemas e dependências                                 | V5/V13/V14 | SQL parametrizado e origem verificados no MVP; restante pendente |
| Integrações / SSRF                    | Allowlist CNPJ, timeout 5s, 2 retries, bloquear endereços internos                                           | Revisão dos destinos                                              | V12/V13    | Pendente                                                         |
| Autorização / escalada                | RBAC e RLS; negar por padrão                                                                                 | Testes negativos por papel                                        | V4         | Parcial, testes de API/RLS locais                                |
| Identidade / roubo de sessão          | OIDC, MFA admin/analista, cookie HttpOnly/Secure/Strict, access 15min e refresh rotativo com reuso detectado | Bloqueio progressivo; revisão de acessos                          | V2/V3      | Login do MVP é somente demo, sem MFA                             |
| Dados / exposição                     | Minimização, KMS, TLS, pseudônimos em resumos                                                                | DPO e retenção programada                                         | V6/V8      | TLS do banco local; demais pendentes                             |
| Segredos / vazamento                  | Cofre, rotação 90 dias, IAM por serviço                                                                      | Separação de funções nas chaves                                   | V6/V14     | Credenciais locais ignoradas no Git; cofre pendente              |
| Supply chain                          | Lockfile, SCA/SAST, SBOM, imagem assinada e não root                                                         | Revisão obrigatória e branch protegida                            | V1/V14     | Lockfile presente; demais pendentes                              |
| Arquivos / malware e prompt injection | Magic bytes, limite proposto 20MB/20 arquivos, SHA-256, quarentena, extração sem rede, schema IA             | Revisão de inconsistências; nunca executar comandos de documentos | V5/V10/V12 | Pendente                                                         |
| Auditoria / adulteração               | Append-only, pgaudit para leituras sensíveis, WORM em conta separada                                         | Revisão periódica e trilha de exportação                          | V7         | Append-only local; preservação externa pendente                  |
| Incidentes / abuso interno            | Alertas de exportação, acesso fora do horário, falhas login/403 e quarentena                                 | Runbook com operador, decisor e comunicação                       | V7/V11     | Pendente                                                         |

Papéis alvo: app_migrator apenas DDL no deploy; app_api por funções de domínio; app_worker para pipeline; app_leitor em réplica para relatórios. Nenhum serviço usa superusuário. PgBouncer em modo transação deve usar versão com prepared statement tracking, configurar max_prepared_statements>0 e validar driver; alternativamente desligar prepared statements nomeados. SET LOCAL para contexto RLS dentro de cada transação evita vazamento entre conexões. statement_timeout=5s, idle_in_transaction_session_timeout=10s e limites por papel devem ser calibrados em carga.

Cache: `rank:v{versao}:{escopo}:{hash_filtros}`, escopo derivado da autorização, nunca user id. Publicação incrementa versão; TTL elimina chaves antigas. Trava de 10s com token e liberação segura mais jitter evita stampede. Redis indisponível degrada ao banco com rate limit menor.

Jobs possuem estado, tentativas, disponível_em, lease e chave única. Worker usa SKIP LOCKED, backoff exponencial com jitter (até 5 tentativas proposto), depois dead-letter e alerta. Evento é inserido na mesma transação da alteração; consumidor deduplica por id. Redis nunca é fila. IA tem prompt/modelo/hash de entrada versionados, JSON Schema e no máximo duas novas tentativas; falhas seguem à revisão humana. Divergência >1 ponto sinaliza discussão. Verificador valida 33 notas, evidências, coerência e recalcula médias/faixa; nenhuma publicação automática.

## 6. Backup e continuidade

| Camada               | Proteção                                                 | Frequência                                      | Responsável / prova                             |
| -------------------- | -------------------------------------------------------- | ----------------------------------------------- | ----------------------------------------------- |
| Banco primário       | pgBackRest/WAL contínuo e PITR; backup físico            | WAL contínuo, full semanal e incremental diário | SRE; restauração isolada mensal cronometrada    |
| Cópia independente   | pg_dump -Fc                                              | Semanal                                         | Operação em conta separada; validar restore     |
| Objetos              | Versionamento, Object Lock finais/atas                   | Contínua e replicação                           | Custodiante de dados; teste integridade SHA-256 |
| Chaves KMS           | Política de recuperação separada dos dados               | Revisão trimestral                              | Segurança, acesso segregado                     |
| Alta disponibilidade | Réplica síncrona mesma região, assíncrona segunda região | Contínua                                        | Serviço gerenciado/Patroni, failover monitorado |

Metas propostas: RPO 5min e RTO 1h; só validar após exercício. Réplica de leitura serve relatórios; decisões e ranking escrevem no primário. Replicação não substitui backup.

| Meta                          | Mecanismo extra                                            | Incremento de custo estimado                  |
| ----------------------------- | ---------------------------------------------------------- | --------------------------------------------- |
| RPO 5min / RTO 1h             | WAL contínuo, armazenamento e operação de restore          | US$100–300/mês além do banco, cenário pequeno |
| RPO <1min                     | Streaming e réplica regional aquecida                      | +US$200–600/mês                               |
| RTO <15min                    | Réplica pronta e failover automatizado testado             | +US$300–1.000/mês                             |
| RTO <5min e desastre regional | Capacidade ativa em segunda região e exercícios frequentes | +US$1.000/mês ou mais                         |

Estimativas de planejamento, não cotação; dependem de GB, IOPS, tráfego, região e equipe. Custos não são aditivos automaticamente. Segunda região fora do Brasil exige justificativa formal, base de transferência e aprovação DPO.

Runbook: SRE declara incidente e preserva evidências → líder do incidente decide failover → bloquear escritas → validar réplica/PITR e integridade → promover e reconfigurar endpoints → verificar decisões/snapshots e liberar tráfego gradualmente → comunicação pelo responsável designado → pós-incidente. Última restauração e último backup devem ser evidências verificadas, nunca indicadores fictícios. Restauração mensal; exercício de desastre em maio/novembro propostos.

## 7. Painéis

| Perfil   | Telas e ações alvo                                                                                                                                                                           | MVP local                                                                                                 |
| -------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------- |
| ADMIN    | Equipe/convites; critérios e diff de versões; dupla aprovação de pesos/faixas; filas, falhas, quarentena, divergências; auditoria; saúde de banco/réplicas/cache/fila/backup; uso por perfil | Visão geral, critérios e equipe informativos, auditoria persistente; configurações operacionais pendentes |
| ANALISTA | Startups e triagem; upload e status; 33 notas e evidências; alertas, pontos fortes, comentários; revisão; gráficos de catálogo fixo                                                          | Cadastro, triagem, notas, alertas, comentários e revisão independente funcionam; sem ingestão documental  |
| USUÁRIO  | Ranking com setor/faixa/data/dimensão; perfil sem evidência bruta; comparação limitada; painéis somente leitura                                                                              | Ranking, busca, setor/faixa, comparação e CSV fictício; filtros avançados e exportação auditada pendentes |

Sempre apresentar data e versão do ranking e aviso: maturidade auditada não substitui decisão do comitê. Reprovadas nunca entram no ranking. Prévia hospedada permite explorar perfis fictícios e só ler exemplos; troca de perfil não é autenticação.

## 8. Contrato da API

O contrato implementado e exemplos constam em `API.md`. OpenAPI 3.1 está em `openapi.json`; validação automática de contrato e expansão das rotas alvo são próximas fases.

Mutações recebem UUID Idempotency-Key e revisão otimista; repetição idêntica retorna resultado original, chave reutilizada com outro conteúdo retorna 409. Alvo: retenção 7 dias e manutenção programada; MVP ainda conserva registros sem expiração. Erros application/problem+json: 400 formato, 401 sessão, 403 autorização, 404 inexistente, 409 estado/concorrência, 413 tamanho, 415 tipo, 422 domínio, 429 limite, 500 sanitizado com correlação.

Rotas futuras: documentos/upload/presign, snapshots/publicação, propostas/aprovações, convites, painéis e exportações assíncronas. Não afirmar que funcionam antes da implantação.

## 9. Estados e cálculo

```mermaid
stateDiagram-v2
  EM_TRIAGEM --> REPROVADA_TRIAGEM
  EM_TRIAGEM --> EM_AUDITORIA
  EM_AUDITORIA --> EM_REVISAO
  EM_REVISAO --> EM_AUDITORIA
  EM_REVISAO --> CONCLUIDA
  CONCLUIDA --> PUBLICADA
  PUBLICADA --> SUBSTITUIDA
```

Nenhuma outra transição é permitida. Trigger no PostgreSQL e validação na API protegem o fluxo. No MVP a publicação nova permanece bloqueada até aprovar regras/snapshots. Um snapshot alvo guarda notas normalizadas, evidências referenciadas, critérios/pesos/faixas, versão de motor/prompt/modelo/código e hash de entrada; nunca muda após publicado.

Índice = arredondar(média geral ×20). Faixas sugeridas: 0–39 inicial; 40–59 em desenvolvimento; 60–79 estruturada; 80–100 madura. Notas inteiras 0–5 e critério único C1–C33. Recomendação é separada da faixa e aguarda limiares aprovados; CRITICO aberto impede AVANCAR. Reprovada em triagem resulta REPROVADO_TRIAGEM. Desempate alvo: índice desc, média desc, alertas abertos asc, conclusão asc, id asc. Fixtures sintéticas reproduzem 46/67/32; análises originais não foram fornecidas.

## 10. Implantação em fases

| Fase                      | Entrega                                                                  | Critério de saída                                                      |
| ------------------------- | ------------------------------------------------------------------------ | ---------------------------------------------------------------------- |
| 0 · desenho               | Documento, ADR, dados fictícios e interface                              | Validação visual e decisões pendentes identificadas                    |
| 1 · MVP local             | PostgreSQL, domínio, RLS, revisão e auditoria                            | Testes unitários e de integração passando; sem dados reais             |
| 2 · identidade/governança | OIDC/MFA, funções de escrita, RBAC completo, dupla aprovação e snapshots | Testes negativos API/RLS por papel; limiares aprovados                 |
| 3 · documentos/IA         | Objetos, malware, redação, extração isolada, jobs/outbox e schema IA     | Testes de malware, prompt injection, retry, dead-letter e idempotência |
| 4 · operação              | Redis, OTel, SLO, backups/HA, logs WORM, LGPD                            | Cache-off/failover/carga/restore comprovados; RIPD e pentest           |
| 5 · produção              | IaC, imagens mínimas não root/read-only, SBOM e canário/azul-verde       | Dupla aprovação de produção, rollback testado e go-live assinado       |

Desenvolvimento e homologação só usam fictícios; produção isolada, sem cópia real para teste. Deploy usa app_migrator, plano de rollback e revisão de IaC. Desenvolvedores não têm acesso direto à produção. Logs JSON sem PII, OTel correlaciona ingestão→publicação. Métricas: latência, cache hit, profundidade e idade da fila, extração, falha do motor e verificações reprovadas. SLO proposto 99,5% e p95<500ms, a validar; segurança tem painel separado.

## 11. Checklist de go-live e perguntas em aberto

- [x] Layout responsivo, dados fictícios e aviso de maturidade/decisão.
- [x] Motor no servidor com testes 46/67/32, evidência ausente e limites.
- [x] API/PostgreSQL: testes de RLS, origem, revisão independente, concorrência, estados e idempotência.
- [x] Segredos locais fora do Git; API demonstrativa bloqueada em produção.
- [ ] OIDC/MFA, refresh rotation, revogação e teste break-glass.
- [ ] Matriz de permissões integral em política única e testes API/RLS por papel.
- [ ] Pesos/faixas/limiares aprovados por dois admins e proponente excluído.
- [ ] Snapshots reproduzíveis, publicação humana e desempate completo.
- [ ] Arquivos privados, antimalware, magic bytes, quarentena, redação e testes IA.
- [ ] Outbox worker, dead-letter, backoff, reprocessamento e falha de fila.
- [ ] Redis real, ACL/TLS e testes de indisponibilidade/stampede.
- [ ] WAF/CSP/HSTS, cofre, SBOM, imagem assinada e revisão/branch protegida.
- [ ] pgaudit, partições mensais, WORM, alertas e runbooks exercitados.
- [ ] Backup/restore mensal e failover comprovam RPO/RTO; donos definidos.
- [ ] OpenAPI validado em CI; carga e pentest antes da primeira produção.
- [ ] DPO, RIPD, base legal por dado, canal de titulares, prazo de resposta e retenção aprovados.
- [ ] Aprovação dupla de produção e rollback testado.

| Pergunta de negócio                         | Padrão sugerido para aprovação                                           |
| ------------------------------------------- | ------------------------------------------------------------------------ |
| Nuvem e residência?                         | AWS São Paulo; segunda região só com justificativa formal                |
| Volume inicial e crescimento?               | 1.000 startups e 100 simultâneos; medir e recalibrar                     |
| ADTIS já usa SSO corporativo?               | Entra ID se Microsoft; confirmar antes de contratar                      |
| RPO/RTO?                                    | 5 minutos / 1 hora, validados em exercício                               |
| Quem aprova critérios, pesos e faixas?      | Dois ADMIN diferentes do proponente; nomear responsáveis                 |
| Retenção de documentos e auditoria?         | 5 anos como proposta; validar base legal/DPO                             |
| Ranking público ou interno?                 | Restrito inicialmente; publicação pública requer decisão explícita       |
| Limiares para recomendação e pesos?         | Sem recomendação/publicação nova até aprovação; pesos iguais apenas demo |
| Provedor/modelo de IA e transferência?      | Nenhum contratado; fixar versão e validar DPA/residência                 |
| Base legal dos dados de sócios e titulares? | Jurídico documenta por finalidade; DPO define canal e SLA                |
