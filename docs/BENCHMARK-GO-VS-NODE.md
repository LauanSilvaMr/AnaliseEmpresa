# Benchmark Metodologicamente Equivalente — Núcleo Go (`services/analytics-go`) vs Node.js

Medição executada em `2026-12-02T12:00:22Z` (`scripts/benchmark-node-vs-go.mjs`) com ambos os servidores ativos localmente (`127.0.0.1:3105` em Go `pgxpool` -> PostgreSQL 16 TLSv1.3 e harness Node.js `v22.23.5` com `AnalyticsStore` + `PgAnalyticsBridge` -> PostgreSQL 16 TLSv1.3).

## Correção Metodológica Aplicada

No benchmark anterior (`2026-12-02T11:11:41Z`), a comparação sofria de assimetrias metodológicas:
1. O Node.js respondia `GET /api/health` (consulta SQL síncrona) enquanto o Go respondia `GET /v1/indicators` em memória.
2. O Node.js aplicava rate limit público por IP (`429 RATE_LIMIT` a partir de 100 concorrentes), distorcendo a taxa de erro (até 100% de HTTP 429) e o throughput efetivo.
3. O Go ainda não persistia os eventos em `analytics.events`.

Nesta revisão:
- Ambos executam a **mesma autenticação HMAC-SHA256 v2** (string canônica, `X-ADTIS-Body-Sha256`, `X-ADTIS-Request-Id`, `X-ADTIS-Service`, `INTERNAL` + `superadmin.manage`).
- Ambos operam com **0% de HTTP 429** e **0% de erros operacionais**.
- Ambos lêem indicadores em memória (`/v1/indicators`), ingerem para a mesma tabela real **`analytics.events` no PostgreSQL 16 TLS** (`/v1/events/ingest`) e atendem conexões simultâneas **SSE** (`/v1/stream`).

## 1. Leitura em Memória (`/v1/indicators?limit=20` + HMAC v2)

| Concorrência | Requisições | Go RPS | Go p50 (ms) | Go p95 (ms) | Go p99 (ms) | Node RPS | Node p50 (ms) | Node p95 (ms) | Node p99 (ms) | Erros / 429 |
|---:|---:|---:|---:|---:|---:|---:|---:|---:|---:|---:|
| **10** | 200 | 1.769,0 | 5,14 | 10,09 | 14,34 | **1.837,8** | 4,51 | 9,29 | 11,33 | 0 / 0 |
| **100** | 400 | **2.034,9** | 30,80 | **118,28** | **151,11** | 1.872,6 | 12,59 | 199,95 | 201,38 | 0 / 0 |
| **500** | 2.000 | 4.205,7 | 119,27 | **176,79** | **344,71** | **4.328,4** | 21,91 | 417,52 | 436,18 | 0 / 0 |
| **1.000** | 4.000 | **6.882,7** | 122,88 | **267,83** | **273,69** | 3.500,9 | 44,70 | 1.038,13 | 1.099,59 | 0 / 0 |

Observação: em baixa concorrência (`10`), Node e Go empatam com a mesma assinatura HMAC v2; em alta concorrência (`1.000` conexões simultâneas), o servidor Go sustenta **1,97x mais RPS** (`6.882,7` vs `3.500,9`) e latência de cauda `p95`/`p99` **~3,9x a 4,0x menor** (`267,83 ms` vs `1.038,13 ms`).

## 2. Ingestão com Persistência Real em `analytics.events` (PostgreSQL 16 TLS + HMAC v2)

| Concorrência | Requisições | Go (`pgxpool` batch) RPS | Go p50 (ms) | Go p95 (ms) | Go p99 (ms) | Node (`pg.Pool` direto) RPS | Node p50 (ms) | Node p95 (ms) | Node p99 (ms) | Erros / 429 |
|---:|---:|---:|---:|---:|---:|---:|---:|---:|---:|---:|
| **10** | 100 | **9.705,1** | 0,88 | 1,77 | 1,94 | 1.432,1 | 5,58 | 15,96 | 17,61 | 0 / 0 |
| **100** | 200 | **6.378,5** | 10,17 | 20,92 | 21,39 | 1.219,7 | 61,72 | 117,23 | 121,11 | 0 / 0 |
| **500** | 1.000 | **6.782,3** | 42,68 | 110,05 | 112,94 | 1.315,0 | 278,86 | 437,74 | 450,73 | 0 / 0 |

Nota arquitetural explícita: o endpoint Go valida, enfileira com backpressure limitado (`4096` posições) e persiste assincronamente em lotes via `pgxpool` (`4` workers em paralelo; `1.320` eventos gravados com `db_write_errors = 0`), respondendo `202 Accepted` após enfileiramento durável no pipeline; o handler Node do benchmark aguarda a inserção individual por requisição (`await bridge.persistEvent(...)`) no `pg.Pool`.

## 3. Streaming SSE Simultâneo (`/v1/stream` + HMAC v2)

| Clientes Simultâneos | Conectados (Go / Node) | Go Handshake Total (ms) | Go p95 Connect (ms) | Node Handshake Total (ms) | Node p95 Connect (ms) |
|---:|---:|---:|---:|---:|---:|
| **50** | 50 / 50 | 48,33 | 46,12 | **23,25** | **17,56** |
| **200** | 200 / 200 | **64,05** | **57,29** | 92,27 | 77,26 |

## 4. Telemetria do Runtime Após o Benchmark (`/v1/metrics`)

- **Modo de persistência Go:** `storage_mode: "postgres"` (`recovered_events: 6416`, `checkpoint_seq: 6416`)
- **Persistência no benchmark:** `db_persisted_events: 1320`, `db_write_errors: 0`, `events_dropped: 0`
- **Requisições no núcleo Go:** `7.960` (`error_requests: 0` / `0,00%`), latência interna `p50 = 0,06 ms`, `p95 = 0,27 ms`, `p99 = 0,66 ms`
- **Consumo de memória:** Go `heap_alloc_mb = 17,05 MB` (`sys_mem_mb = 72,06 MB`, `num_gc = 21`, `goroutines = 267`) vs processo Node do harness `node_harness_rss_mb = 167,23 MB`.

## 5. Decisão Técnica Sobre Rust (§10)

Com base nos números reais acima:
- O serviço Go mantém **0% de erros operacionais** até **1.000 conexões concorrentes** com `p95 = 267,83 ms` no cliente e `p99 = 0,66 ms` internos no servidor, ocupando apenas **17,05 MB de heap**.
- A diferença em ingestão de alta taxa decorre do pipeline em lotes com `pgxpool` e goroutines bounded já resolvido em Go, não havendo gargalo de CPU, parsing binário, alocação extrema ou pressão de GC que justifique introduzir uma terceira linguagem compilada (`Rust`) em produção nesta etapa.
- Portanto, mantém-se o **Rust ausente do repositório** (sem módulos artificiais ou stubs), concentrando a camada de alto desempenho em **Go** e o núcleo de negócio, autenticação e RLS em **Node.js + PostgreSQL 16**.
