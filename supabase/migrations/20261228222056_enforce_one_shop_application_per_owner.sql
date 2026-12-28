create unique index if not exists shops_one_application_per_owner_idx
  on public.shops (owner_user_id)
  where owner_user_id is not null;
