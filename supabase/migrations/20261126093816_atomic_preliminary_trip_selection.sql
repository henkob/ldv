CREATE FUNCTION ldv_private.copy_trip_selection(p_source bigint, p_target bigint, p_expected uuid[])
RETURNS integer LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
DECLARE
  source_people uuid[];
  copied integer;
BEGIN
  IF NOT public.ldv_is_admin() THEN
    RAISE EXCEPTION 'Administratörsbehörighet krävs.' USING ERRCODE = '42501';
  END IF;
  IF p_source IS NULL OR p_target IS NULL OR p_source = p_target THEN
    RAISE EXCEPTION 'Välj två olika resor.';
  END IF;
  IF NOT EXISTS (SELECT 1 FROM public.trips WHERE id=p_source)
     OR NOT EXISTS (SELECT 1 FROM public.trips WHERE id=p_target) THEN
    RAISE EXCEPTION 'Resan finns inte kvar.';
  END IF;
  LOCK TABLE public.trip_participation IN SHARE ROW EXCLUSIVE MODE;
  SELECT array_agg(person_id ORDER BY person_id) INTO source_people
  FROM public.trip_participation WHERE trip_id=p_source AND status IN ('confirmed','pending');
  IF source_people IS NULL OR source_people IS DISTINCT FROM ARRAY(SELECT unnest(p_expected) ORDER BY 1) THEN
    RAISE EXCEPTION 'Källresans urval har ändrats. Förhandsgranska igen.';
  END IF;
  IF EXISTS (SELECT 1 FROM public.trip_participation WHERE trip_id=p_target) THEN
    RAISE EXCEPTION 'Målresan har redan deltagarposter. Välj en tom resa.';
  END IF;
  INSERT INTO public.trip_participation(person_id,trip_id,status)
  SELECT id,p_target,'pending' FROM unnest(source_people) AS persons(id);
  GET DIAGNOSTICS copied=ROW_COUNT;
  RETURN copied;
END $$;

CREATE FUNCTION public.ldv_admin_copy_trip_selection(p_source bigint, p_target bigint, p_expected uuid[])
RETURNS integer LANGUAGE sql SECURITY INVOKER SET search_path = '' AS $$
  SELECT ldv_private.copy_trip_selection(p_source,p_target,p_expected);
$$;
REVOKE ALL ON FUNCTION ldv_private.copy_trip_selection(bigint,bigint,uuid[]),
  public.ldv_admin_copy_trip_selection(bigint,bigint,uuid[]) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION ldv_private.copy_trip_selection(bigint,bigint,uuid[]),
  public.ldv_admin_copy_trip_selection(bigint,bigint,uuid[]) TO authenticated;
