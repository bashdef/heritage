export type Row = { id: string; kind: string; [k: string]: string };
export const id = () => crypto.randomUUID();
export const years = (p: Row) =>
  [p.birth?.slice(0, 4), p.death?.slice(0, 4)]
    .join(" — ")
    .trim()
    .replace(/^—$/, "");
export const names = (p: Row) => p.name || "Неизвестно";
export const initials = (p: Row) =>
  names(p)
    .split(" ")
    .slice(0, 2)
    .map((x) => x[0])
    .join("");
export function branch(key: string, edges: Row[], dir = "both") {
  const seen = new Set([key]);
  for (const field of dir === "both" ? ["a", "b"] : [dir]) {
    const q = new Set([key]);
    for (const x of q)
      for (const e of edges)
        if (e.rel === "parent" && e[field] === x)
          q.add(e[field === "a" ? "b" : "a"]);
    q.forEach((x) => seen.add(x));
  }
  return seen;
}
export function route(a: string, b: string, edges: Row[]) {
  const paths = new Map([[a, [a]]]);
  for (const [x, path] of paths) {
    if (x === b) return path;
    for (const e of edges) {
      const y = e.a === x ? e.b : e.b === x ? e.a : "";
      if (y && !paths.has(y)) paths.set(y, [...path, y]);
    }
  }
  return [];
}
export function kin(path: string[], edges: Row[]) {
  if (!path.length) return "Связь не найдена";
  const dirs = path
    .slice(1)
    .map((v, i) => {
      const e = edges.find(
        (e) => (e.a === path[i] && e.b === v) || (e.b === path[i] && e.a === v),
      )!;
      return e.rel === "partner" ? "P" : e.a === v ? "U" : "D";
    })
    .join("");
  return (
    (
      {
        P: "Партнёры",
        U: "Родитель",
        D: "Ребёнок",
        UD: "Брат или сестра",
        UU: "Дедушка или бабушка",
        DD: "Внук или внучка",
        UUD: "Дядя или тётя",
        UDD: "Племянник или племянница",
        UUDD: "Двоюродные брат или сестра",
      } as Record<string, string>
    )[dirs] ||
    (dirs.includes("P") ? "Связь через партнёрство" : "Цепочка родства")
  );
}
export function warnings(people: Row[], edges: Row[]) {
  const list: string[] = [];
  for (const p of people) {
    if (!p.birth) list.push(names(p) + " · нет даты рождения");
    if (
      p.death &&
      p.birth &&
      p.death.slice(0, p.birth.length) < p.birth.slice(0, p.death.length)
    )
      list.push(names(p) + " · смерть раньше рождения");
    if (
      p.name !== "Неизвестно" &&
      people.some(
        (q) =>
          q.id < p.id &&
          q.name === p.name &&
          (!q.birth || !p.birth || p.birth === q.birth),
      )
    )
      list.push(names(p) + " · возможный дубль");
  }
  for (const e of edges.filter((e) => e.rel === "parent")) {
    const p = people.find((p) => p.id === e.a),
      c = people.find((p) => p.id === e.b);
    if (p?.birth && c?.birth && p.birth.slice(0, 4) > c.birth.slice(0, 4))
      list.push(names(c) + " · старше родителя");
  }
  return list;
}
// PDF charts repeat a person at each marriage with the same numbered prefix.
export function mergeMarkedPeople(rows: Row[]) {
  const groups = new Map<string, Row[]>();
  const aliases = new Map<string, string>();
  const updates = new Map<string, Row>();
  for (const p of rows) {
    if (p.kind !== "person" || !/^\[\d+\]\s*\S/.test(p.name)) continue;
    const group = groups.get(p.name) || [];
    group.push(p);
    groups.set(p.name, group);
  }
  for (const [label, group] of groups) {
    if (group.length < 2) continue;
    const [first, ...others] = group;
    const merged = { ...first };
    for (const p of others) {
      for (const [key, value] of Object.entries(p)) {
        if (["id", "x", "y", "source"].includes(key) || !value) continue;
        if (merged[key] && merged[key] !== value)
          throw Error("Разные сведения в карточках " + label);
        merged[key] = value;
      }
      aliases.set(p.id, first.id);
    }
    merged.name = label.replace(/^\[\d+\]\s*/, "");
    merged.source = [
      ...new Set(group.map((p) => p.source).filter(Boolean)),
    ].join(" · ");
    updates.set(first.id, merged);
  }
  const result = rows
    .filter((p) => !aliases.has(p.id))
    .map((p) =>
      p.kind === "edge"
        ? { ...p, a: aliases.get(p.a) ?? p.a, b: aliases.get(p.b) ?? p.b }
        : (updates.get(p.id) ?? p),
    );
  validate(result);
  return result;
}

