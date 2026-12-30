#!/usr/bin/env python3
"""
Homologação E2E em navegador real (Playwright Chromium):
- Valida segurança, PostgreSQL 16 TLS e OpenTelemetry W3C traceparent na instância live (porta 3000).
- Valida o console React + SSE + WebSocket + PostgreSQL LISTEN/NOTIFY + 4 abas horizontais no servidor autenticado conectado ao PostgreSQL 16 TLS.
"""
import json
import re
import sys
import time
import urllib.error
import urllib.request
from playwright.sync_api import sync_playwright

LIVE_URL = (sys.argv[1] if len(sys.argv) > 1 else "http://localhost:3000").rstrip("/")
AUTH_URL = (sys.argv[2] if len(sys.argv) > 2 else LIVE_URL).rstrip("/")


def http_req(url: str, method: str = "GET", body: bytes | None = None, origin: str | None = None):
    headers = {"Content-Type": "application/json"} if body is not None else {}
    if origin:
        headers["Origin"] = origin
    req = urllib.request.Request(url, data=body, headers=headers, method=method)
    try:
        with urllib.request.urlopen(req, timeout=8) as resp:
            return resp.status, dict(resp.headers), resp.read().decode("utf-8", errors="replace")
    except urllib.error.HTTPError as e:
        return e.code, dict(e.headers), e.read().decode("utf-8", errors="replace")


def main():
    # 1. Live :3000 — Saúde, TLS PostgreSQL 16 e header W3C traceparent (OpenTelemetry)
    status, hdrs, raw_health = http_req(f"{LIVE_URL}/api/health")
    assert status == 200, f"/api/health retornou {status}: {raw_health}"
    health = json.loads(raw_health)
    assert health.get("status") == "ok", health
    assert health.get("tlsVerified") is True, health
    assert "PostgreSQL 16" in str(health.get("database")), health
    traceparent = hdrs.get("traceparent") or hdrs.get("Traceparent") or ""
    assert re.match(r"^00-[0-9a-f]{32}-[0-9a-f]{16}-[0-9a-f]{2}$", traceparent), (
        f"traceparent inválido: {traceparent!r}"
    )

    # 2. Live :3000 — Segurança sem sessão -> 401 e demo desabilitado em PRIVATE_TEST -> 404
    st_ov, _, _ = http_req(f"{LIVE_URL}/api/analytics/overview")
    assert st_ov == 401, f"esperado 401 sem sessão em /api/analytics/overview, recebido {st_ov}"
    st_ev, _, _ = http_req(f"{LIVE_URL}/api/events/stream")
    assert st_ev == 401, f"esperado 401 sem sessão em /api/events/stream, recebido {st_ev}"
    st_demo, _, _ = http_req(f"{LIVE_URL}/api/demo/session", method="POST", body=b'{"profile":"ADMIN"}', origin=LIVE_URL)
    assert st_demo == 404, f"esperado 404 em /api/demo/session no modo PRIVATE_TEST, recebido {st_demo}"

    # 3. Live :3000 — HTML do shell contém exclusivamente as 8 rotas na sidebar única
    st_shell, _, shell_html = http_req(f"{LIVE_URL}/")
    assert st_shell == 200
    views = re.findall(r'data-adtis-view="([^"]+)"', shell_html)
    assert views == [
        "visao",
        "analises",
        "pessoas",
        "ranking",
        "acompanhamento",
        "diagnostico",
        "analytics",
        "administracao",
    ], f"sidebar única inesperada: {views}"

    console_errors = []
    page_errors = []
    server_5xx = []
    not_found_urls = []

    with sync_playwright() as p:
        browser = p.chromium.launch(headless=True)
        context = browser.new_context(viewport={"width": 1366, "height": 900})
        page = context.new_page()

        page.on("console", lambda m: console_errors.append(m.text) if m.type == "error" else None)
        page.on("pageerror", lambda err: page_errors.append(str(err)))
        page.on(
            "response",
            lambda res: (
                server_5xx.append((res.url, res.status))
                if res.status >= 500
                else (not_found_urls.append(res.url) if res.status == 404 else None)
            ),
        )

        # 4. Live :3000 sem sessão deve redirecionar automaticamente para /pages/acesso.html
        page.goto(f"{LIVE_URL}/", wait_until="domcontentloaded")
        page.wait_for_url("**/pages/acesso.html**", timeout=10000)

        # Limpa eventos esperados do redirect sem sessão (401/templates pré-login) antes de medir a área autenticada
        console_errors.clear()
        page_errors.clear()
        not_found_urls.clear()

        # 5. Autenticado conectado ao PostgreSQL 16 TLS real — SSE + WebSocket + PG LISTEN + 4 Abas
        page.goto(f"{AUTH_URL}/web-analytics/", wait_until="domcontentloaded")
        page.get_by_text("SSE Conectado").wait_for(timeout=15000)
        page.get_by_text("WS OK").wait_for(timeout=15000)
        page.get_by_text("PG LISTEN").wait_for(timeout=15000)

        # Enviar nota operacional ao vivo pelo WebSocket /api/analytics/ws
        marker = f"E2E-HOMOLOG-WS-{int(time.time())}"
        page.locator("#ws-op-note").fill(marker)
        page.get_by_role("button", name="Enviar").click()
        page.get_by_text(marker).first.wait_for(timeout=10000)

        # Navegar pelas 4 abas horizontais (sidebar única preservada)
        page.get_by_role("tab", name="Diagnóstico Empresarial (Sistema Filho)").click()
        page.get_by_text("Funil por Etapa (Sistema Filho)").wait_for(timeout=8000)

        page.get_by_role("tab", name="Gestão de Pessoas & Convites").click()
        page.get_by_text("Diretório Oficial de Contas").wait_for(timeout=8000)

        page.get_by_role("tab", name="Administração & DISEC").click()
        page.get_by_text("Governança Metodológica DISEC").wait_for(timeout=8000)

        page.get_by_role("tab", name="Web Analytics Global").click()
        page.get_by_text("SSE Conectado").wait_for(timeout=8000)

        # Verificar status em tempo real e rollups no PostgreSQL 16
        rt_status = page.evaluate(
            """async () => {
              const [rt, roll] = await Promise.all([
                fetch('/api/analytics/realtime-status', { credentials: 'same-origin' }).then(r => r.json()),
                fetch('/api/analytics/rollups?refresh=1&limit=5', { credentials: 'same-origin' }).then(r => r.json()),
              ]);
              return { rt, roll };
            }"""
        )
        assert rt_status["rt"]["mode"] == "postgres_listen_notify", rt_status["rt"]
        assert rt_status["rt"]["listening"] is True, rt_status["rt"]
        assert rt_status["rt"]["ws"]["enabled"] is True, rt_status["rt"]
        assert rt_status["roll"]["source"] == "postgres_metrics_1m", rt_status["roll"]

        assert len(page_errors) == 0, f"pageerror: {page_errors}"
        assert len(console_errors) == 0, f"console.error: {console_errors} (404={not_found_urls})"
        assert len(server_5xx) == 0, f"respostas 5xx: {server_5xx}"

        print(
            f"E2E_HOMOLOGACAO_OK db={health.get('database')} tls=True "
            f"sidebar={len(views)} tabs=4 pg_listen=True ws_marker={marker}"
        )
        browser.close()


if __name__ == "__main__":
    main()
