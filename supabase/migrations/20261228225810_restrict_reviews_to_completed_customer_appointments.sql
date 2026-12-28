drop policy if exists "Customers submit own reviews" on public.reviews;

create policy "Customers review only completed appointments"
on public.reviews
for insert
to authenticated
with check (
  customer_id is not null
  and barber_id is not null
  and exists (
    select 1
    from public.customers c
    join public.appointments a
      on a.customer_id = c.id
     and a.barber_id = reviews.barber_id
     and a.status = 'completed'
    where c.id = reviews.customer_id
      and c.user_id = (select auth.uid())
  )
);

comment on policy "Customers review only completed appointments" on public.reviews
is 'A customer may submit a review only for a barber with whom they have a completed appointment.';
