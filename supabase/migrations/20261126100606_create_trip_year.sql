ALTER TABLE ldv_v3_private.trip_settings ADD COLUMN creation_request uuid UNIQUE, ADD COLUMN creation_hash text, ADD COLUMN created_by uuid;
CREATE FUNCTION ldv_v3_private.create_trip(p_year integer,p_destination text,p_source bigint,p_people uuid[],p_request uuid)
RETURNS bigint LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $$
DECLARE ids uuid[]; destination_name text:=trim(p_destination); fingerprint text; target bigint; existing ldv_v3_private.trip_settings%ROWTYPE;
BEGIN
 IF NOT public.ldv_is_admin() THEN RAISE EXCEPTION 'Administratörsbehörighet krävs.' USING ERRCODE='42501'; END IF;
 IF p_request IS NULL OR p_year IS NULL OR p_year NOT BETWEEN 1900 AND 9999 OR coalesce(length(destination_name),0) NOT BETWEEN 1 AND 160 THEN RAISE EXCEPTION 'Ange år och destination.'; END IF;
 ids:=ARRAY(SELECT DISTINCT id FROM unnest(p_people) id ORDER BY id);
 IF array_position(ids,NULL) IS NOT NULL OR cardinality(ids)>1000 OR cardinality(ids)<>coalesce(cardinality(p_people),0) THEN RAISE EXCEPTION 'Ogiltigt urval.'; END IF;
 fingerprint:=md5(jsonb_build_array(p_year,destination_name,p_source,ids)::text);
 LOCK TABLE public.trips IN SHARE ROW EXCLUSIVE MODE;
 SELECT * INTO existing FROM ldv_v3_private.trip_settings WHERE creation_request=p_request;
 IF FOUND THEN
  IF existing.created_by IS DISTINCT FROM auth.uid() OR existing.creation_hash IS DISTINCT FROM fingerprint THEN RAISE EXCEPTION 'Ogiltigt återförsök.'; END IF;
  RETURN existing.trip_id;
 END IF;
 IF EXISTS(SELECT FROM public.trips WHERE year=p_year) THEN RAISE EXCEPTION 'Reseåret finns redan.'; END IF;
 IF p_source IS NOT NULL AND NOT EXISTS(SELECT FROM public.trips WHERE id=p_source) THEN RAISE EXCEPTION 'Källresan finns inte.'; END IF;
 LOCK TABLE public.trip_participation IN SHARE ROW EXCLUSIVE MODE;
 IF cardinality(ids)<>(SELECT count(*) FROM public.trip_participation WHERE trip_id=p_source AND person_id=ANY(ids) AND status IN ('confirmed','pending')) THEN RAISE EXCEPTION 'Urvalet på källresan har ändrats.'; END IF;
 INSERT INTO public.trips(year,destination,is_current) VALUES(p_year,destination_name,false) RETURNING id INTO target;
 INSERT INTO ldv_v3_private.trip_settings(trip_id,access_mode,creation_request,creation_hash,created_by)
 VALUES(target,'closed',p_request,fingerprint,auth.uid());
 INSERT INTO public.trip_participation(trip_id,person_id,status) SELECT target,id,'pending' FROM unnest(ids) id;
 RETURN target;
END $$;
CREATE FUNCTION public.ldv_v3_admin_create_trip(p_year integer,p_destination text,p_source bigint,p_people uuid[],p_request uuid) RETURNS bigint
LANGUAGE sql SECURITY INVOKER SET search_path='' AS $$ SELECT ldv_v3_private.create_trip(p_year,p_destination,p_source,p_people,p_request) $$;
REVOKE ALL ON FUNCTION ldv_v3_private.create_trip(integer,text,bigint,uuid[],uuid),public.ldv_v3_admin_create_trip(integer,text,bigint,uuid[],uuid) FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION ldv_v3_private.create_trip(integer,text,bigint,uuid[],uuid),public.ldv_v3_admin_create_trip(integer,text,bigint,uuid[],uuid) TO authenticated;
