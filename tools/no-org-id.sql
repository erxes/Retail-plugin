-- The plugin's tables without org_id, each with the reason; tools/check-rls.sql
-- reads them. A tenant_key names the column the table's tenant policy keys on
-- (core_enable_tenant_rls's second argument).
insert into no_org_id (table_name, tenant_key, reason) values
  ('retail_pos_setup_codes', null,
   'Maps the hash of a code a till sets up with to its organisation and POS: the device names no organisation yet, so this is read before withOrg.'),
  ('retail_pos_tokens', null,
   'Retired, read by nothing: the hash of the one token each place''s hub had, before each till got its own.');
