/**
 * GUIA DE LEITURA — src/SectorPicker.jsx
 * Função: Seletor pesquisável de setores de atuação.
 * Efeitos: Filtra opções e comunica a escolha, incluindo setor personalizado válido.
 * Manutenção: Interação, rótulos e acessibilidade; catálogo e normalização ficam em shared/sectors.mjs.
 * Mapa completo e limites: docs/GUIA-DO-CODIGO.md.
 */
import React, { useEffect, useId, useRef, useState } from "react";
import { Search, ChevronDown, Check } from "lucide-react";
import {
  sectorNames,
  searchSectors,
  foldSector,
  normalizeSector,
} from "../shared/sectors.mjs";
export default function SectorPicker({ value, onChange, disabled = false }) {
  const id = useId(),
    input = useRef(null),
    root = useRef(null);
  const [query, setQuery] = useState(value || ""),
    [open, setOpen] = useState(false),
    [active, setActive] = useState(-1),
    [custom, setCustom] = useState(false);
  const matches = searchSectors(query),
    options = [...matches, "Outro setor — informar manualmente"];
  useEffect(() => {
    input.current?.setCustomValidity(
      value || custom
        ? ""
        : "Selecione um setor na lista ou escolha Outro setor.",
    );
  }, [value, custom]);
  useEffect(() => {
    if (active >= 0)
      document
        .getElementById(`${id}-option-${active}`)
        ?.scrollIntoView({ block: "nearest" });
  }, [active, id]);
  function choose(index) {
    if (index === matches.length) {
      setCustom(true);
      onChange("");
      setQuery("Outro setor");
    } else {
      setCustom(false);
      setQuery(matches[index]);
      onChange(matches[index]);
    }
    setOpen(false);
    setActive(-1);
  }
  function key(e) {
    if (e.key === "ArrowDown" || e.key === "ArrowUp") {
      e.preventDefault();
      setOpen(true);
      setActive((i) =>
        e.key === "ArrowDown"
          ? Math.min(i + 1, options.length - 1)
          : Math.max(i - 1, 0),
      );
    } else if (e.key === "Enter" && open) {
      e.preventDefault();
      if (active >= 0) choose(active);
      else if (matches.length === 1) choose(0);
    } else if (e.key === "Escape" && open) {
      e.preventDefault();
      e.stopPropagation();
      setOpen(false);
      setActive(-1);
    }
  }
  return (
    <div
      className="sector-picker"
      ref={root}
      onBlur={(e) => {
        if (!e.currentTarget.contains(e.relatedTarget)) {
          setOpen(false);
          setActive(-1);
        }
      }}
    >
      <label htmlFor={id}>Setor de atuação</label>
      <div className="sector-combobox">
        <Search size={16} aria-hidden="true" />
        <input
          id={id}
          ref={input}
          role="combobox"
          aria-expanded={open}
          aria-controls={`${id}-options`}
          aria-autocomplete="list"
          aria-activedescendant={
            open && active >= 0 ? `${id}-option-${active}` : undefined
          }
          aria-describedby={`${id}-help`}
          value={query}
          placeholder="Busque por setor ou sigla…"
          autoComplete="off"
          required
          disabled={disabled}
          onFocus={() => {
            setOpen(true);
            setActive(-1);
          }}
          onClick={() => setOpen(true)}
          onKeyDown={key}
          onChange={(e) => {
            const q = e.target.value;
            setQuery(q);
            setCustom(false);
            setOpen(true);
            setActive(-1);
            onChange(
              sectorNames.find((n) => foldSector(n) === foldSector(q)) || "",
            );
          }}
        />
        <button
          type="button"
          aria-label={
            open ? "Fechar lista de setores" : "Abrir lista de setores"
          }
          disabled={disabled}
          onMouseDown={(e) => e.preventDefault()}
          onClick={() => {
            setOpen(!open);
            input.current?.focus();
          }}
        >
          <ChevronDown size={16} />
        </button>
      </div>
      {open && (
        <div className="sector-menu">
          <div className="sector-menu-count" role="status">
            {matches.length}{" "}
            {matches.length === 1
              ? "setor encontrado"
              : "setores em ordem alfabética"}
          </div>
          <ul
            id={`${id}-options`}
            role="listbox"
            aria-label="Setores disponíveis"
          >
            {options.map((name, i) => (
              <li
                key={name}
                id={`${id}-option-${i}`}
                role="option"
                aria-selected={name === value}
                className={
                  (active === i ? "highlighted " : "") +
                  (i === matches.length ? "custom-sector-option" : "")
                }
                onMouseDown={(e) => e.preventDefault()}
                onClick={() => choose(i)}
              >
                <span>{name}</span>
                {name === value && <Check size={15} />}
              </li>
            ))}
          </ul>
        </div>
      )}
      <small id={`${id}-help`}>
        Pesquise sem acentos, por exemplo: saude, fintech ou agro.
      </small>
      {custom && (
        <label className="sector-custom-label" htmlFor={`${id}-custom`}>
          Qual é o setor?
          <input
            id={`${id}-custom`}
            autoFocus
            value={value}
            onChange={(e) => onChange(e.target.value)}
            required
            minLength={2}
            maxLength={80}
            disabled={disabled}
            onBlur={(e) =>
              e.target.setCustomValidity(
                normalizeSector(e.target.value)
                  ? ""
                  : "Informe um setor válido, com até 80 caracteres.",
              )
            }
            onInput={(e) => e.target.setCustomValidity("")}
            placeholder="Informe o setor de atuação"
          />
        </label>
      )}
    </div>
  );
}
