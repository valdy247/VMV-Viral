create table vmv_commercial.cinema_usage_receipts (
  job_id uuid not null,
  stage text not null,
  outcome text not null check (outcome in ('succeeded','failed','unknown')),
  request_id text check (request_id ~ '^[A-Za-z0-9:_-]{1,160}$'),
  actual_microusd bigint check (actual_microusd between 0 and 10000000000),
  estimated_microusd bigint check (estimated_microusd between 0 and 10000000000),
  units bigint check (units between 0 and 1000000),
  unit text check (unit in ('credits','audio_ms','seconds','images')),
  recorded_at timestamptz not null default now(),
  primary key (job_id, stage),
  foreign key (job_id, stage) references vmv_commercial.cinema_paid_stages(job_id, stage) on delete restrict
);
alter table vmv_commercial.cinema_usage_receipts enable row level security;
alter table vmv_commercial.cinema_usage_receipts force row level security;
revoke all on table vmv_commercial.cinema_usage_receipts from public,anon,authenticated;
grant select,insert on table vmv_commercial.cinema_usage_receipts to service_role;

create or replace function public.vmv_record_cinema_usage(p_job uuid, p_user uuid, p_lease uuid, p_stage text, p_receipt jsonb)
returns boolean language plpgsql security invoker set search_path = '' as $$
declare receipt vmv_commercial.cinema_usage_receipts%rowtype;
begin
  if p_job is null or p_user is null or p_lease is null or p_stage is null or p_receipt is null
    or jsonb_typeof(p_receipt)<>'object' or octet_length(p_receipt::text)>1500 then return false; end if;
  if not exists(select 1 from vmv_commercial.cinema_paid_stages s join public.vmv_customer_video_jobs j on j.id=s.job_id
    where s.job_id=p_job and s.stage=p_stage and s.lease_id=p_lease and j.user_id=p_user and j.style='cinema-dialogue') then return false; end if;
  insert into vmv_commercial.cinema_usage_receipts(job_id,stage,outcome,request_id,actual_microusd,estimated_microusd,units,unit)
  values(p_job,p_stage,p_receipt->>'outcome',p_receipt->>'request_id',(p_receipt->>'actual_microusd')::bigint,(p_receipt->>'estimated_microusd')::bigint,(p_receipt->>'units')::bigint,p_receipt->>'unit')
  on conflict(job_id,stage) do nothing;
  if found then return true; end if;
  select * into receipt from vmv_commercial.cinema_usage_receipts where job_id=p_job and stage=p_stage;
  return receipt.outcome is not distinct from p_receipt->>'outcome' and receipt.request_id is not distinct from p_receipt->>'request_id'
    and receipt.actual_microusd is not distinct from (p_receipt->>'actual_microusd')::bigint and receipt.estimated_microusd is not distinct from (p_receipt->>'estimated_microusd')::bigint and receipt.units is not distinct from (p_receipt->>'units')::bigint
    and receipt.unit is not distinct from p_receipt->>'unit';
end; $$;

create or replace function public.vmv_cinema_admin_jobs(p_before timestamptz default null, p_before_id uuid default null)
returns jsonb language sql security invoker set search_path = '' as $$
  with jobs as (
    select j.id,j.title,j.state,j.credit_cost,j.created_at,j.finished_at,b.max_microusd,
      q.draft->>'durationSeconds' as seconds,
      case when jsonb_typeof(q.draft->'scenes')='array' then jsonb_array_length(q.draft->'scenes') else 1 end as scene_count
    from public.vmv_customer_video_jobs j
    left join vmv_commercial.video_queue q on q.job_id=j.id
    left join vmv_commercial.cinema_job_budget b on b.job_id=j.id
    where j.style='cinema-dialogue' and ((p_before is null and p_before_id is null) or (j.created_at,j.id)<(p_before,p_before_id))
    order by j.created_at desc,j.id desc limit 25
  )
  select coalesce(jsonb_agg(to_jsonb(jobs) || jsonb_build_object('stages', coalesce(ops.stages,'[]'::jsonb)) order by jobs.created_at desc,jobs.id desc),'[]'::jsonb)
  from jobs left join lateral (
    select jsonb_agg(jsonb_build_object('stage',s.stage,'reserved_microusd',s.reserved_microusd,'authorized_at',s.authorized_at,
      'provider',case when s.stage like 'dialogue%' then 'ElevenLabs' when s.stage like 'audit%' then 'OpenAI' else 'AI Gateway' end,
      'model',case when s.stage like 'dialogue%' then 'eleven_v3' when s.stage like 'audit%' then 'whisper-1' when s.stage like 'reference%' then 'recraft/recraft-v4.1-flash' else 'bytedance/seedance-2.0-mini' end,
      'outcome',r.outcome,'request_id',r.request_id,'actual_microusd',r.actual_microusd,'estimated_microusd',r.estimated_microusd,'unit',r.unit,'units',r.units)
      order by s.authorized_at,s.stage) as stages
    from vmv_commercial.cinema_paid_stages s left join vmv_commercial.cinema_usage_receipts r using(job_id,stage)
    where s.job_id=jobs.id
  ) ops on true;
$$;
revoke all on function public.vmv_record_cinema_usage(uuid,uuid,uuid,text,jsonb),public.vmv_cinema_admin_jobs(timestamptz,uuid) from public,anon,authenticated;
grant execute on function public.vmv_record_cinema_usage(uuid,uuid,uuid,text,jsonb),public.vmv_cinema_admin_jobs(timestamptz,uuid) to service_role;
