/**
 * GUIA DE LEITURA — src/StartupOnboarding.jsx
 * Função: Formulário de cadastro e resumo das informações de entrada.
 * Efeitos: Coordena consulta de CNPJ, dados informados, arquivos opcionais e criação pela API.
 * Manutenção: Organização do formulário e ajuda. Campos obrigatórios, unicidade e token de consulta
 *   continuam validados no servidor.
 * Mapa completo e limites: docs/GUIA-DO-CODIGO.md.
 */
import OptionalFiles from "./OptionalFiles";
import { formatPhone, formatCnae } from "../shared/input-masks.mjs";
import React, { useState, useEffect, useRef } from "react";
import {
  ArrowRight,
  Search,
  Loader2,
  CheckCircle2,
  AlertTriangle,
} from "lucide-react";
import LegalDocumentFields from "./LegalDocumentFields";
import { api, staticPreview } from "./api";
import { checkLegalDocument } from "../shared/legal-document.mjs";
import SectorPicker from "./SectorPicker";
export default function StartupOnboarding({ onSaved, onCancel }) {
  const [doc, setDoc] = useState({ type: "CNPJ", value: "" }),
    [fields, setFields] = useState({}),
    [lookup, setLookup] = useState(null),
    [auto, setAuto] = useState(true),
    [querying, setQuerying] = useState(false),
    [busy, setBusy] = useState(false),
    [error, setError] = useState(""),
    [lookupError, setLookupError] = useState(""),
    [retry, setRetry] = useState(0),
    [fileChecking, setFileChecking] = useState(false),
    [files, setFiles] = useState([]),
    [summaryOmitted, setSummaryOmitted] = useState(false);
  const registryFields = useRef({});
  function changeDocument(next) {
    const identity = (d) => d.type + ":" + (checkLegalDocument(d.type, d.value) || d.value);
    if (identity(next) !== identity(doc)) {
      const imported = registryFields.current;
      registryFields.current = {};
      setFields((previous) => ({
        ...previous,
        ...Object.fromEntries(Object.entries(imported)
          .filter(([key, value]) => previous[key] === value)
          .map(([key]) => [key, ""])),
      }));
      setLookup(null);
      setLookupError("");
    }
    setDoc(next);
  }
  const cnpj = doc.type === "CNPJ" && checkLegalDocument("CNPJ", doc.value);
  useEffect(() => {
    let active = true;
    setLookup(null);
    setLookupError("");
    setQuerying(false);
    if (!cnpj || !auto || staticPreview) return;
    const timer = setTimeout(async () => {
      setQuerying(true);
      try {
        const data = await api("/registry/cnpj", {
          method: "POST",
          body: { document: cnpj },
        });
        if (!active) return;
        setLookup(data);
        const r = data.registry;
        const imported = {
          name: r.tradeName || r.legalName.slice(0, 80),
          legalName: r.legalName,
          city: r.city + (r.state ? ", " + r.state : ""),
          state: r.state,
          foundationDate: r.foundationDate,
        };
        registryFields.current = imported;
        setFields((p) => ({ ...p, ...imported, name: p.name || imported.name }));
      } catch (e) {
        if (active) setLookupError(e.message);
      } finally {
        if (active) setQuerying(false);
      }
    }, 650);
    return () => {
      active = false;
      clearTimeout(timer);
    };
  }, [cnpj, auto, retry]);
  function input(name) {
    return {
      value: name === "phone" ? formatPhone(fields[name]) : fields[name] || "",
      onChange: (e) => {
        delete registryFields.current[name];
        setFields({
          ...fields,
          [name]:
            name === "phone"
              ? formatPhone(e.target.value)
              : name === "state"
                ? e.target.value.toUpperCase()
                : e.target.value,
        });
      },
    };
  }
  async function submit(e) {
    e.preventDefault();
    setBusy(true);
    setError("");
    try {
      await api("/startups", {
        method: "POST",
        body: {
          name: fields.name,
          city: fields.city,
          sector: fields.sector,
          documentType: doc.type,
          document: doc.value,
          lookupToken: lookup?.lookupToken,
          profile: {
            ...Object.fromEntries(
              [
                "legalName",
                "contactName",
                "email",
                "phone",
                "website",
                "summary",
                "stage",
                "state",
                "foundationDate",
              ].map((k) => [k, k === "summary" && summaryOmitted ? "" : fields[k] || ""]),
            ),
            supportingFiles: files,
            summaryOmitted,
          },
        },
      });
      await onSaved();
    } catch (e) {
      setError(e.message);
    } finally {
      setBusy(false);
    }
  }
  return (
    <form onSubmit={submit} className="startup-form onboarding-form">
      <p>
        Informe o documento e complete os dados da startup. A pré-triagem
        identifica pendências; a decisão continua com o responsável pela
        avaliação.
      </p>
      {staticPreview && (
        <div className="form-note">
          Prévia demonstrativa: consulta externa e cadastro exigem a API
          conectada ao seu PostgreSQL.
        </div>
      )}
      {error && (
        <div className="workflow-alert error" role="alert">
          {error}
        </div>
      )}
      <LegalDocumentFields disabled={busy} onDocumentChange={changeDocument} />
      {doc.type === "CNPJ" && (
        <label className="onboarding-auto">
          <input
            type="checkbox"
            checked={auto}
            onChange={(e) => setAuto(e.target.checked)}
            disabled={busy}
          />
          Consultar CNPJ automaticamente na BrasilAPI
        </label>
      )}
      {querying && (
        <p role="status">
          <Loader2 size={16} /> Consultando dados cadastrais…
        </p>
      )}
      {lookupError && (
        <div className="workflow-alert error" role="status">
          <span>{lookupError} O cadastro manual continua disponível.</span>
          <button
            type="button"
            className="button secondary"
            onClick={() => {
              setAuto(true);
              setRetry(retry + 1);
            }}
          >
            <Search size={14} />
            Tentar novamente
          </button>
        </div>
      )}
      {lookup && (
        <div className="onboarding-registry">
          <CheckCircle2 size={18} />
          <div>
            <strong>{lookup.registry.legalName}</strong>
            <p>
              {lookup.registry.status} · CNAE{" "}
              {formatCnae(lookup.registry.cnae) || "não informado"}
            </p>
            <small>
              {lookup.registry.source} · consulte os dados antes de salvar.
            </small>
          </div>
        </div>
      )}
      {cnpj && !staticPreview && (
        <button
          type="button"
          className="button secondary"
          disabled={busy || querying}
          onClick={() => {
            setAuto(true);
            setRetry(retry + 1);
          }}
        >
          <Search size={14} />
          Consultar novamente
        </button>
      )}
      <fieldset disabled={busy}>
        <legend>Empresa e solução</legend>
        <label>
          Nome da startup
          <input
            required
            maxLength={80}
            {...input("name")}
            placeholder="Nome pelo qual a startup é conhecida"
          />
        </label>
        <label>
          Razão social ou nome do responsável legal
          <input maxLength={160} {...input("legalName")} />
        </label>
        <div className="onboarding-grid">
          <SectorPicker
            value={fields.sector || ""}
            onChange={(sector) => setFields((p) => ({ ...p, sector }))}
            disabled={busy}
          />
          <label>
            Em que fase está a startup?
            <select required {...input("stage")}>
              <option value="">Escolha a fase atual</option>
              {[
                ["Ideação", "Ideia — desenvolvendo a solução"],
                ["Validação", "Em teste — validando com usuários"],
                ["Operação", "Em operação — atendendo clientes"],
                ["Tração", "Em crescimento — aumentando as vendas"],
                ["Escala", "Em expansão — ampliando mercados"],
              ].map(([value, label]) => (
                <option key={value} value={value}>
                  {label}
                </option>
              ))}
            </select>
          </label>
        </div>
        <div className="onboarding-grid">
          <label>
            Cidade
            <input required maxLength={80} {...input("city")} />
          </label>
          <label>
            UF
            <input
              maxLength={2}
              pattern="[A-Z]{2}"
              {...input("state")}
              placeholder="CE"
            />
          </label>
        </div>
        <label className="onboarding-auto"><input type="checkbox" checked={summaryOmitted} onChange={e=>setSummaryOmitted(e.target.checked)} />Não informar a descrição do problema neste cadastro</label>
        <label>
          Qual problema a solução resolve?
          <textarea
            required={!summaryOmitted}
            disabled={summaryOmitted}
            minLength={30}
            maxLength={2000}
            rows={3}
            {...input("summary")}
            placeholder="Descreva a solução, quem ela atende e o problema resolvido (mínimo de 30 caracteres)."
          />
        </label>
        <details className="optional-fields">
          <summary>Informações complementares — opcionais</summary>{" "}
          <label>
            Data de abertura
            <input
              type="date"
              max={new Date().toISOString().slice(0, 10)}
              {...input("foundationDate")}
            />
          </label>
          <label>
            Site ou página institucional
            <input
              type="url"
              maxLength={250}
              {...input("website")}
              placeholder="https://"
            />
          </label>
        </details>
      </fieldset>
      <fieldset disabled={busy}>
        <legend>Contato responsável</legend>
        <label>
          Nome
          <input
            required
            maxLength={100}
            {...input("contactName")}
            autoComplete="name"
          />
        </label>
        <div className="onboarding-grid">
          <label>
            E-mail
            <input
              required
              type="email"
              maxLength={160}
              {...input("email")}
              autoComplete="email"
            />
          </label>
          <label>
            Telefone
            <input
              type="tel"
              maxLength={30}
              {...input("phone")}
              autoComplete="tel"
            />
          </label>
        </div>
      </fieldset>
      <OptionalFiles
        onChange={setFiles}
        onCheckingChange={setFileChecking}
        disabled={busy}
      />
      <div className="form-note">
        <AlertTriangle size={16} />
        Dados de contato ficam restritos aos usuários autorizados. Anexos complementares são opcionais; verificações legais e documentos solicitados pela equipe são acompanhados separadamente.
      </div>
      <div className="modal-actions">
        <button
          type="button"
          className="button secondary"
          onClick={onCancel}
          disabled={busy}
        >
          Cancelar
        </button>
        <button
          type="submit"
          className="button primary"
          disabled={
            busy ||
            querying ||
            fileChecking ||
            !checkLegalDocument(doc.type, doc.value)
          }
        >
          {busy ? "Salvando…" : "Cadastrar e gerar pré-triagem"}
          <ArrowRight size={16} />
        </button>
      </div>
    </form>
  );
}
export function OnboardingSummary({ onboarding }) {
  if (!onboarding?.preTriage) return null;
  const p = onboarding;
  return (
    <section className="card onboarding-summary">
      <div className="card-heading">
        <div>
          <h2>Pré-triagem automática</h2>
          <p>
            {p.preTriage.status === "IMPEDIMENTO_CADASTRAL"
              ? "Impedimento cadastral: revise antes de prosseguir."
              : p.preTriage.status === "PRONTA_PARA_REVISAO"
                ? "Dados preparados para revisão humana."
                : "Pendências para completar a triagem."}
          </p>
        </div>
      </div>
      <div className="onboarding-checks">
        {p.preTriage.checks.map((c) => (
          <div key={c.code} className={c.ok ? "complete" : "pending"}>
            {c.ok ? <CheckCircle2 size={16} /> : <AlertTriangle size={16} />}
            <span>{c.label}</span>
            <b>
              {c.ok ? "Conferido" : c.blocking ? "Impedimento" : "Pendente"}
            </b>
          </div>
        ))}
      </div>
      <details>
        <summary>Dados do cadastro e da consulta</summary>
        <dl>
          {[
            ["Solução", p.summary],
            ["Estágio", p.stage],
            ["Responsável", p.contactName],
            ["E-mail", p.email],
            ["Telefone", formatPhone(p.phone)],
            ["Site", p.website],
            ["Razão social", p.registry?.legalName || p.legalName],
            ["Fonte", p.registry?.source],
            ["Consulta em", p.registry?.queriedAt],
            ["Endereço cadastral", p.registry?.address],
          ].map(([k, v]) =>
            v ? (
              <div key={k}>
                <dt>{k}</dt>
                <dd>{v}</dd>
              </div>
            ) : null,
          )}
        </dl>
        {p.supportingFiles?.length > 0 && (
          <div className="file-fingerprints">
            <strong>
              Arquivos conferidos localmente — sem conteúdo armazenado
            </strong>
            {p.supportingFiles.map((f) => (
              <p key={f.sha256}>
                {f.name}
                <small>SHA-256: {f.sha256}</small>
              </p>
            ))}
          </div>
        )}
      </details>
      <p className="form-note">
        Verificações cadastrais não substituem análise de documentos,
        enquadramento do CNAE e avaliação dos critérios.
      </p>
    </section>
  );
}
