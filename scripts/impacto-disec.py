#!/usr/bin/env python3
"""Compare os cortes DISEC em avaliações publicadas de uma mesma versão."""

import argparse
import csv
import json
import math
import sys
from collections import Counter
from pathlib import Path

ROUTES = ("Converter", "Desenvolver", "Conectar", "Nutrir")
PILLARS = ("maturity", "alignment", "readiness")
WEIGHTS = dict(zip(PILLARS, (40, 40, 20)))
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
    """Extract only settings that can affect previously consolidated pillar scores."""
    if method["weights"] != WEIGHTS:
        raise ValueError("A referência e a proposta devem usar os pesos institucionais 40/40/20.")
    return {
        "aggregation": method["aggregation"],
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
    sys.exit(main())
