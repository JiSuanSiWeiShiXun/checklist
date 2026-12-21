-- PG17, run once per actual login. Check effective grants (including inherited
-- and column grants), not just ACL text or the number of RLS-enabled tables.
DO $$
DECLARE
  t text;
  rel regclass;
  auth_table boolean;
  app boolean := current_user = 'qingdan_app';
  expected_update text;
BEGIN
  IF pg_has_role(CASE WHEN app THEN 'qingdan_issuer' ELSE 'qingdan_app' END,'MEMBER') THEN
    RAISE EXCEPTION 'unexpected role membership for %', current_user;
  END IF;
  FOREACH t IN ARRAY ARRAY['users','access_tokens','locations','items','scenes','boxes','scene_items','events','requests'] LOOP
    rel := ('public.' || t)::regclass;
    auth_table := t IN ('users','access_tokens');
    IF NOT (SELECT relrowsecurity AND relforcerowsecurity FROM pg_class WHERE oid=rel)
       OR (SELECT count(*) FROM pg_policy WHERE polrelid=rel) <> 1
       OR NOT EXISTS (SELECT FROM pg_policies WHERE schemaname='public' AND tablename=t
           AND policyname='tenant' AND permissive='PERMISSIVE' AND roles='{public}' AND cmd='ALL'
           AND qual=$policy$(owner_id = (NULLIF(current_setting('app.owner_id'::text, true), ''::text))::uuid)$policy$
           AND with_check IS NULL) THEN
      RAISE EXCEPTION 'unexpected tenant policy on %', t;
    END IF;
    expected_update := CASE WHEN app AND t='events' THEN 'undone_by'
                            WHEN NOT app AND t='access_tokens' THEN 'revoked_at' END;
    IF has_table_privilege(rel,'DELETE,TRUNCATE,TRIGGER,MAINTAIN')
       OR has_any_column_privilege(rel,'REFERENCES')
       OR EXISTS (SELECT FROM pg_attribute WHERE attrelid=rel AND attnum>0 AND NOT attisdropped AND (
          has_column_privilege(rel,attnum,'SELECT') <> (app OR auth_table)
          OR has_column_privilege(rel,attnum,'INSERT') <> (app <> auth_table)
          OR has_column_privilege(rel,attnum,'UPDATE') <>
             (CASE WHEN expected_update IS NOT NULL THEN attname=expected_update ELSE app AND NOT auth_table END)
       )) THEN
      RAISE EXCEPTION 'unexpected privileges for % on %', current_user, t;
    END IF;
  END LOOP;
END $$;
