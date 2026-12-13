-- Paid Cinema calls are disabled unless a server-side budget is explicitly attached to a reserved job.
create table vmv_commercial.cinema_job_budget (
 job_id uuid primary key references public.vmv_customer_video_jobs(id) on delete restrict,
 credit_quote bigint not null check(credit_quote>0),
 max_microusd bigint not null check(max_microusd between 1 and 100000000),
 stage_limits jsonb not null check(jsonb_typeof(stage_limits)='object'),
 created_at timestamptz not null default now()
);
create table vmv_commercial.cinema_paid_stages (
 job_id uuid not null references vmv_commercial.cinema_job_budget(job_id) on delete restrict,
 stage text not null check(stage in ('dialogue','reference-0','reference-1','video','audit')),
 lease_id uuid not null,
 reserved_microusd bigint not null check(reserved_microusd>0),
 authorized_at timestamptz not null default now(),
 primary key(job_id,stage)
);
alter table vmv_commercial.cinema_job_budget enable row level security;
alter table vmv_commercial.cinema_job_budget force row level security;
alter table vmv_commercial.cinema_paid_stages enable row level security;
alter table vmv_commercial.cinema_paid_stages force row level security;
revoke all on vmv_commercial.cinema_job_budget,vmv_commercial.cinema_paid_stages from public,anon,authenticated;
grant select,insert on vmv_commercial.cinema_job_budget,vmv_commercial.cinema_paid_stages to service_role;
create or replace function public.vmv_authorize_cinema_stage(p_job uuid,p_user uuid,p_lease uuid,p_stage text,p_seconds integer default null)
returns jsonb language plpgsql security invoker set search_path='' as $$
declare q vmv_commercial.video_queue%rowtype; j public.vmv_customer_video_jobs%rowtype; b vmv_commercial.cinema_job_budget%rowtype; allowance bigint; spent bigint; predecessor text;
begin
 if p_job is null or p_user is null or p_lease is null or p_stage is null or p_stage not in ('dialogue','reference-0','reference-1','video','audit') then return jsonb_build_object('allowed',false); end if;
 if (p_stage='video' and (p_seconds is null or p_seconds not between 8 and 12)) or (p_stage<>'video' and p_seconds is not null) then return jsonb_build_object('allowed',false);end if;
 select * into q from vmv_commercial.video_queue where job_id=p_job for update;
 if not found or q.lease_id is distinct from p_lease or q.attempts<>1 or q.settled_at is not null or q.lease_until is null or q.lease_until<=clock_timestamp() or q.deadline<=clock_timestamp() then return jsonb_build_object('allowed',false);end if;
 select * into j from public.vmv_customer_video_jobs where id=p_job;
 if not found or j.user_id<>p_user or j.style<>'cinema-dialogue' or j.state<>'reserved' or not exists(select 1 from vmv_commercial.accounts where user_id=p_user and status='active') or not exists(select 1 from public.vmv_video_catalog where code=j.style and generation_enabled) or not exists(select 1 from vmv_commercial.credit_events where job_id=p_job and user_id=p_user and kind='reserve' and credits=j.credit_cost) then return jsonb_build_object('allowed',false);end if;
 select * into b from vmv_commercial.cinema_job_budget where job_id=p_job;
 if not found or b.credit_quote<>j.credit_cost then return jsonb_build_object('allowed',false);end if;
 if exists(select 1 from vmv_commercial.cinema_paid_stages where job_id=p_job and stage=p_stage) then return jsonb_build_object('allowed',false);end if;
 predecessor:=case p_stage when 'reference-0' then 'dialogue' when 'reference-1' then 'reference-0' when 'video' then 'reference-1' when 'audit' then 'video' else null end;
 if predecessor is not null and not exists(select 1 from vmv_commercial.cinema_paid_stages where job_id=p_job and stage=predecessor and lease_id=p_lease) then return jsonb_build_object('allowed',false);end if;
 if coalesce(b.stage_limits->>p_stage,'') !~ '^[1-9][0-9]{0,8}$' then return jsonb_build_object('allowed',false);end if;
 allowance:=(b.stage_limits->>p_stage)::bigint;
 select coalesce(sum(reserved_microusd),0) into spent from vmv_commercial.cinema_paid_stages where job_id=p_job;
 if allowance>b.max_microusd or spent+allowance>b.max_microusd then return jsonb_build_object('allowed',false);end if;
 insert into vmv_commercial.cinema_paid_stages(job_id,stage,lease_id,reserved_microusd) values(p_job,p_stage,p_lease,allowance);
 return jsonb_build_object('allowed',true);
end;$$;
revoke all on function public.vmv_authorize_cinema_stage(uuid,uuid,uuid,text,integer) from public,anon,authenticated;
grant execute on function public.vmv_authorize_cinema_stage(uuid,uuid,uuid,text,integer) to service_role;
