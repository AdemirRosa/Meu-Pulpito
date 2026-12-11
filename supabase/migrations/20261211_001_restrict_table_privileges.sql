-- Meu Púlpito: least-privilege table grants
-- Branch: correcao-seguranca
-- Purpose: remove excessive table-level privileges from anon/authenticated.
-- IMPORTANT: this migration is for an isolated test database first.
-- Do NOT run against the official Supabase project until reviewed and approved.
-- Existing rows, policies, triggers, functions, and service_role grants are not modified.

begin;

-- Remove broad and unnecessary grants, including TRUNCATE, REFERENCES,
-- TRIGGER and MAINTAIN. RLS does not protect TRUNCATE.
revoke all privileges on table
  public.access_requests,
  public.user_backups,
  public.user_backup_history
from anon, authenticated, public;

-- Public access-request form: allow INSERT only for anon.
grant insert on table public.access_requests to anon;

-- Authenticated users can submit/read their own request; the RLS policies
-- restrict row visibility and updates to the administrator policy.
grant select, insert, update
  on table public.access_requests
  to authenticated;

-- Backup payload: authenticated users receive only the operations needed
-- by the app. RLS policies continue to restrict rows by user and approval.
grant select, insert, update
  on table public.user_backups
  to authenticated;

-- Backup history is read-only through the client API.
-- SECURITY DEFINER trigger functions maintain history internally.
grant select
  on table public.user_backup_history
  to authenticated;

-- Fail the migration if the resulting privileges are not least-privilege.
do $$
begin
  if has_table_privilege('anon', 'public.access_requests', 'TRUNCATE')
     or has_table_privilege('authenticated', 'public.access_requests', 'TRUNCATE')
     or has_table_privilege('anon', 'public.user_backups', 'TRUNCATE')
     or has_table_privilege('authenticated', 'public.user_backups', 'TRUNCATE')
     or has_table_privilege('anon', 'public.user_backup_history', 'TRUNCATE')
     or has_table_privilege('authenticated', 'public.user_backup_history', 'TRUNCATE') then
    raise exception 'Unexpected TRUNCATE privilege remains';
  end if;

  if has_table_privilege('anon', 'public.access_requests', 'INSERT') is not true then
    raise exception 'anon must retain INSERT on access_requests';
  end if;

  if has_table_privilege('authenticated', 'public.access_requests', 'SELECT') is not true
     or has_table_privilege('authenticated', 'public.access_requests', 'INSERT') is not true
     or has_table_privilege('authenticated', 'public.access_requests', 'UPDATE') is not true then
    raise exception 'authenticated is missing required access_requests privileges';
  end if;

  if has_table_privilege('authenticated', 'public.user_backups', 'SELECT') is not true
     or has_table_privilege('authenticated', 'public.user_backups', 'INSERT') is not true
     or has_table_privilege('authenticated', 'public.user_backups', 'UPDATE') is not true then
    raise exception 'authenticated is missing required user_backups privileges';
  end if;

  if has_table_privilege('authenticated', 'public.user_backup_history', 'SELECT') is not true then
    raise exception 'authenticated is missing SELECT on user_backup_history';
  end if;

  if has_table_privilege('anon', 'public.user_backups', 'SELECT')
     or has_table_privilege('anon', 'public.user_backups', 'INSERT')
     or has_table_privilege('anon', 'public.user_backups', 'UPDATE')
     or has_table_privilege('anon', 'public.user_backup_history', 'SELECT')
     or has_table_privilege('anon', 'public.user_backup_history', 'INSERT')
     or has_table_privilege('anon', 'public.user_backup_history', 'UPDATE') then
    raise exception 'anon has unexpected backup/history privileges';
  end if;
end;
$$;

commit;
