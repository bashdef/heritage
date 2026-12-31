create schema if not exists family_private;
revoke all on schema family_private from public,anon,authenticated;
create table family_private.setup(email text primary key);
create function public.claim_owner() returns void language plpgsql security definer set search_path='' as $$
begin
 if exists(select from public.members) then return; end if;
 delete from family_private.setup where lower(email)=(select lower(email) from auth.users where id=auth.uid() and email_confirmed_at is not null);
 if found then
 insert into public.members(uid,access,label) values(auth.uid(),'admin','Администратор');
 end if;
end $$;
revoke all on function public.claim_owner() from public,anon;
grant execute on function public.claim_owner() to authenticated;
