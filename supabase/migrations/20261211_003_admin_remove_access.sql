-- Meu Púlpito: remoção administrativa de autorização sem apagar dados.
-- Aplicar SOMENTE em ambiente Supabase isolado de testes após revisar.
-- Preserva contas Auth, sermões, estudos, backups e histórico; marca solicitações como deleted.

begin;

alter table public.access_requests
  drop constraint if exists access_requests_status_check;

alter table public.access_requests
  add constraint access_requests_status_check
  check (status in ('pending', 'approved', 'rejected', 'suspended', 'deleted'));

-- Não permitir exclusão física de solicitações pela API.
revoke delete on table public.access_requests from public, anon, authenticated;

create or replace function public.exclude_user_access(target_request_id bigint)
returns boolean
language plpgsql
security definer
set search_path = ''
as $function$
declare
  target_email text;
begin
  if auth.uid() is distinct from (
    select u.id
    from auth.users as u
    where lower(u.email) = 'ade1000r2010@gmail.com'
    order by u.created_at
    limit 1
  ) then
    raise exception 'Administrator required' using errcode = '42501';
  end if;

  select lower(trim(ar.email))
    into target_email
  from public.access_requests as ar
  where ar.id = target_request_id
    and ar.status <> 'deleted';

  if target_email is null
     or target_email = 'ade1000r2010@gmail.com' then
    return false;
  end if;

  update public.access_requests as ar
     set status = 'deleted',
         reviewed_at = now(),
         reviewed_by = 'ade1000r2010@gmail.com'
   where lower(trim(ar.email)) = target_email
     and ar.status <> 'deleted';

  return found;
end;
$function$;

revoke all on function public.exclude_user_access(bigint) from public, anon, authenticated;
grant execute on function public.exclude_user_access(bigint) to authenticated;

commit;
