-- Preserve the current device data in the user's version history before restoring an older version.
create or replace function public.create_backup_snapshot_before_restore(p_payload jsonb)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  v_user_id uuid := auth.uid();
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

  insert into public.user_backup_history (user_id, snapshot_reason, payload)
  values (v_user_id, 'Antes da restauração', p_payload);
end;
$$;

revoke all on function public.create_backup_snapshot_before_restore(jsonb) from public;
revoke all on function public.create_backup_snapshot_before_restore(jsonb) from anon;
grant execute on function public.create_backup_snapshot_before_restore(jsonb) to authenticated;
