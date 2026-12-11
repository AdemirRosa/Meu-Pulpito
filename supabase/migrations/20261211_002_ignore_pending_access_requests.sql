-- Meu Púlpito: decisões de acesso não podem ser sobrescritas por novos pedidos pendentes.
-- Aplicar primeiro SOMENTE em banco isolado de testes.
-- Não altera nem apaga solicitações ou backups existentes.

begin;

-- Retorna somente a decisão administrativa mais recente do usuário autenticado.
-- Pedidos pendentes posteriores não substituem aprovações/rejeições/suspensões.
create or replace function public.get_my_access_decision()
returns table(status text, full_name text)
language plpgsql
security definer
set search_path = ''
as $function$
declare
  current_email text := lower(trim(coalesce(auth.jwt() ->> 'email', '')));
begin
  if auth.uid() is null or current_email = '' then
    return;
  end if;

  return query
  select ar.status, ar.full_name
  from public.access_requests as ar
  where lower(trim(ar.email)) = current_email
    and ar.status in ('approved', 'rejected', 'suspended', 'deleted')
  order by coalesce(ar.reviewed_at, ar.created_at) desc,
           ar.created_at desc,
           ar.id desc
  limit 1;

  if not found then
    return query
    select ar.status, ar.full_name
    from public.access_requests as ar
    where lower(trim(ar.email)) = current_email
      and ar.status = 'pending'
    order by ar.created_at desc, ar.id desc
    limit 1;
  end if;
end;
$function$;

revoke all on function public.get_my_access_decision() from public, anon;
grant execute on function public.get_my_access_decision() to authenticated;

-- As políticas consultam a decisão administrativa, ignorando novos pedidos pendentes.
drop policy if exists "Approved users can read their own backup" on public.user_backups;
create policy "Approved users can read their own backup"
  on public.user_backups for select
  to authenticated
  using (
    auth.uid() = user_id
    and (
      lower(coalesce(auth.jwt() ->> 'email', '')) = 'ade1000r2010@gmail.com'
      or coalesce((select d.status from public.get_my_access_decision() as d limit 1), '') = 'approved'
    )
  );

drop policy if exists "Approved users can insert their own backup" on public.user_backups;
create policy "Approved users can insert their own backup"
  on public.user_backups for insert
  to authenticated
  with check (
    auth.uid() = user_id
    and (
      lower(coalesce(auth.jwt() ->> 'email', '')) = 'ade1000r2010@gmail.com'
      or coalesce((select d.status from public.get_my_access_decision() as d limit 1), '') = 'approved'
    )
  );

drop policy if exists "Approved users can update their own backup" on public.user_backups;
create policy "Approved users can update their own backup"
  on public.user_backups for update
  to authenticated
  using (
    auth.uid() = user_id
    and (
      lower(coalesce(auth.jwt() ->> 'email', '')) = 'ade1000r2010@gmail.com'
      or coalesce((select d.status from public.get_my_access_decision() as d limit 1), '') = 'approved'
    )
  )
  with check (
    auth.uid() = user_id
    and (
      lower(coalesce(auth.jwt() ->> 'email', '')) = 'ade1000r2010@gmail.com'
      or coalesce((select d.status from public.get_my_access_decision() as d limit 1), '') = 'approved'
    )
  );

drop policy if exists "Approved users can read their own backup history" on public.user_backup_history;
create policy "Approved users can read their own backup history"
  on public.user_backup_history for select
  to authenticated
  using (
    auth.uid() = user_id
    and (
      lower(coalesce(auth.jwt() ->> 'email', '')) = 'ade1000r2010@gmail.com'
      or coalesce((select d.status from public.get_my_access_decision() as d limit 1), '') = 'approved'
    )
  );

-- Backup diário usa a mesma fonte de decisão das políticas RLS.
create or replace function public.create_daily_user_backup_snapshot()
returns void
language plpgsql
security definer
set search_path = ''
as $function$
declare
  current_user_id uuid := auth.uid();
  current_email text := lower(coalesce(auth.jwt() ->> 'email', ''));
  current_access_status text;
  current_payload jsonb;
  last_snapshot timestamptz;
begin
  if current_user_id is null then
    raise exception 'Authentication required';
  end if;

  select d.status
    into current_access_status
  from public.get_my_access_decision() as d
  limit 1;

  if current_email <> 'ade1000r2010@gmail.com'
     and coalesce(current_access_status, '') <> 'approved' then
    raise exception 'Approved access required';
  end if;

  select ub.payload into current_payload
  from public.user_backups as ub
  where ub.user_id = current_user_id;

  if current_payload is null then
    return;
  end if;

  select max(h.created_at) into last_snapshot
  from public.user_backup_history as h
  where h.user_id = current_user_id
    and h.snapshot_reason = 'Backup diário';

  if last_snapshot is null or last_snapshot < now() - interval '24 hours' then
    insert into public.user_backup_history (user_id, payload, snapshot_reason)
    values (current_user_id, current_payload, 'Backup diário');

    delete from public.user_backup_history as h
    where h.user_id = current_user_id
      and h.id not in (
        select h2.id
        from public.user_backup_history as h2
        where h2.user_id = current_user_id
        order by h2.created_at desc, h2.id desc
        limit 30
      );
  end if;
end;
$function$;

revoke all on function public.create_daily_user_backup_snapshot() from public, anon;
grant execute on function public.create_daily_user_backup_snapshot() to authenticated;

commit;
