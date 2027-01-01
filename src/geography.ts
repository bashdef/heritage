import type { Row } from "./domain";
import rawCities from "./cities.json";
import geoData from "./localities.tsv?raw";

export type Coordinates = [number, number];
export type Category = "birth" | "death" | "event";
export type Visit = {
  person: Row;
  category: Category;
  place: string;
  date: string;
  title: string;
  coords?: Coordinates;
};
const normalize = (text: string) =>
  text
    .trim()
    .toLowerCase()
    .replaceAll("ё", "е")
    .replace(/\s+/g, " ")
    .replace(/^(?:г|д|с|пос|пгт)\.\s*|^(?:город|деревня|село|поселок)\s+/, "");
const countries: Record<string, string> = {
  россия: "RU",
  рф: "RU",
  литва: "LT",
  казахстан: "KZ",
  беларусь: "BY",
  белоруссия: "BY",
};
type Candidate = { coords: Coordinates; country: string; region: string };
const index = new Map<string, Candidate[]>();
function register(name: string, entry: Candidate) {
  const k = normalize(name);
  if (!index.has(k)) index.set(k, []);
  const list = index.get(k)!;
  if (!list.includes(entry)) list.push(entry);
}
function build() {
  for (const [name, region, lat, lon] of rawCities as [
    string,
    string,
    number,
    number,
  ][]) {
    register(name, {
      coords: [lat, lon],
      region: normalize(region).split(" ")[0],
      country: "RU",
    });
  }
  for (const line of geoData.trimEnd().split("\n")) {
    const [country, region, lat, lon, text] = line.split("\t");
    const names = text.trim().split("|");
    // Match historical names to the same point used for events in the city directory.
    const existing = names
      .flatMap((n) => index.get(normalize(n)) || [])
      .find(
        (c) =>
          c.country === country &&
          Math.abs(+lat - c.coords[0]) < 0.08 &&
          Math.abs(+lon - c.coords[1]) < 0.12,
      );
    const entry: Candidate = existing ?? {
      country,
      region,
      coords: [+lat, +lon],
    };
    for (const n of names) register(n, entry);
  }
}
export function resolvePlace(text: string): Coordinates | undefined {
  if (!text) return;
  if (!index.size) build();
  const parts = text.split(",").map(normalize).filter(Boolean);
  const country = parts.map((p) => countries[p]).find(Boolean);
  const names = parts.filter((p) => !countries[p]);
  if (!names.length) return;
  const [name, ...areas] = names;
  const region = areas
    .find((a) => /ская(?: область| обл\.?| губерния)?$|кий край$/.test(a))
    ?.split(" ")[0]
    .replace(/^чкаловская$/, "оренбургская");
  const candidates =
    index.get(name) ??
    (country === "LT" ? index.get(name.replace("льв", "лв")) : undefined);
  const matches = (candidates ?? []).filter(
    (c) =>
      (!country || country === c.country) &&
      (!region || !c.region || region === c.region),
  );
  if (matches.length === 1) return matches[0].coords;
}
function explicit(a: string, b: string): Coordinates | undefined {
  if (a?.trim() && b?.trim() && Math.abs(+a) <= 90 && Math.abs(+b) <= 180)
    return [+a, +b];
}
export function visits(people: Row[], events: Row[]) {
  const result: Visit[] = [];
  const owners = new Map(people.map((p) => [p.id, p]));
  for (const person of people) {
    for (const category of ["birth", "death"] as const) {
      const place = person[category + "Place"]?.trim();
      const coords =
        explicit(person[category + "Lat"], person[category + "Lon"]) ??
        resolvePlace(place);
      if (place || coords)
        result.push({
          person,
          category,
          place: place || coords!.join(", "),
          date: person[category] || "",
          title: category === "birth" ? "Рождение" : "Смерть",
          coords,
        });
    }
  }
  for (const e of events) {
    const person = owners.get(e.owner);
    if (!person) continue;
    const coords = explicit(e.lat, e.lon) ?? resolvePlace(e.place);
    if (e.place || coords)
      result.push({
        person,
        category: "event",
        place: e.place || coords!.join(", "),
        date: e.date || "",
        title: e.name || "Событие",
        coords,
      });
  }
  return result.sort((a, b) => a.date.localeCompare(b.date));
}
