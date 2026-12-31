import { createClient } from "npm:@supabase/supabase-js@2.121.0";
const site =
  Deno.env.get("ARCHIVE_SITE") || "https://bashdef.github.io/heritage/";
const headers = {
  "Access-Control-Allow-Origin": new URL(site).origin,
  "Access-Control-Allow-Headers":
    "authorization, apikey, x-client-info, content-type",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
  "Cache-Control": "no-store",
};
Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers });
  const reply = (status: number, kind?: string) =>
    Response.json({ ok: status === 200, kind }, { status, headers });
  if (req.method !== "POST") return reply(405);
  try {
    const raw = await req.text();
    if (raw.length > 2048) return reply(413);
    const body = JSON.parse(raw);
    const client = createClient(
      Deno.env.get("SUPABASE_URL")!,
      Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!,
      { auth: { persistSession: false, autoRefreshToken: false } },
    );
    if (body.action === "request") {
      const address = String(body.email || "")
        .trim()
        .toLowerCase();
      if (
        address.length < 5 ||
        address.length > 254 ||
        !/^[^\s@<>]+@[^\s@<>]+\.[^\s@<>]+$/.test(address)
      )
        return reply(400);
      const { error } = await client.rpc("submit_family_request", { address });
      return reply(error ? 429 : 200);
    }
    const token = (req.headers.get("authorization") || "").replace(
      /^Bearer /,
      "",
    );
    if (!token) return reply(401);
    const {
      data: { user },
    } = await client.auth.getUser(token);
    if (!user) return reply(401);
    const table = () => client.from("members");
    const requests = () => client.from("access_requests");
    const { data: actor } = await table()
      .select("access")
      .eq("uid", user.id)
      .single();
    if (!actor) return reply(403);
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
    if (body.action === "reject") {
      const { error } = await requests()
        .delete()
        .eq("id", body.id)
        .neq("state", "sending")
        .select("id")
        .single();
      return reply(error ? 409 : 200);
    }
    if (body.action === "send") {
      const now = new Date().toISOString();
      const retry = new Date(Date.now() - 120000).toISOString();
      const { data: pending } = await requests()
        .select("*")
        .eq("id", body.id)
        .single();
      if (!pending) return reply(409);
      // An administrator invitation must have been reserved in the database.
      if (
        pending.access === "admin"
          ? body.access !== "admin"
          : !["viewer", "editor"].includes(body.access)
      )
        return reply(400);
      const { error } = await requests()
        .update({ state: "sending", sent_at: now })
        .eq("id", body.id)
        .eq("state", pending.state)
        .eq("access", pending.access)
        .or("state.eq.pending,sent_at.lt." + retry)
        .select("id")
        .single();
      if (error || !pending) return reply(409);
      let done = false;
      try {
        const { data: existing, error: lookup } = await client
          .rpc("family_recipient", { address: pending.email })
          .maybeSingle<{ uid: string; active: boolean; confirmed: boolean }>();
        if (lookup || existing?.active) return reply(409);
        let uid = existing?.uid;
        if (existing?.confirmed) {
          const { error } = await client.auth.resetPasswordForEmail(
            pending.email,
            { redirectTo: site },
          );
          if (error) return reply(502);
        } else {
          const { data, error } = await client.auth.admin.inviteUserByEmail(
            pending.email,
            { redirectTo: site },
          );
          if (error || !data.user) return reply(502);
          uid = data.user.id;
        }
        const result = await requests()
          .update({
            recipient: uid,
            state: "sent",
            access: body.access,
            label: String(body.label || "")
              .trim()
              .slice(0, 100),
          })
          .eq("id", body.id)
          .eq("state", "sending")
          .eq("sent_at", now)
          .select("id")
          .single();
        if (result.error) return reply(409);
        done = true;
        return reply(200, existing?.confirmed ? "recovery" : "invite");
      } finally {
        if (!done)
          await requests()
            .update({
              state: pending.recipient ? "sent" : "pending",
              sent_at: pending.recipient ? pending.sent_at : null,
            })
            .eq("id", body.id)
            .eq("state", "sending")
            .eq("sent_at", now);
      }
    }
    if (!body.uid) return reply(400);
    if (body.remove) {
      const { error } = await table().delete().eq("uid", body.uid);
      return reply(error ? 400 : 200);
    }
    if (!["viewer", "editor", "admin"].includes(body.access)) return reply(400);
    const result = await table()
      .update({ access: body.access })
      .eq("uid", body.uid);
    return reply(result.error ? 400 : 200);
  } catch {
    return reply(400);
  }
});
