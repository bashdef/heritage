-- One deployment serves exactly one family.
create table public.members (
 uid uuid primary key references auth.users on delete cascade,
 access text not null check(access in ('admin','editor','viewer')),
 label text not null, person text
);
create table public.archive (singleton boolean primary key default true check(singleton), version int not null default 0, items jsonb not null default '[]');
insert into public.archive default values;
create table public.changes (id bigint generated always as identity primary key, title text not null, author text not null, at timestamptz not null default now(), prev jsonb, next jsonb);
alter table public.members enable row level security;
alter table public.archive enable row level security;
alter table public.changes enable row level security;
revoke all on public.members,public.archive,public.changes from anon, authenticated;
grant select on public.members to authenticated;
grant all on public.members to service_role;
create function public.my_role() returns text language sql stable security definer set search_path='' as $$
select access from public.members where uid=auth.uid()
$$;
create policy members_read on public.members for select to authenticated using (uid=auth.uid() or public.my_role()='admin');
create function public.read_archive() returns jsonb language sql stable security definer set search_path='' as $$
select jsonb_build_object('rows',items,'version',version,'log',coalesce((
 select jsonb_agg(case when public.my_role()='admin' then to_jsonb(c) else to_jsonb(c)-'prev'-'next' end order by id desc) from public.changes c),'[]'::jsonb))
from public.archive where public.my_role() is not null
$$;
create function public.commit_archive(expected int, items jsonb, caption text) returns void language plpgsql security definer set search_path='' as $$
declare
 old_items jsonb; rev int; actor text; role_name text; prev_rows jsonb; next_rows jsonb;
begin
 select access,label into role_name,actor from public.members where uid=auth.uid() for share;
 if role_name is null then raise insufficient_privilege; end if;
 select a.items,a.version into old_items,rev from public.archive a for update;
 if rev is distinct from expected then raise exception 'stale version' using errcode='40001'; end if;
 if items is null or jsonb_typeof(items)<>'array' or length(items::text)>16000000 then raise exception 'invalid archive'; end if;
 if exists(select from jsonb_array_elements(items) i where i->>'id' is null or i->>'kind' is null or i->>'kind' not in ('person','edge','media','story','event','comment','fact') or exists(select from jsonb_each(i) f where jsonb_typeof(f.value)<>'string'))
 or (select count(distinct i->>'id') from jsonb_array_elements(items) i)<>jsonb_array_length(items) then raise exception 'invalid rows'; end if;
 with diff as (select o,n from jsonb_array_elements(old_items) o full join jsonb_array_elements(items) n on o->>'id'=n->>'id' where o is distinct from n)
 select coalesce(jsonb_agg(o) filter(where o is not null),'[]'),coalesce(jsonb_agg(n) filter(where n is not null),'[]') into prev_rows,next_rows from diff;
 if role_name='viewer' and (prev_rows<>'[]' or jsonb_array_length(next_rows)<>1 or next_rows->0->>'kind'<>'comment' or next_rows->0->>'author' is distinct from actor) then raise insufficient_privilege; end if;
 if role_name='editor' and exists(select from jsonb_array_elements(prev_rows) o where o->>'kind'='person' and not exists(select from jsonb_array_elements(next_rows) n where n->>'kind'='person' and n->>'id'=o->>'id')) then raise insufficient_privilege; end if;
 if exists(with recursive people as (select p->>'id' id from jsonb_array_elements(items) p where p->>'kind'='person'),
 edges as (select e->>'a' a,e->>'b' b,e->>'rel' rel from jsonb_array_elements(items) e where e->>'kind'='edge'),
 paths(a,b) as (select a,b from edges where rel='parent' union select p.a,e.b from paths p join edges e on p.b=e.a where e.rel='parent')
 select from paths where a=b union all select from edges where a=b or rel is null or rel not in ('parent','partner') or a is null or b is null or a not in(select id from people) or b not in(select id from people)
 union all select from edges group by least(a,b),greatest(a,b) having count(*)>1) then raise exception 'invalid relations'; end if;
 update public.archive set items=commit_archive.items,version=rev+1;
 insert into public.changes(title,author,prev,next) values(case when role_name='viewer' then 'Комментарий' else left(caption,180) end,actor,prev_rows,next_rows);
end $$;
revoke execute on function public.my_role(),public.read_archive(),public.commit_archive(int,jsonb,text) from public,anon;
grant execute on function public.my_role(),public.read_archive(),public.commit_archive(int,jsonb,text) to authenticated;
insert into storage.buckets(id,name,public,file_size_limit,allowed_mime_types) values('archive','archive',false,12582912,array['image/png','image/jpeg','image/webp','application/pdf']);
create policy archive_files_read on storage.objects for select to authenticated using(bucket_id='archive' and public.my_role() is not null);
create policy archive_files_add on storage.objects for insert to authenticated with check(bucket_id='archive' and public.my_role() in ('admin','editor'));
