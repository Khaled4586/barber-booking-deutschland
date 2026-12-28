create or replace function private.submit_shop_application(
  p_owner_name text,
  p_shop_name text,
  p_city text,
  p_address text,
  p_phone text
)
returns uuid
language plpgsql
security definer
set search_path = ''
as $function$
declare
  v_user_id uuid := (select auth.uid());
  v_shop_id uuid;
  v_owner_name text := nullif(btrim(p_owner_name), '');
  v_shop_name text := nullif(btrim(p_shop_name), '');
  v_city text := nullif(btrim(p_city), '');
  v_address text := nullif(btrim(p_address), '');
  v_phone text := nullif(btrim(p_phone), '');
begin
  if v_user_id is null then
    raise exception 'authentication_required' using errcode = '28000';
  end if;

  if v_owner_name is null or length(v_owner_name) > 100
     or v_shop_name is null or length(v_shop_name) > 120
     or v_city is null or length(v_city) > 100
     or v_address is null or length(v_address) > 250
     or v_phone is null or length(v_phone) < 6 or length(v_phone) > 30 then
    raise exception 'invalid_shop_application_data' using errcode = '22023';
  end if;

  if exists (select 1 from public.shops s where s.owner_user_id = v_user_id) then
    raise exception 'shop_application_exists' using errcode = '23505';
  end if;

  insert into public.profiles (id, role, display_name)
  values (v_user_id, 'shop_owner', v_owner_name)
  on conflict (id) do update
    set role = case when public.profiles.role = 'admin' then 'admin' else 'shop_owner' end,
        display_name = coalesce(nullif(public.profiles.display_name, ''), excluded.display_name);

  insert into public.shops (name, address, city, phone, owner_user_id, approval_status)
  values (v_shop_name, v_address, v_city, v_phone, v_user_id, 'pending')
  returning id into v_shop_id;

  insert into public.barbers (
    name, shop_name, city, address, phone, description, owner_user_id, shop_id, is_active
  )
  values (
    v_owner_name, v_shop_name, v_city, v_address, v_phone,
    'Shop-Antrag eingereicht. Freigabe durch die Plattform ausstehend.',
    v_user_id, v_shop_id, false
  );

  return v_shop_id;
end;
$function$;

revoke all on function private.submit_shop_application(text, text, text, text, text) from public;
revoke all on function private.submit_shop_application(text, text, text, text, text) from anon;
grant usage on schema private to authenticated;
grant execute on function private.submit_shop_application(text, text, text, text, text) to authenticated;

create or replace function public.submit_shop_application(
  p_owner_name text,
  p_shop_name text,
  p_city text,
  p_address text,
  p_phone text
)
returns uuid
language sql
security invoker
set search_path = ''
as $function$
  select private.submit_shop_application(
    p_owner_name, p_shop_name, p_city, p_address, p_phone
  );
$function$;

revoke all on function public.submit_shop_application(text, text, text, text, text) from public;
revoke all on function public.submit_shop_application(text, text, text, text, text) from anon;
revoke all on function public.submit_shop_application(text, text, text, text, text) from authenticated;
grant execute on function public.submit_shop_application(text, text, text, text, text) to authenticated;
