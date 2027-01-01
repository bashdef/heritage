import { useEffect, useMemo, useRef, useState } from "react";
import L from "leaflet";
import "leaflet/dist/leaflet.css";
import { land } from "./land";
import { ChevronRight, X, Maximize2 } from "lucide-react";
import { names, type Row } from "./domain";
import { visits, type Category, type Visit } from "./geography";
import { displayDate } from "./dates";
import { Avatar } from "./tree";

type Group = { point: L.LatLngTuple; items: Visit[]; id: string };
const title = (group: Group) =>
  [...new Set(group.items.map((i) => i.place.split(",")[0].trim()))].join(
    " · ",
  );
const count = (items: Visit[]) => new Set(items.map((v) => v.person.id)).size;
const categories: Record<Category, string> = {
  birth: "Рождения",
  death: "Смерти",
  event: "События",
};
export function World({
  people,
  events,
  open,
  add,
}: {
  people: Row[];
  events: Row[];
  open: (id: string) => void;
  add?: (lat: string, lon: string) => void;
}) {
  const host = useRef<HTMLDivElement>(null),
    map = useRef<L.Map | null>(null);
  const [selected, select] = useState<string[]>([]);
  const [category, filter] = useState<Category | "all">("all");
  const [missing, showMissing] = useState(false);
  const [revision, reset] = useState(0);
  const addRef = useRef(add);
  addRef.current = add;
  const all = useMemo(() => visits(people, events), [people, events]);
  const { groups, unknown } = useMemo(() => {
    const byLocation = new Map<string, Group>(),
      unknown: Visit[] = [];
    for (const item of all) {
      if (category !== "all" && item.category !== category) continue;
      if (!item.coords) {
        unknown.push(item);
        continue;
      }
      const id = item.coords.join(",");
      if (!byLocation.has(id))
        byLocation.set(id, { point: item.coords, items: [], id });
      byLocation.get(id)!.items.push(item);
    }
    return {
      groups: [...byLocation.values()].sort(
        (a, b) => count(b.items) - count(a.items),
      ),
      unknown,
    };
  }, [all, category]);
  const active = groups.filter((g) => selected.includes(g.id));
  const showing = missing ? unknown : active.flatMap((g) => g.items);
  const byPerson = new Map<string, Visit[]>();
  for (const v of showing) {
    if (!byPerson.has(v.person.id)) byPerson.set(v.person.id, []);
    byPerson.get(v.person.id)!.push(v);
  }
  useEffect(() => {
    document.querySelector(".map-list")?.scrollTo(0, 0);
  }, [selected, missing]);
  function choose(ids: string[]) {
    showMissing(false);
    select(ids);
    if (ids.length && matchMedia("(max-width: 1000px)").matches)
      requestAnimationFrame(() =>
        document
          .querySelector(".map-list")
          ?.scrollIntoView({ block: "nearest" }),
      );
  }
  useEffect(() => {
    const m = L.map(host.current!, {
      minZoom: 1,
      maxZoom: 17,
      scrollWheelZoom: false,
      attributionControl: false,
      zoomSnap: 0.25,
      zoomAnimation: false,
      fadeAnimation: false,
      markerZoomAnimation: false,
    });
    map.current = m;
    // Focus without moving the enclosing scroll panel before Leaflet reads the click.
    const hostElement = m.getContainer();
    const focusMap = () => hostElement.focus({ preventScroll: true });
    hostElement.addEventListener("mousedown", focusMap, true);
    L.geoJSON(land, {
      interactive: false,
      style: {
        color: "#fffaf1",
        weight: 1,
        fillColor: "#c5cfb4",
        fillOpacity: 1,
      },
    }).addTo(m);
    if (groups.length)
      m.fitBounds(
        groups.map((g) => g.point),
        { padding: [35, 35], maxZoom: 7, animate: false },
      );
    else m.setView([51, 58], 2);
    const routes = new Map<string, L.LatLngTuple[]>();
    for (const v of all) {
      if (
        !v.coords ||
        !v.date ||
        (category !== "all" && category !== v.category)
      )
        continue;
      if (!routes.has(v.person.id)) routes.set(v.person.id, []);
      routes.get(v.person.id)!.push(v.coords);
    }
    for (const path of routes.values())
      if (path.length > 1)
        L.polyline(path, {
          color: "#8c5238",
          opacity: 0.48,
          weight: 1.6,
          interactive: false,
        }).addTo(m);
    const layer = L.layerGroup().addTo(m);
    function draw() {
      layer.clearLayers();
      const clusters: { px: L.Point; places: Group[] }[] = [];
      for (const g of groups) {
        const px = m.latLngToContainerPoint(g.point);
        const near = clusters.find((c) => c.px.distanceTo(px) < 40);
        if (near) near.places.push(g);
        else clusters.push({ px, places: [g] });
      }
      const labels: L.Bounds[] = [];
      const size = m.getSize();
      for (const { places, px } of clusters) {
        const n = count(places.flatMap((g) => g.items));
        const info = places.map(title).join(" · ") + " · " + n + " чел.";
        const node = document.createElement("span");
        node.textContent = String(n);
        const caption = title(places[0]);
        const width = Math.min(146, caption.length * 8 + 14);
        const bounds = L.bounds(
          [px.x - width / 2, px.y + 19],
          [px.x + width / 2, px.y + 45],
        );
        if (
          px.x >= width / 2 &&
          px.x <= size.x - width / 2 &&
          px.y + 45 < size.y &&
          !labels.some((box) => box.intersects(bounds)) &&
          !clusters.some(
            (c) =>
              c.px !== px &&
              bounds.intersects(
                L.bounds(c.px.subtract([18, 18]), c.px.add([18, 18])),
              ),
          )
        ) {
          labels.push(bounds);
          const tag = document.createElement("em");
          tag.textContent = caption + (places.length > 1 ? " и др." : "");
          tag.setAttribute("aria-hidden", "true");
          node.append(tag);
        }
        const marker = L.marker(places[0].point, {
          title: info,
          alt: info,
          autoPanOnFocus: false,
          bubblingMouseEvents: false,
          icon: L.divIcon({
            className: "family-pin" + (places.length > 1 ? " cluster" : ""),
            html: node,
            iconSize: [34, 34],
          }),
        });
        marker.on("click", () => choose(places.map((g) => g.id))).addTo(layer);
        const icon = marker.getElement()!;
        icon.setAttribute("aria-label", info);
        // Keep Leaflet from focusing and scrolling the map between down and up.
        L.DomEvent.on(icon, "mousedown touchstart", L.DomEvent.stopPropagation);
      }
    }
    draw();
    m.on("zoomend", draw);
    m.on("click", (e) => {
      const loc = e.latlng.wrap();
      addRef.current?.(loc.lat.toFixed(6), loc.lng.toFixed(6));
    });
    const observer = new ResizeObserver(() => m.invalidateSize());
    observer.observe(host.current!);
    return () => {
      hostElement.removeEventListener("mousedown", focusMap, true);
      observer.disconnect();
      m.remove();
      map.current = null;
    };
  }, [groups, all, category, revision]);
  function zoom(list: Group[]) {
    map.current?.fitBounds(
      list.map((g) => g.point),
      { padding: [45, 45], maxZoom: 12, animate: false },
    );
  }
  return (
    <>
      <div className="row map-filters">
        {(["all", "birth", "death", "event"] as const).map((k) => (
          <button
            key={k}
            aria-pressed={category === k}
            onClick={() => {
              choose([]);
              filter(k);
            }}
          >
            {k === "all" ? "Все места" : categories[k]}
          </button>
        ))}
        <button
          title="Показать все точки"
          onClick={() => {
            choose([]);
            reset((r) => r + 1);
          }}
        >
          <Maximize2 size={16} />
          Вся карта
        </button>
      </div>
      <p>
        Число на точке показывает, сколько человек связано с этим местом.
        Нажмите на точку, чтобы увидеть список.
        {add && " Нажмите на свободное место карты, чтобы добавить событие."}
      </p>
      <div className="atlas">
        <div className="map" ref={host} aria-label="Карта семьи" />
        <div className="map-list">
          <div className="map-heading">
            <h3>
              {missing
                ? "Уточнить место"
                : active.length === 1
                  ? title(active[0])
                  : active.length
                    ? "Места рядом"
                    : "Места на карте"}
            </h3>
            {(missing || active.length > 0) && (
              <button title="Все места" onClick={() => choose([])}>
                <X size={17} />
              </button>
            )}
          </div>
          {active.length > 1 && (
            <button onClick={() => zoom(active)}>Приблизить точки</button>
          )}
          {missing && (
            <small>
              Точных координат нет. Чтобы уточнить место, откройте профиль и
              выберите точку при редактировании.
            </small>
          )}
          {active.length || missing ? (
            <>
              {Array.from(byPerson, ([id, items]) => (
                <button
                  className="map-person"
                  key={id}
                  onClick={() => open(id)}
                >
                  <Avatar p={items[0].person} />
                  <span>
                    {names(items[0].person)}
                    {items.map((item, i) => (
                      <small key={i}>
                        {[item.title, displayDate(item.date), item.place]
                          .filter(Boolean)
                          .join(" · ")}
                      </small>
                    ))}
                  </span>
                  <ChevronRight size={17} />
                </button>
              ))}
            </>
          ) : (
            <>
              {groups.map((g) => (
                <button
                  key={g.id}
                  onClick={() => {
                    choose([g.id]);
                    zoom([g]);
                  }}
                >
                  {title(g)}
                  <b>{count(g.items)}</b>
                </button>
              ))}
              {!groups.length && <p>Для этого раздела пока нет точек.</p>}
            </>
          )}
        </div>
      </div>
      {!!unknown.length && (
        <button
          className="unmapped"
          onClick={() => {
            select([]);
            showMissing(true);
            requestAnimationFrame(() =>
              document
                .querySelector(".map-list")
                ?.scrollIntoView({ block: "nearest" }),
            );
          }}
        >
          Уточнить место · {unknown.length}
        </button>
      )}
      <small>
        Координаты населённых пунктов приблизительные. Данные GeoNames и Natural
        Earth.
      </small>
    </>
  );
}
