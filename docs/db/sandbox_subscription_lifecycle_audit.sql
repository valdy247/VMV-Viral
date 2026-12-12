-- Applied to dedicated commercial sandbox database.
create table public.vmv_paddle_sandbox_lifecycle (
 event_id text primary key check (event_id ~ '^evt_[a-z0-9]{26}$'),
 order_id uuid not null references public.vmv_paddle_sandbox_orders(id) on delete restrict,
 event_type text not null check (event_type in ('subscription.created','subscription.updated','subscription.canceled','subscription.paused','subscription.resumed','subscription.past_due','subscription.activated','transaction.completed','transaction.payment_failed')),
 customer_id text not null check (customer_id ~ '^ctm_[a-z0-9]{26}$'),
 subscription_id text not null check (subscription_id ~ '^sub_[a-z0-9]{26}$'),
 transaction_id text check (transaction_id is null or transaction_id ~ '^txn_[a-z0-9]{26}$'),
 provider_status text not null check (length(provider_status) between 1 and 32),
 scheduled_action text check (scheduled_action is null or scheduled_action in ('cancel','pause','resume')),
 effective_at timestamptz,
 occurred_at timestamptz not null,
 received_at timestamptz not null default now()
);
alter table public.vmv_paddle_sandbox_lifecycle enable row level security;
alter table public.vmv_paddle_sandbox_lifecycle force row level security;
revoke all on public.vmv_paddle_sandbox_lifecycle from public, anon, authenticated;
grant select,insert on public.vmv_paddle_sandbox_lifecycle to service_role;
create index vmv_sandbox_lifecycle_order_idx on public.vmv_paddle_sandbox_lifecycle(order_id,occurred_at desc);
create function public.vmv_record_sandbox_lifecycle(p_event jsonb) returns text
language plpgsql security invoker set search_path='' as $$
declare matched uuid; inserted integer;
begin
 select id into matched from public.vmv_paddle_sandbox_orders
 where id=(p_event->>'order_id')::uuid and sku='membership'
 and expected_customer_id=p_event->>'customer_id' and transaction_id is not null
 and state in ('created','completed');
 if matched is null then return 'unmatched'; end if;
 insert into public.vmv_paddle_sandbox_lifecycle(event_id,order_id,event_type,customer_id,subscription_id,transaction_id,provider_status,scheduled_action,effective_at,occurred_at)
 values(p_event->>'event_id',matched,p_event->>'event_type',p_event->>'customer_id',p_event->>'subscription_id',p_event->>'transaction_id',p_event->>'provider_status',p_event->>'scheduled_action',(p_event->>'effective_at')::timestamptz,(p_event->>'occurred_at')::timestamptz)
 on conflict(event_id) do nothing;
 get diagnostics inserted=row_count;
 return case when inserted=1 then 'recorded' else 'duplicate' end;
end; $$;
revoke all on function public.vmv_record_sandbox_lifecycle(jsonb) from public, anon, authenticated;
grant execute on function public.vmv_record_sandbox_lifecycle(jsonb) to service_role;
