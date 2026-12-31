import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { PGlite } from "@electric-sql/pglite";
test("private roles and conflict checks", async () => {
  const sql = new PGlite();
  await sql.exec(`create role anon;create role authenticated;create role service_role;
create schema auth;create table auth.users(id uuid primary key,email text,email_confirmed_at timestamptz,encrypted_password text);
create schema family_private;
create function auth.uid() returns uuid language sql as $$select current_setting('app.uid')::uuid$$;
create schema storage;create table storage.buckets(id text,name text, public boolean,file_size_limit bigint,allowed_mime_types text[]);create table storage.objects(bucket_id text);
`);
  await sql.exec(
    readFileSync("supabase/migrations/202612310001_archive.sql", "utf8"),
  );
  await sql.exec(
    readFileSync(
      "supabase/migrations/20261231152056_scope_archive_update.sql",
      "utf8",
    ),
  );
  const body = (
    await sql.query("select prosrc from pg_proc where proname='commit_archive'")
  ).rows[0].prosrc;
  assert.match(
    body,
    /update public\.archive[^;]+where a\.singleton = true and a\.version = expected/i,
  );
  const uid = "00000000-0000-0000-0000-000000000001";
  await sql.exec(
    readFileSync(
      "supabase/migrations/20261231144202_family_access_requests.sql",
      "utf8",
    ),
  );
  await sql.exec(
    `insert into auth.users(id) values('${uid}');set app.uid='${uid}';set role authenticated`,
  );
  assert.equal(
    (await sql.query("select read_archive() data")).rows[0].data,
    null,
  );
  await sql.exec(
    `reset role;insert into members(uid,access,label) values('${uid}','viewer','Test');set role authenticated`,
  );
  const save = (n, items) =>
    sql.query("select commit_archive($1,$2,'test')", [
      n,
      JSON.stringify(items),
    ]);
  const p = { id: "a", kind: "person", name: "Test" };
  await assert.rejects(save(0, [p]));
  const comment = { id: "c", kind: "comment", author: "Test" };
  await save(0, [comment]);
  await sql.exec(
    "reset role;update members set access='editor';set role authenticated",
  );
  await save(1, [comment, p]);
  await assert.rejects(save(1, [p]));
  await assert.rejects(save(2, []));
  await assert.rejects(
    save(2, [p, { id: "x", kind: "edge", a: "a", b: "a", rel: "parent" }]),
  );
  await sql.exec(
    "reset role;update members set access='admin';set role authenticated",
  );
  await save(2, []);
  assert.equal(
    (await sql.query("select read_archive() data")).rows[0].data.version,
    3,
  );
  await sql.exec("reset role");
  await sql.exec(
    readFileSync(
      "supabase/migrations/20261231145523_preapproved_admin.sql",
      "utf8",
    ),
  );
  const guest = "00000000-0000-0000-0000-000000000002";
  await sql.exec(`reset role; set role service_role;
    select public.submit_family_request('test@example.org');
    select public.submit_family_request('test@example.org');
    reset role; set role authenticated;`);
  assert.equal(
    (await sql.query("select * from public.access_requests")).rows.length,
    1,
  );
  await sql.exec(`reset role;insert into auth.users(id,email) values('${guest}','test@example.org');
    set app.uid='${guest}';set role authenticated`);
  assert.equal(
    (await sql.query("select * from public.access_requests")).rows.length,
    0,
  );
  await assert.rejects(
    sql.exec("update public.access_requests set state='sent'"),
  );
  await assert.rejects(
    sql.exec("select public.family_recipient('test@example.org')"),
  );
  await sql.exec(`reset role;update access_requests set state='sent',sent_at=now(),recipient='${guest}';
    update auth.users set encrypted_password='placeholder' where id='${guest}';set role authenticated`);
  assert.equal(
    (await sql.query("select public.my_role() as role")).rows[0].role,
    null,
  );
  await sql.exec(
    `reset role;update auth.users set email_confirmed_at=now(),encrypted_password='updated' where id='${guest}';set role authenticated`,
  );
  assert.equal(
    (await sql.query("select public.my_role() as role")).rows[0].role,
    "viewer",
  );
  const second = "00000000-0000-0000-0000-000000000003";
  await sql.exec(`reset role;
    insert into access_requests(email,access) values('second@example.org','admin');
    insert into auth.users(id,email,email_confirmed_at) values('${second}','second@example.org',now());
    update access_requests set state='sent',sent_at=now(),recipient='${second}' where email='second@example.org';
    set app.uid='${second}';set role authenticated`);
  assert.equal(
    (await sql.query("select my_role() as role")).rows[0].role,
    null,
  );
  await sql.exec(
    `reset role; update auth.users set encrypted_password='updated' where id='${second}';set role authenticated`,
  );
  assert.equal(
    (await sql.query("select my_role() as role")).rows[0].role,
    "admin",
  );
  await sql.exec("reset role;set role anon");
  await assert.rejects(sql.exec("select * from public.access_requests"));
  await sql.close();
});
