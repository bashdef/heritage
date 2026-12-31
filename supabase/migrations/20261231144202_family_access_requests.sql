create table public.access_requests (
  id uuid primary key default gen_random_uuid(),
  email text unique not null check(length(email) between 5 and 254),
  created_at timestamptz not null default now(),
  state text not null default 'pending' check(state in ('pending','sending','sent')),
  sent_at timestamptz,
  recipient uuid references auth.users on delete cascade,
  access text not null default 'viewer' check(access in ('viewer','editor')),
  label text
);
alter table public.access_requests enable row level security;
revoke all on public.access_requests from public,anon,authenticated;
grant select on public.access_requests to authenticated;
grant select,insert,update,delete on public.access_requests to service_role;
create policy requests_admin on public.access_requests for select to authenticated
  using ((select public.my_role()) = 'admin');

-- Only the server can submit mail addresses. Never disclose account existence.
create function public.submit_family_request(address text) returns void
language plpgsql security definer set search_path='' as $$
begin
  perform pg_advisory_xact_lock(837104981);
  if exists(select from auth.users u join public.members m on m.uid=u.id where lower(u.email)=address)
     or exists(select from public.access_requests where email=address) then return; end if;
  if (select count(*) from public.access_requests where created_at>now()-interval '1 hour')>=60
     or (select count(*) from public.access_requests)>=500 then raise exception 'request limit'; end if;
  insert into public.access_requests(email) values(address) on conflict do nothing;
end $$;

create function public.family_recipient(address text) returns table(uid uuid,confirmed boolean,active boolean)
language sql stable security definer set search_path='' as $$
  select u.id, u.email_confirmed_at is not null, m.uid is not null
  from auth.users u left join public.members m on m.uid=u.id
  where lower(u.email)=address limit 1
$$;
revoke all on function public.submit_family_request(text),public.family_recipient(text) from public,anon,authenticated;
grant execute on function public.submit_family_request(text),public.family_recipient(text) to service_role;

-- A verified invitation alone does not grant archive access until a password is set.
create function family_private.activate_member() returns trigger
language plpgsql security definer set search_path='' as $$
declare approved public.access_requests%rowtype;
begin
  if new.email_confirmed_at is null or nullif(new.encrypted_password,'') is null
     or new.encrypted_password is not distinct from old.encrypted_password then return new; end if;
  delete from public.access_requests where state='sent' and recipient=new.id
    and email=lower(new.email) and sent_at>now()-interval '24 hours'
    returning * into approved;
  if found then
    insert into public.members(uid,access,label)
    values(new.id,approved.access,coalesce(nullif(approved.label,''),split_part(approved.email,'@',1)))
    on conflict(uid) do nothing;
  end if;
  return new;
end $$;
revoke all on function family_private.activate_member() from public,anon,authenticated;
create trigger family_password_set after update of encrypted_password on auth.users
  for each row execute function family_private.activate_member();

create function public.awaiting_family_password() returns boolean language sql stable
security definer set search_path='' as $$
 select exists(select from public.access_requests where state='sent' and recipient=auth.uid()
 and sent_at>now()-interval '24 hours')
$$;
revoke all on function public.awaiting_family_password() from public,anon;
grant execute on function public.awaiting_family_password() to authenticated;
