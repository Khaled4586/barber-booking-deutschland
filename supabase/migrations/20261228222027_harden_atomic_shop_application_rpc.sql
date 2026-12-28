alter function private.submit_shop_application(text, text, text, text, text) security definer;
alter function private.submit_shop_application(text, text, text, text, text) set search_path = '';

alter function public.submit_shop_application(text, text, text, text, text) security invoker;
alter function public.submit_shop_application(text, text, text, text, text) set search_path = '';

revoke all on function private.submit_shop_application(text, text, text, text, text) from public;
revoke all on function private.submit_shop_application(text, text, text, text, text) from anon;
grant usage on schema private to authenticated;
grant execute on function private.submit_shop_application(text, text, text, text, text) to authenticated;

revoke all on function public.submit_shop_application(text, text, text, text, text) from public;
revoke all on function public.submit_shop_application(text, text, text, text, text) from anon;
revoke all on function public.submit_shop_application(text, text, text, text, text) from authenticated;
grant execute on function public.submit_shop_application(text, text, text, text, text) to authenticated;

comment on function public.submit_shop_application(text, text, text, text, text)
  is 'Authenticated-only invoker wrapper for the transactional private shop application function.';
