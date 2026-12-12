-- Meu Púlpito: compatibilidade de tipos na consulta do histórico comercial.
-- Executar somente no Supabase de TESTES.
begin;

create or replace function public.admin_list_trial_extensions()
returns table (
  log_id bigint,
  customer_name text,
  customer_email text,
  days_added integer,
  previous_trial_ends_at timestamptz,
  new_trial_ends_at timestamptz,
  changed_at timestamptz,
  administrator_email text
)
language plpgsql
security definer
set search_path = ''
as $function$
begin
  if auth.uid() is null or not exists (
    select 1 from auth.users u
    where u.id = auth.uid()
      and lower(u.email) = 'ade1000r2010@gmail.com'
  ) then
    raise exception 'Administrator required' using errcode = '42501';
  end if;

  return query
  select
    log.id::bigint,
    coalesce(ar.full_name::text, ''),
    coalesce(ar.email::text, ''),
    log.days_added::integer,
    log.previous_trial_ends_at,
    log.new_trial_ends_at,
    log.changed_at,
    coalesce(admin.email::text, '')
  from public.trial_extension_log as log
  join public.access_requests as ar on ar.id = log.access_request_id
  left join auth.users as admin on admin.id = log.changed_by
  order by log.changed_at desc, log.id desc
  limit 500;
end;
$function$;

revoke all on function public.admin_list_trial_extensions() from public, anon;
grant execute on function public.admin_list_trial_extensions() to authenticated;

commit;
