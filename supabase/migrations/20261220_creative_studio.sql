-- Isolated owner-only creative studio. No changes to publication or existing jobs.
create table if not exists public.vmv_studio_records (
  id text primary key,
  kind text not null check(kind in ('project','character','drive')),
  version integer not null default 0,
  data jsonb not null,
  created_at timestamptz not null default now()
);
alter table public.vmv_studio_records enable row level security;
revoke all on public.vmv_studio_records from anon, authenticated;
grant select,insert,update on public.vmv_studio_records to service_role;
insert into storage.buckets(id,name,public,file_size_limit)
values('vmv-studio-private','vmv-studio-private',false,104857600)
on conflict(id) do nothing;
