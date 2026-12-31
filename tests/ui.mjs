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
              birth: "1932",
              death: "2011",
            },
            { id: "b", kind: "person", name: "Ирина", birth: "1957" },
            { id: "c", kind: "edge", a: "a", b: "b", rel: "parent" },
          ]),
        ),
      };
  page.on("dialog", (d) => d.accept());
  await page.locator("input[type=file]").first().setInputFiles(fixture);
  await page.locator(".identity").first().waitFor();
  await page.waitForTimeout(650);
  await page.screenshot({ path: ".private/tree.png" });
  console.log("visible", await page.locator(".identity").count());
  await click("Статистика");
  console.log("people", await page.locator("article h2").first().innerText());
  await click("Дерево");
  await page.locator(".identity").first().click();
  await click("Полный профиль");
  await page.locator("aside.full").waitFor();
  await click("Назад");
  await page.locator("aside .close").click();
  await click("Добавить");
  await page.fill("[name=name]", "Тестовый профиль");
  await click("Сохранить");
  await page.locator(".hero").waitFor();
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
    await page
      .locator('input[accept=".family"]')
      .setInputFiles({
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
  console.log("UI OK");
} finally {
  await browser.close();
  await server.close();
}
