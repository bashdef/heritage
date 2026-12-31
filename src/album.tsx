import { useMemo } from "react";
import { geoNaturalEarth1, geoPath } from "d3-geo";
import { feature } from "topojson-client";
import countries from "world-atlas/countries-110m.json";
import { names, warnings, type Row } from "./domain";
import { Avatar } from "./tree";
import { displayDate } from "./dates";
const earth = geoNaturalEarth1().scale(152).translate([420, 215]);
const land = geoPath(earth)(
  feature(countries as any, countries.objects.countries as any),
)!;
export function World({
  people,
  events,
  open,
  add,
}: {
  people: Row[];
  events: Row[];
  add?: (lat: string, lon: string) => void;
  open: (id: string) => void;
}) {
  const points = events
    .filter((e) => e.lat && e.lon)
    .sort((a, b) => a.date.localeCompare(b.date));
  return (
    <>
      <p>
        {add && "Нажмите на карту, чтобы добавить событие в этой точке. "}
        Линии соединяют места событий одного человека по датам.
      </p>
      <svg
        viewBox="0 0 840 430"
        className="map"
        style={{ cursor: add ? "crosshair" : "default" }}
        onClick={(e) => {
          if (!add) return;
          const transform = e.currentTarget.getScreenCTM();
          if (!transform) return;
          const pos = new DOMPoint(e.clientX, e.clientY).matrixTransform(
            transform.inverse(),
          );
          const coords = earth.invert?.([pos.x, pos.y]);
          if (coords && Math.abs(coords[0]) <= 180 && Math.abs(coords[1]) <= 90)
            add(coords[1].toFixed(6), coords[0].toFixed(6));
        }}
      >
        <path d={land} fill="#b3bfa8" stroke="#fdf9ed" strokeWidth=".6" />
        {people.map((p) => (
          <polyline
            key={p.id}
            fill="none"
            stroke="#904d34"
            points={points
              .filter((e) => e.owner === p.id)
              .map((e) => earth([+e.lon, +e.lat])?.join(","))
              .join(" ")}
          />
        ))}
        {points.map((e) => {
          const [cx, cy] = earth([+e.lon, +e.lat])!;
          return (
            <circle
              key={e.id}
              r={5}
              cx={cx}
              cy={cy}
              fill="#ad542e"
              onClick={(event) => {
                event.stopPropagation();
                open(e.owner);
              }}
            >
              <title>
                {e.name} · {e.place}
              </title>
            </circle>
          );
        })}
      </svg>
      <div className="row">
        {points.map((e) => (
          <button key={e.id} onClick={() => open(e.owner)}>
            {e.place || e.lat + ", " + e.lon} · {displayDate(e.date)}
          </button>
        ))}
      </div>
    </>
  );
}
function Bars({ title, values }: { title: string; values: string[] }) {
  const counts = values
    .filter(Boolean)
    .reduce((a, v) => a.set(v, (a.get(v) || 0) + 1), new Map<string, number>());
  const sorted = [...counts].sort((a, b) => b[1] - a[1]);
  return (
    <article className="bars">
      <h3>{title}</h3>
      {!sorted.length && "Нет данных"}
      {sorted.slice(0, 8).map(([v, n]) => (
        <div key={v}>
          <span>{v}</span> <b>{n}</b>
          <progress value={n} max={sorted[0][1]} />
        </div>
      ))}
    </article>
  );
}
function Ranking({
  title,
  items,
  open,
}: {
  title: string;
  items: { p: Row; n: number }[];
  open: (id: string) => void;
}) {
  return (
    <article>
      <h3>{title}</h3>
      <div className="ranking">
        {items.length === 0 && "Нет данных"}
        {items.slice(0, 5).map(({ p, n }) => (
          <button key={p.id} onClick={() => open(p.id)}>
            <span>{names(p)}</span>
            <b>{n}</b>
          </button>
        ))}
      </div>
    </article>
  );
}
export function Stats({
  people,
  edges,
  open,
}: {
  people: Row[];
  edges: Row[];
  open: (id: string) => void;
}) {
  const gen = new Map<string, number>();
  function level(x: string): number {
    if (!gen.has(x))
      gen.set(
        x,
        1 +
          Math.max(
            0,
            ...edges
              .filter((e) => e.b === x && e.rel === "parent")
              .map((e) => level(e.a)),
          ),
      );
    return gen.get(x)!;
  }
  const issues = useMemo(() => warnings(people, edges), [people, edges]);
  const years = people
    .filter((p) => p.death && p.birth)
    .map((p) => ({ p, n: +p.death.slice(0, 4) - +p.birth.slice(0, 4) }))
    .filter((a) => a.n >= 0)
    .sort((a, b) => b.n - a.n);
  const generations = Math.max(0, ...people.map((p) => level(p.id)));
  const top = people
    .map((p) => ({
      p,
      n: edges.filter((e) => e.a === p.id && e.rel === "parent").length,
    }))
    .filter((t) => t.n)
    .sort((a, b) => b.n - a.n);
  const families = new Set(
    people
      .map((p) =>
        edges
          .filter((e) => e.b === p.id && e.rel === "parent")
          .map((e) => e.a)
          .sort()
          .join(","),
      )
      .filter(Boolean),
  );
  return (
    <>
      <div className="grid">
        {[
          [people.length, "Человек"],
          [generations, "Поколений"],
          [edges.filter((e) => e.rel === "partner").length, "Союзов"],
          [families.size, "Семей с детьми"],
        ].map(([n, t]) => (
          <article key={t}>
            <h2>{n}</h2>
            {t}
          </article>
        ))}
      </div>
      <div className="grid">
        <Bars title="Имена" values={people.map((p) => p.name.split(" ")[0])} />
        <Bars
          title="Фамилии"
          values={people.map((p) => p.name.split(" ").slice(1).at(-1) || "")}
        />
        <Bars title="Места рождения" values={people.map((p) => p.birthPlace)} />
        <Bars title="Страны" values={people.map((p) => p.country)} />
        <article>
          <h3>Возраст по поколениям</h3>
          <small>Приблизительно, по годам жизни</small>
          {Array.from({ length: generations }, (_, i) => {
            const a = years.filter((t) => level(t.p.id) === i + 1);
            return a.length ? (
              <p key={i}>
                {i + 1} поколение ·{" "}
                {Math.round(a.reduce((n, t) => n + t.n, 0) / a.length)} лет (
                {a.length} чел.)
              </p>
            ) : null;
          })}
        </article>
        <Ranking title="Долгожители" items={years} open={open} />
        <Ranking title="Больше всего детей" items={top} open={open} />
      </div>
      <details>
        <summary>Проверка данных · {issues.length}</summary>
        {issues.map((s, i) => (
          <p key={i}>{s}</p>
        ))}
      </details>
      <details>
        <summary>
          Без портрета · {people.filter((p) => !p.portrait).length}
        </summary>
        <div className="grid">
          {people
            .filter((p) => !p.portrait)
            .map((p) => (
              <button className="person" key={p.id} onClick={() => open(p.id)}>
                <Avatar p={p} />
                {p.name}
              </button>
            ))}
        </div>
      </details>
    </>
  );
}
