-- ADTIS V4 — Perguntas editáveis (CRUD) do Sistema Filho
-- Armazenamento durável em PostgreSQL com soft-delete (active = false) e LISTEN/NOTIFY.

SET search_path = pg_catalog;

CREATE TABLE IF NOT EXISTS analytics.child_questions (
  question_id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  sort_order integer NOT NULL DEFAULT 100,
  stage smallint NOT NULL CHECK (stage BETWEEN 2 AND 4),
  dimension_index smallint NOT NULL CHECK (dimension_index BETWEEN 0 AND 4),
  kind text NOT NULL CHECK (kind IN ('sn', 'ck')),
  prompt text NOT NULL CHECK (char_length(trim(prompt)) BETWEEN 3 AND 350),
  action_no text NOT NULL DEFAULT '',
  options jsonb NOT NULL DEFAULT '[]'::jsonb CHECK (jsonb_typeof(options) = 'array'),
  active boolean NOT NULL DEFAULT true,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_analytics_child_questions_active_order
  ON analytics.child_questions (active, stage, sort_order, created_at);

CREATE OR REPLACE FUNCTION analytics.notify_child_question_changed()
RETURNS trigger
LANGUAGE plpgsql
AS $$
BEGIN
  PERFORM pg_catalog.pg_notify(
    'adtis_analytics_events',
    pg_catalog.json_build_object(
      'kind', 'child_question',
      'question_id', NEW.question_id,
      'active', NEW.active,
      'stage', NEW.stage
    )::text
  );
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_analytics_notify_child_question ON analytics.child_questions;
CREATE TRIGGER trg_analytics_notify_child_question
  AFTER INSERT OR UPDATE ON analytics.child_questions
  FOR EACH ROW
  EXECUTE FUNCTION analytics.notify_child_question_changed();

ALTER TABLE analytics.child_questions ENABLE ROW LEVEL SECURITY;
ALTER TABLE analytics.child_questions FORCE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS analytics_child_questions_app_policy ON analytics.child_questions;
CREATE POLICY analytics_child_questions_app_policy ON analytics.child_questions
  FOR ALL
  TO app_migrator, app_api, app_worker
  USING (true)
  WITH CHECK (true);

DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM pg_catalog.pg_roles WHERE rolname = 'app_api') THEN
    GRANT SELECT, INSERT, UPDATE ON analytics.child_questions TO app_api;
    REVOKE DELETE, TRUNCATE ON analytics.child_questions FROM app_api;
  END IF;
  IF EXISTS (SELECT 1 FROM pg_catalog.pg_roles WHERE rolname = 'app_worker') THEN
    GRANT SELECT, INSERT, UPDATE ON analytics.child_questions TO app_worker;
  END IF;
END $$;

INSERT INTO analytics.child_questions (
  sort_order, stage, dimension_index, kind, prompt, action_no, options, active
)
SELECT v.sort_order, v.stage, v.dimension_index, v.kind, v.prompt, v.action_no, v.options::jsonb, true
FROM (VALUES
  (1, 2, 0, 'sn', 'A organização tem por escrito sua missão ou seus objetivos?', 'Escreva a missão e de 3 a 5 objetivos, e divulgue para a equipe.', '[]'),
  (2, 2, 0, 'ck', 'Marque o que a organização faz para acompanhar resultados:', '', '[["Tem metas escritas","Escreva metas claras e mensuráveis."],["Faz reunião periódica de acompanhamento","Marque uma reunião fixa mensal para revisar resultados."],["Registra as decisões importantes","Anote as decisões importantes e quem as tomou."],["Revisa o plano a cada trimestre","Revise o plano a cada três meses."]]'),
  (3, 2, 0, 'sn', 'A organização já testou alguma ideia nova antes de adotá-la?', 'Teste ideias novas em pequena escala antes de implantar.', '[]'),
  (4, 2, 1, 'sn', 'O que a organização oferece já foi usado por pessoas de fora da equipe?', 'Peça a 5 pessoas de fora que usem e comentem o que você oferece.', '[]'),
  (5, 2, 1, 'ck', 'Marque o que existe sobre o que a organização oferece:', '', '[["Descrição escrita de como funciona","Escreva como funciona, passo a passo."],["Nome ou marca registrados","Avalie registrar o nome ou a marca."],["Cuidado com dados pessoais (LGPD)","Confira as regras da LGPD para os dados que você coleta."],["Feedback de usuários registrado","Colete e registre o feedback de quem usa."]]'),
  (6, 3, 1, 'sn', 'Mais de uma pessoa da equipe sabe realizar as tarefas principais?', 'Documente as tarefas principais e treine mais de uma pessoa em cada uma.', '[]'),
  (7, 3, 2, 'sn', 'Os processos principais estão escritos em passos?', 'Escreva os 3 processos mais importantes, com passos e responsáveis.', '[]'),
  (8, 3, 2, 'ck', 'Marque os controles que existem hoje:', '', '[["Controle de qualidade","Crie um checklist simples de qualidade."],["Controle de fornecedores ou parceiros","Liste fornecedores e parceiros e avalie-os a cada 6 meses."],["Controle de estoque ou agenda","Use uma planilha para controlar estoque ou agenda."],["Acompanhamento de prazo e custo","Anote prazo e custo de cada entrega."]]'),
  (9, 3, 2, 'sn', 'Os arquivos e dados importantes têm cópia de segurança?', 'Configure backup automático em nuvem ou em um HD externo.', '[]'),
  (10, 3, 1, 'sn', 'A organização usa ferramentas digitais (planilha, sistema ou aplicativo) para organizar o trabalho do dia a dia?', 'Adote uma ferramenta digital simples, como uma planilha compartilhada, para organizar tarefas e dados.', '[]'),
  (11, 3, 3, 'sn', 'A organização sabe quantas pessoas atende ou alcança por mês?', 'Crie um registro simples de atendimentos ou vendas mensais.', '[]'),
  (12, 4, 3, 'sn', 'A organização sabe quem são as pessoas que atende?', 'Monte um perfil básico com idade, região e necessidade, usando dados que já existem.', '[]'),
  (13, 4, 3, 'ck', 'Marque como a organização divulga o trabalho:', '', '[["Tem site ou perfil em rede social","Crie um perfil com o que a organização faz e para quem."],["Recebe indicações de quem já atendeu","Peça indicações às pessoas já atendidas."],["Tem parceiros que divulgam","Procure 2 ou 3 parceiros que atendem o mesmo público."],["Registra os contatos que recebe","Anote cada contato recebido em uma planilha."]]'),
  (14, 4, 4, 'sn', 'As entradas e saídas de dinheiro são registradas todo mês?', 'Registre entradas e saídas em uma planilha todo mês.', '[]'),
  (15, 4, 4, 'ck', 'Marque o que existe sobre o orçamento:', '', '[["Orçamento anual escrito","Monte um orçamento simples para os próximos 12 meses."],["Custo de cada serviço ou produto calculado","Calcule o custo de cada serviço ou produto."],["Lista de editais ou fontes de recurso","Liste editais, doações e financiamentos compatíveis."],["Previsão de receitas do próximo ano","Estime quanto deve entrar nos próximos 12 meses."]]'),
  (16, 4, 4, 'sn', 'A organização tem dinheiro guardado para pelo menos 3 meses de despesas?', 'Separe uma reserva mensal até cobrir 3 meses de despesas.', '[]')
) AS v(sort_order, stage, dimension_index, kind, prompt, action_no, options)
WHERE NOT EXISTS (SELECT 1 FROM analytics.child_questions);
