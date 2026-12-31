import { createClient } from "npm:@supabase/supabase-js@2";
const site =
  Deno.env.get("ARCHIVE_SITE") || "https://bashdef.github.io/heritage/";
const headers = {
  "Access-Control-Allow-Origin": new URL(site).origin,
  "Access-Control-Allow-Headers":
    "authorization, apikey, x-client-info, content-type",
};
Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers });
  const reply = (status: number) =>
    Response.json({ ok: status === 200 }, { headers, status });
  try {
    const client = createClient(
      Deno.env.get("SUPABASE_URL")!,
      Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!,
      { auth: { persistSession: false } },
    );
    const {
      data: { user },
    } = await client.auth.getUser(
      (req.headers.get("authorization") || "").replace(/^Bearer /, ""),
    );
    if (!user) return reply(401);
    const { data: actor } = await client
      .from("members")
      .select("access")
      .eq("uid", user.id)
      .single();
    if (!actor) return reply(403);
    const body = await req.json();
    const table = () => client.from("members");
    if (
      typeof body.person === "string" &&
      (body.uid === user.id || actor.access === "admin")
    ) {
      const { error } = await table()
        .update({ person: body.person || null })
        .eq("uid", body.uid);
      return reply(error ? 400 : 200);
    }
    if (actor.access !== "admin" || body.uid === user.id) return reply(403);
    if (body.remove && body.uid) {
      const { error } = await table().delete().eq("uid", body.uid);
      return reply(error ? 400 : 200);
    }
    if (!["viewer", "admin", "editor"].includes(body.access)) return reply(400);
    if (body.uid) {
      const { error } = await table()
        .update({ access: body.access })
        .eq("uid", body.uid);
      return reply(error ? 400 : 200);
    }
    if (!body.email || !body.label) return reply(400);
    const { data, error } = await client.auth.admin.inviteUserByEmail(
      body.email,
      { redirectTo: site },
    );
    if (error || !data.user) return reply(400);
    const inserted = await table().insert({
      uid: data.user.id,
      access: body.access,
      label: body.label,
    });
    return reply(inserted.error ? 400 : 200);
  } catch {
    return reply(400);
  }
});
