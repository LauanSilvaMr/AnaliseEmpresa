# ADTIS V4.1 — regressões, segurança e homologação

Base: `6208932eb1a6c5bbb67d343e6714d946ef758da7`. Evidências de 2–3 de dezembro de 2026 fornecidas pelo operador. Esta alteração mantém as migrações 001–082 intactas, a sidebar de oito rotas, os contratos de autenticação e a exigência TLS para PostgreSQL operacional. Nenhum deploy ou envio de e-mail foi iniciado.

## Implementação

- Continuidade: migração 080 autoriza recuperação de acompanhamento para endereços externos completos. O teste agora cobre endereço externo realmente verificado, decoys de domínios semelhantes, associação exata e ausência de efeitos para terceiros. O teste de identidade institucional estrita não foi relaxado.
- MFA: a jornada de login passa pela página atual de acesso e a reautenticação crítica pela administração React nativa. Mantém verificações de TOTP, recuperação, isolamento e cancelamento.
- Administração: compatibilidade de links legados e canônicos, filtro individual por UUID aplicado também às exportações, limpeza explícita do filtro, autorização mantida na API. Teste de oito áreas nativas no shell único.
- HTTP: remover espera terminal por networkidle (Playwright a desaconselha), preservando as verificações de conteúdo, viewports, erros e limpeza do servidor.
- Benchmark durável: certificado efêmero exclusivo do contêiner descartável, TLS verificado para ambos os motores e prova de pg_stat_ssl. Não desabilitar TLS para o motor obrigatório.
- Escala: adicionar evidências de espaço do banco descartável e arquivos temporários, inclusive no caso de falha. Não aumentar silenciosamente os limites nem proclamar aprovação para 25/50 mil empresas.

## Verificação e limites

A verificação local do módulo puro de links administrativos foi executada com Node.js (3 testes RED e 3 GREEN). Os testes integrados não foram executados nesta sessão: o ambiente do assistente não tem Docker nem acesso Git direto ao repositório privado. As mudanças seguintes precisam da validação da CI existente e das suítes locais.

```bash
npm ci
npm run web-analytics:typecheck
npm test
npm run build
npm run test:v41:regression
node scripts/test-v2-disposable.mjs --durable-benchmark
node scripts/test-v2-disposable.mjs --intelligence-benchmark
```

Pendências que não podem ser declaradas resolvidas por este commit: otimização SQL comprovada para 25/50 mil empresas, redução adicional medida do ECharts, entrega externa e webhook Resend configurado no ambiente real. Não publicar segredos, backups, tokens ou evidências privadas. O envio real depende de autorização explícita e origem apropriada.

## Reteste após b31979a

O operador confirmou continuidade de identidade (API e navegador), política MFA, TOTP/recuperação e benchmark durável de ambos os motores com TLS verificado. A suíte de MFA Chromium parou na espera do bridge após uma segunda navegação. A correção seguinte usa a navegação real da sidebar, evita polling HTTP dentro de waitForFunction, bloqueia fontes externas apenas no teste, e exige HTTP 403 MFA_REAUTH_REQUIRED e ausência de alteração da integração antes da prova MFA. Diagnósticos de falha incluem somente etapas fixas, estados de interface e códigos HTTP, sem segredos. Hipótese de corrida de navegação ainda requer execução do teste isolado; não constitui aprovação funcional.
