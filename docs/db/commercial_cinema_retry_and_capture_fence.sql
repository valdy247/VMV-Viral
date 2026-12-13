-- Keep current free worker isolated from paid jobs; paid claim requires a separate future capability.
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
 where v.settled_at is null and vj.state='reserved' and a.status='active' and vj.style='stickman-15'
 and v.deadline>clock_timestamp() and v.attempts<3 and (v.lease_until is null or v.lease_until<=clock_timestamp())
 order by v.created_at,v.job_id limit 1 for update of v skip locked;
 if not found then return null;end if;
 select * into strict j from public.vmv_customer_video_jobs where id=q.job_id;
 token:=gen_random_uuid();
 update vmv_commercial.video_queue set attempts=attempts+1,lease_id=token,lease_until=least(deadline,clock_timestamp()+interval '15 minutes') where job_id=q.job_id;
 return jsonb_build_object('job_id',j.id,'user_id',j.user_id,'request_id',j.request_id,'title',j.title,'style',j.style,'draft',q.draft,'lease_id',token,'attempt',q.attempts+1,'media_path',j.user_id::text||'/'||j.id::text||'/'||token::text||'.mp4');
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
 and (v.deadline<=clock_timestamp() or v.attempts>=3 or (j.style='cinema-dialogue' and v.attempts>=1) or not exists(select 1 from vmv_commercial.accounts a where a.user_id=j.user_id and a.status='active'))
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
  if j.style='cinema-dialogue' and (q.attempts<>1 or not exists(select 1 from vmv_commercial.cinema_paid_stages where job_id=p_job and stage='audit' and lease_id=p_lease)) then raise exception 'cinema_audit_required';end if;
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
revoke all on function public.vmv_claim_customer_video(),public.vmv_expire_customer_video(),public.vmv_settle_customer_video(uuid,uuid,boolean) from public,anon,authenticated;
grant execute on function public.vmv_claim_customer_video(),public.vmv_expire_customer_video(),public.vmv_settle_customer_video(uuid,uuid,boolean) to service_role;
