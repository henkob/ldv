ALTER TABLE ldv_v3_private.trip_settings
 ADD COLUMN room_revision bigint NOT NULL DEFAULT 0,
 ADD COLUMN published_room_revision bigint,
 ADD COLUMN rooms_published_at timestamptz;
CREATE FUNCTION ldv_v3_private.room_assignment_changed() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $$
DECLARE target bigint;
BEGIN
 IF TG_OP='UPDATE' AND NEW IS NOT DISTINCT FROM OLD THEN RETURN NULL; END IF;
 IF TG_OP='DELETE' THEN target=OLD.trip_id; ELSE target=NEW.trip_id; END IF;
 INSERT INTO ldv_v3_private.trip_settings(trip_id,room_revision) VALUES(target,1)
 ON CONFLICT(trip_id) DO UPDATE SET room_revision=ldv_v3_private.trip_settings.room_revision+1,rooms_published_at=NULL,published_room_revision=NULL;
 IF TG_OP='UPDATE' AND OLD.trip_id<>target THEN
   UPDATE ldv_v3_private.trip_settings SET room_revision=room_revision+1,rooms_published_at=NULL,published_room_revision=NULL WHERE trip_id=OLD.trip_id;
 END IF;
 RETURN NULL;
END $$;
REVOKE ALL ON FUNCTION ldv_v3_private.room_assignment_changed() FROM PUBLIC,anon,authenticated;
CREATE TRIGGER ldv_room_revision AFTER INSERT OR UPDATE OR DELETE ON public.room_assignments
FOR EACH ROW EXECUTE FUNCTION ldv_v3_private.room_assignment_changed();
CREATE FUNCTION ldv_v3_private.room_preview(p_trip bigint) RETURNS jsonb
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path='' AS $$
DECLARE result jsonb;
BEGIN
 IF NOT public.ldv_is_admin() THEN RAISE EXCEPTION 'Administratörsbehörighet krävs.' USING ERRCODE='42501'; END IF;
 SELECT jsonb_build_object('revision',coalesce(s.room_revision,0),'published_at',s.rooms_published_at,
   'has_return',s.return_at IS NOT NULL,'pairs',coalesce((
   SELECT jsonb_agg(jsonb_build_array(concat_ws(' ',p.first_name,p.last_name),concat_ws(' ',m.first_name,m.last_name)) ORDER BY p.last_name,p.first_name,p.id)
   FROM public.room_assignments r JOIN public.room_assignments other ON other.trip_id=r.trip_id AND other.person_id=r.roommate_person_id AND other.roommate_person_id=r.person_id
   JOIN public.people p ON p.id=r.person_id JOIN public.people m ON m.id=r.roommate_person_id
   WHERE r.trip_id=t.id AND r.person_id<r.roommate_person_id),'[]'::jsonb))
 INTO STRICT result FROM public.trips t LEFT JOIN ldv_v3_private.trip_settings s ON s.trip_id=t.id WHERE t.id=p_trip;
 RETURN result;
END $$;
CREATE FUNCTION ldv_v3_private.publish_rooms(p_trip bigint,p_revision bigint,p_publish boolean) RETURNS void
LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $$
BEGIN
 IF NOT public.ldv_is_admin() THEN RAISE EXCEPTION 'Administratörsbehörighet krävs.' USING ERRCODE='42501'; END IF;
 UPDATE ldv_v3_private.trip_settings SET published_room_revision=CASE WHEN p_publish THEN room_revision END, rooms_published_at=CASE WHEN p_publish THEN now() END
 WHERE trip_id=p_trip AND room_revision=p_revision AND (NOT p_publish OR return_at>now());
 IF NOT FOUND THEN RAISE EXCEPTION 'Kontrollera hemkomsttiden och förhandsgranska fördelningen igen.'; END IF;
END $$;
CREATE FUNCTION ldv_v3_private.my_roommates() RETURNS TABLE(person_id uuid)
LANGUAGE sql STABLE SECURITY DEFINER SET search_path='' AS $$
 SELECT other.person_id FROM public.ldv_access_status() a
 JOIN ldv_v3_private.trip_settings s ON s.trip_id=a.active_trip_id
 JOIN public.room_assignments r ON r.trip_id=s.trip_id AND r.person_id=public.ldv_my_person_id()
 JOIN public.room_assignments other ON other.trip_id=r.trip_id AND other.person_id=r.roommate_person_id AND other.roommate_person_id=r.person_id
 JOIN public.trip_participation tp ON tp.trip_id=r.trip_id AND tp.person_id=other.person_id AND tp.status='confirmed'
 WHERE a.is_open AND s.rooms_published_at IS NOT NULL AND s.published_room_revision=s.room_revision AND now()<s.return_at;
$$;
CREATE FUNCTION public.ldv_v3_my_roommates() RETURNS TABLE(person_id uuid) LANGUAGE sql STABLE SECURITY INVOKER SET search_path='' AS $$ SELECT * FROM ldv_v3_private.my_roommates() $$;
CREATE FUNCTION public.ldv_v3_admin_room_preview(p_trip bigint) RETURNS jsonb LANGUAGE sql STABLE SECURITY INVOKER SET search_path='' AS $$ SELECT ldv_v3_private.room_preview(p_trip) $$;
CREATE FUNCTION public.ldv_v3_admin_publish_rooms(p_trip bigint,p_revision bigint,p_publish boolean) RETURNS void LANGUAGE sql SECURITY INVOKER SET search_path='' AS $$ SELECT ldv_v3_private.publish_rooms(p_trip,p_revision,p_publish) $$;
REVOKE ALL ON FUNCTION ldv_v3_private.my_roommates(),ldv_v3_private.room_preview(bigint),ldv_v3_private.publish_rooms(bigint,bigint,boolean),
public.ldv_v3_my_roommates(),public.ldv_v3_admin_room_preview(bigint),public.ldv_v3_admin_publish_rooms(bigint,bigint,boolean) FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION ldv_v3_private.my_roommates(),ldv_v3_private.room_preview(bigint),ldv_v3_private.publish_rooms(bigint,bigint,boolean),
public.ldv_v3_my_roommates(),public.ldv_v3_admin_room_preview(bigint),public.ldv_v3_admin_publish_rooms(bigint,bigint,boolean) TO authenticated;
