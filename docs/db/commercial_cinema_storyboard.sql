alter table vmv_commercial.cinema_policy add column story_enabled boolean not null default false;
alter table vmv_commercial.cinema_paid_stages drop constraint cinema_paid_stages_stage_check;
alter table vmv_commercial.cinema_paid_stages add constraint cinema_paid_stages_stage_check
  check (stage ~ '^(reference-[01]|(dialogue|video|audit)(-[0-6])?)$');

create or replace function public.vmv_enqueue_cinema_storyboard(p_user uuid, p_request uuid, p_title text, p_expected_cost bigint, p_draft jsonb)
returns uuid language plpgsql security invoker set search_path = '' as $$
declare
  cfg vmv_commercial.cinema_policy%rowtype;
  existing public.vmv_customer_video_jobs%rowtype;
  scene jsonb;
  limits jsonb := '{}'::jsonb;
  used bigint;
  allowance bigint;
  budget bigint := 0;
  total_seconds integer := 0;
  idx integer := 0;
  kind text;
  job_id uuid;
  quote bigint;
begin
  if p_user is null or p_request is null or p_title is null or char_length(btrim(p_title)) not between 3 and 160 or p_expected_cost is null
     or p_draft is null or jsonb_typeof(p_draft) <> 'object' or octet_length(p_draft::text) > 32000
     or p_draft->>'requestId' is distinct from p_request::text or p_draft->>'title' is distinct from p_title
     or p_draft->>'visualMode' is distinct from 'cinema' or jsonb_typeof(p_draft->'scenes') is distinct from 'array'
     or jsonb_array_length(p_draft->'scenes') not between 1 and 7 then raise exception 'invalid_storyboard'; end if;
  perform pg_advisory_xact_lock(780291, 1);
  if not exists (select 1 from vmv_commercial.accounts where user_id=p_user and status='active') then raise exception 'account_not_active'; end if;
  select * into existing from public.vmv_customer_video_jobs where user_id=p_user and request_id=p_request;
  if found then
    if existing.style <> 'cinema-dialogue' or existing.title <> p_title or existing.credit_cost <> p_expected_cost
       or not exists (select 1 from vmv_commercial.video_queue q join vmv_commercial.cinema_job_budget b using (job_id) where q.job_id=existing.id and q.draft=p_draft)
    then raise exception 'idempotency_conflict'; end if;
    return existing.id;
  end if;
  select * into cfg from vmv_commercial.cinema_policy where singleton and enabled and story_enabled;
  if not found or not exists (select 1 from public.vmv_video_catalog where code='cinema-dialogue' and generation_enabled and credit_cost=cfg.credit_quote)
  then raise exception 'generation_disabled'; end if;
  quote := cfg.credit_quote * jsonb_array_length(p_draft->'scenes');
  if quote <> p_expected_cost then raise exception 'quote_changed'; end if;
  foreach kind in array array['reference-0', 'reference-1', 'dialogue', 'video', 'audit'] loop
    if coalesce(cfg.stage_limits->>kind, '') !~ '^[1-9][0-9]{0,8}$' then raise exception 'invalid_budget'; end if;
    if kind like 'reference-%' then
      allowance := (cfg.stage_limits->>kind)::bigint;
      limits := limits || jsonb_build_object(kind, allowance);
      budget := budget + allowance;
    end if;
  end loop;
  for scene in select value from jsonb_array_elements(p_draft->'scenes') loop
    if coalesce(scene->>'seconds', '') !~ '^(8|9|10|11|12)$' or jsonb_typeof(scene->'seconds') is distinct from 'number'
       or jsonb_typeof(scene->'dialogue') is distinct from 'array' or jsonb_array_length(scene->'dialogue') > 8
       or char_length(coalesce(scene->>'prompt', '')) not between 12 and 650 then raise exception 'invalid_scene'; end if;
    total_seconds := total_seconds + (scene->>'seconds')::integer;
    foreach kind in array array['dialogue', 'video', 'audit'] loop
      if kind = 'video' or jsonb_array_length(scene->'dialogue') > 0 then
        allowance := (cfg.stage_limits->>kind)::bigint;
        limits := limits || jsonb_build_object(kind || '-' || idx, allowance);
        budget := budget + allowance;
      end if;
    end loop;
    idx := idx + 1;
  end loop;
  if total_seconds > 60 or p_draft->>'durationSeconds' is distinct from total_seconds::text then raise exception 'invalid_story_duration'; end if;
  if budget > least(100000000, cfg.max_microusd * idx) then raise exception 'invalid_budget'; end if;
  select coalesce(sum(max_microusd), 0) into used from vmv_commercial.cinema_job_budget where created_at >= date_trunc('day', now() at time zone 'UTC') at time zone 'UTC';
  if used + budget > cfg.daily_microusd then raise exception 'daily_budget_reached'; end if;
  if exists (select 1 from public.vmv_customer_video_jobs where user_id=p_user and state='reserved') then raise exception 'job_already_pending'; end if;
  job_id := vmv_commercial.reserve_video(p_user, p_request, p_title, 'cinema-dialogue', quote);
  insert into vmv_commercial.video_queue(job_id, draft) values(job_id, p_draft);
  insert into vmv_commercial.cinema_job_budget(job_id, credit_quote, max_microusd, stage_limits) values(job_id, quote, budget, limits);
  return job_id;
