# Fase 02 — evidências parciais de estabilização

## Revisão testada pelo operador

`6525ff16d4cbd2d0f301889fb01d3dc6a9d22f4c`. Resultados fornecidos em terminal pelo responsável, não execução direta pelo assistente.

- Host: Debian, Git 2.47.3, Node 22.23.5/npm 10.9.9 e Node 24.22.3/npm 11.19.1 via NVM 0.41.0, Python 3.13.5, Docker 29.10.1, Compose 5.8.0, cliente psql 17.12, OpenSSL 3.5.9.
- npm ci: 36 pacotes instalados, 37 auditados, zero vulnerabilidades conhecidas detectadas; npm audit: zero. Node 24 apresentou aviso allowScripts de esbuild@0.25.12; build passou. Não aprovar scripts indiscriminadamente.
- Frontend/build: 8 páginas, 61 scripts; dist gerado. Node 22: 251/251 suíte principal, 17/17 DISEC portfolio, 5/5 Python DISEC, 7/7 Python Filho. Node 24: 251/251 suíte principal, 17/17 portfolio, build aprovado. Retorno ao Node 22 e git status limpo.
- Docker adtis:phase02-6525ff1: build real, 6/6 testes DISEC com rede desabilitada; Node 22.23.5, Python 3.11.2, ClamAV 1.4.6, uid/gid 1000, armazenamento privado 700 node:node gravável, mktemp OK. Manifest list sha256:5522cb795cb14e984afd9940ab574d17deaac910eabdd94cc323e5fd11ecd1c7. Total 554 execuções aprovadas (inclui repetições), não 554 testes distintos. Sem certificação das assinaturas do ClamAV ou auditoria de CVEs do sistema operacional.
- Banco legado adtis-demo-db-1 (PostgreSQL 17) falhava por certificado TLS ausente, 331 reinicializações. Operador interrompeu o contêiner; volume adtis-demo_postgres_data preservado, integridade e recuperação não verificadas. Diretório de certificados antigo vazio. Não reutilizar ou excluir esse volume para a homologação isolada.

## Revisão documental na branch

HEAD inspecionado: fb2fc887754e05b7b4fd9c81d0bdff53fa34233a. O commit de observabilidade posterior à revisão testada altera código, suíte principal e OpenAPI. Não transferir automaticamente a aprovação de testes ao novo HEAD. Catálogo Node e sequência psql correspondem exatamente aos 65 arquivos SQL numerados; alvo padrão 65. README, guia de banco e instruções do Filho passaram a distinguir migrações de introdução de funcionalidades do alvo completo. Guias de hospedagem, e-mail e instalador self-hosted já informam 065. Nenhuma migração modificada. OpenAPI e scripts de instalação/recuperação consultados quanto a alvos antigos, não equivalendo à homologação integral dos contratos e restauração.

## Gates pendentes

Fase 02 permanece PARCIAL: revisar dependências não utilizadas, imports, scripts e testes legados/arquivos órfãos; confirmar compatibilidade e construção no HEAD atualizado; validar operação isolada sem banco legado, e documentar decisão. Não iniciar fase 03 nem utilizar Actions/deploy. A homologação funcional completa permanece em fases próprias.
