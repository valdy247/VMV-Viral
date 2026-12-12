-- Applied to the isolated commercial project; canonical final schema.
create table vmv_commercial.video_queue (
 job_id uuid primary key references public.vmv_customer_video_jobs(id) on delete restrict,
 draft jsonb not null check (jsonb_typeof(draft)='object' and octet_length(draft::text)<=32000),
 attempts integer not null default 0 check (attempts between 0 and 3),
 lease_id uuid,
 lease_until timestamptz,
 deadline timestamptz not null default now()+interval '1 hour',
 created_at timestamptz not null default now(),
 settled_at timestamptz,
 check ((lease_id is null)=(lease_until is null))
);
alter table vmv_commercial.video_queue enable row level security;
alter table vmv_commercial.video_queue force row level security;
revoke all on vmv_commercial.video_queue from public,anon,authenticated;
grant select,insert,update on vmv_commercial.video_queue to service_role;
create index vmv_video_queue_pending_idx on vmv_commercial.video_queue(created_at) where settled_at is null;
CREATE OR REPLACE FUNCTION public.vmv_claim_customer_video()
 RETURNS jsonb
 LANGUAGE plpgsql
 SET search_path TO ''
AS $function$
declare q vmv_commercial.video_queue%rowtype; j public.vmv_customer_video_jobs%rowtype; token uuid;
begin
 select v.* into q from vmv_commercial.video_queue v
 join public.vmv_customer_video_jobs vj on vj.id=v.job_id
 join vmv_commercial.accounts a on a.user_id=vj.user_id
 where v.settled_at is null and vj.state='reserved' and a.status='active'
 and v.deadline>clock_timestamp() and v.attempts<3 and (v.lease_until is null or v.lease_until<=clock_timestamp())
 order by v.created_at,v.job_id limit 1 for update of v skip locked;
 if not found then return null;end if;
 select * into strict j from public.vmv_customer_video_jobs where id=q.job_id;
 token:=gen_random_uuid();
 update vmv_commercial.video_queue set attempts=attempts+1,lease_id=token,lease_until=least(deadline,clock_timestamp()+interval '15 minutes') where job_id=q.job_id;
 return jsonb_build_object('job_id',j.id,'user_id',j.user_id,'request_id',j.request_id,'title',j.title,'style',j.style,'draft',q.draft,'lease_id',token,'attempt',q.attempts+1,'media_path',j.user_id::text||'/'||j.id::text||'/'||token::text||'.mp4');
end; $function$;

CREATE OR REPLACE FUNCTION public.vmv_enqueue_customer_video(p_user uuid, p_request uuid, p_title text, p_catalog text, p_expected_cost bigint, p_draft jsonb)
 RETURNS uuid
 LANGUAGE plpgsql
 SET search_path TO ''
AS $function$
declare j public.vmv_customer_video_jobs%rowtype; q vmv_commercial.video_queue%rowtype; c public.vmv_video_catalog%rowtype; jid uuid;
begin
 if p_user is null or p_request is null or p_title is null or char_length(btrim(p_title)) not between 1 and 160 or p_catalog is null or p_expected_cost is null or p_expected_cost<=0 or p_draft is null or jsonb_typeof(p_draft)<>'object' or octet_length(p_draft::text)>32000 then raise exception 'invalid_draft';end if;
 if not exists(select 1 from vmv_commercial.accounts where user_id=p_user and status='active') then raise exception 'account_not_active';end if;
 select * into j from public.vmv_customer_video_jobs where user_id=p_user and request_id=p_request;
 if found then
  select * into q from vmv_commercial.video_queue where job_id=j.id;
  if not found or j.title is distinct from p_title or j.style is distinct from p_catalog or j.credit_cost<>p_expected_cost or q.draft is distinct from p_draft then raise exception 'idempotency_conflict';end if;
  return j.id;
 end if;
 select * into c from public.vmv_video_catalog where code=p_catalog for share;
 if not found or not c.generation_enabled then raise exception 'generation_disabled';end if;
 if c.credit_cost<>p_expected_cost then raise exception 'quote_changed';end if;
 jid:=vmv_commercial.reserve_video(p_user,p_request,p_title,p_catalog,c.credit_cost);
 insert into vmv_commercial.video_queue(job_id,draft) values(jid,p_draft) on conflict(job_id) do nothing;
 select * into q from vmv_commercial.video_queue where job_id=jid;
 if q.draft is distinct from p_draft then raise exception 'idempotency_conflict';end if;
 return jid;
end; $function$;

CREATE OR REPLACE FUNCTION public.vmv_expire_customer_video()
 RETURNS uuid
 LANGUAGE plpgsql
 SET search_path TO ''
AS $function$
declare q vmv_commercial.video_queue%rowtype;
begin
 select v.* into q from vmv_commercial.video_queue v join public.vmv_customer_video_jobs j on j.id=v.job_id
 where v.settled_at is null and j.state='reserved' and (v.lease_until is null or v.lease_until<=clock_timestamp())
 and (v.deadline<=clock_timestamp() or v.attempts>=3 or not exists(select 1 from vmv_commercial.accounts a where a.user_id=j.user_id and a.status='active'))
 order by v.created_at,v.job_id limit 1 for update of v skip locked;
 if not found then return null;end if;
 perform vmv_commercial.finish_video(q.job_id,false,null);
 update vmv_commercial.video_queue set settled_at=now() where job_id=q.job_id;
 return q.job_id;
end; $function$;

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

revoke all on function public.vmv_enqueue_customer_video(uuid,uuid,text,text,bigint,jsonb),public.vmv_claim_customer_video(),public.vmv_settle_customer_video(uuid,uuid,boolean),public.vmv_expire_customer_video() from public,anon,authenticated;
grant execute on function public.vmv_enqueue_customer_video(uuid,uuid,text,text,bigint,jsonb),public.vmv_claim_customer_video(),public.vmv_settle_customer_video(uuid,uuid,boolean),public.vmv_expire_customer_video() to service_role;
