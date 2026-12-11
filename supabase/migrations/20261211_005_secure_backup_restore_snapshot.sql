-- Meu Púlpito: require approved access before creating a pre-restore snapshot.
-- Apply first to the isolated Supabase test project; do not apply to production until validated.

begin;

create or replace function public.create_backup_snapshot_before_restore(p_payload jsonb)
returns void
language plpgsql
security definer
set search_path = ''
as $function$
declare
  v_user_id uuid := auth.uid();
  v_email text := lower(trim(coalesce(auth.jwt() ->> 'email', '')));
  v_access_status text;
begin
  if v_user_id is null then
    raise exception 'Authentication required';
  end if;

  if p_payload is null or jsonb_typeof(p_payload) <> 'object' then
    raise exception 'Invalid backup payload';
  end if;

  if pg_column_size(p_payload) > 10485760 then
    raise exception 'Backup payload exceeds the 10 MB limit';
  end if;

  if v_email <> 'ade1000r2010@gmail.com' then
    select d.status
      into v_access_status
    from public.get_my_access_decision() as d
    limit 1;

    if coalesce(v_access_status, '') <> 'approved' then
      raise exception 'Approved access required';
    end if;
  end if;

  insert into public.user_backup_history (user_id, snapshot_reason, payload)
  values (v_user_id, 'Antes da restauração', p_payload);
end;
$function$;

revoke all on function public.create_backup_snapshot_before_restore(jsonb) from public, anon;
grant execute on function public.create_backup_snapshot_before_restore(jsonb) to authenticated;

commit;
