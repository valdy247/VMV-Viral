begin;
create table public.vmv_influencer_budget (
  id text primary key check (id='openai-initial'),
  cap_micros bigint not null check(cap_micros between 0 and 9000000),
  blocked boolean not null default false
);
insert into public.vmv_influencer_budget(id,cap_micros) values ('openai-initial',9000000);
create table public.vmv_influencer_usage (
  id text primary key check(char_length(id) between 1 and 200),
  reserved_micros bigint not null check(reserved_micros>0),
  actual_micros bigint check(actual_micros>=0),
  created_at timestamptz not null default now(),
  settled_at timestamptz
);
create table public.vmv_influencer_runs (
  id uuid primary key default gen_random_uuid(),
  slot_at timestamptz not null unique,
  state text not null default 'planned' check(state in ('planned','writing','reviewed','rendering','ready','failed','skipped')),
  genre text, style text, duration integer check(duration in (15,30)),
  video_id text unique, plan jsonb, quality jsonb, engine_experiments jsonb,
  created_at timestamptz not null default now()
);
create table public.vmv_influencer_feedback (
  video_id text not null check(char_length(video_id) between 1 and 200),
  reviewer_id text not null check(char_length(reviewer_id) between 1 and 128),
  rating smallint not null default 0 check(rating in (-1,0,1)),
  comment text not null default '' check(char_length(comment)<=2000),
  aspects jsonb not null default '{}'::jsonb check(jsonb_typeof(aspects)='object'),
  updated_at timestamptz not null default now(),
  primary key(video_id,reviewer_id)
);
create table public.vmv_influencer_assets (
  id uuid primary key default gen_random_uuid(),
  kind text not null check(kind in ('character','motion','scene','camera','effect','voice','sound')),
  description text not null check(char_length(description)<=2000),
  version integer not null default 1 check(version>0),
  status text not null default 'candidate' check(status in ('candidate','approved','rejected')),
  manifest jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now()
);
alter table public.vmv_influencer_budget enable row level security;
alter table public.vmv_influencer_usage enable row level security;
alter table public.vmv_influencer_runs enable row level security;
alter table public.vmv_influencer_feedback enable row level security;
alter table public.vmv_influencer_assets enable row level security;
revoke all on public.vmv_influencer_budget,public.vmv_influencer_usage,public.vmv_influencer_runs,public.vmv_influencer_feedback,public.vmv_influencer_assets from public,anon,authenticated;
grant select,insert,update on public.vmv_influencer_budget,public.vmv_influencer_usage,public.vmv_influencer_runs,public.vmv_influencer_feedback,public.vmv_influencer_assets to service_role;
create function public.vmv_influencer_reserve(p_id text,p_amount bigint,p_cap bigint) returns jsonb language plpgsql security invoker set search_path='' as $$
declare b public.vmv_influencer_budget%rowtype; used bigint;
begin
 if p_id is null or char_length(p_id) not between 1 and 200 or p_amount is null or p_amount<=0 or p_cap is null or p_cap<>9000000 then return jsonb_build_object('granted',false); end if;
 select * into b from public.vmv_influencer_budget where id='openai-initial' for update;
 if not found or b.blocked or exists(select 1 from public.vmv_influencer_usage where id=p_id) then return jsonb_build_object('granted',false); end if;
 select coalesce(sum(coalesce(actual_micros,reserved_micros)),0) into used from public.vmv_influencer_usage;
 if p_amount>b.cap_micros-used then return jsonb_build_object('granted',false); end if;
 insert into public.vmv_influencer_usage(id,reserved_micros) values(p_id,p_amount);
 return jsonb_build_object('granted',true);
end $$;
create function public.vmv_influencer_settle(p_id text,p_actual bigint) returns jsonb language plpgsql security invoker set search_path='' as $$
declare u public.vmv_influencer_usage%rowtype;
begin
 if p_actual is null or p_actual<0 then raise exception 'Invalid amount'; end if;
 perform 1 from public.vmv_influencer_budget where id='openai-initial' for update;
 select * into u from public.vmv_influencer_usage where id=p_id for update;
 if not found then raise exception 'Missing reservation'; end if;
 if u.actual_micros is not null then
   if u.actual_micros<>p_actual then raise exception 'Settlement conflict'; end if;
   return jsonb_build_object('settled',true);
 end if;
 update public.vmv_influencer_usage set actual_micros=p_actual,settled_at=now() where id=p_id;
 if p_actual>u.reserved_micros then update public.vmv_influencer_budget set blocked=true where id='openai-initial'; end if;
 return jsonb_build_object('settled',true);
end $$;
revoke all on function public.vmv_influencer_reserve(text,bigint,bigint),public.vmv_influencer_settle(text,bigint) from public,anon,authenticated;
grant execute on function public.vmv_influencer_reserve(text,bigint,bigint),public.vmv_influencer_settle(text,bigint) to service_role;
commit;