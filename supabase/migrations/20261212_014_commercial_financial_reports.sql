-- MEU PÚLPITO: consulta completa para relatórios financeiros por ano e mês.
-- Executar no Supabase de TESTES após a migração 012.

begin;

create or replace function public.admin_commercial_report(
  p_year integer default null,
  p_month integer default null
)
returns table (
  payment_id bigint,
  access_request_id bigint,
  customer_name text,
  customer_email text,
  plan_type text,
  amount numeric,
  payment_method text,
  status text,
  notes text,
  created_at timestamptz,
  confirmed_at timestamptz,
  report_date date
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

  if p_month is not null and (p_month < 1 or p_month > 12) then
    raise exception 'Invalid month' using errcode = '22023';
  end if;

  return query
  select p.id, p.access_request_id, p.customer_name, p.customer_email,
         p.plan_type, p.amount, p.payment_method, p.status, p.notes,
         p.created_at, p.confirmed_at,
         coalesce(p.confirmed_at, p.created_at)::date
  from public.commercial_payments p
  where (p_year is null or extract(year from coalesce(p.confirmed_at, p.created_at))::integer = p_year)
    and (p_month is null or extract(month from coalesce(p.confirmed_at, p.created_at))::integer = p_month)
  order by coalesce(p.confirmed_at, p.created_at) desc, p.id desc;
end;
$function$;

revoke all on function public.admin_commercial_report(integer,integer) from public, anon;
grant execute on function public.admin_commercial_report(integer,integer) to authenticated;

commit;
