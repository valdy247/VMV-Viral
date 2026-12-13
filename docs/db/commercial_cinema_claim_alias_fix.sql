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
 where vj.style='cinema-dialogue' and vj.state='reserved' and a.status='active' and v.settled_at is null and v.attempts=0 and v.lease_id is null and v.deadline>clock_timestamp()
 order by v.created_at,v.job_id limit 1 for update of v skip locked;
 if not found then return null;end if;
 select * into strict j from public.vmv_customer_video_jobs where id=q.job_id;
 token:=gen_random_uuid();
 update vmv_commercial.video_queue set attempts=1,lease_id=token,lease_until=least(deadline,clock_timestamp()+interval '15 minutes') where job_id=q.job_id;
 return jsonb_build_object('job_id',j.id,'user_id',j.user_id,'request_id',j.request_id,'title',j.title,'style',j.style,'draft',q.draft,'lease_id',token,'attempt',1,'media_path',j.user_id::text||'/'||j.id::text||'/'||token::text||'.mp4');
end;$$;
revoke all on function public.vmv_claim_cinema() from public,anon,authenticated;
grant execute on function public.vmv_claim_cinema() to service_role;