export function validate(rows: Row[]) {
  const people = new Set(
    rows.filter((r) => r.kind === "person").map((r) => r.id),
  );
  const edges = rows.filter((r) => r.kind === "edge");
  const keys = new Set<string>();
  if (new Set(rows.map((r) => r.id)).size !== rows.length)
    throw Error("Повтор идентификатора");
  for (const e of edges) {
    if (!people.has(e.a) || !people.has(e.b) || e.a === e.b)
      throw Error("Некорректная связь");
    const key = [e.a, e.b].sort().join(":");
    if (keys.has(key)) throw Error("Такая связь уже существует");
    keys.add(key);
  }
  const visiting = new Set(),
    done = new Set();
  function visit(x: string) {
    if (done.has(x)) return;
    if (visiting.has(x)) throw Error("Циклическая связь предков");
    visiting.add(x);
    for (const e of edges) if (e.rel === "parent" && e.a === x) visit(e.b);
    visiting.delete(x);
    done.add(x);
  }
  people.forEach(visit);
}
export function gedcom(people: Row[], edges: Row[]) {
  const result = ["0 HEAD", "1 GEDC", "2 VERS 7.0"];
  const ptr = (x: string) => "@I" + people.findIndex((p) => p.id === x) + "@";
  const fams = new Map<string, { parents: string[]; kids: string[] }>();
  for (const e of edges.filter((e) => e.rel === "partner"))
    fams.set([e.a, e.b].sort().join(","), { parents: [e.a, e.b], kids: [] });
  for (const p of people) {
    const parents = edges
      .filter((e) => e.rel === "parent" && e.b === p.id)
      .map((e) => e.a)
      .sort();
    for (let i = 0; i < parents.length; i += 2) {
      const part = parents.slice(i, i + 2),
        k = part.join(",");
      if (!fams.has(k)) fams.set(k, { parents: part, kids: [] });
      fams.get(k)!.kids.push(p.id);
    }
  }
  const fs = [...fams.values()];
  const clean = (s: string) => s.replace(/[\r\n]+/g, " ").replace(/^@/, "@@");
  for (const p of people) {
    result.push("0 " + ptr(p.id) + " INDI", "1 NAME " + clean(names(p)));
    if (p.sex) result.push("1 SEX " + (p.sex === "Ж" ? "F" : "M"));
    for (const field of ["birth", "death"]) {
      if (!p[field] && !p[field + "Place"]) continue;
      result.push(field === "birth" ? "1 BIRT" : "1 DEAT");
      if (p[field]) {
        const [y, m, d] = p[field].split("-");
        result.push(
          "2 DATE " +
            (m
              ? Number(d) +
                " " +
                "JAN FEB MAR APR MAY JUN JUL AUG SEP OCT NOV DEC".split(" ")[
                  +m - 1
                ] +
                " "
              : "") +
            clean(y),
        );
      }
      if (p[field + "Place"])
        result.push("2 PLAC " + clean(p[field + "Place"]));
    }
    fs.forEach((f, i) => {
      if (f.kids.includes(p.id)) result.push("1 FAMC @F" + i + "@");
      if (f.parents.includes(p.id)) result.push("1 FAMS @F" + i + "@");
    });
  }
  fs.forEach((f, i) => {
    result.push("0 @F" + i + "@ FAM");
    const sex = (x: string) => people.find((p) => p.id === x)?.sex;
    const first =
      sex(f.parents[0]) === "Ж" || sex(f.parents[1]) === "М" ? "WIFE" : "HUSB";
    f.parents.forEach((x, j) =>
      result.push(
        "1 " +
          (j ? (first === "WIFE" ? "HUSB" : "WIFE") : first) +
          " " +
          ptr(x),
      ),
    );
    f.kids.forEach((x) => result.push("1 CHIL " + ptr(x)));
  });
  return result.join("\n") + "\n0 TRLR\n";
}
export function reverse(current: Row[], before: Row[], after: Row[]) {
  const map = new Map(current.map((r) => [r.id, r]));
  for (const row of after) {
    const old = before.find((r) => r.id === row.id);
    const now = map.get(row.id);
    if (!now) throw Error("Запись уже удалена");
    const restored = { ...now };
    for (const k of new Set([
      ...Object.keys(row),
      ...Object.keys(old || {}),
      ...(!old ? Object.keys(now) : []),
    ])) {
      if (old && old[k] === row[k]) continue;
      if (now[k] !== row[k])
        throw Error("Конфликт версий. Поле уже изменено: " + k);
      if (old?.[k] === undefined) delete restored[k];
      else restored[k] = old[k];
    }
    if (old) map.set(row.id, restored);
    else map.delete(row.id);
  }
  for (const row of before)
    if (!after.some((r) => r.id === row.id)) {
      if (map.has(row.id)) throw Error("Запись уже восстановлена");
      map.set(row.id, row);
    }
  return [...map.values()];
}
