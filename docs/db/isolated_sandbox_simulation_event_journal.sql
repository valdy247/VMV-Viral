create table public.vmv_paddle_sandbox_simulation_events (
 event_id text primary key check (event_id ~ '^ntfsimevt_[a-z0-9]{26}$'),
 order_id uuid references public.vmv_paddle_sandbox_orders(id) on delete restrict,
 event_type text not null check (event_type in ('subscription.created','subscription.updated','subscription.canceled','subscription.paused','subscription.resumed','subscription.past_due','subscription.activated','transaction.completed','transaction.payment_failed')),
 customer_id text not null check (customer_id ~ '^ctm_[a-z0-9]{26}$'),
 subscription_id text not null check (subscription_id ~ '^sub_[a-z0-9]{26}$'),
 transaction_id text check (transaction_id is null or transaction_id ~ '^txn_[a-z0-9]{26}$'),
 provider_status text not null check (provider_status in ('active','trialing','past_due','paused','canceled','completed','billed','ready','paid')),
 occurred_at timestamptz not null,
 received_at timestamptz not null default now()
);
alter table public.vmv_paddle_sandbox_simulation_events enable row level security;
alter table public.vmv_paddle_sandbox_simulation_events force row level security;
revoke all on public.vmv_paddle_sandbox_simulation_events from public,anon,authenticated;
grant select,insert on public.vmv_paddle_sandbox_simulation_events to service_role;
create function public.vmv_record_sandbox_simulation(p_event jsonb) returns text
language plpgsql security invoker set search_path='' as $$
declare matched uuid; inserted integer;
begin
 select o.id into matched from public.vmv_paddle_sandbox_orders o
 where o.id=(p_event->>'order_id')::uuid and o.sku='membership' and o.state='completed'
 and o.expected_customer_id=p_event->>'customer_id'
 and exists(select 1 from public.vmv_paddle_sandbox_lifecycle l where l.order_id=o.id and l.customer_id=o.expected_customer_id and l.subscription_id=p_event->>'subscription_id');
 insert into public.vmv_paddle_sandbox_simulation_events(event_id,order_id,event_type,customer_id,subscription_id,transaction_id,provider_status,occurred_at)
 values(p_event->>'event_id',matched,p_event->>'event_type',p_event->>'customer_id',p_event->>'subscription_id',p_event->>'transaction_id',p_event->>'provider_status',(p_event->>'occurred_at')::timestamptz)
 on conflict(event_id) do nothing;
 get diagnostics inserted=row_count;
 return case when inserted=0 then 'duplicate' when matched is null then 'unlinked' else 'recorded' end;
end; $$;
revoke all on function public.vmv_record_sandbox_simulation(jsonb) from public,anon,authenticated;
grant execute on function public.vmv_record_sandbox_simulation(jsonb) to service_role;
