SET search_path=pg_catalog;
-- Metodologia DISEC — Meta 4: os pesos dos pilares deixam de ser fixos em 40/40/20 e passam a ser
-- editáveis pelo administrador, desde que somem 100 (critério de aceite 4). Toda nova versão de
-- metodologia precisa usar o modelo Meta 4 (escala 1 a 5); o modelo antigo não pode mais ser ativado.
-- Não altera nem apaga versões existentes (disec_method é imutável) nem avaliações.
CREATE OR REPLACE FUNCTION workflow.guard_institutional_weights() RETURNS trigger LANGUAGE plpgsql SET search_path=pg_catalog,pg_temp AS $$
DECLARE w jsonb := NEW.config->'weights';
BEGIN
 IF identity.legacy_mode() THEN RETURN NEW; END IF;
 IF NEW.config->>'model' IS DISTINCT FROM 'meta4' THEN RAISE EXCEPTION 'DISEC_META4_REQUIRED' USING ERRCODE='23514'; END IF;
 IF jsonb_typeof(w)<>'object'
  OR jsonb_typeof(w->'maturity')<>'number' OR jsonb_typeof(w->'alignment')<>'number' OR jsonb_typeof(w->'readiness')<>'number'
  OR (w->>'maturity')::numeric<0 OR (w->>'alignment')::numeric<0 OR (w->>'readiness')::numeric<0
  OR abs((w->>'maturity')::numeric+(w->>'alignment')::numeric+(w->>'readiness')::numeric-100)>0.00000001
 THEN RAISE EXCEPTION 'DISEC_WEIGHTS_REQUIRED' USING ERRCODE='23514'; END IF;
 RETURN NEW;
END $$;
INSERT INTO adtis.schema_migration(version) VALUES('098_disec_meta4_weights');
