import { chromium } from "playwright";
import { createServer } from "vite";
import fs from "node:fs";
import assert from "node:assert/strict";
fs.mkdirSync(".private", { recursive: true });
const server = await createServer({
  server: { port: 5202, strictPort: true },
  define: {
    "import.meta.env.VITE_SUPABASE_URL": JSON.stringify(
      "https://archive.example.org",
    ),
    "import.meta.env.VITE_SUPABASE_PUBLISHABLE_KEY":
      JSON.stringify("test-public"),
  },
});
await server.listen();
const browser = await chromium.launch({ channel: "chrome" });
const name = "Александра Константиновна Соколова-Воскресенская";
const email = "family.member.with.a.very.long.name@example.org";
const long = "Семейная летопись · " + "длиннаяподпись".repeat(7);
const rows = [
  {
    kind: "person",
    id: "a",
    name,
    birth: "1920-03-15",
    birthPlace: "Казань",
    deathPlace: "г. Казань",
    death: "1999",
    notes: long,
    bio: long,
  },
  {
    kind: "person",
    id: "b",
    name: "Владимир Фёдорович",
    birth: "1952-04-04",
    birthPlace: "Казань",
    deathPlace: "Не установлено",
  },
  { kind: "edge", id: "c", a: "a", b: "b", rel: "parent" },
  {
    kind: "event",
    id: "d",
    name: long,
    date: "1982-05-01",
    owner: "a",
    place: long,
    lat: "55",
    lon: "36",
  },
  { kind: "story", id: "e", name: long, bio: long, owner: "a" },
  {
    kind: "media",
    id: "f",
    name: long,
    mime: "application/pdf",
    album: "Фото семьи",
    date: "1999-05-03",
    owner: "a",
  },
];
const log = [
  {
    id: "one",
    title: long,
    author: name,
    at: new Date().toISOString(),
    prev: [],
    next: rows,
  },
];
const member = { label: name, uid: "user", access: "admin" };
const user = {
  id: "user",
  email,
  app_metadata: {},
  user_metadata: {},
  aud: "authenticated",
};
const session = {
  access_token: "test-session",
  refresh_token: "test-refresh",
  expires_in: 3600,
  token_type: "bearer",
  user,
};
const errors = [];
async function setup(width, height, first = false) {
  const page = await browser.newPage({
    viewport: { width, height },
    hasTouch: width <= 390,
  });
  page.setDefaultTimeout(5000);
  page.on("pageerror", (e) => errors.push(e.message));
  const reservedRole = width === 801 ? "admin" : "viewer";
  let pending = true;
  let activated = !first;
  await page.route(/^https:/, async (route) => {
    const req = route.request(),
      url = new URL(req.url());
    if (url.hostname !== "archive.example.org") {
      errors.push("unexpected network");
      return route.abort();
    }
    const path = url.pathname.split("/").pop();
    let body = {};
    if (req.method() !== "OPTIONS") {
      if (path === "token" || path === "verify") body = session;
      else if (path === "user") {
        if (req.method() === "PUT") activated = true;
        body = user;
      } else if (path === "read_archive") body = { rows, version: 1, log };
      else if (path === "awaiting_family_password") body = !activated;
      else if (path === "members" && url.pathname.startsWith("/rest"))
        body = url.searchParams.has("uid")
          ? activated
            ? [member]
            : []
          : [member, { label: long, uid: "other", access: "viewer" }];
      else if (path === "members") {
        const command = req.postDataJSON();
        if (command.action === "send") {
          assert.equal(command.id, "request1");
          assert.equal(command.access, reservedRole);
          pending = false;
        }
        body = { ok: true, kind: "invite" };
      } else if (path === "access_requests")
        body = pending
          ? [
              {
                email,
                id: "request1",
                access: reservedRole,
                created_at: new Date().toISOString(),
                state: "pending",
              },
            ]
          : [];
    }
    await route.fulfill({
      json: body,
      headers: {
        "Access-Control-Allow-Origin": "*",
        "Access-Control-Allow-Headers":
          "authorization, apikey, x-client-info, content-type, accept, accept-profile, content-profile, x-supabase-api-version, prefer",
        "Access-Control-Allow-Methods": "GET,POST,OPTIONS,PUT",
      },
    });
  });
  await page.goto("http://127.0.0.1:5202/");
  return page;
}
async function check(p, tab, width) {
  const problems = await p.evaluate(() =>
    [
      ...document.querySelectorAll(
        "body,.gate,.login,header,.toolbar,.page,article,.dialog,.editor,.editor-fields,.row,.actions,aside,.grid,.member,.request-form,.results,.gallery,.ranking,button:not(.identity),.line",
      ),
    ]
      .filter(
        (e) =>
          e.clientWidth > 0 &&
          e.scrollWidth - e.clientWidth > 2 &&
          getComputedStyle(e).visibility !== "hidden",
      )
      .map((e) => [e.tagName, e.className, e.scrollWidth - e.clientWidth]),
  );
  if (problems.length) errors.push([width, tab, problems]);
  if (process.env.SHOTS)
    await p.screenshot({
      path: ".private/screen-" + width + "-" + tab + ".png",
    });
}
try {
  for (const [width, height] of [
    [1440, 900],
    [1024, 768],
    [801, 640],
    [390, 844],
    [320, 568],
  ]) {
    const p = await setup(width, height);
    const click = (t) => p.getByText(t, { exact: true }).first().click();
    const nav = async (t) => {
      if (width <= 800) await p.locator(".mobile").click();
      await p.locator("nav").getByText(t, { exact: true }).click();
    };
    await p.locator("input[name=email]").waitFor();
    await check(p, "login", width);
    await click("Запросить доступ");
    await p.fill("input[name=email]", email);
    await click("Отправить заявку");
    await p.getByText(/Заявка принята/).waitFor();
    await check(p, "request", width);
    await click("Вернуться ко входу");
    await p.fill("input[name=password]", "not-a-real-password");
    await click("Войти");
    await p.locator(".bell b").waitFor();
    await p.locator(".identity").first().waitFor();
    await p.waitForTimeout(550);
    assert.ok(
      (await p.locator(".toolbar").boundingBox()).height <=
        (await p.locator(".react-flow").boundingBox()).y -
          (await p.locator(".toolbar").boundingBox()).y,
    );
    await check(p, "tree", width);
    if (width === 1440 || width === 390) {
      await p.addInitScript(() => {
        window.loginFlashed = false;
        new MutationObserver(() => {
          if (document.querySelector(".login")) window.loginFlashed = true;
        }).observe(document, { subtree: true, childList: true });
      });
      await p.reload();
      await p.locator(".identity").first().waitFor();
      assert.equal(await p.evaluate(() => window.loginFlashed), false);
    }
    if (width > 800) {
      await p.locator(".nav-switch").click();
      assert.equal(await p.locator("nav").isVisible(), false);
      await p.locator(".nav-switch").click();
      assert.equal(await p.locator("nav").isVisible(), true);
    }
    let repeatLoads = 0;
    p.on("request", (req) => {
      if (req.method() === "POST" && req.url().endsWith("/read_archive"))
        repeatLoads++;
    });
    await p.evaluate(() => {
      window.loadingShown = false;
      new MutationObserver((records) => {
        if (
          records.some((r) =>
            [...r.addedNodes].some(
              (n) => n instanceof Element && n.matches(".loading"),
            ),
          )
        )
          window.loadingShown = true;
      }).observe(document.body, { subtree: true, childList: true });
      window.dispatchEvent(new Event("visibilitychange"));
    });
    await p.waitForTimeout(300);
    assert.equal(await p.evaluate(() => window.loadingShown), false);
    assert.equal(repeatLoads, 0);
    await p.locator(".bell").click();
    await check(p, "notifications", width);
    await p.locator(".page .primary").first().click();
    await p.locator(".member").first().waitFor();
    await check(p, "members", width);
    await click("Отправить пароль");
    await p.locator(".bell b").waitFor({ state: "detached" });
    for (const t of [
      "Люди",
      "Хронология",
      "Фотоальбом",
      "Летопись",
      "Карта",
      "Календарь",
      "Статистика",
      "Активность",
      "Экспорт и копии",
    ]) {
      await nav(t);
      if (t === "Активность") await p.locator("summary").first().click();
      if (t === "Статистика") await p.locator("summary").last().click();
      await check(p, t, width);
      if (t === "Карта") {
        await p.locator(".map-filters").getByText("Рождения").click();
        const pin = p.locator(".family-pin");
        await pin.waitFor();
        assert.equal(
          await pin.evaluate(
            (node) => node.querySelector("span").firstChild.textContent,
          ),
          "2",
        );
        if (width <= 390) await pin.tap();
        else await pin.click();
        await p.locator(".map-person").first().waitFor();
        assert.equal(await p.locator(".map-person").count(), 2);
        await p.locator(".map-filters").getByText("Все места").click();
        await p.locator(".family-pin").filter({ hasText: "2" }).first().click();
        await check(p, "place-details", width);
        const person = p.locator(".map-person").filter({ hasText: name });
        assert.equal(await person.count(), 1);
        assert.equal(await person.locator("small").count(), 2);
        await person.click();
        await p.locator("aside.full .hero h2").getByText(name).waitFor();
        await p.locator("aside.full .close").click();
        await p.locator(".unmapped").click();
        assert.equal(await p.locator(".map-person").count(), 1);
      }
      if (t === "Фотоальбом") {
        await p.locator(".gallery button").first().click();
        await check(p, "media", width);
        await p.locator(".dialog .close").click();
      }
    }
    await nav("Люди");
    await p.locator(".page .person").first().click();
    await check(p, "profile", width);
    if (width > 800) {
      await p.locator(".nav-switch").click();
      assert.equal((await p.locator("aside.full").boundingBox()).x, 0);
      await p.locator(".nav-switch").click();
    }
    const relatives = p.getByRole("button", {
      name: "Родственники",
      exact: true,
    });
    await relatives.click();
    assert.equal(await p.locator("#profile-relatives").isVisible(), false);
    await p.locator("aside .close").click();
    await p.locator(".page .person").first().click();
    assert.equal(await relatives.getAttribute("aria-expanded"), "false");
    await relatives.click();
    assert.equal(
      await p.locator("#profile-relatives .person").first().isVisible(),
      true,
    );
    for (const id of ["info", "archive"]) {
      const button = p.locator('[aria-controls="profile-' + id + '"]');
      await button.click();
      assert.equal(await button.getAttribute("aria-expanded"), "false");
      await button.click();
    }
    await p
      .locator("aside")
      .getByText("Изменить", { exact: true })
      .first()
      .click();
    await check(p, "edit", width);
    await p.close();
    console.log("Checked", width);
  }
  const first = await setup(390, 844, true);
  await first.getByText("Первый вход", { exact: true }).click();
  await first.fill("[name=email]", email);
  await first.fill("[name=password]", "123456");
  await first.getByText("Подтвердить пароль").click();
  await first.fill("[name=repeat]", "test-only-password");
  await first.fill("[name=password]", "test-only-password");
  await first.getByText("Сохранить пароль").click();
  await first.locator(".identity").first().waitFor();
  await first.close();
  const reset = await setup(1440, 900);
  await reset.getByText("Забыли пароль?", { exact: true }).click();
  await reset.fill("[name=email]", email);
  await reset.getByText("Запросить письмо").click();
  await reset.fill("[name=password]", "123456");
  await reset.getByText("Подтвердить пароль").click();
  await reset.locator("[name=repeat]").waitFor();
  await reset.close();
  assert.deepEqual(errors, []);
} finally {
  await browser.close();
  await server.close();
}
