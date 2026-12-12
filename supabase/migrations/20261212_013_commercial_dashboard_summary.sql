-- MEU PÚLPITO: indicadores consolidados do painel financeiro.
-- Executar no Supabase de TESTES após a migração 012.

begin;

create or replace function public.admin_get_commercial_summary()
returns table (
  confirmed_revenue numeric,
  confirmed_count bigint,
  pending_count bigint,
  cancelled_count bigint,
  monthly_confirmed_count bigint,
  annual_confirmed_count bigint,
  lifetime_confirmed_count bigint
)
language plpgsql
security definer
set search_path = ''
as $function$
begin
  if auth.uid() is null or not exists (
    select 1 from auth.users u
    where u.id = auth.uid() and lower(u.email) = 'ade1000r2010@gmail.com'
  ) then
    raise exception 'Administrator required' using errcode = '42501';
  end if;

  return query
  select
    coalesce(sum(p.amount) filter (where p.status = 'confirmed'), 0)::numeric,
    count(*) filter (where p.status = 'confirmed'),
    count(*) filter (where p.status = 'pending'),
    count(*) filter (where p.status = 'cancelled'),
    count(*) filter (where p.status = 'confirmed' and p.plan_type = 'monthly'),
    count(*) filter (where p.status = 'confirmed' and p.plan_type = 'annual'),
    count(*) filter (where p.status = 'confirmed' and p.plan_type = 'lifetime')
  from public.commercial_payments p;
end;
$function$;

revoke all on function public.admin_get_commercial_summary() from public, anon;
grant execute on function public.admin_get_commercial_summary() to authenticated;

commit;
