-- Messages have their own draft, published copy and optimistic lock.
lock table public.trip_program in share row exclusive mode;
create table ldv_v3_private.trip_notice (
  id uuid primary key default gen_random_uuid(),
  trip_id bigint not null references public.trips(id) on delete cascade,
  draft jsonb,
  published jsonb,
  revision bigint not null default 1,
  position bigint generated always as identity,
  check (draft is not null or published is not null)
);
create index on ldv_v3_private.trip_notice (trip_id, position);
revoke all on ldv_v3_private.trip_notice from public, anon, authenticated;
alter table ldv_v3_private.trip_notice enable row level security;

-- Retain both versions of each legacy slot, including repeated messages.
with legacy as (
  select trip_id, source, day->>'date' as day_date, day_pos, slot, notice
  from public.trip_program
  cross join lateral (values ('draft',draft),('published',published)) versions(source,days)
  cross join lateral jsonb_array_elements(days) with ordinality d(day,day_pos)
  cross join lateral jsonb_array_elements(day->'notices') with ordinality n(notice,slot)
)
insert into ldv_v3_private.trip_notice(trip_id,draft,published)
select trip_id,(jsonb_agg(notice) filter(where source='draft'))->0,
       (jsonb_agg(notice) filter(where source='published'))->0
from legacy group by trip_id, day_date, slot order by trip_id,min(day_pos),slot;

update public.trip_program p set
  draft=(select coalesce(jsonb_agg(day-'notices' order by pos),'[]') from jsonb_array_elements(p.draft) with ordinality d(day,pos)),
  published=case when published is not null then (select coalesce(jsonb_agg(day-'notices' order by pos),'[]') from jsonb_array_elements(p.published) with ordinality d(day,pos)) end,
  revision=revision+1
where draft @? '$[*].notices' or published @? '$[*].notices';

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
 return jsonb_build_object('notices',(select coalesce(jsonb_agg(published order by position),'[]') from ldv_v3_private.trip_notice where trip_id=p_trip and published is not null)) || coalesce((select jsonb_build_object('program',p.published,'travel',t.published,'published_at',p.published_at) from public.trip_program p join public.trip_travel t using(trip_id) where p.trip_id=p_trip),'{}'::jsonb);
end if;
if not a then raise exception 'Access denied' using errcode='42501'; end if;
if p_action='notices' then
 return (select coalesce(jsonb_agg(jsonb_build_object('id',id,'revision',revision,'draft',draft,'published',published) order by position),'[]') from ldv_v3_private.trip_notice where trip_id=p_trip);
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
if p_action='save' and p_program @? '$[*].notices' then
 raise exception 'Redigera meddelanden under Viktiga meddelanden.';
end if;
if p_action not in ('draft','save','publish') then raise exception 'Invalid action'; end if;
if p_action='draft' then return coalesce((select jsonb_build_object('program',p.draft,'travel',t.draft,'revision',p.revision) from public.trip_program p join public.trip_travel t using(trip_id) where p.trip_id=p_trip),jsonb_build_object('program','[]'::jsonb,'travel','{}'::jsonb,'revision',0)); end if;
insert into public.trip_program(trip_id) values(p_trip) on conflict do nothing;
insert into public.trip_travel(trip_id) values(p_trip) on conflict do nothing;
select revision into r from public.trip_program where trip_id=p_trip for update;
if p_revision is distinct from r then raise exception 'Revision conflict'; end if;
if p_action='save' then
 if jsonb_typeof(p_program) is distinct from 'array' or jsonb_typeof(p_travel) is distinct from 'object' or octet_length(p_program::text)+octet_length(p_travel::text)>500000 then raise exception 'Invalid content'; end if;
 update public.trip_program set draft=p_program,revision=r+1 where trip_id=p_trip;
 update public.trip_travel set draft=p_travel,revision=r+1 where trip_id=p_trip;
else
 update public.trip_program set published=draft,published_at=now(),revision=r+1 where trip_id=p_trip;
 update public.trip_travel set published=draft,published_at=now(),revision=r+1 where trip_id=p_trip;
end if;
return jsonb_build_object('revision',r+1);
end $function$;
