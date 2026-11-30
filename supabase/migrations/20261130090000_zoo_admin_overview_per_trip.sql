-- Who is Who in the Zoo i admin: tävlingsstatus per reseår.
-- Tidigare användes stopptiden för 2027 (ldv_private.zoo_cutoff) för alla resor, så en
-- annan resas tävling visades som avslutad direkt när den startade.
-- Nu: aktuell resa 2027 använder zoo_cutoff som deltagarnas funktioner. Andra resor får stopptid
-- ett dygn efter sista omgångens öppning. Nytt fält playable visar om deltagarappen kan spela resan.
-- Ändrar inga tabeller, regler eller rättigheter. Signaturen är oförändrad.

CREATE OR REPLACE FUNCTION ldv_v3_private.zoo_admin_overview(p_trip bigint) RETURNS jsonb
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path='' AS $$
DECLARE
 v_now timestamptz := now();
 v_cutoff timestamptz;
 v_first timestamptz;
 v_last timestamptz;
 v_playable boolean;
 v_result jsonb;
BEGIN
 IF NOT public.ldv_is_admin() THEN RAISE EXCEPTION 'Administratörsbehörighet krävs.' USING ERRCODE='42501'; END IF;
 SELECT min(unlock_at), max(unlock_at) INTO v_first, v_last FROM public.ldv_zoo_rounds WHERE trip_id=p_trip;
 -- Deltagarnas funktioner gäller bara aktuell resa 2027 och dess fasta stopptid (ldv_private.zoo_cutoff).
 -- Andra reseår får stopptid ett dygn efter sista omgångens öppning, samma regel som 2027.
 SELECT coalesce(t.year=2027 AND t.is_current,false) INTO v_playable FROM public.trips t WHERE t.id=p_trip;
 v_cutoff := CASE WHEN v_playable THEN ldv_private.zoo_cutoff() WHEN v_last IS NOT NULL THEN v_last+interval '1 day' END;
 WITH players AS (
  SELECT p.id, coalesce(nullif(btrim(p.nickname),''),p.first_name) AS name,
         concat_ws(' ',p.first_name,p.last_name) AS full_name, p.first_name, p.last_name
  FROM public.trip_participation tp JOIN public.people p ON p.id=tp.person_id
  WHERE tp.trip_id=p_trip AND tp.status='confirmed'
 ), answers AS (
  SELECT a.player_id, a.correct, a.guess, a.submitted_at, r.round_index, q.person_id AS shown_id
  FROM public.ldv_zoo_answers a
  JOIN public.ldv_zoo_questions q ON q.id=a.question_id
  JOIN public.ldv_zoo_rounds r ON r.id=q.round_id AND r.trip_id=p_trip
 ), scores AS (
  -- Samma urval som deltagarnas topplista: alla som har svarat på resans frågor.
  SELECT p.id, coalesce(nullif(btrim(p.nickname),''),p.first_name) AS name,
         concat_ws(' ',p.first_name,p.last_name) AS full_name,
         count(*) FILTER (WHERE a.correct) AS points, count(*) AS answered, max(a.submitted_at) AS last_at,
         (SELECT jsonb_agg(jsonb_build_object('roundIndex',r.round_index,
            'points',(SELECT count(*) FROM answers x WHERE x.player_id=p.id AND x.round_index=r.round_index AND x.correct),
            'answered',(SELECT count(*) FROM answers x WHERE x.player_id=p.id AND x.round_index=r.round_index))
            ORDER BY r.round_index) FROM public.ldv_zoo_rounds r WHERE r.trip_id=p_trip) AS per_round
  FROM answers a JOIN public.people p ON p.id=a.player_id
  GROUP BY p.id
 ), near AS (
  SELECT min(a.guess) AS guess, s.first_name, nullif(btrim(s.nickname),'') AS nickname, count(*) AS times
  FROM answers a JOIN public.people s ON s.id=a.shown_id
  WHERE NOT a.correct AND (
    extensions.levenshtein(left(public.ldv_zoo_normalize(a.guess),100),left(public.ldv_zoo_normalize(s.first_name),100))<=3
    OR (nullif(btrim(s.nickname),'') IS NOT NULL AND
        extensions.levenshtein(left(public.ldv_zoo_normalize(a.guess),100),left(public.ldv_zoo_normalize(s.nickname),100))<=3)
    OR left(public.ldv_zoo_normalize(a.guess),3)=left(public.ldv_zoo_normalize(s.first_name),3))
  GROUP BY public.ldv_zoo_normalize(a.guess), s.id, s.first_name, s.nickname
 )
 SELECT jsonb_build_object(
  'tripId',p_trip,
  'now',v_now,
  'opensAt',v_first,
  'cutoffAt',v_cutoff,
  'playable',coalesce(v_playable,false),
  'phase',CASE WHEN v_first IS NULL THEN 'missing' WHEN v_now<v_first THEN 'not_started' WHEN v_cutoff IS NOT NULL AND v_now>=v_cutoff THEN 'finished' ELSE 'ongoing' END,
  'questions',(SELECT count(*) FROM public.ldv_zoo_questions q JOIN public.ldv_zoo_rounds r ON r.id=q.round_id WHERE r.trip_id=p_trip),
  'rounds',coalesce((SELECT jsonb_agg(jsonb_build_object(
     'roundIndex',r.round_index,'unlockAt',r.unlock_at,'isUnlocked',v_now>=r.unlock_at,
     'questions',(SELECT count(*) FROM public.ldv_zoo_questions q WHERE q.round_id=r.id),
     'players',(SELECT count(DISTINCT a.player_id) FROM answers a WHERE a.round_index=r.round_index),
     'answers',(SELECT count(*) FROM answers a WHERE a.round_index=r.round_index),
     'correct',(SELECT count(*) FROM answers a WHERE a.round_index=r.round_index AND a.correct))
   ORDER BY r.round_index) FROM public.ldv_zoo_rounds r WHERE r.trip_id=p_trip),'[]'::jsonb),
  'leaderboard',coalesce((SELECT jsonb_agg(jsonb_build_object('personId',s.id,'name',s.name,'fullName',s.full_name,
     'points',s.points,'answered',s.answered,'lastAnsweredAt',s.last_at,'rounds',s.per_round)
   ORDER BY s.points DESC, s.name) FROM scores s),'[]'::jsonb),
  'notStarted',coalesce((SELECT jsonb_agg(jsonb_build_object('personId',p.id,'name',p.name,'fullName',p.full_name)
   ORDER BY p.last_name,p.first_name,p.id) FROM players p WHERE NOT EXISTS (SELECT 1 FROM answers a WHERE a.player_id=p.id)),'[]'::jsonb),
  'confirmed',(SELECT count(*) FROM players),
  'nearMisses',coalesce((SELECT jsonb_agg(jsonb_build_object('guess',n.guess,'firstName',n.first_name,'nickname',n.nickname,'times',n.times)
   ORDER BY n.times DESC, n.first_name, n.guess) FROM (SELECT * FROM near ORDER BY times DESC, first_name, guess LIMIT 100) n),'[]'::jsonb)
 ) INTO v_result;
 RETURN v_result;
END $$;

