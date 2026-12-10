-- Meu Púlpito: revogação de autorização sem apagar contas ou backups.
begin;
alter table public.access_requests drop constraint if exists access_requests_status_check;
alter table public.access_requests add constraint access_requests_status_check
  check (status in ('pending','approved','rejected','suspended','deleted'));
-- Bloquear exclusão física pela API e preservar o histórico de autorizações.
drop policy if exists "Only owner UUID can delete access requests" on public.access_requests;
revoke delete on public.access_requests from public, anon, authenticated;

-- Impedir que uma autorização excluída seja reativada por uma tela antiga.
alter policy "Only owner UUID can review access requests"
  on public.access_requests
  using (auth.uid() = 'ae970030-1d26-4f48-b2bd-c8464589d7b3'::uuid
         and status <> 'deleted')
  with check (auth.uid() = 'ae970030-1d26-4f48-b2bd-c8464589d7b3'::uuid
              and status in ('approved','rejected','suspended'));

-- Somente a RPC pode marcar deleted.
create or replace function public.exclude_user_access(target_request_id bigint)
returns boolean
language plpgsql security definer set search_path = ''
as $$
declare target_email text;
begin
  if auth.uid() is distinct from 'ae970030-1d26-4f48-b2bd-c8464589d7b3'::uuid then
    raise exception 'Administrator required' using errcode = '42501';
  end if;
  select lower(trim(email)) into target_email from public.access_requests
    where id = target_request_id and status <> 'deleted';
  if target_email is null or target_email = 'ade1000r2010@gmail.com' then
    return false;
  end if;
  update public.access_requests set status = 'deleted', reviewed_at = now(),
    reviewed_by = 'ade1000r2010@gmail.com'
    where lower(trim(email)) = target_email and status <> 'deleted';
  return found;
end;
$$;
revoke all on function public.exclude_user_access(bigint) from public, anon, authenticated;
grant execute on function public.exclude_user_access(bigint) to authenticated;
commit;
