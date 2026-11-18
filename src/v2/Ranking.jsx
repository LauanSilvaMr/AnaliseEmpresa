import React, { useState } from "react";
import { rows, useResource } from "./client";
import { Field, Notice, Empty } from "./ui";

const statuses = {
  PUBLICADO: "Publicado",
  PRELIMINAR: "Preliminar",
  EM_REVISAO: "Em revisão",
  INCOMPLETO: "Incompleto",
  PENDENCIA: "Pendência",
};
export default function Ranking() {
  const resource = useResource("/ranking"),
    [search, setSearch] = useState(""),
    [status, setStatus] = useState(""),
    [method, setMethod] = useState("");
  const items = rows(resource.data),
    methods = [
      ...new Set(items.map((item) => item.methodVersion || "Sem metodologia")),
    ];
  const filtered = items.filter(
    (item) =>
      (!search ||
        item.name?.toLocaleLowerCase().includes(search.toLocaleLowerCase())) &&
      (!status || item.status === status) &&
      (!method || String(item.methodVersion || "Sem metodologia") === method),
  );
  return (
    <section>
      <h1>Ranking interno</h1>
      <p className="v2-description">
        Posições são comparadas dentro da mesma versão metodológica. Resultados
        preliminares e pendências permanecem visíveis.
      </p>
      <div className="v2-inline">
        <Field
          label="Buscar empresa"
          value={search}
          onChange={(e) => setSearch(e.target.value)}
          type="search"
        />
        <Field label="Situação">
          <select value={status} onChange={(e) => setStatus(e.target.value)}>
            <option value="">Todas as situações</option>
            {Object.entries(statuses).map(([value, label]) => (
              <option key={value} value={value}>
                {label}
              </option>
            ))}
          </select>
        </Field>
      </div>
      <Field label="Versão metodológica">
        <select value={method} onChange={(e) => setMethod(e.target.value)}>
          <option value="">Todas as versões</option>
          {methods.map((value) => (
            <option key={value}>{value}</option>
          ))}
        </select>
      </Field>
      <Notice {...resource} />
      <button onClick={resource.reload}>Atualizar ranking</button>
      <p className="v2-muted v2-spacer">
        {filtered.length} de {items.length} empresas
      </p>
      <div className="v2-table-wrap">
        <table>
          <thead>
            <tr>
              <th scope="col" className="v2-number">
                Posição
              </th>
              <th scope="col">Empresa</th>
              <th scope="col">Etapa</th>
              <th scope="col">Situação</th>
              <th scope="col" className="v2-number">
                Nota
              </th>
              <th scope="col">Metodologia</th>
              <th scope="col">Origem</th>
            </tr>
          </thead>
          <tbody>
            {filtered.map((item) => (
              <tr key={item.id}>
                <td className="v2-number">{item.position ?? "—"}</td>
                <td>{item.name}</td>
                <td>{item.state || "—"}</td>
                <td>
                  <span className="v2-status">
                    {statuses[item.status] || item.status || "Pendência"}
                  </span>
                </td>
                <td className="v2-number">
                  {item.score == null
                    ? "—"
                    : Number(item.score).toLocaleString("pt-BR", {
                        maximumFractionDigits: 2,
                      })}
                </td>
                <td>{item.methodVersion || "—"}</td>
                <td>
                  {item.source === "LEGACY_SAVED"
                    ? "Legado preservado"
                    : item.source === "DISEC"
                      ? "DISEC"
                      : "Sem nota calculada"}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      {!resource.loading && !filtered.length && (
        <Empty>Nenhuma empresa corresponde aos filtros.</Empty>
      )}
    </section>
  );
}
