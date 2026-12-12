-- Applied to commercial sandbox. Read-only display, no wallet mutations.
create function public.vmv_sandbox_order_refund_status(p_user_id uuid)
returns table(order_id uuid,refund_status text)
language sql stable security invoker set search_path='' as $$
 with latest as (
  select distinct on (a.adjustment_id) a.*
  from public.vmv_paddle_sandbox_adjustment_events a
  join public.vmv_paddle_sandbox_orders o on o.id=a.order_id
  where o.user_id=p_user_id
  order by a.adjustment_id,a.occurred_at desc,a.event_id desc
 )
 select o.id,
 case
  when bool_or(a.action='refund' and a.provider_status='approved' and a.adjustment_type='full' and abs(a.total_cents)>=o.price_cents) then 'refunded'
  when bool_or(a.action='chargeback' and a.provider_status='approved') then 'review'
  when bool_or(a.action='refund' and a.provider_status='approved') then 'review'
  when bool_or(a.action='refund' and a.provider_status='pending_approval') then 'pending'
  else 'none'
 end
 from public.vmv_paddle_sandbox_orders o
 join latest a on a.order_id=o.id
 where o.user_id=p_user_id and o.state='completed' and a.transaction_id=o.transaction_id
 group by o.id,o.price_cents
$$;
revoke all on function public.vmv_sandbox_order_refund_status(uuid) from public,anon,authenticated;
grant execute on function public.vmv_sandbox_order_refund_status(uuid) to service_role;
