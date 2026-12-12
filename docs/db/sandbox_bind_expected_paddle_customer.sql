-- Applied to commercial sandbox database. Existing orders are legacy test orders.
alter table public.vmv_paddle_sandbox_orders add column expected_customer_id text,
 add constraint vmv_sandbox_expected_customer_format check (expected_customer_id is null or expected_customer_id ~ '^ctm_[a-z0-9]{26}$');
