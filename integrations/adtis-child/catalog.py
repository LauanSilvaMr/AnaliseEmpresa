"""Deterministic form validation. This scale is independent of DISEC."""
import json
import math
import os
import re
from pathlib import Path

# Flag: ADTIS_CHILD_FORM_VERSION=2026.11.2 ativa o catálogo com a pergunta de vertical DISEC (tipo "vt").
# A pergunta é declaratória: não pontua no formulário e não define o B1 (o analista confirma na N1).
# Flag: ADTIS_CHILD_FORM_VERSION=2026.12.1 ativa o bloco DISEC de perguntas fechadas (catalogo["disec"],
# gravado em etapas[1].disec). As 16 perguntas de Gestão são as mesmas e só alimentam o plano de ação.
FORM_VERSIONS = ("2026.11.1", "2026.11.2", "2026.12.1")
FORM_VERSION = os.environ.get("ADTIS_CHILD_FORM_VERSION", "2026.11.1")
if FORM_VERSION not in FORM_VERSIONS:
    raise RuntimeError("ADTIS_CHILD_FORM_VERSION inválida: use " + " ou ".join(FORM_VERSIONS) + ".")
TERM_VERSION = "2026.11.1"
CATALOG = json.loads(Path(__file__).with_name("catalogo-" + FORM_VERSION + ".json").read_text(encoding="utf-8"))
QUESTIONS = CATALOG["perguntas"]
DISEC = CATALOG.get("disec", [])
DIMENSIONS = list(dict.fromkeys(question["dimensao"] for question in QUESTIONS if question.get("pontua", True)))
LEVELS = [(0, "Inicial"), (35, "Em desenvolvimento"), (60, "Estruturada"), (80, "Avançada")]


def contact_email(value):
    if not isinstance(value, str) or len(value) > 254:
        raise ValueError("E-mail inválido.")
    address = value.strip().lower()
    if not re.fullmatch(r"[^\s@]+@[^\s@]+\.[^\s@]+", address):
        raise ValueError("E-mail inválido.")
    return address


def normalize_profile(data):
    if (not isinstance(data, dict) or data.get("aceite_termo") is not True
            or data.get("declaracao_veracidade") is not True):
        raise ValueError("Aceite o termo e a declaração de veracidade.")
    result = {"aceite_termo": True, "declaracao_veracidade": True}
    for field in ("organizacao", "responsavel", "tipo", "setor", "porte", "tempo"):
        value = data.get(field, "")
        if not isinstance(value, str) or len(value) > (80 if field in ("porte", "tempo") else 180) or re.search(r"[\x00-\x1f\x7f]", value):
            raise ValueError("Campo da organização inválido.")
        if field not in ("porte", "tempo") and not value.strip():
            raise ValueError("Preencha os campos obrigatórios da organização.")
        if value.strip():
            result[field] = value.strip()
    if data.get("email"):
        result["email"] = contact_email(data["email"])
    if data.get("telefone"):
        value = data["telefone"]
        if not isinstance(value, str) or not re.fullmatch(r"[0-9+() .-]{1,80}", value):
            raise ValueError("Telefone inválido.")
        digits = re.sub(r"\D", "", value)
        if not 8 <= len(digits) <= 15:
            raise ValueError("Telefone inválido.")
        result["telefone"] = digits
    return result


def normalize_answers(data, stage, partial=False):
    questions = {q["indice"]: q for q in QUESTIONS if stage is None or q["etapa"] == stage}
    if not isinstance(data, list) or len(data) > len(questions):
        raise ValueError("Lista de respostas inválida.")
    answers = {}
    for answer in data:
        if not isinstance(answer, dict):
            raise ValueError("Resposta inválida.")
        index = answer.get("indice")
        values = answer.get("valores")
        if type(index) is not int or index not in questions or index in answers or not isinstance(values, list):
            raise ValueError("Pergunta incompatível com a etapa.")
        kind = questions[index]["tipo"]
        single = kind in ("sn", "vt")
        allowed = tuple(code for code, _ in questions[index]["opcoes"]) if kind == "vt" else ("0", "1") if single else ("0", "1", "2", "3")
        if (len(values) > len(allowed) or any(value not in allowed for value in values)
                or len(set(values)) != len(values) or (single and len(values) != 1)):
            raise ValueError("Resposta incompatível com a pergunta.")
        answers[index] = sorted(values)
    if not partial and any(q["tipo"] == "sn" and i not in answers for i, q in questions.items()):
        raise ValueError("Responda a todas as perguntas obrigatórias.")
    return [{"indice": i, "valores": answers.get(i, [])} for i in sorted(questions) if i in answers or not partial]


