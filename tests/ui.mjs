import { chromium } from "playwright";
import assert from "node:assert/strict";
import fs from "node:fs";
import { createServer } from "vite";
fs.mkdirSync(".private", { recursive: true });
const server = await createServer({ server: { port: 5199, strictPort: true } });
await server.listen();
const browser = await chromium.launch({ channel: "chrome", headless: true });
try {
  const page = await browser.newPage({
    viewport: { width: 1280, height: 800 },
  });
  page.on("pageerror", (e) => console.log(e.message.slice(0, 200)));
  page.setDefaultTimeout(7500);
  await page.goto("http://127.0.0.1:5199");
  const click = (t) => page.getByText(t, { exact: true }).first().click();
  await page.locator(".login").waitFor();
  await page.screenshot({ path: ".private/login.png" });
  await click("Открыть архив");
  const fixture = process.argv.includes("--pdf")
    ? ".private/tree.json"
    : {
        name: "tree.json",
        mimeType: "application/json",
        buffer: Buffer.from(
          JSON.stringify([
            {
              id: "a",
              kind: "person",
              name: "Анна Соколова",
              portrait:
                "data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNk+A8AAQUBAScY42YAAAAASUVORK5CYII=",
              birth: "1932-03-05",
              death: "2011",
            },
            { id: "b", kind: "person", name: "Ирина", birth: "1957" },
            { id: "c", kind: "edge", a: "a", b: "b", rel: "parent" },
            {
              id: "d",
              kind: "person",
              name: "Александр Александрович Орлов",
              birth: "1910",
              death: "1993",
            },
            { id: "e", kind: "edge", a: "d", b: "a", rel: "parent" },
          ]),
        ),
      };
  page.on("dialog", (d) => d.accept());
  await page.locator("input[type=file]").first().setInputFiles(fixture);
  await page.locator(".identity").first().waitFor();
  await page.waitForTimeout(650);
  await page.screenshot({ path: ".private/tree.png" });
  const checkSpacing = async (selector) => {
    const gap = await page.locator(selector).evaluate((node) => {
      const [a, b] = node.querySelectorAll("button");
      return b.getBoundingClientRect().top - a.getBoundingClientRect().bottom;
    });
    assert.ok(gap >= 7, selector + " gap " + gap);
  };
  await checkSpacing(".react-flow__controls");
  await page
    .locator(".react-flow__controls")
    .screenshot({ path: ".private/controls.png" });
  console.log("visible", await page.locator(".identity").count());
  if (!process.argv.includes("--pdf")) {
    await page.locator(".card .portrait-open").click();
    const file = page.waitForEvent("download");
    await click("Скачать портрет");
    const saved = await file;
    assert.equal(saved.suggestedFilename(), "Анна Соколова.png");
    assert.equal(fs.readFileSync(await saved.path()).length, 68);
    await page.keyboard.press("Escape");
    await page.locator(".portrait-frame").waitFor({ state: "detached" });
    await click("Люди");
    await page.locator(".grid .portrait-open").click();
    await page.locator(".portrait-frame .close").click();
    await page.locator(".person").filter({ hasText: "Анна Соколова" }).click();
    await page.locator(".hero .portrait-open").click();
    await page.keyboard.press("Escape");
    await page.locator("aside .close").click();
    await click("Дерево");
  }
  await click("Статистика");
  if (!process.argv.includes("--pdf")) {
    await checkSpacing(".ranking >> nth=1");
    await page
      .locator("article")
      .filter({ hasText: "Больше всего детей" })
      .screenshot({ path: ".private/ranking.png" });
    await click("Календарь");
    await page.getByText("05.03.1932", { exact: true }).waitFor();
  }
  await click("Дерево");
  await page.locator(".identity").first().click();
  await click("Полный профиль");
  await page.locator("aside.full").waitFor();
  await click("Назад");
  await page.locator("aside .close").click();
  await click("Добавить");
  await page.fill("[name=name]", "Тестовый профиль");
  await page.locator("[name=birth]").pressSequentially("03051980");
  assert.equal(await page.inputValue("[name=birth]"), "03.05.1980");
  await page.fill("[name=death]", "2026");
  assert.equal(await page.inputValue("[name=death]"), "2026");
  await click("Сохранить");
  await page.locator(".hero").waitFor();
  await click("Полный профиль");
  await page.getByText("03.05.1980", { exact: true }).first().waitFor();
  await page
    .locator("aside")
    .getByText("Изменить", { exact: true })
    .first()
    .click();
  assert.equal(await page.inputValue("[name=birth]"), "03.05.1980");
  await click("Отмена");
  if (!process.argv.includes("--pdf")) {
    const submit = async () => {
      await page.locator(".editor .primary").click();
      await page.locator(".editor").waitFor({ state: "detached" });
    };
    const archive = page.locator("#profile-archive");
    for (const [button, title] of [
      ["Событие", "Проверка события"],
      ["Факт", "Проверка факта"],
      ["История", "Проверка истории"],
      ["Фото или документ", "Проверка документа"],
    ]) {
      await archive.getByText("+ " + button, { exact: true }).click();
      await page.fill(".editor [name=name]", title);
      if (button !== "Факт") {
        const date = page.locator(".editor [name=date]");
        if (button === "Событие") {
          await date.pressSequentially("31042026");
          await page.locator(".editor .primary").click();
          await page.locator(".editor [role=alert]").waitFor();
          await page.fill("[name=place]", "Томск");
          await page.fill("[name=lat]", "86");
          await page.fill("[name=lon]", "9");
        }
        await date.fill("31122026");
        assert.equal(await date.inputValue(), "31.12.2026");
      }
      if (button === "Фото или документ")
        await page.locator(".editor [name=attachment]").setInputFiles({
          name: "fixture.pdf",
          mimeType: "application/pdf",
          buffer: Buffer.from("%PDF-1.4"),
        });
      await submit();
      await archive.getByText(title).first().waitFor();
    }
    const event = archive
      .locator("article")
      .filter({ hasText: "Проверка события" });
    await event.getByText("Изменить", { exact: true }).click();
    assert.equal(await page.inputValue(".editor [name=date]"), "31.12.2026");
    await page.fill(".editor [name=date]", "01012027");
    await submit();
    await event.getByText("01.01.2027").waitFor();
    await page.locator("aside > details summary").click();
    await page.fill("aside > details [name=text]", "Проверка комментария");
    await page.locator("aside > details form button").click();
    await page
      .locator("aside > details p")
      .filter({ hasText: "Проверка комментария" })
      .waitFor();
    await click("Связать");
    await page.selectOption("[name=relative]", "a");
    await submit();
    await page.locator("#profile-relatives .person").first().waitFor();
    await click("Родственник");
    await page.fill(".editor [name=name]", "Тестовый родственник");
    await submit();
    await page
      .locator(".hero h2")
      .filter({ hasText: "Тестовый родственник" })
      .waitFor();
    await click("Полный профиль");
  }
  await click("Назад");
  await page.locator("aside .close").click();
  await click("Экспорт и копии");
  const pending = page.waitForEvent("download");
  await click("GEDCOM");
  assert.equal((await pending).suggestedFilename(), "family.ged");
  if (!process.argv.includes("--pdf")) {
    for (const format of ["PDF", "PNG"]) {
      const file = page.waitForEvent("download");
      await click(format);
      assert.equal(
        (await file).suggestedFilename(),
        "tree." + format.toLowerCase(),
      );
    }
    await page.fill("[name=password]", "test-only-password");
    const copy = page.waitForEvent("download");
    await click("Скачать копию");
    const path = await (await copy).path();
    await page.locator('input[accept=".family"]').setInputFiles({
      name: "test.family",
      mimeType: "application/octet-stream",
      buffer: fs.readFileSync(path),
    });
    await page.locator(".loading").waitFor({ state: "hidden" });
    await click("Активность");
    await page.getByText("Восстановление архива", { exact: true }).waitFor();
  }
  await page.setViewportSize({ width: 390, height: 844 });
  await page.locator(".mobile").click();
  await click("Дерево");
  await page.waitForTimeout(300);
  await page.screenshot({ path: ".private/mobile.png" });
  await checkSpacing(".react-flow__controls");
  await page.setViewportSize({ width: 320, height: 590 });
  const toolbar = await page
    .locator(".toolbar button")
    .evaluateAll((buttons) =>
      buttons.map((b) => b.getBoundingClientRect().top),
    );
  assert.equal(new Set(toolbar).size, 1);
  await click("Добавить");
  await page.locator(".editor-fields input[name=home]").focus();
  assert.ok(
    await page.locator(".editor").evaluate((el) => {
      const body = el.querySelector(".editor-fields").getBoundingClientRect();
      const actions = el.querySelector(".actions").getBoundingClientRect();
      return (
        el.scrollWidth === el.clientWidth &&
        actions.top >= body.bottom - 1 &&
        actions.bottom <= window.innerHeight
      );
    }),
  );
  await click("Отмена");
  for (const tab of [
    "Статистика",
    "Хронология",
    "Календарь",
    "Люди",
    "Фотоальбом",
    "Экспорт и копии",
    "Участники",
    "Карта",
    "Активность",
  ]) {
    await page.locator(".mobile").click();
    await page.locator("nav").getByText(tab, { exact: true }).click();
    assert.ok(
      await page
        .locator(".page")
        .evaluate((p) => p.scrollWidth <= p.clientWidth + 1),
      tab,
    );
  }
  if (!process.argv.includes("--pdf")) {
    await page.locator(".mobile").click();
    await page.locator("nav").getByText("Карта", { exact: true }).click();
    await page.locator(".pageHead .primary").click();
    await page.selectOption(".dialog select", "a");
    await page.fill(".editor [name=name]", "Событие на карте");
    await page.locator(".editor [name=date]").pressSequentially("31122026");
    assert.equal(await page.inputValue(".editor [name=date]"), "31.12.2026");
    await page.fill(".editor [name=place]", "Киров");
    assert.equal(await page.inputValue(".editor [name=lat]"), "");
    await page.locator(".place-suggestions button").first().click();
    assert.ok(await page.inputValue(".editor [name=lon]"));
    await page.fill(".editor [name=place]", "Томск");
    assert.equal(await page.inputValue(".editor [name=lat]"), "56.48861");
    assert.equal(await page.inputValue(".editor [name=lon]"), "84.95222");
    await click("Выбрать на карте");
    const map = page.locator(".place-map");
    await map.scrollIntoViewIfNeeded();
    assert.ok(
      await page
        .locator(".editor-fields")
        .evaluate((el) => el.clientWidth >= el.scrollWidth - 1),
    );
    await page.screenshot({ path: ".private/picker.png" });
    await map.click({ position: { x: 85, y: 110 } });
    assert.notEqual(await page.inputValue(".editor [name=lon]"), "84.95222");
    await click("Скрыть карту");
    await page.locator(".editor .primary").click();
    await page.locator(".editor").waitFor({ state: "detached" });
    const world = page.locator(".page .map");
    await world.scrollIntoViewIfNeeded();
    await world.click({ position: { x: 220, y: 85 } });
    await page.selectOption(".dialog select", "a");
    await page.locator(".place-map").waitFor();
    assert.ok(await page.inputValue(".editor [name=lat]"));
    await click("Отмена");
    await page.reload();
    await click("Открыть архив");
    await page.locator(".mobile").click();
    await page.locator("nav").getByText("Хронология").click();
    await page
      .locator(".line")
      .filter({ hasText: "Событие на карте" })
      .getByText("31.12.2026")
      .waitFor();
  }
  console.log("UI OK");
} finally {
  await browser.close();
  await server.close();
}
