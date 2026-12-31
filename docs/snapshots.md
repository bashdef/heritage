# Ежедневные снимки архива

В рабочем проекте активна миграция daily_archive_snapshot. Задача heritage-private-snapshot запускается каждый день в 02:15 UTC через [Supabase Cron](https://supabase.com/docs/guides/cron/quickstart). При успешной записи сохраняется до 30 дней истории. В приостановленном проекте задание не выполняется.

Снимок в закрытой схеме family_private включает данные дерева и перечень объектов из бакета archive. Файлы в Storage хранятся отдельно. Снимок не защищает от удаления проекта или потери самих файлов. Для независимой копии регулярно скачивайте зашифрованный файл .family и храните за пределами проекта. Подробнее в [инструкции администратора](../README.md).

## Проверка и восстановление

Откройте SQL Editor в панели Supabase от имени владельца проекта. Посмотреть даты и количество записей можно без вывода семейных данных.

```sql
select day, created_at, version, jsonb_array_length(items) as records,
       jsonb_array_length(media_manifest) as files
from family_private.daily_archive order by day desc;
```

Для отката одной записи используйте «Активность» на сайте. Перед восстановлением всего дерева сохраните свежую копию .family. Проверьте, что все ожидаемые файлы ещё есть в Storage. Для проверки конкретного дня замените дату в этом запросе. Сначала убедитесь, что снимок на эту дату есть.

```sql
select count(*) filter(where o.name is null) as missing
from family_private.daily_archive s
cross join lateral jsonb_array_elements(s.media_manifest) f
left join storage.objects o on o.bucket_id='archive' and o.name=f->>'path'
where s.day = date 'YYYY-MM-DD';
```

Для восстановления в том же проекте выберите нужный снимок и исполните следующий блок с его датой только после проверки. Он заменит все текущие записи и внесёт изменение в историю. Учётные записи и разрешения останутся прежними.

```sql
begin;
do $$
declare
  target_day date := date 'YYYY-MM-DD';
  prior jsonb;
  restored jsonb;
begin
  select items into strict restored from family_private.daily_archive where day=target_day;
  select items into strict prior from public.archive where singleton for update;
  if exists (
    select from jsonb_array_elements(restored) r
    cross join lateral (values (r->>'file'),(r->>'portrait')) paths(name)
    where paths.name is not null and paths.name<>''
    and not exists(select from storage.objects o where bucket_id='archive' and o.name=paths.name)
  ) then raise exception 'Missing files'; end if;
  update public.archive set items=restored,version=version+1 where singleton;
  insert into public.changes(title,author,prev,next)
  values ('Восстановление за '||target_day,'Администратор проекта',prior,restored);
end $$;
commit;
```

## Настройка в новой установке

Для воспроизведения рабочего расписания выполните этот SQL один раз в SQL Editor после создания схемы и загрузки дерева. На действующем сайте настройка выполнена.

```sql
create extension if not exists pg_cron;
alter table family_private.setup enable row level security;
create table if not exists family_private.daily_archive (
 day date primary key, created_at timestamptz not null default now(), version int not null,
 items jsonb not null, media_manifest jsonb not null);
alter table family_private.daily_archive enable row level security;
revoke all on family_private.daily_archive from public,anon,authenticated;
create or replace function family_private.snapshot_archive() returns void
language plpgsql security invoker set search_path='' as $$
declare today date := (now() at time zone 'UTC')::date;
begin
 insert into family_private.daily_archive(day,version,items,media_manifest)
 select today,version,items,coalesce((select jsonb_agg(jsonb_build_object('path',o.name,'size',o.metadata->>'size','etag',o.metadata->>'eTag') order by o.name) from storage.objects o where bucket_id='archive'),'[]'::jsonb)
 from public.archive where singleton and jsonb_array_length(items)>0
 on conflict(day) do nothing;
 if found then
 delete from family_private.daily_archive where day < today-29;
 end if;
end $$;
revoke all on function family_private.snapshot_archive() from public,anon,authenticated;
select family_private.snapshot_archive();
select cron.schedule('heritage-private-snapshot','15 2 * * *','select family_private.snapshot_archive()');
```