def normalize_disec(data, partial=False):
    """Bloco DISEC (2026.12.1): mesmas regras de shared/formulario-2026-12-1.mjs (validarRespostasDisec).
    partial=True (rascunho salvo a cada resposta): aceita perguntas ainda sem resposta."""
    if not DISEC:
        if data not in (None, []):
            raise ValueError("Esta versão do formulário não tem o bloco DISEC.")
        return None
    questions = {q["id"]: q for q in DISEC}
    if not isinstance(data, list) or len(data) > len(DISEC):
        raise ValueError("Lista de respostas do bloco DISEC inválida.")
    seen = {}
    for answer in data:
        if (not isinstance(answer, dict) or set(answer) != {"id", "valores"} or answer["id"] not in questions
                or answer["id"] in seen or not isinstance(answer["valores"], list)):
            raise ValueError("Resposta do bloco DISEC desconhecida ou repetida.")
        q = questions[answer["id"]]
        allowed = [code for code, _ in q["opcoes"]]
        values = answer["valores"]
        if (any(v not in allowed for v in values) or len(set(values)) != len(values)
                or (q["tipo"] != "marcar" and len(values) != 1)):
            raise ValueError("Resposta incompatível com a pergunta " + q["id"] + ".")
        seen[q["id"]] = list(values)
    for q in DISEC:
        skip = q.get("pulaSe")
        skipped = bool(skip) and seen.get(skip["id"], [None])[0] == skip["valor"]
        if skipped and q["id"] in seen:
            raise ValueError("A pergunta " + q["id"] + " é pulada nesta resposta.")
        if not partial and not skipped and q["tipo"] == "ancora" and q["id"] not in seen:
            raise ValueError("Responda a pergunta " + q["id"] + " (vale \"Não sei\").")
    return [{"id": q["id"], "valores": seen[q["id"]]} for q in DISEC if q["id"] in seen]


def calculate(stages):
    points, possible, practices, totals = ({name: 0 for name in DIMENSIONS} for _ in range(4))
    for stage in ("2", "3", "4"):
        for item in stages[stage]["dados"]:
            q = QUESTIONS[item["indice"]]
            if not q.get("pontua", True):
                continue
            name = q["dimensao"]
            single = q["tipo"] == "sn"
            applied = int(item["valores"] == ["1"]) if single else len(item["valores"])
            points[name] += applied * (4 if single else 1)
            possible[name] += 4
            practices[name] += applied
            totals[name] += 1 if single else 4
    percentages = {name: points[name] / possible[name] * 100 for name in DIMENSIONS}
    overall = sum(points.values()) / sum(possible.values()) * 100
    level = max(i for i, (cutoff, _) in enumerate(LEVELS) if overall >= cutoff)
    next_level = LEVELS[level + 1] if level + 1 < len(LEVELS) else None
    return {
        "percentual": math.floor(overall + .5),
        "nivel": LEVELS[level][1],
        "proximo_nivel": next_level[1] if next_level else None,
        "pontos_ate_proximo_nivel": max(1, math.ceil(next_level[0] - overall)) if next_level else 0,
        "dimensoes": [{
            "nome": name, "percentual": math.floor(percentages[name] + .5),
            "praticas_implantadas": practices[name], "praticas_total": totals[name],
        } for name in DIMENSIONS],
        "pontos_fortes": [name for name in DIMENSIONS if percentages[name] >= 70],
        "pontos_atencao": [name for name in DIMENSIONS if percentages[name] < 50],
    }
