CREATE SCHEMA IF NOT EXISTS ldv_v3_private;
REVOKE ALL ON SCHEMA ldv_v3_private FROM PUBLIC, anon, authenticated;
CREATE TABLE ldv_v3_private.trip_settings (
 trip_id bigint PRIMARY KEY REFERENCES public.trips(id),
 timezone text NOT NULL DEFAULT 'Europe/Vienna',
 departure_at timestamptz, return_at timestamptz,
 opens_at timestamptz, closes_at timestamptz,
 access_mode text NOT NULL DEFAULT 'closed' CHECK(access_mode IN ('closed','legacy','scheduled')),
 revision bigint NOT NULL DEFAULT 1,
 updated_at timestamptz NOT NULL DEFAULT now(), updated_by uuid,
 CHECK(access_mode <> 'scheduled' OR (
   opens_at IS NOT NULL AND departure_at IS NOT NULL AND return_at IS NOT NULL AND closes_at IS NOT NULL
   AND opens_at <= departure_at AND departure_at < return_at AND return_at < closes_at
   AND closes_at <= return_at + interval '7 days'))
);
ALTER TABLE ldv_v3_private.trip_settings ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON ldv_v3_private.trip_settings FROM PUBLIC, anon, authenticated;
INSERT INTO ldv_v3_private.trip_settings(trip_id,access_mode)
SELECT id,'legacy' FROM public.trips WHERE is_current;

CREATE OR REPLACE FUNCTION public.ldv_access_status()
 RETURNS TABLE(is_open boolean, active_trip_id bigint)
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
  SELECT s.is_open AND EXISTS (
    SELECT 1 FROM public.trips t JOIN ldv_v3_private.trip_settings w ON w.trip_id=t.id
    WHERE t.id=s.active_trip_id AND t.is_current AND (w.access_mode='legacy'
      OR (w.access_mode='scheduled' AND now()>=w.opens_at AND now()<w.closes_at))
  ),s.active_trip_id FROM public.app_access_settings s WHERE s.id=true
$function$
;

CREATE OR REPLACE FUNCTION public.ldv_is_participant()
 RETURNS boolean
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
  select exists (
    select 1
    from public.people p
    join public.trip_participation tp
      on tp.person_id = p.id
    join public.trips t
      on t.id = tp.trip_id
    where lower(trim(p.email)) =
          lower(trim((select auth.jwt() ->> 'email')))
      and (select auth.uid()) is not null
      and t.is_current = true
      and exists(select 1 from public.ldv_access_status() s where s.is_open and s.active_trip_id=t.id)
      and tp.status = 'confirmed'
  );
$function$
;

CREATE OR REPLACE FUNCTION public.ldv_my_person_id()
 RETURNS uuid
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
  select p.id
  from public.people p
  join public.trip_participation tp
    on tp.person_id = p.id
  join public.trips t
    on t.id = tp.trip_id
  where lower(trim(p.email)) =
        lower(trim((select auth.jwt() ->> 'email')))
    and (select auth.uid()) is not null
    and t.is_current = true
      and exists(select 1 from public.ldv_access_status() s where s.is_open and s.active_trip_id=t.id)
    and tp.status = 'confirmed'
  limit 1;
$function$
;

CREATE OR REPLACE FUNCTION public.ldv_set_access(p_is_open boolean, p_trip_id bigint DEFAULT NULL::bigint)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare v_uid uuid := (select auth.uid());
begin
  if v_uid is null or not exists(select 1 from public.ldv_admins where user_id=v_uid) then
    raise exception 'Not authorized';
  end if;
  if p_is_open and p_trip_id is null then
    raise exception 'An active trip is required when opening the app';
  end if;
  if p_trip_id is not null and not exists(select 1 from public.trips where id=p_trip_id) then
    raise exception 'Unknown trip';
  end if;
  IF p_is_open AND NOT EXISTS (SELECT 1 FROM public.trips WHERE id=p_trip_id AND is_current) THEN
    RAISE EXCEPTION 'Endast aktuell resa kan öppnas.';
  END IF;
  update public.app_access_settings
    set is_open=p_is_open,
        active_trip_id=coalesce(p_trip_id,active_trip_id),
        changed_at=now(),changed_by=v_uid
    where id=true;
  insert into public.app_access_audit(is_open,active_trip_id,changed_by)
    select is_open,active_trip_id,v_uid from public.app_access_settings where id=true;
end
$function$
;


CREATE TABLE ldv_v3_private.access_period_audit (
 trip_id bigint NOT NULL REFERENCES public.trips(id),
 revision bigint NOT NULL,
 changed_at timestamptz NOT NULL DEFAULT now(),
 changed_by uuid NOT NULL,
 PRIMARY KEY(trip_id,revision)
);
ALTER TABLE ldv_v3_private.access_period_audit ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON ldv_v3_private.access_period_audit FROM PUBLIC, anon, authenticated;

