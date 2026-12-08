#!/usr/bin/env python3
"""Compare os cortes DISEC em avaliações publicadas de uma mesma versão.

Metodologia DISEC — Meta 4 (mesma regra de shared/disec-method.mjs): nota de 1 a 5 normalizada por
(nota − mínimo) / (máximo − mínimo); pilar = soma(normalizada × peso) / soma dos pesos preenchidos × 100;
critério em branco fora da conta; evidência só exigida acima do limite; trilha pelo quadrante.
"""

import argparse
import csv
import json
import math
import sys
from collections import Counter
from pathlib import Path

ROUTES = ("Converter", "Desenvolver", "Conectar", "Nutrir")
PILLARS = ("maturity", "alignment", "readiness")
META4 = "meta4"
REQUIRED_COLUMNS = {"Avaliação", "Versão", "Estado", "Trilha", "Maturidade", "Alinhamento"}
DETAIL_COLUMNS = ("Avaliacao", "Versao", "Maturidade", "Alinhamento", "Trilha anterior", "Trilha simulada")


def number_score(value):
    if isinstance(value, bool):
        raise ValueError("Nota ou corte inválido.")
    number = float(value)
    if not math.isfinite(number) or not 0 <= number <= 100:
        raise ValueError("Notas e cortes devem estar entre 0 e 100.")
    return number


def classify(maturity, alignment, thresholds):
    if alignment >= thresholds["alignment"]:
        return "Converter" if maturity >= thresholds["maturity"] else "Desenvolver"
    return "Conectar" if maturity >= thresholds["maturity"] else "Nutrir"


def score_config(method):
    """Extract only settings that can affect previously consolidated pillar scores (Meta 4 only)."""
    if method.get("model") != META4:
        raise ValueError("Somente a metodologia DISEC Meta 4 é aceita (escala 1 a 5).")
    return {
        "weights": [method["weights"][pillar] for pillar in PILLARS],
        "evidenceAboveScore": method["evidenceAboveScore"],
        "scale": [level["value"] for level in method["scale"]],
        "criteria": [
            (criterion["id"], criterion["pillar"], criterion["weight"], criterion["required"])
            for criterion in method["criteria"]
        ],
    }


def read_proposal(path, allow_cutoffs_only):
    with path.open(encoding="utf-8-sig") as file:
        proposal = json.load(file)
    try:
        version = proposal["baseVersion"]
        base = proposal["baseline"]
        candidate = proposal["config"]
        if type(version) is not int or version < 1:
            raise ValueError("Use uma proposta baixada de uma versão ativa na Administração Avançada.")
        changed_score_config = score_config(base) != score_config(candidate)
        thresholds = tuple(
            {key: number_score(method["thresholds"][key]) for key in PILLARS[:2]}
            for method in (base, candidate)
        )
    except (KeyError, TypeError, OverflowError) as error:
        raise ValueError("Proposta incompatível. Baixe o JSON atualizado em Metodologia e versões.") from error
    if changed_score_config and not allow_cutoffs_only:
        raise ValueError(
            "A proposta muda o cálculo dos pilares. Use --somente-cortes para isolar os cortes "
            "e manter as notas publicadas como entrada."
        )
    return version, thresholds, changed_score_config


def csv_report(report_path, version, thresholds):
    matrix = {route: dict.fromkeys(ROUTES, 0) for route in ROUTES}
    skipped = Counter()
    details = []
    seen = set()
    total = comparable = 0
    with report_path.open(encoding="utf-8-sig", newline="") as file:
        reader = csv.DictReader(file, delimiter=";", strict=True)
        missing = REQUIRED_COLUMNS - set(reader.fieldnames or ())
        if missing:
            raise ValueError("Colunas ausentes no CSV DISEC: " + ", ".join(sorted(missing)))
        for row in reader:
            total += 1
            if row["Estado"] != "PUBLISHED":
                skipped["sem_publicacao"] += 1
                continue
            if row["Versão"] != str(version):
                skipped["outra_versao"] += 1
                continue
            identifier = row["Avaliação"]
            if not identifier:
                skipped["sem_identificador"] += 1
                continue
            try:
                maturity = number_score(row["Maturidade"])
                alignment = number_score(row["Alinhamento"])
            except (ValueError, TypeError, OverflowError):
                skipped["nota_incompleta_ou_invalida"] += 1
                continue
            before, after = (classify(maturity, alignment, cutoffs) for cutoffs in thresholds)
            if row["Trilha"] != before:
                skipped["trilha_incompativel_com_referencia"] += 1
                continue
            if identifier in seen:
                skipped["avaliacao_repetida"] += 1
                continue
            seen.add(identifier)
            comparable += 1
            matrix[before][after] += 1
            if before != after:
                details.append((identifier, version, maturity, alignment, before, after))
    return {
        "versao_referencia": version,
        "registros_lidos": total,
        "avaliacoes_comparaveis": comparable,
        "avaliacoes_com_mudanca_de_trilha": len(details),
        "avaliacoes_sem_mudanca_de_trilha": comparable - len(details),
        "registros_excluidos": dict(skipped),
        "matriz_trilha_atual_para_simulada": matrix,
    }, details


