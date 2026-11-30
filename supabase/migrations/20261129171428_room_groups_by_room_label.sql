-- Rum för fler än två personer.
-- Rumskamrater är alla bekräftade deltagare på resan med samma rumsnummer.
-- Utan rumsnummer gäller som tidigare ett ömsesidigt par (båda har valt varandra).
-- Tabeller, rättigheter, publiceringsregler och funktionernas signaturer är oförändrade.

CREATE OR REPLACE FUNCTION ldv_v3_private.my_roommates() RETURNS TABLE(person_id uuid)
LANGUAGE sql STABLE SECURITY DEFINER SET search_path='' AS $$
 WITH me AS (
  SELECT r.trip_id, r.person_id, r.roommate_person_id, nullif(lower(btrim(r.room_label)),'') AS label
  FROM public.ldv_access_status() a
  JOIN ldv_v3_private.trip_settings s ON s.trip_id=a.active_trip_id
  JOIN public.room_assignments r ON r.trip_id=s.trip_id AND r.person_id=public.ldv_my_person_id()
  WHERE a.is_open AND s.rooms_published_at IS NOT NULL AND s.published_room_revision=s.room_revision AND now()<s.return_at
 )
 SELECT other.person_id
 FROM me
 JOIN public.room_assignments other ON other.trip_id=me.trip_id AND other.person_id<>me.person_id
 JOIN public.trip_participation tp ON tp.trip_id=other.trip_id AND tp.person_id=other.person_id AND tp.status='confirmed'
 WHERE (me.label IS NOT NULL AND nullif(lower(btrim(other.room_label)),'')=me.label)
    OR (me.label IS NULL AND nullif(btrim(other.room_label),'') IS NULL
        AND other.person_id=me.roommate_person_id AND other.roommate_person_id=me.person_id);
$$;

CREATE OR REPLACE FUNCTION ldv_v3_private.room_preview(p_trip bigint) RETURNS jsonb
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path='' AS $$
DECLARE result jsonb;
BEGIN
 IF NOT public.ldv_is_admin() THEN RAISE EXCEPTION 'Administratörsbehörighet krävs.' USING ERRCODE='42501'; END IF;
 WITH placed AS (
  SELECT r.person_id, r.roommate_person_id, nullif(btrim(r.room_label),'') AS shown_label,
         nullif(lower(btrim(r.room_label)),'') AS label, p.first_name, p.last_name,
         concat_ws(' ',p.first_name,p.last_name) AS name
  FROM public.room_assignments r
  JOIN public.people p ON p.id=r.person_id
  JOIN public.trip_participation tp ON tp.trip_id=r.trip_id AND tp.person_id=r.person_id AND tp.status='confirmed'
  WHERE r.trip_id=p_trip
 ), keyed AS (
  SELECT x.*, CASE
    WHEN x.label IS NOT NULL THEN 'room:'||x.label
    WHEN EXISTS (SELECT 1 FROM placed y WHERE y.person_id=x.roommate_person_id AND y.roommate_person_id=x.person_id AND y.label IS NULL)
      THEN 'pair:'||least(x.person_id::text,x.roommate_person_id::text)||':'||greatest(x.person_id::text,x.roommate_person_id::text)
   END AS group_key
  FROM placed x
 ), grouped AS (
  SELECT group_key, min(shown_label) AS shown_label,
         jsonb_agg(name ORDER BY last_name,first_name,person_id) AS names
  FROM keyed WHERE group_key IS NOT NULL
  GROUP BY group_key HAVING count(*)>=2
 )
 SELECT jsonb_build_object('revision',coalesce(s.room_revision,0),'published_at',s.rooms_published_at,
   'has_return',s.return_at IS NOT NULL,
   -- pairs behålls för äldre adminversioner och innehåller nu hela rummet.
   'pairs',coalesce((SELECT jsonb_agg(g.names ORDER BY g.shown_label NULLS LAST, g.names->>0) FROM grouped g),'[]'::jsonb),
   'rooms',coalesce((SELECT jsonb_agg(jsonb_build_object('label',g.shown_label,'people',g.names) ORDER BY g.shown_label NULLS LAST, g.names->>0) FROM grouped g),'[]'::jsonb))
 INTO STRICT result FROM public.trips t LEFT JOIN ldv_v3_private.trip_settings s ON s.trip_id=t.id WHERE t.id=p_trip;
 RETURN result;
END $$;

-- CREATE OR REPLACE behåller befintliga rättigheter. De upprepas här för tydlighet.
REVOKE ALL ON FUNCTION ldv_v3_private.my_roommates(),ldv_v3_private.room_preview(bigint) FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION ldv_v3_private.my_roommates(),ldv_v3_private.room_preview(bigint) TO authenticated;
