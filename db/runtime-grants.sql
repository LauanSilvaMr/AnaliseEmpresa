SET search_path=pg_catalog;
REVOKE ALL ON ALL FUNCTIONS IN SCHEMA adtis,identity,captacao,workflow FROM PUBLIC,app_api,app_auth,app_worker;
DO $$ DECLARE entry record; BEGIN
 FOR entry IN SELECT p.oid::regprocedure signature FROM pg_proc p JOIN pg_namespace n ON n.oid=p.pronamespace WHERE n.nspname='adtis' AND p.proname=ANY(ARRAY['actor_id','actor_role','can_edit','startup_in_vault','startup_vault_date','startup_storage_state','startup_identity_reserved','permanently_delete_startup','valid_criteria_items','valid_legal_document']) LOOP EXECUTE format('GRANT EXECUTE ON FUNCTION %s TO app_api',entry.signature); END LOOP;
END $$;
GRANT USAGE ON SCHEMA adtis TO app_auth;
GRANT USAGE ON SCHEMA identity TO app_auth;
DO $$ BEGIN
 IF to_regprocedure('identity.mfa_context(text)') IS NOT NULL THEN
  GRANT EXECUTE ON FUNCTION identity.mfa_context(text),identity.mfa_password_confirm(text,text),identity.mfa_begin(text,text,text),identity.mfa_failure(text),identity.mfa_finish(text,text,bigint,text,text[],uuid),identity.mfa_recover(text,text,text[],uuid) TO app_auth;
  GRANT EXECUTE ON FUNCTION identity.reset_mfa(text,text,uuid) TO app_api;
 END IF;
END $$;
GRANT EXECUTE ON FUNCTION adtis.auth_credential(text),adtis.auth_create_session(text,text,text),adtis.auth_session(text),adtis.auth_revoke_session(text),adtis.auth_confirm_recent_session(text,text),adtis.auth_login_gate(text),adtis.auth_record_login_result(text,boolean) TO app_auth;
GRANT EXECUTE ON FUNCTION identity.actor(),identity.context(),identity.can(text,uuid),identity.can_analysis(text,uuid),identity.integrated_create(),identity.recent(),identity.require_permission(text,uuid),identity.snapshot(),identity.select_context(text,uuid,uuid),identity.set_state(text,text,bigint,text,uuid),identity.grant_role(text,text,text[],text,uuid,uuid,timestamptz,uuid),identity.revoke_assignment(uuid,uuid),identity.accounts(integer),identity.security_event(text,text,uuid),captacao.can_submission(uuid,boolean),workflow.can_plan(uuid,boolean) TO app_api;
REVOKE ALL ON adtis.admin_credential,adtis.admin_session FROM app_api,app_auth;
REVOKE ALL ON ALL TABLES IN SCHEMA identity FROM app_api,app_auth;

GRANT EXECUTE ON FUNCTION identity.issue_access(text,text,text,text,text,jsonb,uuid,uuid),identity.attach_email_verification(text,text,text,text,text,integer,integer,uuid),identity.verify_email(text,text,text,uuid),identity.access_info(text),identity.accept_access(text,text,text,text,uuid),identity.attach_activation_phrase(text,text,timestamptz,uuid),identity.verify_activation_phrase(text,text,uuid),identity.set_invitation_expiration(text,timestamptz,uuid),identity.invitation_admin_context(uuid,text),identity.replace_activation_phrase(uuid,text,timestamptz,uuid),identity.revoke_activation_phrase(uuid,uuid) TO app_api;

GRANT EXECUTE ON FUNCTION identity.can_startup(text,uuid) TO app_api;

DO $$ DECLARE entry record; BEGIN
 FOR entry IN SELECT p.oid::regprocedure signature FROM pg_proc p JOIN pg_namespace n ON n.oid=p.pronamespace WHERE
 (n.nspname='identity' AND p.proname=ANY(ARRAY['registration_complement_view','request_registration_complement','cancel_registration_complement','reply_registration_complement','own_registration_status','registration_metrics','start_inline_registration','complete_registration','resend_registration','request_verified_registration','registrations','review_registration','account_sessions','assist_recovery','field_allowed','field_delegation_startup','check_field_revocation','delegate_fields','field_delegations','revoke_field_delegation','permission_groups','save_permission_group','transfer_portfolio','company_people','edit_account','manage_account_access','account_audit','security_history','manages_account','can_read_catalog','ranking_source','latest_criteria','legacy_mode','require_any_permission','cached_response','revoke_sessions','bind_principal','change_membership','manage_team','team_list','account_page','invitation_list','invitation_operation','revoke_collaborator','record_resend_event','company_members','assign_evaluator','assign_reviewer']))
 OR (n.nspname='workflow' AND p.proname=ANY(ARRAY['require_field_context','set_mentor_availability','company_view','enterprise_evaluation_stage','institution_settings_view','save_institution_settings','registry_integration_enabled','integration_management_view','save_registry_integration','patch_company','transition','approve_document_validity','renew_document','change_route','can_notification','mark_notification','publish_result','update_company','assignee_allowed','can_read_mentors','company_manager','can_task','request_reevaluation','update_plan_details','record_goal','update_goal','record_mentor','schedule_meeting','complete_meeting','refresh_deadlines','list_company_messages','post_company_message','list_company_opportunities','company_opportunity_page','search_opportunities','edit_opportunity_details','company_intelligence','intelligence_portfolio','intelligence_owners','partner_directory','save_institutional_partner','link_institutional_partner','intelligence_insights','intelligence_export','opportunity_context','save_opportunity_reference','save_company_intelligence','create_company_opportunity','change_company_opportunity','company_engagement']))
 OR (n.nspname='captacao' AND p.proname=ANY(ARRAY['upload_question','field_view','field_resources','patch_fields','can_attachment','register_attachment','form_view','register_prospect','start_institutional_registration','can_respond','start_prospect','save_prospect','may_read_publication','may_read_version','version_published','finish_admission','create_campaign','can_process','assign_process','advance_process','schedule_interview','complete_interview','decide','prospect_status','add_supplement','register_task_attachment','register_supplement_attachment','receive_child_packet','child_analytics','child_live','child_diagnostic_page','child_diagnostic_detail','child_opportunity_owners','child_opportunity_company_search','child_opportunity_view','child_opportunity_rollup','update_child_opportunity']))
 LOOP EXECUTE format('GRANT EXECUTE ON FUNCTION %s TO app_api',entry.signature); END LOOP;
END $$;

-- Background jobs have a separate, bounded identity without business-table access.
GRANT USAGE ON SCHEMA identity,workflow TO app_worker;
DO $$ DECLARE entry record;BEGIN
 FOR entry IN SELECT p.oid::regprocedure signature FROM pg_proc p JOIN pg_namespace n ON n.oid=p.pronamespace WHERE (n.nspname='identity' AND p.proname IN ('claim_delivery','finish_delivery','record_delivery_worker','settle_delivery','fail_delivery')) OR (n.nspname='workflow' AND p.proname='process_deadlines') OR (n.nspname='captacao' AND p.proname='prune_idle_child_telemetry') LOOP EXECUTE format('GRANT EXECUTE ON FUNCTION %s TO app_worker',entry.signature);END LOOP;
END $$;
REVOKE ALL ON ALL TABLES IN SCHEMA identity,workflow,captacao,adtis FROM app_worker;
