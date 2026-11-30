CREATE TABLE ldv_v3_private.import_receipts (
 request_id uuid PRIMARY KEY, actor_id uuid NOT NULL, trip_id bigint NOT NULL REFERENCES public.trips(id),
 input_hash text NOT NULL, imported integer NOT NULL, created_at timestamptz NOT NULL DEFAULT now()
);
ALTER TABLE ldv_v3_private.import_receipts ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON ldv_v3_private.import_receipts FROM PUBLIC,anon,authenticated;

CREATE FUNCTION ldv_v3_private.trip_import(p_trip bigint,p_rows jsonb,p_expected text,p_request uuid)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $$
DECLARE changes jsonb; stamp text; n integer; previous ldv_v3_private.import_receipts%ROWTYPE;
 input_hash text; actor uuid:=auth.uid();
BEGIN
 IF NOT public.ldv_is_admin() THEN RAISE EXCEPTION 'Administratörsbehörighet krävs.' USING ERRCODE='42501'; END IF;
 IF p_trip IS NULL OR NOT EXISTS(SELECT 1 FROM public.trips WHERE id=p_trip) THEN RAISE EXCEPTION 'Välj en befintlig resa.'; END IF;
 IF p_rows IS NULL OR jsonb_typeof(p_rows)<>'array' THEN RAISE EXCEPTION 'Importen kräver en lista.'; END IF;
 n:=jsonb_array_length(p_rows);
 IF n NOT BETWEEN 1 AND 1000 OR octet_length(p_rows::text)>2000000 THEN RAISE EXCEPTION 'Filen är tom eller för stor.'; END IF;
 IF EXISTS(SELECT FROM jsonb_array_elements(p_rows) x WHERE jsonb_typeof(x)<>'object') THEN RAISE EXCEPTION 'Ogiltig rad.'; END IF;
 IF EXISTS(SELECT FROM jsonb_array_elements(p_rows) x WHERE NOT (x?'person_id') OR jsonb_typeof(x->'person_id')<>'string' OR
  (x-ARRAY['person_id','first_name','last_name','nickname','phone','who_is_who'])<>'{}'::jsonb OR EXISTS(
   SELECT FROM jsonb_each(x) v WHERE jsonb_typeof(v.value)<>'string' OR length(v.value#>>'{}')>5000)) THEN
  RAISE EXCEPTION 'Importen innehåller ogiltiga fält.'; END IF;
 IF n<>(SELECT count(DISTINCT (x->>'person_id')::uuid) FROM jsonb_array_elements(p_rows) x) THEN RAISE EXCEPTION 'Samma person finns flera gånger i filen.'; END IF;
 IF (p_request IS NULL)<>(p_expected IS NULL) THEN RAISE EXCEPTION 'Förhandsgranska före import.'; END IF;
 IF p_request IS NOT NULL THEN
  LOCK TABLE public.people,public.trip_participation IN SHARE ROW EXCLUSIVE MODE;
  input_hash:=md5(p_rows::text||'/'||p_expected);
  SELECT * INTO previous FROM ldv_v3_private.import_receipts WHERE request_id=p_request;
  IF FOUND THEN
   IF previous.actor_id<>actor OR previous.trip_id<>p_trip OR previous.input_hash<>input_hash THEN RAISE EXCEPTION 'Ogiltigt återförsök.'; END IF;
   RETURN jsonb_build_object('imported',previous.imported);
  END IF;
 END IF;
 SELECT jsonb_agg(jsonb_build_object('id',p.id,'person',concat_ws(' ',p.first_name,p.last_name),'status',tp.status,
  'changes',coalesce((SELECT jsonb_object_agg(v.key,jsonb_build_array(to_jsonb(p)->>v.key,trim(v.value)))
   FROM jsonb_each_text(x-'person_id') v WHERE nullif(trim(v.value),'') IS NOT NULL AND trim(v.value) IS DISTINCT FROM to_jsonb(p)->>v.key),'{}'::jsonb)) ORDER BY p.id)
 INTO changes FROM jsonb_array_elements(p_rows) x JOIN public.people p ON p.id=(x->>'person_id')::uuid
 LEFT JOIN public.trip_participation tp ON tp.person_id=p.id AND tp.trip_id=p_trip;
 IF coalesce(jsonb_array_length(changes),0)<>n THEN RAISE EXCEPTION 'Okänt person-id. Kontrollera personen i registret.'; END IF;
 IF EXISTS(SELECT FROM jsonb_array_elements(changes) x WHERE x->>'status'='cancelled') THEN RAISE EXCEPTION 'En tidigare avbokad deltagare måste hanteras manuellt.'; END IF;
 stamp:=md5(jsonb_build_array(p_trip,p_rows,changes)::text);
 IF p_request IS NULL THEN RETURN jsonb_build_object('hash',stamp,'rows',changes); END IF;
 IF p_expected IS DISTINCT FROM stamp THEN RAISE EXCEPTION 'Underlaget har ändrats. Förhandsgranska igen.'; END IF;
 UPDATE public.people p SET first_name=coalesce(x->'changes'->'first_name'->>1,p.first_name),
 last_name=coalesce(x->'changes'->'last_name'->>1,p.last_name),nickname=coalesce(x->'changes'->'nickname'->>1,p.nickname),
 phone=coalesce(x->'changes'->'phone'->>1,p.phone),who_is_who=coalesce(x->'changes'->'who_is_who'->>1,p.who_is_who)
 FROM jsonb_array_elements(changes) x WHERE p.id=(x->>'id')::uuid AND x->'changes'<>'{}'::jsonb;
 INSERT INTO public.trip_participation(person_id,trip_id,status)
 SELECT (x->>'id')::uuid,p_trip,'pending' FROM jsonb_array_elements(changes) x WHERE x->>'status' IS NULL;
 INSERT INTO ldv_v3_private.import_receipts(request_id,actor_id,trip_id,input_hash,imported) VALUES(p_request,actor,p_trip,input_hash,n);
 RETURN jsonb_build_object('imported',n);
END $$;
CREATE FUNCTION public.ldv_v3_trip_import(p_trip bigint,p_rows jsonb,p_expected text DEFAULT NULL,p_request uuid DEFAULT NULL)
RETURNS jsonb LANGUAGE sql SECURITY INVOKER SET search_path='' AS $$ SELECT ldv_v3_private.trip_import(p_trip,p_rows,p_expected,p_request) $$;
REVOKE ALL ON FUNCTION public.ldv_v3_trip_import(bigint,jsonb,text,uuid),ldv_v3_private.trip_import(bigint,jsonb,text,uuid) FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.ldv_v3_trip_import(bigint,jsonb,text,uuid),ldv_v3_private.trip_import(bigint,jsonb,text,uuid) TO authenticated;

CREATE FUNCTION ldv_v3_private.import_legacy_person(p_person_id uuid,p_first_name text,p_last_name text,p_nickname text,p_phone text,p_who_is_who text,p_helmet_color text,p_jacket_color text,p_pants_color text)
RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $$
BEGIN
 IF NOT public.ldv_is_admin() THEN RAISE EXCEPTION 'Administratörsbehörighet krävs.' USING ERRCODE='42501'; END IF;
 IF nullif(trim(p_first_name),'') IS NULL OR nullif(trim(p_last_name),'') IS NULL THEN RAISE EXCEPTION 'Namn krävs.'; END IF;
 UPDATE public.people SET first_name=trim(p_first_name),last_name=trim(p_last_name),nickname=nullif(trim(p_nickname),''),
 phone=nullif(trim(p_phone),''),who_is_who=nullif(trim(p_who_is_who),''),helmet_color=nullif(trim(p_helmet_color),''),
 jacket_color=nullif(trim(p_jacket_color),''),pants_color=nullif(trim(p_pants_color),'') WHERE id=p_person_id;
 IF NOT FOUND THEN RAISE EXCEPTION 'Personen finns inte.'; END IF;
END $$;
CREATE FUNCTION public.ldv_v3_import_legacy_person(p_person_id uuid,p_first_name text,p_last_name text,p_nickname text,p_phone text,p_who_is_who text,p_helmet_color text,p_jacket_color text,p_pants_color text)
RETURNS void LANGUAGE sql SECURITY INVOKER SET search_path='' AS $$
 SELECT ldv_v3_private.import_legacy_person(p_person_id,p_first_name,p_last_name,p_nickname,p_phone,p_who_is_who,p_helmet_color,p_jacket_color,p_pants_color);
$$;
REVOKE ALL ON FUNCTION public.ldv_v3_import_legacy_person(uuid,text,text,text,text,text,text,text,text),ldv_v3_private.import_legacy_person(uuid,text,text,text,text,text,text,text,text) FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.ldv_v3_import_legacy_person(uuid,text,text,text,text,text,text,text,text),ldv_v3_private.import_legacy_person(uuid,text,text,text,text,text,text,text,text) TO authenticated;

CREATE FUNCTION ldv_v3_private.export_trip(p_trip bigint) RETURNS TABLE(person_id uuid,first_name text,last_name text,nickname text,email text,phone text,who_is_who text)
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path='' AS $$
BEGIN
 IF NOT public.ldv_is_admin() THEN RAISE EXCEPTION 'Administratörsbehörighet krävs.' USING ERRCODE='42501'; END IF;
 RETURN QUERY SELECT p.id,p.first_name,p.last_name,p.nickname,p.email,p.phone,p.who_is_who
 FROM public.people p JOIN public.trip_participation t ON t.person_id=p.id
 WHERE t.trip_id=p_trip AND t.status IN ('confirmed','pending') ORDER BY p.first_name,p.last_name,p.id;
END $$;
CREATE FUNCTION public.ldv_v3_export_trip(p_trip bigint) RETURNS TABLE(person_id uuid,first_name text,last_name text,nickname text,email text,phone text,who_is_who text)
LANGUAGE sql STABLE SECURITY INVOKER SET search_path='' AS $$ SELECT * FROM ldv_v3_private.export_trip(p_trip) $$;
REVOKE ALL ON FUNCTION ldv_v3_private.export_trip(bigint),public.ldv_v3_export_trip(bigint) FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION ldv_v3_private.export_trip(bigint),public.ldv_v3_export_trip(bigint) TO authenticated;
