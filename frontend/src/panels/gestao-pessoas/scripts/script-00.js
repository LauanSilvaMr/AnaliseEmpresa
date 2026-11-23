/**
 * ADTIS 2.0 — configuração do protótipo.
 * mode: "demo" apresenta dados sintéticos sem enviar requisições de gravação.
 * mode: "production" bloqueia o painel até integração real com identidade,
 * autorização, persistência, escopo organizacional e auditoria no backend.
 * Alterar um valor no navegador NÃO concede permissões no servidor.
 */
window.ADTIS_SUPERADMIN_CONFIG = Object.freeze({
  mode: "demo",
  apiBaseUrl: "/api/v1",
  requestTimeoutMs: 12000
});
document.documentElement.dataset.adtisAccess = window.ADTIS_SUPERADMIN_CONFIG.mode === 'production' ? 'checking' : 'demo';
