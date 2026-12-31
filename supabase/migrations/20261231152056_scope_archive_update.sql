-- Scope writes to the locked archive and preserve the optimistic version check.
create or replace function public.commit_archive(expected int, items jsonb, caption text) returns void language plpgsql security definer set search_path='' as $$
declare
 old_items jsonb; rev int; actor text; role_name text; prev_rows jsonb; next_rows jsonb;
begin
 select access,label into role_name,actor from public.members where uid=auth.uid() for share;
 if role_name is null then raise insufficient_privilege; end if;
 select a.items,a.version into old_items,rev from public.archive a where a.singleton = true for update;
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
 update public.archive as a set items=commit_archive.items,version=rev+1
 where a.singleton = true and a.version = expected;
 if not found then raise exception 'stale version' using errcode='40001'; end if;
 insert into public.changes(title,author,prev,next) values(case when role_name='viewer' then 'Комментарий' else left(caption,180) end,actor,prev_rows,next_rows);
end $$;
