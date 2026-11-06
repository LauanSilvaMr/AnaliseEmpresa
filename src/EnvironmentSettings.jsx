/**
 * GUIA DE LEITURA — src/EnvironmentSettings.jsx
 * Função: Tela do diagnóstico de ambiente e proteções do PostgreSQL.
 * Efeitos: Consulta somente o relatório sanitizado do servidor.
 * Manutenção: Apresentação de verificações; não expor credenciais nem transformar diagnóstico local em
 *   garantia de produção.
 * Mapa completo e limites: docs/GUIA-DO-CODIGO.md.
 */
import React, { useEffect, useState } from "react";
import {
  Database,
  ShieldCheck,
  RefreshCw,
  Download,
  CheckCircle2,
  AlertTriangle,
  Clock3,
  LockKeyhole,
} from "lucide-react";
import { api, staticPreview } from "./api";
function CheckList({ checks = [] }) {
  return (
    <div className="database-checks">
      {checks.map((c) => (
        <div key={c.id} className={"database-check " + c.status}>
          <span>
            {c.status === "passed" ? (
              <CheckCircle2 size={20} />
            ) : c.status === "failed" ? (
              <AlertTriangle size={20} />
            ) : (
              <Clock3 size={20} />
            )}
          </span>
          <div>
            <strong>{c.label}</strong>
            <p>{c.detail}</p>
          </div>
          <b>
            {c.status === "passed"
              ? "Verificado"
              : c.status === "failed"
                ? "Requer atenção"
                : "Pendente"}
          </b>
        </div>
      ))}
    </div>
  );
}
export default function EnvironmentSettings() {
  const [report, setReport] = useState(null),
    [loading, setLoading] = useState(true),
    [error, setError] = useState("");
  async function refresh() {
    setLoading(true);
    setError("");
    try {
      setReport(await api("/environment/database"));
    } catch (e) {
      setError(e.message);
      setReport(null);
    } finally {
      setLoading(false);
    }
  }
  useEffect(() => {
    refresh();
  }, []);
  function download() {
    const url = URL.createObjectURL(
      new Blob([JSON.stringify(report, null, 2)], { type: "application/json" }),
    );
    const a = document.createElement("a");
    a.href = url;
    a.download = "adtis-diagnostico-banco.json";
    a.click();
    URL.revokeObjectURL(url);
  }
  const healthy = report?.status === "healthy";
  return (
    <div className="environment-settings">
      <section className="card">
        <div className="card-heading">
          <div>
            <h2>
              <Database size={21} />
              Banco e isolamento
            </h2>
            <p>
              Conexão, permissões e proteção dos dados, com o estado de cada
              ambiente.
            </p>
          </div>
          <button
            className="button secondary"
            disabled={loading}
            onClick={refresh}
          >
            <RefreshCw size={16} />
            {loading
              ? "Verificando…"
              : staticPreview
                ? "Atualizar informações"
                : "Verificar conexão"}
          </button>
        </div>
        <div
          className={"database-overview " + (healthy ? "healthy" : "pending")}
        >
          <span className="database-symbol">
            <Database size={28} />
          </span>
          <div>
            <small>
              {staticPreview ? "SITE PUBLICADO" : "API DO AMBIENTE ATUAL"}
            </small>
            <h3>
              {loading
                ? "Consultando configuração…"
                : healthy
                  ? "Banco conectado e isolamento verificado"
                  : report?.status === "unavailable"
                    ? "Não foi possível verificar o banco"
                    : "Banco de produção ainda não conectado"}
            </h3>
            <p>
              {staticPreview
                ? "O site está em demonstração. Uma verificação do desenvolvimento não confirma a conexão de produção."
                : "Os indicadores abaixo vêm da conexão usada pela API, não de uma configuração ilustrativa."}
            </p>
          </div>
          <span className={"badge " + (healthy ? "green" : "orange")}>
            {healthy ? "Verificado" : loading ? "Consultando" : "Pendente"}
          </span>
        </div>
        {error && (
          <div role="alert" className="workflow-alert error">
            {error}
          </div>
        )}
        {report && (
          <>
            <CheckList checks={report.checks} />
            <div className="database-report-footer">
              <span>
                {report.checkedAt
                  ? "Verificado em " +
                    new Date(report.checkedAt).toLocaleString("pt-BR", {
                      timeZone: "America/Fortaleza",
                    })
                  : "Sem verificação de produção"}
                {report.latencyMs !== undefined
                  ? " · " + report.latencyMs + " ms"
                  : ""}
              </span>
              <button className="button secondary" onClick={download}>
                <Download size={15} />
                Baixar diagnóstico
              </button>
            </div>
          </>
        )}
      </section>
      {report?.developmentEvidence && (
        <section className="card">
          <div className="card-heading">
            <div>
              <h2>
                <ShieldCheck size={21} />
                Desenvolvimento — última verificação
              </h2>
              <p>
                Evidência registrada no build em{" "}
                {new Date(report.developmentEvidence.checkedAt).toLocaleString(
                  "pt-BR",
                  { timeZone: "America/Fortaleza" },
                )}
                . Estes resultados pertencem ao banco de desenvolvimento.
              </p>
            </div>
            <span className="badge neutral">Registro histórico</span>
          </div>
          <CheckList checks={report.developmentEvidence.checks} />
        </section>
      )}
      <section className="card">
        <div className="card-heading">
          <div>
            <h2>
              <LockKeyhole size={21} />
              Conexão de produção
            </h2>
            <p>Etapas para ligar este site ao PostgreSQL hospedado.</p>
          </div>
        </div>
        <ol className="production-steps">
          <li>
            <strong>Autorizar o provedor</strong>
            <span>
              Adicionar e conectar o Supabase nesta conversa para permitir
              configurar o projeto.
            </span>
          </li>
          <li>
            <strong>Definir o projeto e a região</strong>
            <span>
              Usar um projeto dedicado, confirmar residência dos dados e separar
              produção do desenvolvimento.
            </span>
          </li>
          <li>
            <strong>Configurar acesso pelo servidor</strong>
            <span>
              Credenciais somente como segredos; nenhuma senha ou chave
              administrativa no navegador.
            </span>
          </li>
          <li>
            <strong>Validar e liberar gravações</strong>
            <span>
              Autenticação real do administrador, RLS, testes de acesso negado e
              conexão HTTPS do site à API.
            </span>
          </li>
        </ol>
        <div className="database-constraint">
          <ShieldCheck size={18} />
          <p>
            A configuração de produção ainda depende da autorização do provedor.
            Dados de produção não são copiados para este ambiente de testes.
          </p>
        </div>
      </section>
      <section className="card">
        <div className="card-heading">
          <div>
            <h2>Outras configurações</h2>
            <p>Serviços que serão tratados em etapas separadas.</p>
          </div>
        </div>
        {[
          [
            "Autenticação e MFA",
            "Autenticação de produção ainda não configurada",
          ],
          [
            "Backup e continuidade",
            "RPO 5 min e RTO 1 h são metas propostas; restauração não verificada",
          ],
          [
            "Inspeção de documentos",
            "Antimalware e armazenamento privado ainda não implementados",
          ],
        ].map(([label, detail]) => (
          <div className="setting-row" key={label}>
            <ShieldCheck size={20} />
            <div>
              <strong>{label}</strong>
              <p>{detail}</p>
            </div>
            <span className="badge orange">Pendente</span>
          </div>
        ))}
      </section>
    </div>
  );
}
