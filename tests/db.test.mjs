import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { PGlite } from "@electric-sql/pglite";
test("private roles and conflict checks", async () => {
  const sql = new PGlite();
  await sql.exec(`create role anon;create role authenticated;create role service_role;
create schema auth;create table auth.users(id uuid primary key);
create function auth.uid() returns uuid language sql as $$select current_setting('app.uid')::uuid$$;
create schema storage;create table storage.buckets(id text,name text, public boolean,file_size_limit bigint,allowed_mime_types text[]);create table storage.objects(bucket_id text);
`);
  await sql.exec(
    readFileSync("supabase/migrations/202612310001_archive.sql", "utf8"),
  );
  const uid = "00000000-0000-0000-0000-000000000001";
  await sql.exec(
    `insert into auth.users values('${uid}');set app.uid='${uid}';set role authenticated`,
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
  await sql.close();
});
