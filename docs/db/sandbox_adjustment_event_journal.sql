-- Applied to commercial sandbox. Append-only adjustment journal.
create table public.vmv_paddle_sandbox_adjustment_events (
 event_id text primary key check (event_id ~ '^evt_[a-z0-9]{26}$'),
 adjustment_id text not null check (adjustment_id ~ '^adj_[a-z0-9]{26}$'),
 event_type text not null check (event_type in ('adjustment.created','adjustment.updated')),
 order_id uuid references public.vmv_paddle_sandbox_orders(id) on delete restrict,
 transaction_id text not null check (transaction_id ~ '^txn_[a-z0-9]{26}$'),
 customer_id text not null check (customer_id ~ '^ctm_[a-z0-9]{26}$'),
 subscription_id text check (subscription_id is null or subscription_id ~ '^sub_[a-z0-9]{26}$'),
 action text not null check (action in ('refund','credit','chargeback','chargeback_reverse','chargeback_warning','chargeback_warning_reverse','credit_reverse')),
 adjustment_type text check (adjustment_type is null or adjustment_type in ('full','partial')),
 provider_status text not null check (provider_status in ('pending_approval','approved','rejected','reversed')),
 total_cents bigint not null check (total_cents between -1000000000000 and 1000000000000),
 occurred_at timestamptz not null,
 received_at timestamptz not null default now()
);
alter table public.vmv_paddle_sandbox_adjustment_events enable row level security;
alter table public.vmv_paddle_sandbox_adjustment_events force row level security;
revoke all on public.vmv_paddle_sandbox_adjustment_events from public,anon,authenticated;
grant select,insert on public.vmv_paddle_sandbox_adjustment_events to service_role;
create index vmv_sandbox_adjustments_order_idx on public.vmv_paddle_sandbox_adjustment_events(order_id,occurred_at desc);
create index vmv_sandbox_adjustments_entity_idx on public.vmv_paddle_sandbox_adjustment_events(adjustment_id,occurred_at desc);
create function public.vmv_record_sandbox_adjustment(p_event jsonb) returns text
language plpgsql security invoker set search_path='' as $$
declare matched uuid; inserted integer;
begin
 select o.id into matched from public.vmv_paddle_sandbox_orders o
 where o.transaction_id=p_event->>'transaction_id'
 and (o.expected_customer_id is null or o.expected_customer_id=p_event->>'customer_id')
 and o.state='completed';
 if matched is null then
  select o.id into matched from public.vmv_paddle_sandbox_orders o
  where o.sku='membership' and o.expected_customer_id=p_event->>'customer_id'
  and o.state='completed' and exists (
   select 1 from public.vmv_paddle_sandbox_lifecycle l where l.order_id=o.id
   and l.transaction_id=p_event->>'transaction_id'
   and l.subscription_id=p_event->>'subscription_id'
   and l.customer_id=p_event->>'customer_id'
   and l.event_type='transaction.completed')
  and not exists (
   select 1 from public.vmv_paddle_sandbox_lifecycle l where l.order_id<>o.id
   and l.transaction_id=p_event->>'transaction_id'
   and l.subscription_id=p_event->>'subscription_id');
 end if;
 insert into public.vmv_paddle_sandbox_adjustment_events(event_id,adjustment_id,event_type,order_id,transaction_id,customer_id,subscription_id,action,adjustment_type,provider_status,total_cents,occurred_at)
 values(p_event->>'event_id',p_event->>'adjustment_id',p_event->>'event_type',matched,p_event->>'transaction_id',p_event->>'customer_id',p_event->>'subscription_id',p_event->>'action',p_event->>'adjustment_type',p_event->>'provider_status',(p_event->>'total_cents')::bigint,(p_event->>'occurred_at')::timestamptz)
 on conflict(event_id) do nothing;
 get diagnostics inserted=row_count;
 return case when inserted=0 then 'duplicate' when matched is null then 'unlinked' else 'recorded' end;
end; $$;
revoke all on function public.vmv_record_sandbox_adjustment(jsonb) from public,anon,authenticated;
grant execute on function public.vmv_record_sandbox_adjustment(jsonb) to service_role;
