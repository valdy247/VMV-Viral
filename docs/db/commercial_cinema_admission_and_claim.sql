-- No policy row is installed: paid admission/claim are disabled by default.
create table vmv_commercial.cinema_policy (
 singleton boolean primary key default true check(singleton),
 enabled boolean not null default false,
 credit_quote bigint not null check(credit_quote between 1 and 1000000),
 max_microusd bigint not null check(max_microusd between 1 and 100000000),
 daily_microusd bigint not null check(daily_microusd between max_microusd and 1000000000),
 stage_limits jsonb not null check(jsonb_typeof(stage_limits)='object')
);
alter table vmv_commercial.cinema_policy enable row level security;
alter table vmv_commercial.cinema_policy force row level security;
revoke all on vmv_commercial.cinema_policy from public,anon,authenticated;
grant select on vmv_commercial.cinema_policy to service_role;
-- serialize admissions through a fixed advisory lock; reserve worst-case allowance per UTC day.
create or replace function public.vmv_enqueue_cinema(p_user uuid,p_request uuid,p_title text,p_expected_cost bigint,p_draft jsonb)
returns uuid language plpgsql security invoker set search_path='' as $$
declare cfg vmv_commercial.cinema_policy%rowtype; j public.vmv_customer_video_jobs%rowtype; b vmv_commercial.cinema_job_budget%rowtype; q vmv_commercial.video_queue%rowtype; jid uuid; stage text; total bigint:=0; used bigint;
begin
 if p_user is null or p_request is null or p_title is null or char_length(btrim(p_title)) not between 3 and 160 or p_expected_cost is null or p_draft is null or jsonb_typeof(p_draft)<>'object' or octet_length(p_draft::text)>32000 or p_draft->>'requestId' is distinct from p_request::text or p_draft->>'title' is distinct from p_title or p_draft->>'visualMode' is distinct from 'cinema' then raise exception 'invalid_draft';end if;
 perform pg_advisory_xact_lock(780291,1);
 if not exists(select 1 from vmv_commercial.accounts where user_id=p_user and status='active') then raise exception 'account_not_active';end if;
 select * into j from public.vmv_customer_video_jobs where user_id=p_user and request_id=p_request;
 if found then
  select * into b from vmv_commercial.cinema_job_budget where job_id=j.id;
  select * into q from vmv_commercial.video_queue where job_id=j.id;
  if b.job_id is null or q.job_id is null or j.style<>'cinema-dialogue' or j.title<>p_title or j.credit_cost<>p_expected_cost or q.draft is distinct from p_draft then raise exception 'idempotency_conflict';end if;
  return j.id;
 end if;
 select * into cfg from vmv_commercial.cinema_policy where singleton and enabled;
 if not found or not exists(select 1 from public.vmv_video_catalog where code='cinema-dialogue' and generation_enabled and credit_cost=cfg.credit_quote) then raise exception 'generation_disabled';end if;
 if cfg.credit_quote<>p_expected_cost then raise exception 'quote_changed';end if;
 if (select count(*) from jsonb_object_keys(cfg.stage_limits))<>5 then raise exception 'invalid_budget';end if;
 foreach stage in array array['dialogue','reference-0','reference-1','video','audit'] loop
  if coalesce(cfg.stage_limits->>stage,'') !~ '^[1-9][0-9]{0,8}$' then raise exception 'invalid_budget';end if;
  total:=total+(cfg.stage_limits->>stage)::bigint;
 end loop;
 if total>cfg.max_microusd then raise exception 'invalid_budget';end if;
 select coalesce(sum(max_microusd),0) into used from vmv_commercial.cinema_job_budget where created_at>=date_trunc('day',now() at time zone 'UTC') at time zone 'UTC';
 if used+cfg.max_microusd>cfg.daily_microusd then raise exception 'daily_budget_reached';end if;
 if exists(select 1 from public.vmv_customer_video_jobs where user_id=p_user and state='reserved') then raise exception 'job_already_pending';end if;
 jid:=vmv_commercial.reserve_video(p_user,p_request,p_title,'cinema-dialogue',cfg.credit_quote);
 insert into vmv_commercial.video_queue(job_id,draft) values(jid,p_draft);
 insert into vmv_commercial.cinema_job_budget(job_id,credit_quote,max_microusd,stage_limits) values(jid,cfg.credit_quote,cfg.max_microusd,cfg.stage_limits);
 return jid;
end;$$;
create or replace function public.vmv_claim_cinema()
returns jsonb language plpgsql security invoker set search_path='' as $$
declare q vmv_commercial.video_queue%rowtype; j public.vmv_customer_video_jobs%rowtype; token uuid;
begin
 if not exists(select 1 from vmv_commercial.cinema_policy where singleton and enabled) then return null;end if;
 perform pg_advisory_xact_lock(780291,2);
 if exists(select 1 from vmv_commercial.video_queue v join public.vmv_customer_video_jobs j on j.id=v.job_id where j.style='cinema-dialogue' and v.settled_at is null and v.lease_until>clock_timestamp()) then return null;end if;
 select v.* into q from vmv_commercial.video_queue v
 join public.vmv_customer_video_jobs j on j.id=v.job_id
 join vmv_commercial.accounts a on a.user_id=j.user_id
 join vmv_commercial.cinema_job_budget b on b.job_id=j.id and b.credit_quote=j.credit_cost
 join public.vmv_video_catalog c on c.code=j.style and c.generation_enabled
 where j.style='cinema-dialogue' and j.state='reserved' and a.status='active' and v.settled_at is null and v.attempts=0 and v.lease_id is null and v.deadline>clock_timestamp()
 order by v.created_at,v.job_id limit 1 for update of v skip locked;
 if not found then return null;end if;
 select * into strict j from public.vmv_customer_video_jobs where id=q.job_id;
 token:=gen_random_uuid();
 update vmv_commercial.video_queue set attempts=1,lease_id=token,lease_until=least(deadline,clock_timestamp()+interval '15 minutes') where job_id=q.job_id;
 return jsonb_build_object('job_id',j.id,'user_id',j.user_id,'request_id',j.request_id,'title',j.title,'style',j.style,'draft',q.draft,'lease_id',token,'attempt',1,'media_path',j.user_id::text||'/'||j.id::text||'/'||token::text||'.mp4');
end;$$;
revoke all on function public.vmv_enqueue_cinema(uuid,uuid,text,bigint,jsonb),public.vmv_claim_cinema() from public,anon,authenticated;
grant execute on function public.vmv_enqueue_cinema(uuid,uuid,text,bigint,jsonb),public.vmv_claim_cinema() to service_role;