def csv_safe(value):
    if not isinstance(value, str):
        return value
    if value.startswith(("\t", "\r", "\n")) or value.lstrip().startswith(("=", "+", "-", "@")):
        return "'" + value
    return value


def ordered_sum(values):
    # The JS DISEC engine adds from left to right. Compensated sums can change a cut at its exact boundary.
    total = 0.0
    for value in values:
        total += value
    return total


def portfolio_notes(criteria_rows, method):
    scale = [level["value"] for level in method["scale"]]
    low, high, limit = min(scale), max(scale), method["evidenceAboveScore"]
    if len({item["id"] for item in criteria_rows}) != len(criteria_rows):
        raise ValueError("Critérios repetidos.")
    available = {
        item["id"]: item["value"] for item in criteria_rows
        if isinstance(item.get("value"), (int, float)) and not isinstance(item["value"], bool)
        and item["value"] in scale and (item["value"] <= limit or item.get("evidence") is True)
    }
    notes = {}
    for pillar in PILLARS:
        criteria = [criterion for criterion in method["criteria"] if criterion["pillar"] == pillar]
        if any(c["required"] and c["id"] not in available for c in criteria):
            raise ValueError("Critérios obrigatórios sem nota comparável.")
        # Critério em branco fica fora do numerador e do denominador.
        criteria = [c for c in criteria if c["id"] in available]
        if not criteria:
            raise ValueError("Pilar sem critério preenchido.")
        weights = [criterion["weight"] for criterion in criteria]
        notes[pillar] = ordered_sum(
            (available[criterion["id"]] - low) / (high - low) * weight for criterion, weight in zip(criteria, weights)
        ) * 100 / ordered_sum(weights)
    return notes


def total_score(notes, method):
    return ordered_sum(notes[pillar] * method["weights"][pillar] / 100 for pillar in PILLARS)


def criterion_sensitivity(method):
    limits = []
    for pillar in PILLARS:
        criteria = [criterion for criterion in method["criteria"] if criterion["pillar"] == pillar]
        weight_sum = sum(criterion["weight"] for criterion in criteria)
        for criterion in criteria:
            amplitude = method["weights"][pillar] * criterion["weight"] / weight_sum
            limits.append({"id": criterion["id"], "pilar": pillar, "amplitude_pontos": round(amplitude, 6)})
    return sorted(limits, key=lambda item: (-item["amplitude_pontos"], item["id"]))


