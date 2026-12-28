create or replace function private.guard_marketplace_security_fields()
returns trigger
language plpgsql
security definer
set search_path = ''
as $function$
begin
  if (select auth.uid()) is null or private.is_platform_admin() then
    return new;
  end if;

  if tg_table_name = 'profiles' then
    if new.role is distinct from old.role
       and not (
         new.role = 'shop_owner'
         and exists (
           select 1
           from public.shops s
           where s.owner_user_id = (select auth.uid())
             and s.approval_status = 'pending'
         )
       ) then
      raise exception 'Profile roles can only be changed by platform administrators or the validated shop application flow'
        using errcode = '42501';
    end if;
  elsif tg_table_name = 'shops' then
    if new.approval_status is distinct from old.approval_status then
      raise exception 'Shop approval status can only be changed by platform administrators'
        using errcode = '42501';
    end if;
    if new.owner_user_id is distinct from old.owner_user_id then
      raise exception 'Shop ownership cannot be transferred through this operation'
        using errcode = '42501';
    end if;
  elsif tg_table_name = 'barbers' then
    if new.is_active is distinct from old.is_active then
      raise exception 'Barber activation can only be changed by platform administrators'
        using errcode = '42501';
    end if;
    if new.owner_user_id is distinct from old.owner_user_id
       or new.shop_id is distinct from old.shop_id then
      raise exception 'Barber ownership and shop assignment cannot be changed by the owner'
        using errcode = '42501';
    end if;
  elsif tg_table_name = 'appointments' then
    if new.customer_id is distinct from old.customer_id
       or new.barber_id is distinct from old.barber_id
       or new.service_id is distinct from old.service_id
       or new.appointment_time is distinct from old.appointment_time then
      raise exception 'Appointment identity and time cannot be changed by customers or shop owners'
        using errcode = '42501';
    end if;
  end if;

  return new;
end;
$function$;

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

  if exists (
    select 1 from public.shops s where s.owner_user_id = v_user_id
  ) then
    raise exception 'shop_application_exists' using errcode = '23505';
  end if;

  -- Create the pending shop first so the profile guard can verify that
  -- a shop-owner role transition belongs to this validated application.
  insert into public.shops (name, address, city, phone, owner_user_id, approval_status)
  values (v_shop_name, v_address, v_city, v_phone, v_user_id, 'pending')
  returning id into v_shop_id;

  insert into public.profiles (id, role, display_name)
  values (v_user_id, 'shop_owner', v_owner_name)
  on conflict (id) do update
    set role = case
          when public.profiles.role = 'admin' then 'admin'
          else 'shop_owner'
        end,
        display_name = coalesce(nullif(public.profiles.display_name, ''), excluded.display_name);

  insert into public.barbers (
    name, shop_name, city, address, phone, description,
    owner_user_id, shop_id, is_active
  )
  values (
    v_owner_name, v_shop_name, v_city, v_address, v_phone,
    'Shop-Antrag eingereicht. Freigabe durch die Plattform ausstehend.',
    v_user_id, v_shop_id, false
  );

  return v_shop_id;
end;
$function$;

revoke all on function private.guard_marketplace_security_fields() from public;
revoke all on function private.guard_marketplace_security_fields() from anon;
revoke all on function private.guard_marketplace_security_fields() from authenticated;
revoke all on function private.submit_shop_application(text, text, text, text, text) from public;
revoke all on function private.submit_shop_application(text, text, text, text, text) from anon;
grant usage on schema private to authenticated;
grant execute on function private.submit_shop_application(text, text, text, text, text) to authenticated;
