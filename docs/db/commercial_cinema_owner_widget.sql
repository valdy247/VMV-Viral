create or replace function public.vmv_cinema_owner_widget_row(p_job uuid)
returns jsonb language sql security invoker set search_path = '' as $$
  select jsonb_build_object('id',j.id,'title',j.title,'state',j.state,'user_id',j.user_id,'media_path',j.media_path,
    'duration',q.draft->'durationSeconds','attempts',q.attempts,
    'videos_done',(select count(*) from vmv_commercial.cinema_usage_receipts r where r.job_id=j.id and r.stage ~ '^video-[0-6]$' and r.outcome='succeeded'),
    'scenes',jsonb_array_length(q.draft->'scenes'))
  from public.vmv_customer_video_jobs j join vmv_commercial.video_queue q on q.job_id=j.id
  where j.id=p_job and j.style='cinema-dialogue' and jsonb_typeof(q.draft->'scenes')='array';
$$;
revoke all on function public.vmv_cinema_owner_widget_row(uuid) from public,anon,authenticated;
grant execute on function public.vmv_cinema_owner_widget_row(uuid) to service_role;
