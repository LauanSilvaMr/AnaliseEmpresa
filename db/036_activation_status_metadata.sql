SET search_path=pg_catalog;
ALTER FUNCTION identity.access_info(text) RENAME TO access_info_035;
CREATE FUNCTION identity.access_info(digest_value text) RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path=pg_catalog,pg_temp AS $$
DECLARE info jsonb;t identity.access_token;
BEGIN
 info:=identity.access_info_035(digest_value);
 SELECT * INTO t FROM identity.access_token WHERE digest=digest_value;
 RETURN info||jsonb_build_object('approvalRequired',t.purpose='INVITE' AND t.template ? 'role' AND (t.template->>'activationPolicy'='ADMIN_APPROVAL' OR coalesce((t.template->>'additionalVerification')::boolean,false)), 'accessStartsAt',t.template->'startsAt');
END $$;
ALTER FUNCTION identity.account_page(integer,text,text) RENAME TO account_page_035;
CREATE FUNCTION identity.account_page(max_rows integer,after_id text,search_term text) RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path=pg_catalog,pg_temp AS $$
DECLARE page jsonb;
BEGIN
 page:=identity.account_page_035(max_rows,after_id,search_term);
 RETURN jsonb_set(page,'{items}',coalesce((SELECT jsonb_agg(item||jsonb_build_object('activationPending',EXISTS(SELECT 1 FROM identity.account_state s JOIN adtis.app_user u ON u.id=s.user_id WHERE s.user_id=item->>'id' AND NOT u.active AND s.state='SUSPENDED' AND s.reason='Aguardando verificação administrativa'))) FROM jsonb_array_elements(page->'items') item),'[]'::jsonb));
END $$;
ALTER FUNCTION identity.invitation_list() RENAME TO invitation_list_035;
CREATE FUNCTION identity.invitation_list() RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path=pg_catalog,pg_temp AS $$
DECLARE items jsonb;
BEGIN
 items:=identity.invitation_list_035();
 RETURN coalesce((SELECT jsonb_agg(item||jsonb_build_object('activationState',CASE WHEN item->>'consumed_at' IS NULL THEN 'INVITED' ELSE coalesce((SELECT CASE WHEN NOT u.active AND s.reason='Aguardando verificação administrativa' THEN 'PENDING_APPROVAL' WHEN NOT u.active THEN 'SUSPENDED' WHEN a.expires_at<=now() THEN 'EXPIRED' WHEN a.starts_at>now() THEN 'WAITING_START' ELSE 'ACTIVE' END FROM identity.principal p JOIN adtis.app_user u ON u.id=p.user_id LEFT JOIN identity.account_state s ON s.user_id=u.id LEFT JOIN identity.account_access a ON a.user_id=u.id WHERE p.login=item->>'login'),'SUSPENDED') END)) FROM jsonb_array_elements(items) item),'[]'::jsonb);
END $$;
REVOKE ALL ON ALL FUNCTIONS IN SCHEMA identity FROM PUBLIC,app_api,app_auth,app_worker;
INSERT INTO adtis.schema_migration(version) VALUES('036_activation_status_metadata');
