-- Statistik per deltagare för admin: inloggning, ifylld profil och Zoo.
-- Läser bara uppgifter som redan finns. Ingen ny insamling.
-- Ändrar inga tabeller, rättigheter på tabeller eller säkerhetspolicyer.
-- Inloggning kopplas som i ldv_my_person_id: registrets e-post mot inloggningskontots e-post.

CREATE OR REPLACE FUNCTION ldv_v3_private.admin_participant_status(p_trip bigint) RETURNS jsonb
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path='' AS $$
DECLARE result jsonb;
BEGIN
 IF NOT public.ldv_is_admin() THEN RAISE EXCEPTION 'Administratörsbehörighet krävs.' USING ERRCODE='42501'; END IF;
 SELECT coalesce(jsonb_agg(jsonb_build_object(
   'personId',p.id,
   'name',concat_ws(' ',p.first_name,p.last_name),
   'hasLogin',login.id IS NOT NULL,
   'lastSignInAt',login.last_sign_in_at,
   'hasPhoto',nullif(btrim(p.photo_path),'') IS NOT NULL,
   'hasPresentation',coalesce(nullif(btrim(p.who_is_who),''),nullif(btrim(p.bio),'')) IS NOT NULL,
   'hasClothes',nullif(btrim(p.helmet_color),'') IS NOT NULL AND nullif(btrim(p.jacket_color),'') IS NOT NULL AND nullif(btrim(p.pants_color),'') IS NOT NULL,
   'zooAnswers',(SELECT count(*) FROM public.ldv_zoo_answers a
      JOIN public.ldv_zoo_questions q ON q.id=a.question_id
      JOIN public.ldv_zoo_rounds r ON r.id=q.round_id AND r.trip_id=p_trip
      WHERE a.player_id=p.id),
   'profileViews',(SELECT coalesce(sum(v.views),0) FROM public.ldv_profile_view_daily v WHERE v.trip_id=p_trip AND v.person_id=p.id)
  ) ORDER BY p.last_name,p.first_name,p.id),'[]'::jsonb)
 INTO result
 FROM public.trip_participation tp
 JOIN public.people p ON p.id=tp.person_id
 LEFT JOIN LATERAL (
   SELECT u.id, u.last_sign_in_at FROM auth.users u
   WHERE nullif(btrim(p.email),'') IS NOT NULL AND lower(btrim(u.email))=lower(btrim(p.email))
   ORDER BY u.last_sign_in_at DESC NULLS LAST LIMIT 1
 ) login ON true
 WHERE tp.trip_id=p_trip AND tp.status='confirmed';
 RETURN result;
END $$;

CREATE OR REPLACE FUNCTION public.ldv_v3_admin_participant_status(p_trip bigint) RETURNS jsonb
LANGUAGE sql STABLE SECURITY INVOKER SET search_path='' AS $$ SELECT ldv_v3_private.admin_participant_status(p_trip) $$;

REVOKE ALL ON FUNCTION ldv_v3_private.admin_participant_status(bigint),public.ldv_v3_admin_participant_status(bigint) FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION ldv_v3_private.admin_participant_status(bigint),public.ldv_v3_admin_participant_status(bigint) TO authenticated;
