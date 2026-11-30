CREATE FUNCTION public.ldv_v3_my_profile() RETURNS TABLE (id uuid, first_name text, last_name text, nickname text, email text, phone text, who_is_who text, helmet_color text, jacket_color text, pants_color text)
LANGUAGE sql STABLE SECURITY INVOKER SET search_path='' AS $$
 SELECT p.id, p.first_name, p.last_name, p.nickname, p.email, p.phone, p.who_is_who, p.helmet_color, p.jacket_color, p.pants_color FROM public.ldv_my_profile() p;
$$;
CREATE FUNCTION public.ldv_v3_admin_person_profile(p_person_id uuid) RETURNS TABLE (id uuid, first_name text, last_name text, nickname text, email text, phone text, who_is_who text, helmet_color text, jacket_color text, pants_color text)
LANGUAGE sql STABLE SECURITY INVOKER SET search_path='' AS $$
 SELECT p.id, p.first_name, p.last_name, p.nickname, p.email, p.phone, p.who_is_who, p.helmet_color, p.jacket_color, p.pants_color FROM public.ldv_admin_person_profile(p_person_id) p;
$$;
CREATE FUNCTION ldv_v3_private.admin_save_person(p_person_id uuid, p_first_name text, p_last_name text, p_nickname text, p_email text, p_phone text, p_who_is_who text, p_helmet_color text, p_jacket_color text, p_pants_color text)
RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $$
BEGIN
 IF NOT public.ldv_is_admin() THEN RAISE EXCEPTION 'Administratörsbehörighet krävs.' USING ERRCODE='42501'; END IF;
 IF nullif(trim(p_first_name),'') IS NULL OR nullif(trim(p_last_name),'') IS NULL THEN RAISE EXCEPTION 'Förnamn och efternamn krävs.'; END IF;
 UPDATE public.people SET
 first_name=nullif(trim(p_first_name),''),
 last_name=nullif(trim(p_last_name),''),
 nickname=nullif(trim(p_nickname),''),
 email=nullif(trim(p_email),''),
 phone=nullif(trim(p_phone),''),
 who_is_who=nullif(trim(p_who_is_who),''),
 helmet_color=nullif(trim(p_helmet_color),''),
 jacket_color=nullif(trim(p_jacket_color),''),
 pants_color=nullif(trim(p_pants_color),'')
 WHERE id=p_person_id;
 IF NOT FOUND THEN RAISE EXCEPTION 'Personen finns inte.'; END IF;
END $$;
CREATE FUNCTION public.ldv_v3_admin_save_person(p_person_id uuid, p_first_name text, p_last_name text, p_nickname text, p_email text, p_phone text, p_who_is_who text, p_helmet_color text, p_jacket_color text, p_pants_color text)
RETURNS void LANGUAGE sql SECURITY INVOKER SET search_path='' AS $$
 SELECT ldv_v3_private.admin_save_person(p_person_id, p_first_name, p_last_name, p_nickname, p_email, p_phone, p_who_is_who, p_helmet_color, p_jacket_color, p_pants_color);
$$;
REVOKE ALL ON FUNCTION public.ldv_v3_my_profile(),public.ldv_v3_admin_person_profile(uuid),public.ldv_v3_admin_save_person(uuid,text,text,text,text,text,text,text,text,text),ldv_v3_private.admin_save_person(uuid,text,text,text,text,text,text,text,text,text) FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.ldv_v3_my_profile(),public.ldv_v3_admin_person_profile(uuid),public.ldv_v3_admin_save_person(uuid,text,text,text,text,text,text,text,text,text),ldv_v3_private.admin_save_person(uuid,text,text,text,text,text,text,text,text,text) TO authenticated;