end; $$;

create or replace function public.vmv_authorize_cinema_story_stage(p_job uuid, p_user uuid, p_lease uuid, p_stage text, p_seconds integer)
returns boolean language plpgsql security invoker set search_path = '' as $$
declare q vmv_commercial.video_queue%rowtype; b vmv_commercial.cinema_job_budget%rowtype; kind text; idx integer; allowance bigint; spent bigint;
begin
  if p_stage is null or p_stage !~ '^(reference-[01]|(dialogue|video|audit)-[0-6])$' then return false; end if;
  select * into q from vmv_commercial.video_queue where job_id=p_job for update;
  if not found or p_lease is null or q.lease_id is distinct from p_lease or q.attempts<>1 or q.settled_at is not null or q.lease_until is null
     or q.lease_until<=clock_timestamp() or q.deadline<=clock_timestamp() or not (q.draft ? 'scenes') then return false; end if;
  if not exists (select 1 from vmv_commercial.cinema_policy where singleton and enabled and story_enabled)
     or not exists (select 1 from public.vmv_customer_video_jobs j join vmv_commercial.accounts a on a.user_id=j.user_id
       join public.vmv_video_catalog c on c.code=j.style join vmv_commercial.credit_events e on e.job_id=j.id and e.user_id=j.user_id
       where j.id=p_job and j.user_id=p_user and j.style='cinema-dialogue' and j.state='reserved' and a.status='active' and c.generation_enabled and e.kind='reserve' and e.credits=j.credit_cost)
  then return false; end if;
  select * into b from vmv_commercial.cinema_job_budget where job_id=p_job;
  if not found or coalesce(b.stage_limits->>p_stage, '') !~ '^[1-9][0-9]{0,8}$' then return false; end if;
  kind := split_part(p_stage, '-', 1);
  idx := split_part(p_stage, '-', 2)::integer;
  if (kind='video' and p_seconds is distinct from (q.draft->'scenes'->idx->>'seconds')::integer)
     or (kind<>'video' and p_seconds is not null) then return false; end if;
  if kind='video' and not exists(select 1 from vmv_commercial.cinema_paid_stages where job_id=p_job and stage='reference-1' and lease_id=p_lease) then return false; end if;
  if kind='video' and b.stage_limits ? ('dialogue-' || idx) and not exists(select 1 from vmv_commercial.cinema_paid_stages where job_id=p_job and stage='dialogue-'||idx and lease_id=p_lease) then return false; end if;
  if (kind='audit' or p_stage='reference-1') and not exists(select 1 from vmv_commercial.cinema_paid_stages where job_id=p_job and stage=case when kind='audit' then 'video-'||idx else 'reference-0' end and lease_id=p_lease) then return false; end if;
  allowance := (b.stage_limits->>p_stage)::bigint;
  select coalesce(sum(reserved_microusd), 0) into spent from vmv_commercial.cinema_paid_stages where job_id=p_job;
  if spent + allowance > b.max_microusd then return false; end if;
  insert into vmv_commercial.cinema_paid_stages(job_id, stage, lease_id, reserved_microusd)
    values(p_job, p_stage, p_lease, allowance) on conflict(job_id, stage) do nothing;
  return found;