CREATE FUNCTION ldv_v3_private.admin_get_period(p_trip bigint) RETURNS jsonb
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path='' AS $$
DECLARE result jsonb;
BEGIN
 IF NOT public.ldv_is_admin() THEN RAISE EXCEPTION 'Administratörsbehörighet krävs.' USING ERRCODE='42501'; END IF;
 SELECT jsonb_build_object('revision',coalesce(w.revision,0),'mode',coalesce(w.access_mode,'closed'),
   'manual_open',coalesce(s.is_open,false),'active',t.is_current,
   'opens',to_char(w.opens_at AT TIME ZONE 'Europe/Vienna','YYYY-MM-DD"T"HH24:MI'),
   'departure',to_char(w.departure_at AT TIME ZONE 'Europe/Vienna','YYYY-MM-DD"T"HH24:MI'),
   'return',to_char(w.return_at AT TIME ZONE 'Europe/Vienna','YYYY-MM-DD"T"HH24:MI'),
   'closes',to_char(w.closes_at AT TIME ZONE 'Europe/Vienna','YYYY-MM-DD"T"HH24:MI'))
 INTO STRICT result FROM public.trips t LEFT JOIN ldv_v3_private.trip_settings w ON w.trip_id=t.id
 LEFT JOIN public.app_access_settings s ON s.id AND s.active_trip_id=t.id WHERE t.id=p_trip;
 RETURN result;
END $$;
CREATE FUNCTION ldv_v3_private.admin_save_period(p_trip bigint,p_revision bigint,p_opens timestamp,p_departure timestamp,p_return timestamp,p_closes timestamp)
RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $$
DECLARE current_revision bigint;
BEGIN
 IF NOT public.ldv_is_admin() THEN RAISE EXCEPTION 'Administratörsbehörighet krävs.' USING ERRCODE='42501'; END IF;
 PERFORM 1 FROM public.trips WHERE id=p_trip FOR UPDATE;
 IF NOT FOUND THEN RAISE EXCEPTION 'Okänd resa.'; END IF;
 SELECT revision INTO current_revision FROM ldv_v3_private.trip_settings WHERE trip_id=p_trip;
 IF p_revision IS DISTINCT FROM coalesce(current_revision,0) THEN RAISE EXCEPTION 'Perioden har ändrats. Läs in den igen.'; END IF;
 IF EXISTS (SELECT 1 FROM unnest(ARRAY[p_opens,p_departure,p_return,p_closes]) d
   WHERE d IS NULL OR (d AT TIME ZONE 'Europe/Vienna' AT TIME ZONE 'Europe/Vienna')<>d
   OR ((d AT TIME ZONE 'Europe/Vienna')-interval '1 hour') AT TIME ZONE 'Europe/Vienna'=d) THEN
   RAISE EXCEPTION 'Ange fyra entydiga lokala tider.';
 END IF;
 INSERT INTO ldv_v3_private.trip_settings(trip_id,access_mode,opens_at,departure_at,return_at,closes_at,revision,updated_by)
 VALUES(p_trip,'scheduled',p_opens AT TIME ZONE 'Europe/Vienna',p_departure AT TIME ZONE 'Europe/Vienna',
 p_return AT TIME ZONE 'Europe/Vienna',p_closes AT TIME ZONE 'Europe/Vienna',coalesce(current_revision,0)+1,auth.uid())
 ON CONFLICT(trip_id) DO UPDATE SET access_mode='scheduled',opens_at=excluded.opens_at,departure_at=excluded.departure_at,
 return_at=excluded.return_at,closes_at=excluded.closes_at,revision=excluded.revision,updated_by=excluded.updated_by,updated_at=now();
 INSERT INTO ldv_v3_private.access_period_audit(trip_id,revision,changed_by) VALUES(p_trip,coalesce(current_revision,0)+1,auth.uid());
END $$;
CREATE FUNCTION public.ldv_v3_admin_get_period(p_trip bigint) RETURNS jsonb LANGUAGE sql SECURITY INVOKER SET search_path='' AS $$
 SELECT ldv_v3_private.admin_get_period(p_trip);
$$;
CREATE FUNCTION public.ldv_v3_admin_save_period(p_trip bigint,p_revision bigint,p_opens timestamp,p_departure timestamp,p_return timestamp,p_closes timestamp)
RETURNS void LANGUAGE sql SECURITY INVOKER SET search_path='' AS $$
 SELECT ldv_v3_private.admin_save_period(p_trip,p_revision,p_opens,p_departure,p_return,p_closes);
$$;
GRANT USAGE ON SCHEMA ldv_v3_private TO authenticated;
REVOKE ALL ON FUNCTION ldv_v3_private.admin_get_period(bigint),ldv_v3_private.admin_save_period(bigint,bigint,timestamp,timestamp,timestamp,timestamp),
 public.ldv_v3_admin_get_period(bigint),public.ldv_v3_admin_save_period(bigint,bigint,timestamp,timestamp,timestamp,timestamp) FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION ldv_v3_private.admin_get_period(bigint),ldv_v3_private.admin_save_period(bigint,bigint,timestamp,timestamp,timestamp,timestamp),
 public.ldv_v3_admin_get_period(bigint),public.ldv_v3_admin_save_period(bigint,bigint,timestamp,timestamp,timestamp,timestamp) TO authenticated;
