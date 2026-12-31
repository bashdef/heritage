import { zipSync, unzipSync, strToU8, strFromU8 } from "fflate";
import { mergeMarkedPeople, gedcom, type Row, validate, years } from "./domain";
import { blob, download, local, upload, type State } from "./store";
import { layout } from "./tree";
const digest = async (bytes: Uint8Array) =>
  Array.from(
    new Uint8Array(
      await crypto.subtle.digest("SHA-256", new Uint8Array(bytes)),
    ),
  )
    .map((x) => x.toString(16).padStart(2, "0"))
    .join("");
async function crypt(password: string, salt: Uint8Array) {
  const key = await crypto.subtle.importKey(
    "raw",
    new TextEncoder().encode(password),
    "PBKDF2",
    false,
    ["deriveKey"],
  );
  return crypto.subtle.deriveKey(
    {
      name: "PBKDF2",
      hash: "SHA-256",
      salt: new Uint8Array(salt),
      iterations: 600000,
    },
    key,
    { name: "AES-GCM", length: 256 },
    false,
    ["encrypt", "decrypt"],
  );
}
export async function backup(s: State, password: string) {
  if (password.length < 12) throw Error("Минимум 12 символов");
  const files: Record<string, Uint8Array> = {},
    refs: Record<string, { type: string; hash: string }> = {};
  const rows = structuredClone(s.rows);
  for (const r of rows)
    for (const k of ["file", "portrait"])
      if (r[k]) {
        const f = await blob(r[k]);
        const bytes = new Uint8Array(await f.arrayBuffer());
        const hash = await digest(bytes);
        files[hash] = bytes;
        refs[hash] = { hash, type: f.type };
        r[k] = hash;
      }
  files["data.json"] = strToU8(
    JSON.stringify({ rows, refs, version: s.version }),
  );
  const salt = crypto.getRandomValues(new Uint8Array(16)),
    iv = crypto.getRandomValues(new Uint8Array(12));
  const bytes = await crypto.subtle.encrypt(
    { name: "AES-GCM", iv },
    await crypt(password, salt),
    new Uint8Array(zipSync(files)),
  );
  download(
    new Blob([salt, iv, bytes]),
    "archive-" + new Date().toISOString().slice(0, 10) + ".family",
  );
}
export async function restore(file: File, password: string) {
  const buf = new Uint8Array(await file.arrayBuffer());
  const plain = await crypto.subtle.decrypt(
    { name: "AES-GCM", iv: buf.slice(16, 28) },
    await crypt(password, buf.slice(0, 16)),
    buf.slice(28),
  );
  const files = unzipSync(new Uint8Array(plain));
  const { rows, refs } = JSON.parse(strFromU8(files["data.json"]));
  validate(rows);
  const loaded = new Map();
  for (const r of rows)
    for (const k of ["file", "portrait"])
      if (r[k]) {
        const key = r[k];
        if (!loaded.has(key)) {
          if ((await digest(files[key])) !== key)
            throw Error("Ошибка проверки архива");
          loaded.set(
            key,
            await upload(
              new Blob([new Uint8Array(files[key])], { type: refs[key].type }),
            ),
          );
        }
        r[k] = loaded.get(key);
      }
  return rows as Row[];
}
export async function importPDF(file: File, existing: Row[] = []) {
  let rows: Row[] = JSON.parse(await file.text());
  if (
    !Array.isArray(rows) ||
    rows.some(
      (p) =>
        !["person", "edge"].includes(p.kind) ||
        Object.values(p).some((v) => typeof v !== "string"),
    )
  )
    throw Error("Требуется tree.json");
  validate(rows);
  rows = mergeMarkedPeople(rows);
  if (!local)
    for (const p of rows.filter(
      (p) => !existing.some((old) => old.id === p.id),
    ))
      if (p.portrait) p.portrait = await upload(await blob(p.portrait));
  return rows;
}
export async function exportData(format: string, people: Row[], edges: Row[]) {
  if (!people.length) throw Error("Дерево пустое");
  if (format === "GEDCOM") {
    download(
      new Blob([gedcom(people, edges)], { type: "text/plain;charset=utf-8" }),
      "family.ged",
    );
    return;
  }
  const pos = layout(people, edges),
    pts = [...pos.values()];
  const minX = Math.min(...pts.map((p) => p.x)) - 20,
    minY = Math.min(...pts.map((p) => p.y)) - 20;
  const w = Math.ceil(Math.max(...pts.map((p) => p.x)) - minX + 260),
    h = Math.ceil(Math.max(...pts.map((p) => p.y)) - minY + 120);
  const cvs = document.createElement("canvas"),
    ctx = cvs.getContext("2d")!;
  const pdf =
    format === "PDF"
      ? new (await import("jspdf")).jsPDF({
          unit: "pt",
          orientation: w > h ? "landscape" : "portrait",
          format: [w / 2, h / 2],
        })
      : null;
  const parts: Record<string, Uint8Array> = {};
  const size = 2400;
  for (let y = 0; y < h; y += size)
    for (let x = 0; x < w; x += size) {
      cvs.width = Math.min(w - x, size) * 1.5;
      cvs.height = Math.min(h - y, size) * 1.5;
      ctx.scale(1.5, 1.5);
      ctx.translate(-minX - x, -minY - y);
      ctx.fillStyle = "#faf6eb";
      ctx.fillRect(minX + x, minY + y, size + 1, size + 1);
      ctx.strokeStyle = "#8c6b4b";
      ctx.lineWidth = 1.6;
      for (const e of edges) {
        const a = pos.get(e.a)!,
          b = pos.get(e.b)!;
        ctx.beginPath();
        ctx.moveTo(a.x + 115, a.y + 48);
        if (e.rel === "parent") {
          const mid = (a.y + b.y) / 2 + 48;
          ctx.lineTo(a.x + 115, mid);
          ctx.lineTo(b.x + 115, mid);
        }
        ctx.lineTo(b.x + 115, b.y + 48);
        ctx.stroke();
      }
      for (const p of people) {
        const { x: px, y: py } = pos.get(p.id)!;
        ctx.fillStyle = "#fffef9";
        ctx.fillRect(px, py, 230, 96);
        ctx.strokeRect(px, py, 230, 96);
        ctx.fillStyle = "#30291f";
        ctx.font = "19px Georgia";
        ctx.fillText(p.name, px + 12, py + 38, 207);
        ctx.font = "15px Georgia";
        ctx.fillText(years(p), px + 12, py + 68);
      }
      if (pdf)
        pdf.addImage(
          cvs.toDataURL("image/jpeg", 0.92),
          "JPEG",
          x / 2,
          y / 2,
          Math.min(w - x, size) / 2,
          Math.min(h - y, size) / 2,
        );
      else
        parts["tree-" + y / size + "-" + x / size + ".png"] = new Uint8Array(
          await (await fetch(cvs.toDataURL())).arrayBuffer(),
        );
    }
  if (pdf) pdf.save("tree.pdf");
  else if (Object.keys(parts).length === 1)
    download(new Blob([new Uint8Array(Object.values(parts)[0])]), "tree.png");
  else
    download(
      new Blob([new Uint8Array(zipSync(parts, { level: 0 }))]),
      "tree-png.zip",
    );
}