end; $$;

create or replace function public.vmv_cinema_story_audio_path(p_job uuid, p_user uuid, p_lease uuid, p_name text, p_read boolean)
returns text language plpgsql security invoker set search_path = '' as $$
declare object_path text;
begin
  if p_name is null or p_name !~ '^dialogue-[0-6]\.mp3$' or p_read is null then return null; end if;
  if not exists(select 1 from vmv_commercial.video_queue q join public.vmv_customer_video_jobs j on j.id=q.job_id
    join vmv_commercial.accounts a on a.user_id=j.user_id join public.vmv_video_catalog c on c.code=j.style
    join vmv_commercial.cinema_paid_stages s on s.job_id=j.id and s.lease_id=q.lease_id and s.stage=left(p_name,-4)
    where q.job_id=p_job and j.user_id=p_user and j.style='cinema-dialogue' and j.state='reserved' and q.draft ? 'scenes'
    and a.status='active' and c.generation_enabled and q.lease_id=p_lease and q.attempts=1 and q.settled_at is null and q.lease_until>clock_timestamp() and q.deadline>clock_timestamp()) then return null; end if;
  object_path := p_user::text||'/'||p_job::text||'/'||p_lease::text||'/'||p_name;
  if p_read and not exists(select 1 from storage.objects where bucket_id='vmv-customer-cinema-refs' and name=object_path) then return null; end if;
  return object_path;
end; $$;

revoke all on function public.vmv_enqueue_cinema_storyboard(uuid,uuid,text,bigint,jsonb), public.vmv_authorize_cinema_story_stage(uuid,uuid,uuid,text,integer), public.vmv_cinema_story_audio_path(uuid,uuid,uuid,text,boolean) from public,anon,authenticated;
grant execute on function public.vmv_enqueue_cinema_storyboard(uuid,uuid,text,bigint,jsonb), public.vmv_authorize_cinema_story_stage(uuid,uuid,uuid,text,integer), public.vmv_cinema_story_audio_path(uuid,uuid,uuid,text,boolean) to service_role;

create or replace function public.vmv_claim_cinema()
returns jsonb language plpgsql security invoker set search_path='' as $$
declare q vmv_commercial.video_queue%rowtype; j public.vmv_customer_video_jobs%rowtype; token uuid;
begin
 if not exists(select 1 from vmv_commercial.cinema_policy where singleton and enabled) then return null;end if;
 perform pg_advisory_xact_lock(780291,2);
 if exists(select 1 from vmv_commercial.video_queue v join public.vmv_customer_video_jobs vj on vj.id=v.job_id where vj.style='cinema-dialogue' and v.settled_at is null and v.lease_until>clock_timestamp()) then return null;end if;
 select v.* into q from vmv_commercial.video_queue v
 join public.vmv_customer_video_jobs vj on vj.id=v.job_id
 join vmv_commercial.accounts a on a.user_id=vj.user_id
 join vmv_commercial.cinema_job_budget b on b.job_id=vj.id and b.credit_quote=vj.credit_cost
 join public.vmv_video_catalog c on c.code=vj.style and c.generation_enabled
 where (not (v.draft ? 'scenes') or exists(select 1 from vmv_commercial.cinema_policy where singleton and enabled and story_enabled)) and vj.style='cinema-dialogue' and vj.state='reserved' and a.status='active' and v.settled_at is null and v.attempts=0 and v.lease_id is null and v.deadline>clock_timestamp()
 order by v.created_at,v.job_id limit 1 for update of v skip locked;
 if not found then return null;end if;
 select * into strict j from public.vmv_customer_video_jobs where id=q.job_id;
 token:=gen_random_uuid();
 update vmv_commercial.video_queue set attempts=1,lease_id=token,lease_until=least(deadline,clock_timestamp()+case when q.draft ? 'scenes' then interval '45 minutes' else interval '15 minutes' end) where job_id=q.job_id;
 return jsonb_build_object('job_id',j.id,'user_id',j.user_id,'request_id',j.request_id,'title',j.title,'style',j.style,'draft',q.draft,'lease_id',token,'attempt',1,'media_path',j.user_id::text||'/'||j.id::text||'/'||token::text||'.mp4');
