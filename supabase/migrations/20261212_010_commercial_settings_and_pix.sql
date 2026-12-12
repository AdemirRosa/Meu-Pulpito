-- MEU PÚLPITO: configurações comerciais iniciais (planos e PIX).
-- Aplicar primeiro no Supabase de TESTES. Não cria cobranças nem libera acesso automaticamente.

begin;

create table if not exists public.commercial_settings (
  id boolean primary key default true check (id),
  monthly_price numeric(10,2),
  annual_price numeric(10,2),
  lifetime_price numeric(10,2),
  pix_key text,
  pix_key_type text,
  pix_receiver_name text,
  updated_at timestamptz not null default now(),
  updated_by uuid references auth.users(id)
);

insert into public.commercial_settings (id)
values (true)
on conflict (id) do nothing;

alter table public.commercial_settings enable row level security;
revoke all on public.commercial_settings from anon, authenticated;

create or replace function public.admin_get_commercial_settings()
returns table (
  monthly_price numeric,
  annual_price numeric,
  lifetime_price numeric,
  pix_key text,
  pix_key_type text,
  pix_receiver_name text,
  updated_at timestamptz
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
  select s.monthly_price, s.annual_price, s.lifetime_price,
         s.pix_key, s.pix_key_type, s.pix_receiver_name, s.updated_at
  from public.commercial_settings s
  where s.id = true;
end;
$function$;

create or replace function public.admin_save_commercial_settings(
  p_monthly_price numeric,
  p_annual_price numeric,
  p_lifetime_price numeric,
  p_pix_key text,
  p_pix_key_type text,
  p_pix_receiver_name text
)
returns boolean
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

  if (p_monthly_price is not null and (p_monthly_price < 0 or p_monthly_price > 999999))
     or (p_annual_price is not null and (p_annual_price < 0 or p_annual_price > 999999))
     or (p_lifetime_price is not null and (p_lifetime_price < 0 or p_lifetime_price > 999999)) then
    raise exception 'Invalid plan price' using errcode = '22023';
  end if;

  if coalesce(p_pix_key_type, '') not in ('', 'cpf', 'cnpj', 'email', 'phone', 'random') then
    raise exception 'Invalid PIX key type' using errcode = '22023';
  end if;

  update public.commercial_settings
  set monthly_price = p_monthly_price,
      annual_price = p_annual_price,
      lifetime_price = p_lifetime_price,
      pix_key = nullif(trim(coalesce(p_pix_key, '')), ''),
      pix_key_type = nullif(trim(coalesce(p_pix_key_type, '')), ''),
      pix_receiver_name = nullif(trim(coalesce(p_pix_receiver_name, '')), ''),
      updated_at = now(),
      updated_by = auth.uid()
  where id = true;

  return true;
end;
$function$;

revoke all on function public.admin_get_commercial_settings() from public, anon;
revoke all on function public.admin_save_commercial_settings(numeric,numeric,numeric,text,text,text) from public, anon;
grant execute on function public.admin_get_commercial_settings() to authenticated;
grant execute on function public.admin_save_commercial_settings(numeric,numeric,numeric,text,text,text) to authenticated;

commit;
