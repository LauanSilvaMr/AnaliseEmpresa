SET search_path=pg_catalog;
INSERT INTO workflow.profile_field(key,max_length,min_length,required) VALUES('summaryMode',20,0,false);
UPDATE workflow.profile_field SET required=false WHERE key='summary';
DO $$ DECLARE definition text;BEGIN
 SELECT pg_get_functiondef('workflow.patch_company(uuid,jsonb,integer,uuid)'::regprocedure) INTO definition;
 definition:=replace(definition,'BEGIN','BEGIN
 IF patch IS NULL OR jsonb_typeof(patch)<>''object'' OR patch=''{}''::jsonb THEN RAISE EXCEPTION ''INVALID_PROFILE'' USING ERRCODE=''23514''; END IF;
 FOR k IN SELECT jsonb_object_keys(patch) LOOP
  IF NOT identity.field_allowed(sid,''PROFILE'',sid,k,''write'') OR NOT identity.field_allowed(sid,''PROFILE'',sid,k,''read'') THEN RAISE EXCEPTION ''FORBIDDEN'' USING ERRCODE=''42501''; END IF;
 END LOOP;
 IF patch ? ''summaryMode'' AND patch->>''summaryMode'' NOT IN (''DESCRIBED'',''OMITTED'') THEN RAISE EXCEPTION ''INVALID_PROFILE'' USING ERRCODE=''23514''; END IF;
 IF patch ?| ARRAY[''summary'',''summaryMode''] THEN
  IF coalesce((workflow.profile_data(sid)||patch)->>''summary'','''')='''' AND coalesce((workflow.profile_data(sid)||patch)->>''summaryMode'','''')<>''OMITTED'' THEN RAISE EXCEPTION ''DESCRIPTION_CHOICE_REQUIRED'' USING ERRCODE=''23514''; END IF;
  IF (workflow.profile_data(sid)||patch)->>''summaryMode''=''OMITTED'' AND coalesce((workflow.profile_data(sid)||patch)->>''summary'','''')<>'''' THEN RAISE EXCEPTION ''DESCRIPTION_CHOICE_REQUIRED'' USING ERRCODE=''23514''; END IF;
 END IF;');
 definition:=replace(definition,'INSERT INTO workflow.profile_history','UPDATE adtis.startup_legal_identity SET profile=profile||(patch-ARRAY[''name'',''city'',''sector'']) WHERE startup_id=sid;
 INSERT INTO workflow.profile_history');
 EXECUTE definition;
END $$;
INSERT INTO adtis.schema_migration(version) VALUES('037_optional_company_description');