def service_report(data):
    proposal, rows = data["proposal"], data["rows"]
    version, baseline, candidate = proposal["baseVersion"], proposal["baseline"], proposal["config"]
    if type(version) is not int or version < 1 or not isinstance(rows, list) or len(rows) > 500:
        raise ValueError("Carteira ou versão inválida.")
    changed_config = score_config(baseline) != score_config(candidate)
    semantic_change = data.get("semanticChange", False)
    cutoff_only = data.get("cutoffsOnly", False)
    recalculate = not cutoff_only and (changed_config or semantic_change)
    thresholds = [
        {key: number_score(method["thresholds"][key]) for key in PILLARS[:2]} for method in (baseline, candidate)
    ]
    matrix = {route: dict.fromkeys(ROUTES, 0) for route in ROUTES}
    skipped = Counter()
    groups = {key: {} for key in ("setor", "vertical", "faixa_maturidade")}
    transitions, excluded, seen = [], [], set()
    comparable = changed_route = changed_score = 0
    for row in rows:
        identifier = row.get("id")
        reason = None
        if row.get("publication", "PUBLISHED") != "PUBLISHED":
            reason = "sem_publicacao"
        elif not isinstance(identifier, str) or not identifier:
            reason = "sem_identificador"
        elif identifier in seen:
            reason = "avaliacao_repetida"
        elif row["version"] != version:
            reason = "outra_versao"
        else:
            try:
                initial = {key: number_score(row["notes"][key]) for key in PILLARS}
            except (KeyError, TypeError, ValueError):
                reason = "nota_incompleta_ou_invalida"
        if not reason:
            before = classify(initial["maturity"], initial["alignment"], thresholds[0])
            if before != row.get("status"):
                reason = "trilha_incompativel_com_referencia"
            elif "officialScore" in row and row["officialScore"] != total_score(initial, baseline):
                reason = "notas_historicas_nao_reproduzidas"
        if not reason and recalculate:
            if semantic_change:
                reason = "metodologia_sem_equivalencia"
            else:
                try:
                    marks = row.get("criteria", [])
                    reconstructed = portfolio_notes(marks, baseline)
                    if reconstructed != initial:
                        reason = "notas_historicas_nao_reproduzidas"
                    final = portfolio_notes(marks, candidate)
                except (KeyError, TypeError, ValueError, ZeroDivisionError):
                    reason = "criterios_sem_evidencia_comparavel"
                else:
                    if not reason and any(not math.isfinite(value) or not 0 <= value <= 100 for value in final.values()):
                        reason = "pilar_proposto_fora_do_intervalo"
        elif not reason:
            final = initial
        if reason:
            skipped[reason] += 1
            excluded.append({"id": identifier, "motivo": reason})
            continue
        seen.add(identifier)
        after = classify(final["maturity"], final["alignment"], thresholds[1])
        previous_score, scenario_score = total_score(initial, baseline), total_score(final, candidate)
        difference = scenario_score - previous_score
        different_score = not math.isclose(difference, 0.0, rel_tol=0.0, abs_tol=1e-12)
        comparable += 1
        changed_route += before != after
        changed_score += different_score
        matrix[before][after] += 1
        for key, group in (
            ("setor", row.get("sector") or "Não informado"), ("vertical", row.get("vertical") or "Não informada"),
            ("faixa_maturidade", "Abaixo de 40" if initial["maturity"] < 40 else "40 a menos de 70" if initial["maturity"] < 70 else "70 a 100"),
        ):
            item = groups[key].setdefault(group, {"nome": group, "avaliacoes": 0, "mudaram_trilha": 0, "variacao": 0})
            item["avaliacoes"] += 1
            item["mudaram_trilha"] += before != after
            item["variacao"] += difference
        if before != after or different_score:
            transitions.append({"id": identifier, "trilha_atual": before, "trilha_simulada": after,
                                "nota_atual": previous_score, "nota_simulada": scenario_score, "variacao": difference})
    for group in groups.values():
        for item in group.values():
            item["variacao_media"] = round(item.pop("variacao") / item["avaliacoes"], 8)
    return {
        "modo": "SIMULACAO_COM_RECALCULO" if recalculate else "SIMULACAO_COM_NOTAS_PUBLICADAS",
        "ha_mudancas_de_calculo_fora_da_simulacao": cutoff_only and (changed_config or semantic_change),
        "versao_referencia": version, "registros_lidos": len(rows), "avaliacoes_comparaveis": comparable,
        "avaliacoes_com_mudanca_de_trilha": changed_route,
        "avaliacoes_sem_mudanca_de_trilha": comparable - changed_route,
        "avaliacoes_com_mudanca_de_nota": changed_score,
        "registros_excluidos": dict(skipped), "matriz_trilha_atual_para_simulada": matrix,
        "grupos": {key: sorted(group.values(), key=lambda item: item["nome"].lower()) for key, group in groups.items()},
        "mudancas": transitions, "nao_comparaveis": excluded, "sensibilidade": criterion_sensitivity(candidate),
    }


def run_service(path=None):
    try:
        limit = 2 * 1024 * 1024
        if path is None:
            raw = sys.stdin.buffer.read(limit + 1)
        else:
            with Path(path).open("rb") as file:
                raw = file.read(limit + 1)
        if len(raw) > limit:
            raise ValueError("Entrada acima do limite.")
        print(json.dumps(service_report(json.loads(raw)), ensure_ascii=False, allow_nan=False))
    except (AttributeError, KeyError, TypeError, ValueError, MemoryError, OverflowError, OSError, RecursionError):
        print("Entrada da simulação incompatível ou processamento indisponível.", file=sys.stderr)
        return 2
    return 0


def main(argv=None):
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("proposta", type=Path, help="JSON baixado no editor DISEC da versão ativa")
    parser.add_argument("relatorio", type=Path, help="CSV exportado de Relatórios DISEC")
    parser.add_argument("--somente-cortes", action="store_true", help="Comparar apenas cortes em proposta que também muda critérios")
    parser.add_argument("--detalhes", type=Path, help="Criar um CSV com as avaliações cuja trilha mudaria")
    args = parser.parse_args(argv)
    try:
        version, thresholds, partial = read_proposal(args.proposta, args.somente_cortes)
        report, details = csv_report(args.relatorio, version, thresholds)
        report["modo"] = "SIMULACAO_COM_NOTAS_PUBLICADAS"
        report["ha_mudancas_de_calculo_fora_da_simulacao"] = partial
        report["cortes_referencia"], report["cortes_proposta"] = thresholds
        if args.detalhes:
            with args.detalhes.open("x", encoding="utf-8-sig", newline="") as file:
                writer = csv.writer(file, delimiter=";")
                writer.writerow(DETAIL_COLUMNS)
                writer.writerows(tuple(csv_safe(value) for value in row) for row in details)
    except (OSError, ValueError, csv.Error) as error:
        print(f"Impacto DISEC: {error}", file=sys.stderr)
        return 2
    print(json.dumps(report, ensure_ascii=False, indent=2))
    return 0


if __name__ == "__main__":
    if sys.argv[1:2] == ["--servico"] and len(sys.argv) <= 3:
        sys.exit(run_service(sys.argv[2] if len(sys.argv) == 3 else None))
    sys.exit(main())
