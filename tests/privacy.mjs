import fs from "node:fs";
import { execFileSync } from "node:child_process";
import assert from "node:assert/strict";
const files = execFileSync("git", ["ls-files", "-z"], { encoding: "utf8" })
  .split("\0")
  .filter(Boolean);
const built = fs
  .readdirSync("dist", { recursive: true })
  .map((f) => "dist/" + f)
  .filter((f) => fs.statSync(f).isFile());
const blocked = fs.existsSync(".private/tree.json")
  ? JSON.parse(fs.readFileSync(".private/tree.json", "utf8"))
      .filter((x) => x.kind === "person")
      .map((p) => p.name)
      .filter((s) => s.length >= 10 && s.includes(" "))
  : [];
for (const path of [...files, ...built]) {
  assert(
    !/(^|\/)\.private\/|\.env|\.(pdf|ged|family|dump|zip|jpg|png)$/i.test(path),
    "Unexpected private file",
  );
  const text = fs.readFileSync(path, "utf8");
  for (const name of blocked)
    if (text.includes(name)) throw Error("Possible family data in " + path);
  if (
    /sb_secret_[a-zA-Z0-9_-]{10,}|data:image\/[a-z]+;base64,[A-Za-z0-9+/]{30000}/.test(
      text,
    )
  )
    throw Error("Check sensitive material in " + path);
}
console.log(
  "Checked",
  files.length,
  "tracked files and",
  built.length,
  "distribution files",
);
