CREATE OR REPLACE FUNCTION ldv_v3_private.itinerary(p_trip bigint, p_action text, p_program jsonb DEFAULT NULL::jsonb, p_travel jsonb DEFAULT NULL::jsonb, p_revision bigint DEFAULT NULL::bigint)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare a boolean; r bigint; notice_id uuid; notice_body jsonb;
begin
if auth.uid() is null then raise exception 'Access denied' using errcode='42501'; end if;
a:=public.ldv_is_admin();
if p_action='read' then
 if not a and not (public.ldv_is_participant() and exists(select 1 from public.ldv_access_status() s where s.is_open and s.active_trip_id=p_trip)) then raise exception 'Access denied' using errcode='42501'; end if;
 return jsonb_build_object('notices',(select coalesce(jsonb_agg(published order by position),'[]') from ldv_v3_private.trip_notice where trip_id=p_trip and published is not null)) || coalesce((select jsonb_build_object('program',coalesce(p.published,'[]'::jsonb),'travel',t.published,'published_at',greatest(p.published_at,t.published_at)) from public.trip_program p full join public.trip_travel t using(trip_id) where coalesce(p.trip_id,t.trip_id)=p_trip),'{}'::jsonb);
end if;
if not a then raise exception 'Access denied' using errcode='42501'; end if;
if p_action='notices' then
 return (select coalesce(jsonb_agg(jsonb_build_object('id',id,'revision',revision,'draft',draft,'published',published) order by position),'[]') from ldv_v3_private.trip_notice where trip_id=p_trip);
end if;
if p_action='notice_unpublish' then
 update ldv_v3_private.trip_notice
 set draft=coalesce(draft,published), published=null, revision=revision+1
 where id=(p_program->>'id')::uuid and trip_id=p_trip
   and revision=p_revision and published is not null;
 if not found then raise exception 'Revision conflict'; end if;
 return jsonb_build_object('id',p_program->>'id');
end if;
if p_action in ('notice_save','notice_publish','notice_delete') then
 if p_action <> 'notice_delete' and (
   jsonb_typeof(p_program->'text') is distinct from 'string'
   or nullif(trim(p_program->>'text'),'') is null or length(p_program->>'text')>1000
   or coalesce(p_program->>'level','') not in ('general','change','important','urgent')
 ) then raise exception 'Invalid notice'; end if;
 notice_body:=jsonb_build_object('level',p_program->>'level','text',trim(p_program->>'text'));
 notice_id:=(p_program->>'id')::uuid;
 if notice_id is null then raise exception 'Missing notice id'; end if;
 if p_revision is null and p_action <> 'notice_delete' then
   insert into ldv_v3_private.trip_notice(id,trip_id,draft,published)
   values(notice_id,p_trip,notice_body,case when p_action='notice_publish' then notice_body end)
   on conflict do nothing;
 elsif p_action='notice_delete' then
   delete from ldv_v3_private.trip_notice where id=notice_id and trip_id=p_trip and revision=p_revision;
 else
   update ldv_v3_private.trip_notice set draft=notice_body,
     published=case when p_action='notice_publish' then notice_body else published end,
     revision=revision+1 where id=notice_id and trip_id=p_trip and revision=p_revision;
 end if;
 if not found then raise exception 'Revision conflict'; end if;
 return jsonb_build_object('id',notice_id);
end if;
if p_action='program_draft' then
 return coalesce((select jsonb_build_object('program',draft,'revision',revision)
   from public.trip_program where trip_id=p_trip),jsonb_build_object('program','[]'::jsonb,'revision',0));
elsif p_action='travel_draft' then
 return coalesce((select jsonb_build_object('travel',draft,'revision',revision)
   from public.trip_travel where trip_id=p_trip),jsonb_build_object('travel','{}'::jsonb,'revision',0));
elsif p_action in ('program_save','program_publish') then
 insert into public.trip_program(trip_id) values(p_trip) on conflict do nothing;
 select revision into r from public.trip_program where trip_id=p_trip for update;
 if r is distinct from p_revision then raise exception 'Revision conflict'; end if;
 if p_action='program_save' then
   if jsonb_typeof(p_program) is distinct from 'array' or octet_length(p_program::text)>500000 or p_program @? '$[*].notices' then raise exception 'Invalid program'; end if;
   update public.trip_program set draft=p_program,revision=r+1 where trip_id=p_trip;
 else
   update public.trip_program set published=draft,published_at=now(),revision=r+1 where trip_id=p_trip;
 end if;
elsif p_action in ('travel_save','travel_publish') then
 insert into public.trip_travel(trip_id) values(p_trip) on conflict do nothing;
 select revision into r from public.trip_travel where trip_id=p_trip for update;
 if r is distinct from p_revision then raise exception 'Revision conflict'; end if;
 if p_action='travel_save' then
   if jsonb_typeof(p_travel) is distinct from 'object' or octet_length(p_travel::text)>500000 then raise exception 'Invalid travel'; end if;
   update public.trip_travel set draft=p_travel,revision=r+1 where trip_id=p_trip;
 else
   update public.trip_travel set published=draft,published_at=now(),revision=r+1 where trip_id=p_trip;
 end if;
else
 raise exception 'Ladda om admin för att redigera program och reseinformation separat.';
end if;
return jsonb_build_object('revision',r+1);
end $function$;
