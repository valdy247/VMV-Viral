-- Dedicated commercial reference bucket. No anon/authenticated object policies.
insert into storage.buckets(id,name,public,file_size_limit,allowed_mime_types)
values('vmv-customer-cinema-refs','vmv-customer-cinema-refs',false,5000000,array['image/jpeg','audio/mpeg']::text[]);
create or replace function public.vmv_cinema_reference_path(p_job uuid,p_user uuid,p_lease uuid,p_name text,p_read boolean)
returns text language plpgsql security invoker set search_path='' as $$
declare path text; required_stage text;
begin
 if p_job is null or p_user is null or p_lease is null or p_read is null or p_name is null or p_name not in ('dialogue.mp3','character-0.jpg','character-1.jpg') then return null;end if;
 required_stage:=case p_name when 'dialogue.mp3' then 'dialogue' when 'character-0.jpg' then 'reference-0' else 'reference-1' end;
 if not exists(select 1 from vmv_commercial.video_queue q join public.vmv_customer_video_jobs j on j.id=q.job_id join vmv_commercial.accounts a on a.user_id=j.user_id join vmv_commercial.cinema_paid_stages s on s.job_id=j.id and s.lease_id=q.lease_id and s.stage=required_stage join public.vmv_video_catalog c on c.code=j.style where q.job_id=p_job and j.user_id=p_user and j.style='cinema-dialogue' and j.state='reserved' and a.status='active' and c.generation_enabled and q.lease_id=p_lease and q.attempts=1 and q.settled_at is null and q.lease_until>clock_timestamp() and q.deadline>clock_timestamp()) then return null;end if;
 path:=p_user::text||'/'||p_job::text||'/'||p_lease::text||'/'||p_name;
 if p_read and not exists(select 1 from storage.objects where bucket_id='vmv-customer-cinema-refs' and name=path) then return null;end if;
 return path;
end;$$;
revoke all on function public.vmv_cinema_reference_path(uuid,uuid,uuid,text,boolean) from public,anon,authenticated;
grant execute on function public.vmv_cinema_reference_path(uuid,uuid,uuid,text,boolean) to service_role;