import test from "node:test";
import assert from "node:assert/strict";
import {
  formatDateInput,
  displayDate,
  displayField,
  parseDate,
} from "../src/dates.ts";

test("Russian calendar dates retain precision and validate leap years", () => {
  for (const iso of ["", "1900", "1812-09-07", "2000-02-29"]) {
    assert.equal(parseDate(displayDate(iso)), iso);
  }
  assert.equal(formatDateInput("31122026"), "31.12.2026");
  assert.equal(formatDateInput("2004"), "2004");
  assert.equal(parseDate("29022000"), "2000-02-29");
  assert.throws(() => parseDate("31042026"));
  assert.equal(parseDate("3.5.1980"), "1980-05-03");
  assert.equal(displayDate("1980-05-03"), "03.05.1980");
  assert.equal(displayField("notes", "1980-05-03"), "1980-05-03");
  for (const invalid of [
    "29.02.1900",
    "31.04.2000",
    "1.13.1910",
    "0.1.1900",
    "05.07.22",
  ])
    assert.throws(() => parseDate(invalid));
});
import {
  mergeMarkedPeople,
  branch,
  kin,
  route,
  validate,
  reverse,
  gedcom,
} from "../src/domain.ts";
test("numbered PDF repeats preserve both families and leave namesakes alone", () => {
  const people = ["[7] Анна", "[7] Анна", "Анна", "Александр", "Антон"].map(
    (name, i) => ({ name, id: String(i), kind: "person" }),
  );
  const edges = [
    { id: "a", a: "0", b: "3", kind: "edge", rel: "partner" },
    { id: "b", a: "1", b: "4", kind: "edge", rel: "parent" },
  ];
  const result = mergeMarkedPeople([...people, ...edges]);
  assert.deepEqual(
    result.map((r) => r.id),
    ["0", "2", "3", "4", "a", "b"],
  );
  assert.equal(result[0].name, "Анна");
  assert.equal(result.at(-1).a, "0");
  assert.throws(() => mergeMarkedPeople([...people, { ...edges[1], b: "0" }]));
  assert.throws(() =>
    mergeMarkedPeople([
      { ...people[0], birth: "1950" },
      { ...people[1], birth: "1980" },
    ]),
  );
});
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
