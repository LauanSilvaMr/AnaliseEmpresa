import type { DadosVisaoGeral } from "./types";

/** Dados de demonstração exibidos fora de uma sessão real (selo "Dados de exemplo"). */
const BASE: Omit<DadosVisaoGeral, "avaliacoesPendentes"> = {
  "versao": "1.0",
  "meta": 70,
  "indicadores": {
    "startups": {
      "valor": 24,
      "variacao": 3
    },
    "emAnalise": 6,
    "publicadas": 18,
    "metaPublicadas": 20,
    "indiceMedio": {
      "valor": 68,
      "variacao": 4
    }
  },
  "serie": [
    {
      "mes": "2025-11",
      "media": 42,
      "p25": 34,
      "p75": 51,
      "anterior": 35
    },
    {
      "mes": "2025-12",
      "media": 44,
      "p25": 36,
      "p75": 53,
      "anterior": 37
    },
    {
      "mes": "2026-01",
      "media": 46,
      "p25": 38,
      "p75": 55,
      "anterior": 39
    },
    {
      "mes": "2026-02",
      "media": 48,
      "p25": 40,
      "p75": 57,
      "anterior": 41
    },
    {
      "mes": "2026-03",
      "media": 50,
      "p25": 42,
      "p75": 59,
      "anterior": 43
    },
    {
      "mes": "2026-04",
      "media": 52,
      "p25": 44,
      "p75": 61,
      "anterior": 45
    },
    {
      "mes": "2026-05",
      "media": 54,
      "p25": 46,
      "p75": 63,
      "anterior": 48
    },
    {
      "mes": "2026-06",
      "media": 58,
      "p25": 50,
      "p75": 67,
      "anterior": 50
    },
    {
      "mes": "2026-07",
      "media": 61,
      "p25": 53,
      "p75": 70,
      "anterior": 53
    },
    {
      "mes": "2026-08",
      "media": 63,
      "p25": 56,
      "p75": 72,
      "anterior": 55
    },
    {
      "mes": "2026-09",
      "media": 66,
      "p25": 58,
      "p75": 74,
      "anterior": 57
    },
    {
      "mes": "2026-10",
      "media": 68,
      "p25": 60,
      "p75": 77,
      "anterior": 60
    }
  ],
  "trilhas": [
    {
      "id": "converter",
      "nome": "Converter",
      "cor": "#14574b"
    },
    {
      "id": "desenvolver",
      "nome": "Desenvolver",
      "cor": "#2f9b83"
    },
    {
      "id": "conectar",
      "nome": "Conectar",
      "cor": "#8fdcc6"
    },
    {
      "id": "nutrir",
      "nome": "Nutrir",
      "cor": "#e0a63f"
    }
  ],
  "trilhaSerie": [
    {
      "mes": "2025-11",
      "valores": {
        "converter": 0,
        "desenvolver": 1,
        "conectar": 0,
        "nutrir": 0
      }
    },
    {
      "mes": "2025-12",
      "valores": {
        "converter": 0,
        "desenvolver": 1,
        "conectar": 1,
        "nutrir": 0
      }
    },
    {
      "mes": "2026-01",
      "valores": {
        "converter": 1,
        "desenvolver": 1,
        "conectar": 1,
        "nutrir": 0
      }
    },
    {
      "mes": "2026-02",
      "valores": {
        "converter": 1,
        "desenvolver": 2,
        "conectar": 1,
        "nutrir": 0
      }
    },
    {
      "mes": "2026-03",
      "valores": {
        "converter": 1,
        "desenvolver": 2,
        "conectar": 1,
        "nutrir": 0
      }
    },
    {
      "mes": "2026-04",
      "valores": {
        "converter": 1,
        "desenvolver": 2,
        "conectar": 1,
        "nutrir": 0
      }
    },
    {
      "mes": "2026-05",
      "valores": {
        "converter": 1,
        "desenvolver": 2,
        "conectar": 1,
        "nutrir": 0
      }
    },
    {
      "mes": "2026-06",
      "valores": {
        "converter": 2,
        "desenvolver": 3,
        "conectar": 1,
        "nutrir": 1
      }
    },
    {
      "mes": "2026-07",
      "valores": {
        "converter": 3,
        "desenvolver": 4,
        "conectar": 2,
        "nutrir": 1
      }
    },
    {
      "mes": "2026-08",
      "valores": {
        "converter": 4,
        "desenvolver": 5,
        "conectar": 3,
        "nutrir": 1
      }
    },
    {
      "mes": "2026-09",
      "valores": {
        "converter": 4,
        "desenvolver": 6,
        "conectar": 4,
        "nutrir": 2
      }
    },
    {
      "mes": "2026-10",
      "valores": {
        "converter": 5,
        "desenvolver": 7,
        "conectar": 4,
        "nutrir": 2
      }
    }
  ],
  "dimensoes": [
    {
      "id": "tecnologia",
      "nome": "Tecnologia",
      "valor": 76,
      "anterior": 71
    },
    {
      "id": "mercado",
      "nome": "Mercado",
      "valor": 70,
      "anterior": 67
    },
    {
      "id": "equipe",
      "nome": "Equipe",
      "valor": 72,
      "anterior": 68
    },
    {
      "id": "governanca",
      "nome": "Governança",
      "valor": 64,
      "anterior": 63
    },
    {
      "id": "financas",
      "nome": "Finanças",
      "valor": 58,
      "anterior": 60
    }
  ],
  "etapas": [
    {
      "id": "triagem",
      "nome": "Triagem",
      "diasMedios": 3,
      "entraram": 24,
      "avancaram": 22
    },
    {
      "id": "auditoria",
      "nome": "Auditoria",
      "diasMedios": 9,
      "entraram": 22,
      "avancaram": 20
    },
    {
      "id": "revisao",
      "nome": "Revisão",
      "diasMedios": 4,
      "entraram": 20,
      "avancaram": 18
    }
  ],
  "ranking": [
    {
      "startupId": "s-01",
      "nome": "Aurora Agro",
      "indice": 86,
      "variacao6m": 9,
      "trilhaId": "converter"
    },
    {
      "startupId": "s-02",
      "nome": "Verde Cidade",
      "indice": 82,
      "variacao6m": 7,
      "trilhaId": "desenvolver"
    },
    {
      "startupId": "s-03",
      "nome": "Nexo Saúde",
      "indice": 79,
      "variacao6m": 11,
      "trilhaId": "conectar"
    },
    {
      "startupId": "s-04",
      "nome": "Pulsar Edu",
      "indice": 75,
      "variacao6m": 4,
      "trilhaId": "desenvolver"
    },
    {
      "startupId": "s-05",
      "nome": "Tramas",
      "indice": 71,
      "variacao6m": -2,
      "trilhaId": "nutrir"
    }
  ],
  "atividades": [
    {
      "titulo": "Aurora Agro publicada no ranking",
      "detalhe": "Índice 86 · trilha Converter",
      "quando": "há 2 h",
      "tipo": "ok"
    },
    {
      "titulo": "Tramas aguarda aprovação do administrador",
      "detalhe": "Revisão humana concluída",
      "quando": "ontem",
      "tipo": "alerta"
    },
    {
      "titulo": "Auditoria iniciada: Nexo Saúde",
      "detalhe": "Análise de evidências em curso",
      "quando": "há 2 dias",
      "tipo": "ok"
    },
    {
      "titulo": "Nova startup cadastrada: Pulsar Edu",
      "detalhe": "Triagem cadastral pendente",
      "quando": "há 3 dias",
      "tipo": "ok"
    },
    {
      "titulo": "Verde Cidade avançou para Revisão humana",
      "detalhe": "Auditoria concluída em 8 dias",
      "quando": "há 4 dias",
      "tipo": "ok"
    }
  ],
  "configuracao": {
    "regras": {},
    "dispensadas": []
  },
  "faixas": [
    {
      "id": "converter",
      "nome": "Converter",
      "valores": [
        0,
        0,
        3,
        2
      ]
    },
    {
      "id": "desenvolver",
      "nome": "Desenvolver",
      "valores": [
        0,
        1,
        4,
        2
      ]
    },
    {
      "id": "conectar",
      "nome": "Conectar",
      "valores": [
        1,
        1,
        2,
        0
      ]
    },
    {
      "id": "nutrir",
      "nome": "Nutrir",
      "valores": [
        0,
        1,
        0,
        1
      ]
    }
  ]
};

const PENDENTES_HORAS = [{"id":"av-101","startup":"Tramas","_h":52},{"id":"av-102","startup":"Pulsar Edu","_h":30}];

/** Gera a amostra com datas de conclusão relativas a `agora`. */
export function amostra(agora: number = Date.now()): DadosVisaoGeral {
  return {
    ...BASE,
    avaliacoesPendentes: PENDENTES_HORAS.map((p) => ({ id: p.id, startup: p.startup, concluidaEm: new Date(agora - p._h * 36e5).toISOString() })),
  };
}