end;$$;
revoke all on function public.vmv_claim_cinema() from public,anon,authenticated;
grant execute on function public.vmv_claim_cinema() to service_role;

CREATE OR REPLACE FUNCTION public.vmv_settle_customer_video(p_job uuid, p_lease uuid, p_success boolean)
 RETURNS text
 LANGUAGE plpgsql
 SET search_path TO ''
AS $function$
declare q vmv_commercial.video_queue%rowtype; j public.vmv_customer_video_jobs%rowtype; path text; target text;
begin
 if p_job is null or p_lease is null or p_success is null then raise exception 'invalid_outcome';end if;
 select * into q from vmv_commercial.video_queue where job_id=p_job for update;
 if not found or q.lease_id is distinct from p_lease then raise exception 'stale_lease';end if;
 select * into strict j from public.vmv_customer_video_jobs where id=p_job;
 target:=case when p_success then 'ready' else 'failed' end;
 if q.settled_at is not null then if j.state=target then return target;end if;raise exception 'outcome_conflict';end if;
 if q.lease_until<=clock_timestamp() or q.deadline<=clock_timestamp() then raise exception 'stale_lease';end if;
 if not p_success then
  perform vmv_commercial.finish_video(p_job,false,null);
 else
  if j.style='cinema-dialogue' then
    if q.attempts<>1 then raise exception 'cinema_audit_required'; end if;
    if q.draft ? 'scenes' then
      if not exists(select 1 from vmv_commercial.cinema_job_budget where job_id=p_job) or exists(select 1 from vmv_commercial.cinema_job_budget b cross join lateral jsonb_object_keys(b.stage_limits) planned(stage)
        where b.job_id=p_job and not exists(select 1 from vmv_commercial.cinema_paid_stages s where s.job_id=p_job and s.stage=planned.stage and s.lease_id=p_lease))
      then raise exception 'cinema_storyboard_incomplete'; end if;
    elsif not exists(select 1 from vmv_commercial.cinema_paid_stages where job_id=p_job and stage='audit' and lease_id=p_lease)
    then raise exception 'cinema_audit_required'; end if;
  end if;
  path:=j.user_id::text||'/'||j.id::text||'/'||p_lease::text||'.mp4';
  if not exists(select 1 from storage.objects where bucket_id='vmv-customer-videos' and name=path) then raise exception 'media_missing';end if;
  perform 1 from public.vmv_customer_wallets where user_id=j.user_id for update;
  select * into strict j from public.vmv_customer_video_jobs where id=p_job for update;
  if j.state<>'reserved' then raise exception 'outcome_conflict';end if;
  update public.vmv_customer_wallets set reserved=reserved-j.credit_cost where user_id=j.user_id;
  update public.vmv_customer_video_jobs set state='ready',media_path=path,finished_at=now() where id=p_job;
  insert into vmv_commercial.credit_events(user_id,job_id,kind,credits) values(j.user_id,j.id,'capture',j.credit_cost);
 end if;
 update vmv_commercial.video_queue set settled_at=now() where job_id=p_job;
 return target;
end; $function$;
