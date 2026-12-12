-- Applied to dedicated VMV Viral commercial beta Supabase project.
alter table public.vmv_paddle_sandbox_orders
 add column membership_closed_at timestamptz,
 add constraint vmv_sandbox_membership_closure_check
 check (membership_closed_at is null or (sku='membership' and state='completed'));
create unique index vmv_sandbox_one_open_membership_per_user
 on public.vmv_paddle_sandbox_orders(user_id)
 where sku='membership' and state in ('created','completed') and membership_closed_at is null;
