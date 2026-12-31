-- Only privileged database operators can reserve administrator invitations.
alter table public.access_requests
  drop constraint access_requests_access_check,
  add constraint access_requests_access_check check (access in ('viewer','editor','admin'));
