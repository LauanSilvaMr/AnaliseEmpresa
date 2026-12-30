SET search_path=pg_catalog;

-- Expose only the fields used in search, under the same scope as the opportunity API.
CREATE FUNCTION workflow.search_opportunities(terms text[], max_rows integer)
RETURNS TABLE(id uuid,startup_id uuid,title text)
LANGUAGE sql STABLE SECURITY DEFINER SET search_path=pg_catalog,pg_temp AS $$
 WITH authorized_companies AS MATERIALIZED (
  SELECT s.id
  FROM adtis.startup s
  WHERE identity.context()='INTERNAL'
    AND s.archived_at IS NULL AND s.deleted_at IS NULL
    AND identity.can_startup('startup.read',s.id)
    AND identity.can_startup('workflow.read',s.id)
 )
 SELECT o.id,o.startup_id,o.title
 FROM workflow.company_opportunity o
 JOIN authorized_companies s ON s.id=o.startup_id
 WHERE cardinality(terms) BETWEEN 1 AND 8 AND NOT EXISTS (
  SELECT 1 FROM unnest(terms) AS t(term)
  WHERE t.term IS NULL OR t.term=''
     OR strpos(translate(lower(concat_ws(' ',o.title,o.id::text)),
                        'áàâãäéèêëíìîïóòôõöúùûüçñ','aaaaaeeeeiiiiooooouuuucn'),t.term)=0
 )
 ORDER BY lower(o.title),o.id
 LIMIT least(greatest(coalesce(max_rows,0),0),10051)
$$;

REVOKE ALL ON FUNCTION workflow.search_opportunities(text[],integer) FROM PUBLIC,app_api,app_auth,app_worker;
GRANT EXECUTE ON FUNCTION workflow.search_opportunities(text[],integer) TO app_api;

INSERT INTO adtis.schema_migration(version) VALUES('058_scoped_opportunity_search');
