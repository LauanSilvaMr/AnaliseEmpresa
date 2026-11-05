import React, { useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import {
  Download,
  Printer,
  Search,
  X,
  FileText,
  ChartNoAxesCombined,
  Flag,
  Files,
} from "lucide-react";
import { WorkspaceMetric, StageBadge } from "./WorkspaceDesign";
import { downloadCsv } from "./csv";
import { dateBR, stateNames } from "./data";
import { foldText } from "../shared/workbench.mjs";
export function PrintableReport({ rows, period, onClose }) {
  const ref = useRef(null);
  useEffect(() => {
    const previous = document.activeElement,
      overflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    ref.current?.focus();
    function key(e) {
      if (e.key === "Escape") onClose();
      if (e.key === "Tab") {
        const list = [...ref.current.querySelectorAll("button")];
        const first = list[0],
          last = list.at(-1);
        if (
          e.shiftKey &&
          (document.activeElement === first ||
            document.activeElement === ref.current)
        ) {
          e.preventDefault();
          last?.focus();
        } else if (
          !e.shiftKey &&
          (document.activeElement === last ||
            document.activeElement === ref.current)
        ) {
          e.preventDefault();
          first?.focus();
        }
      }
    }
    document.addEventListener("keydown", key);
    return () => {
      document.body.style.overflow = overflow;
      document.removeEventListener("keydown", key);
      previous?.focus();
    };
  }, []);
  return createPortal(
    <div className="report-print-layer">
      <section
        className="report-paper"
        role="dialog"
        aria-modal="true"
        aria-labelledby="report-title"
        tabIndex={-1}
        ref={ref}
      >
        <div className="report-controls">
          <button className="button primary" onClick={() => window.print()}>
            <Printer size={16} />
            Imprimir ou salvar PDF
          </button>
          <button
            className="icon-button"
            aria-label="Fechar relatório"
            onClick={onClose}
          >
            <X size={20} />
          </button>
        </div>
        <img src="/brand/adtis-logo.png" alt="ADTIS" width="160" />
        <h1 id="report-title">Relatório de avaliações</h1>
        <p>
          {period} · Gerado em{" "}
          {new Date().toLocaleString("pt-BR", {
            timeZone: "America/Fortaleza",
          })}
        </p>
        <p>
          {rows.length} avaliações na seleção. Índices calculados e salvos pelo
          servidor; análises em andamento são provisórias. Versões de critérios
          diferentes devem ser interpretadas em seu contexto.
        </p>
        <table>
          <thead>
            <tr>
              <th>Startup</th>
              <th>Setor</th>
              <th>Índice</th>
              <th>Estado</th>
              <th>Critérios</th>
            </tr>
          </thead>
          <tbody>
            {rows.map((r) => (
              <tr key={r.analysisId}>
                <td>{r.name}</td>
                <td>{r.sector}</td>
                <td>{r.index}/100</td>
                <td>{stateNames[r.state] || r.state}</td>
                <td>
                  {r.criteriaVersion} · {r.criteriaCount} itens
                </td>
              </tr>
            ))}
          </tbody>
        </table>
        <p>Este relatório não constitui recomendação de investimento.</p>
      </section>
    </div>,
    document.body,
  );
}
export default function ReportsPanel({ evaluation, items, period, setPeriod }) {
  const [query, setQuery] = useState(""),
    [state, setState] = useState(""),
    [preview, setPreview] = useState(false);
  const byId = new Map(items.map((s) => [s.id, s]));
  const ready = evaluation?.months === (period === "Últimos 12 meses" ? 12 : 6);
  const rows = (ready ? evaluation.points : [])
    .map((p) => ({ ...p, sector: byId.get(p.startupId)?.sector || "—" }))
    .filter(
      (p) =>
        foldText(p.name + " " + p.sector).includes(foldText(query)) &&
        (!state || p.state === state),
    );
  function exportCsv() {
    downloadCsv(
      "adtis-avaliacoes.csv",
      [
        "Startup",
        "Setor",
        "Índice",
        "Estado",
        "Versão de critérios",
        "Quantidade de critérios",
        "Atualização",
      ],
      rows.map((r) => [
        r.name,
        r.sector,
        r.index,
        r.state,
        r.criteriaVersion,
        r.criteriaCount,
        r.updatedAt,
      ]),
    );
  }
  return (
    <section className="card workbench-reports">
      <div className="card-heading">
        <div>
          <span className="section-kicker">RESULTADOS SALVOS</span>
          <h2>Relatórios de avaliação</h2>
          <p>
            Consulte, filtre e exporte resultados reais do período selecionado.
          </p>
        </div>
        <span className="section-symbol">
          <FileText size={24} />
        </span>
      </div>
      <div className="workbench-toolbar">
        <label>
          <Search size={16} />
          <input
            aria-label="Buscar resultados"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Startup ou setor…"
          />
        </label>
        <select
          aria-label="Estado das avaliações do relatório"
          value={state}
          onChange={(e) => setState(e.target.value)}
        >
          <option value="">Todos os estados</option>
          {["EM_AUDITORIA", "EM_REVISAO", "CONCLUIDA", "PUBLICADA"].map((s) => (
            <option key={s} value={s}>
              {stateNames[s] || s}
            </option>
          ))}
        </select>
        <select
          aria-label="Período dos relatórios"
          value={period}
          onChange={(e) => setPeriod(e.target.value)}
        >
          <option>Últimos 6 meses</option>
          <option>Últimos 12 meses</option>
        </select>
        <button
          className="button secondary"
          disabled={!rows.length}
          onClick={exportCsv}
        >
          <Download size={15} />
          CSV
        </button>
        <button
          className="button primary"
          disabled={!rows.length}
          onClick={() => setPreview(true)}
        >
          <Printer size={15} />
          Relatório / PDF
        </button>
      </div>
      <div className="workspace-metrics">
        <WorkspaceMetric
          icon={Files}
          label="Avaliações na seleção"
          value={rows.length}
          detail="Resultado dos filtros atuais"
        />
        <WorkspaceMetric
          icon={ChartNoAxesCombined}
          label="Índice médio da base"
          value={ready ? (evaluation.average ?? "—") : "—"}
          detail="Toda a base no período · escala de 0 a 100"
        />
        <WorkspaceMetric
          icon={Flag}
          label="Alertas na base"
          value={ready ? (evaluation.openFlags ?? "—") : "—"}
          detail="Toda a base no período selecionado"
          tone="amber"
        />
      </div>
      <div className="table-scroll">
        <table>
          <thead>
            <tr>
              <th>Startup</th>
              <th>Setor</th>
              <th>Índice</th>
              <th>Estado</th>
              <th>Última gravação</th>
            </tr>
          </thead>
          <tbody>
            {rows.map((r) => (
              <tr key={r.analysisId}>
                <td>{r.name}</td>
                <td>{r.sector}</td>
                <td>
                  <span className="report-index">
                    {r.index}
                    <small>/100</small>
                  </span>
                </td>
                <td>
                  <StageBadge state={r.state} />
                </td>
                <td>{dateBR(r.updatedAt)}</td>
              </tr>
            ))}
          </tbody>
        </table>
        {!rows.length && (
          <div className="pending-empty">
            <span className="empty-symbol">
              <FileText size={26} />
            </span>
            <h3>
              {ready
                ? "Nenhuma avaliação calculada nesta seleção"
                : "Aguardando os dados deste período"}
            </h3>
            <p>
              {ready
                ? "Salve uma avaliação ou ajuste o período e os filtros."
                : "A consulta precisa terminar para exibir e exportar os resultados. Se ela falhar, volte ao período anterior ou recarregue a página."}
            </p>
          </div>
        )}
      </div>
      {preview && (
        <PrintableReport
          rows={rows}
          period={period}
          onClose={() => setPreview(false)}
        />
      )}
    </section>
  );
}
