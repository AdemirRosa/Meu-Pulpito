-- Meu Púlpito: aprovação com início de teste e leitura de vencimento.
-- Aplicar SOMENTE no Supabase TESTE depois da revisão.
begin;

create or replace function public.get_my_access_decision()
returns table(status text, full_name text)
language plpgsql
security definer
set search_path = ''
as $function$
declare
  current_email text := lower(trim(coalesce(auth.jwt() ->> 'email', '')));
begin
  if auth.uid() is null or current_email = '' then return; end if;

  return query
  select
    case
      when ar.status = 'approved'
       and ar.trial_ends_at is not null
       and ar.trial_ends_at <= now()
      then 'suspended'
      else ar.status
    end,
    ar.full_name
  from public.access_requests ar
  where lower(trim(ar.email)) = current_email
    and ar.status in ('approved', 'rejected', 'suspended', 'deleted')
  order by coalesce(ar.reviewed_at, ar.created_at) desc, ar.created_at desc, ar.id desc
  limit 1;

  if not found then
    return query
    select ar.status, ar.full_name
    from public.access_requests ar
    where lower(trim(ar.email)) = current_email
      and ar.status = 'pending'
    order by ar.created_at desc, ar.id desc
    limit 1;
  end if;
end;
$function$;

revoke all on function public.get_my_access_decision() from public, anon;
grant execute on function public.get_my_access_decision() to authenticated;

create or replace function public.admin_review_access_request(
  target_request_id bigint,
  new_status text
)
returns boolean
language plpgsql
security definer
set search_path = ''
as $function$
declare
  admin_id uuid := auth.uid();
  target_email text;
  current_status text;
begin
  if admin_id is null or not exists (
    select 1 from auth.users u
    where u.id = admin_id and lower(u.email) = 'ade1000r2010@gmail.com'
  ) then
    raise exception 'Administrator required' using errcode = '42501';
  end if;

  if new_status not in ('approved', 'rejected', 'suspended') then
    raise exception 'Invalid status';
  end if;

  select ar.email, ar.status into target_email, current_status
  from public.access_requests ar
  where ar.id = target_request_id and ar.status <> 'deleted'
  for update;

  if target_email is null then return false; end if;

  update public.access_requests
  set status = new_status,
      reviewed_at = now(),
      reviewed_by = 'ade1000r2010@gmail.com',
      trial_ends_at = case
        when new_status = 'approved' and current_status = 'pending'
          then now() + interval '7 days'
        else trial_ends_at
      end,
      trial_days_granted = case
        when new_status = 'approved' and current_status = 'pending'
          then 7
        else trial_days_granted
      end
  where id = target_request_id;

  return true;
end;
$function$;

revoke all on function public.admin_review_access_request(bigint, text) from public, anon;
grant execute on function public.admin_review_access_request(bigint, text) to authenticated;

commit;
