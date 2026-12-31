import test from "node:test";
import assert from "node:assert/strict";
import {
  branch,
  kin,
  route,
  validate,
  reverse,
  gedcom,
} from "../src/domain.ts";
const people = ["a", "b", "c", "d", "e"].map((id) => ({
  id,
  kind: "person",
  name: id,
}));
const edges = ["ab", "ac", "bd", "ce"].map((id) => ({
  kind: "edge",
  id,
  a: id[0],
  b: id[1],
  rel: "parent",
}));
test("branches and cousins", () => {
  validate([...people, ...edges]);
  assert.deepEqual([...branch("b", edges)].sort(), ["a", "b", "d"]);
  assert.match(kin(route("d", "e", edges), edges), /Двоюродные/);
  assert.throws(() =>
    validate([
      ...people,
      ...edges,
      { kind: "edge", id: "da", rel: "parent", a: "d", b: "a" },
    ]),
  );
});
test("undo preserves later unrelated edits and refuses conflicts", () => {
  const old = people[0],
    a = { ...old, name: "A" };
  assert.deepEqual(reverse([{ ...a, portrait: "photo" }], [old], [a]), [
    { ...old, portrait: "photo" },
  ]);
  assert.throws(() => reverse([{ ...a, name: "B" }], [old], [a]));
});
test("GEDCOM links and unicode", () => {
  const s = gedcom(
    [{ ...people[0], name: "Ёлка", birth: "1924-02-29" }, ...people.slice(1)],
    edges,
  );
  assert.match(s, /29 FEB 1924/);
  assert.match(s, /Ёлка/);
  assert.match(s, /1 CHIL @I1@/);
  for (const match of s.matchAll(/1 (?:FAMS|FAMC|CHIL|HUSB|WIFE) (@\w+@)/g))
    assert.ok(s.includes("0 " + match[1] + " "));
});
