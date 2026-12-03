-- A stand-in for core's core_enqueue_job: tests read the jobs a procedure queued from
-- test_core_jobs, in the organisation's scope, the way core's queue keys them.
CREATE TABLE test_core_jobs (
  id serial PRIMARY KEY, org_id text NOT NULL, name text NOT NULL, payload jsonb, dedupe_key text
);
SELECT core_enable_tenant_rls('test_core_jobs');
GRANT SELECT ON test_core_jobs TO PUBLIC;
CREATE OR REPLACE FUNCTION core_enqueue_job(
  p_org_id text, p_name text, p_payload jsonb DEFAULT '{}'::jsonb,
  p_run_at timestamptz DEFAULT NULL, p_dedupe_key text DEFAULT NULL
) RETURNS uuid LANGUAGE plpgsql SECURITY DEFINER AS $$
BEGIN
  IF p_org_id IS DISTINCT FROM current_setting('app.org_id', true) THEN
    RAISE EXCEPTION 'core_enqueue_job: not the organisation in scope';
  END IF;
  IF p_dedupe_key IS NOT NULL AND EXISTS (
    SELECT 1 FROM test_core_jobs WHERE org_id = p_org_id AND name = p_name AND dedupe_key = p_dedupe_key
  ) THEN
    RETURN NULL;
  END IF;
  INSERT INTO test_core_jobs (org_id, name, payload, dedupe_key) VALUES (p_org_id, p_name, p_payload, p_dedupe_key);
  RETURN gen_random_uuid();
END $$;
