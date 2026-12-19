CREATE OR REPLACE FUNCTION vmv_viral.admit_dialogue_audio(p_id uuid,p_hash text,p_data jsonb,p_cents integer)
RETURNS jsonb LANGUAGE plpgsql SECURITY INVOKER SET search_path TO '' AS $$
DECLARE cfg vmv_viral.settings%ROWTYPE; existing vmv_viral.jobs%ROWTYPE; spent bigint;
BEGIN
 IF p_cents NOT IN (30,60) OR coalesce(p_data->>'model','eleven_v3') NOT IN ('eleven_v3','eleven_v4') OR p_hash !~ '^[a-f0-9]{64}$' OR p_data->>'kind' IS DISTINCT FROM 'dialogue_audio' OR p_data->>'inputHash' IS DISTINCT FROM p_hash THEN
   RAISE EXCEPTION 'Invalid dialogue reservation';
 END IF;
 SELECT * INTO cfg FROM vmv_viral.settings WHERE id=true FOR UPDATE;
 IF NOT FOUND THEN RAISE EXCEPTION 'Monthly budget unavailable'; END IF;
 SELECT * INTO existing FROM vmv_viral.jobs WHERE id=p_id OR idempotency_key='audio:'||p_id::text;
 IF FOUND THEN
   IF existing.video_id IS NOT NULL OR existing.data->>'kind' IS DISTINCT FROM 'dialogue_audio' OR existing.data->>'inputHash' IS DISTINCT FROM p_hash THEN
     RETURN jsonb_build_object('conflict',true);
   END IF;
   RETURN jsonb_build_object('claimed',false,'state',existing.state);
 END IF;
 IF cfg.emergency_stop THEN RAISE EXCEPTION 'Emergency stop'; END IF;
 UPDATE vmv_viral.jobs SET state='interrupted',data=data||'{"step":"Trabajo interrumpido; no se reintenta automáticamente"}'::jsonb
 WHERE video_id IS NULL AND data->>'kind'='dialogue_audio' AND state='working' AND lease_expires_at<now();
 IF EXISTS(SELECT 1 FROM vmv_viral.jobs WHERE state IN ('queued','working')) THEN RAISE EXCEPTION 'Job already active'; END IF;
 SELECT coalesce(sum(reserved_cents),0) INTO spent FROM vmv_viral.jobs WHERE created_at>=date_trunc('month',now() AT TIME ZONE 'UTC') AT TIME ZONE 'UTC';
 IF cfg.budget_limits_enabled AND spent+p_cents>cfg.monthly_budget_cents THEN RAISE EXCEPTION 'Monthly budget unavailable'; END IF;
 INSERT INTO vmv_viral.jobs(id,video_id,idempotency_key,state,data,reserved_cents,lease_expires_at)
 VALUES(p_id,NULL,'audio:'||p_id::text,'working',p_data,p_cents,now()+interval '10 minutes');
 INSERT INTO vmv_viral.costs(job_id,provider,amount_usd,estimated,metadata)
 VALUES(p_id,'elevenlabs',p_cents::numeric/100,true,jsonb_build_object('kind','dialogue_audio','model',coalesce(p_data->>'model','eleven_v3'),'reservation',true));
 RETURN jsonb_build_object('claimed',true,'state','working');
END;
$$;
REVOKE ALL ON FUNCTION vmv_viral.admit_dialogue_audio(uuid,text,jsonb,integer) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION vmv_viral.admit_dialogue_audio(uuid,text,jsonb,integer) TO service_role;
