create or replace function private.barber_can_view_customer(p_customer_id uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $function$
  select exists (
    select 1
    from public.appointments a
    join public.barbers b on b.id = a.barber_id
    where a.customer_id = p_customer_id
      and b.owner_user_id = (select auth.uid())
  );
$function$;

revoke all on function private.barber_can_view_customer(uuid) from public;
revoke all on function private.barber_can_view_customer(uuid) from anon;
grant usage on schema private to authenticated;
grant execute on function private.barber_can_view_customer(uuid) to authenticated;

create policy "Barber owners view customers with appointments"
on public.customers
for select
to authenticated
using (private.barber_can_view_customer(id));
