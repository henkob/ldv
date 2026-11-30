-- Statistik per deltagare: senaste inloggning jämförs med när appen öppnade för resan.
-- last_sign_in_at gäller kontot och kan vara från en tidigare resa. Nya fält:
-- appOpensAt (resans öppning) och signedInSinceOpening (true/false, null när något saknas).
-- Ändrar inga tabeller eller rättigheter. Signaturen är oförändrad.

CREATE OR REPLACE FUNCTION ldv_v3_private.admin_participant_status(p_trip bigint) RETURNS jsonb
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path='' AS $$
DECLARE result jsonb; v_opens timestamptz;
BEGIN
 IF NOT public.ldv_is_admin() THEN RAISE EXCEPTION 'Administratörsbehörighet krävs.' USING ERRCODE='42501'; END IF;
 -- När appen öppnar för resan. Senaste inloggning före det kan vara från en tidigare resa.
 SELECT s.opens_at INTO v_opens FROM ldv_v3_private.trip_settings s WHERE s.trip_id=p_trip;
 SELECT coalesce(jsonb_agg(jsonb_build_object(
   'personId',p.id,
   'name',concat_ws(' ',p.first_name,p.last_name),
   'hasLogin',login.id IS NOT NULL,
   'lastSignInAt',login.last_sign_in_at,
   'appOpensAt',v_opens,
   'signedInSinceOpening',CASE WHEN v_opens IS NULL OR login.last_sign_in_at IS NULL THEN NULL ELSE login.last_sign_in_at>=v_opens END,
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

