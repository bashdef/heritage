import { useEffect, useRef, useState } from "react";
import { MapPin, Search } from "lucide-react";
import L from "leaflet";
import "leaflet/dist/leaflet.css";
import { land as borders } from "./land";
import { resolvePlace } from "./geography";
import rawCities from "./cities.json";
import type { Row } from "./domain";

type Place = { name: string; region: string; lat: number; lon: number };
const cities: Place[] = (rawCities as [string, string, number, number][]).map(
  ([name, region, lat, lon]) => ({ name, region, lat, lon }),
);
const key = (s: string) =>
  s
    .toLowerCase()
    .replace(/ё/g, "е")
    .trim()
    .replace(/^г\.\s*/, "")
    .replace(/\s*,\s*/g, ", ");
const label = (p: Place) =>
  p.region && p.region !== p.name ? p.name + ", " + p.region : p.name;
const online = location.protocol !== "file:";
function lookup(text: string) {
  const q = key(text);
  if (q.length < 2) return [];
  return cities
    .filter((c) => key(label(c)).startsWith(q))
    .sort((a, b) => Number(key(b.name) === q) - Number(key(a.name) === q));
}
function exact(text: string, items: Place[]) {
  const matches = items.filter(
    (c) => key(c.name) === key(text) || key(label(c)) === key(text),
  );
  return matches.length === 1 ? matches[0] : undefined;
}
const point = (lat: string, lon: string): L.LatLngTuple | undefined =>
  lat && lon && Math.abs(+lat) <= 90 && Math.abs(+lon) <= 180
    ? [+lat, +lon]
    : undefined;

function Picker({
  lat,
  lon,
  pick,
}: {
  lat: string;
  lon: string;
  pick: (lat: string, lon: string) => void;
}) {
  const host = useRef<HTMLDivElement>(null),
    map = useRef<L.Map | null>(null);
  const [streets, showStreets] = useState(false);
  const [tileError, fail] = useState(false);
  const viewport = useRef<{ center: L.LatLng; zoom: number } | null>(null);
  const chosen = useRef(pick);
  chosen.current = pick;
  useEffect(() => {
    const m = L.map(host.current!, {
      minZoom: 1,
      maxZoom: 18,
      scrollWheelZoom: false,
      worldCopyJump: true,
      attributionControl: false,
    }).setView(
      viewport.current?.center ?? [56, 65],
      viewport.current?.zoom ?? 3,
    );
    map.current = m;
    // Focus without moving the enclosing scroll panel before Leaflet reads the click.
    const hostElement = m.getContainer();
    const focusMap = () => hostElement.focus({ preventScroll: true });
    hostElement.addEventListener("mousedown", focusMap, true);
    L.control.attribution({ prefix: false }).addTo(m);
    const land = L.geoJSON(borders, {
      interactive: false,
      style: {
        color: "#fffaf1",
        weight: 1,
        fillColor: "#ced6bc",
        fillOpacity: 1,
      },
    }).addTo(m);
    const labels = L.layerGroup().addTo(m);
    function redraw() {
      labels.clearLayers();
      if (!m.hasLayer(land)) return;
      const used: L.Bounds[] = [];
      const size = m.getSize();
      for (const city of cities) {
        const pos = L.latLng(city.lat, city.lon);
        if (!m.getBounds().contains(pos)) continue;
        const px = m.latLngToContainerPoint(pos);
        const width = city.name.length * 8 + 23;
        const left = px.x + width > size.x;
        const start = left ? px.x - width : px.x - 5;
        const bounds = L.bounds([start, px.y - 13], [start + width, px.y + 13]);
        if (
          start < 0 ||
          px.y < 14 ||
          px.y > size.y - 14 ||
          start + width > size.x ||
          (start < 52 && px.y < 95) ||
          used.some((b) => b.intersects(bounds))
        )
          continue;
        used.push(bounds);
        const title = document.createElement("span");
        title.textContent = city.name;
        if (left) title.className = "on-left";
        L.marker(pos, {
          interactive: false,
          keyboard: false,
          icon: L.divIcon({
            className: "city-dot",
            html: title,
            iconSize: [6, 6],
          }),
        }).addTo(labels);
      }
    }
    m.on("moveend", redraw);
    redraw();
    m.on("click", (e) => {
      const loc = e.latlng.wrap();
      chosen.current(loc.lat.toFixed(6), loc.lng.toFixed(6));
    });
    const observer = new ResizeObserver(() => m.invalidateSize());
    observer.observe(host.current!);
    const tiles = streets
      ? L.tileLayer("https://tile.openstreetmap.org/{z}/{x}/{y}.png", {
          maxZoom: 18,
          referrerPolicy: "origin",
          attribution:
            '© <a href="https://www.openstreetmap.org/copyright" target="_blank" rel="noopener noreferrer">OpenStreetMap</a>',
        })
      : null;
    if (tiles) {
      land.remove();
      labels.clearLayers();
      tiles.on("tileerror", () => fail(true)).addTo(m);
    }
    return () => {
      viewport.current = { center: m.getCenter(), zoom: m.getZoom() };
      hostElement.removeEventListener("mousedown", focusMap, true);
      observer.disconnect();
      m.remove();
      map.current = null;
    };
  }, [streets]);
  useEffect(() => {
    const m = map.current,
      pos = point(lat, lon);
    if (!m || !pos || Math.abs(pos[0]) > 85.05113) return;
    if (
      !m.getBounds().pad(-0.15).contains(pos) ||
      m.getZoom() === 3 ||
      (streets && m.getZoom() < 10)
    )
      m.setView(pos, Math.max(m.getZoom(), streets ? 12 : 6), {
        animate: false,
      });
    const pin = L.circleMarker(pos, {
      interactive: false,
      radius: 8,
      color: "#fff",
      weight: 3,
      fillColor: "#963e1d",
      fillOpacity: 1,
    }).addTo(m);
    return () => {
      pin.remove();
    };
  }, [lat, lon, streets]);
  return (
    <div className="picker">
      <small>
        Передвигайте карту и нажмите на нужное место. Масштаб меняется кнопками
        + и −.
      </small>
      <div className="place-map" ref={host} aria-label="Выбор места события" />
      {Math.abs(+lat) > 85.05113 && (
        <small>Эта широта за пределами карты. Координаты сохранятся.</small>
      )}
      {online && (
        <>
          <button
            type="button"
            onClick={() => {
              fail(false);
              showStreets(!streets);
            }}
          >
            {streets ? "Вернуться к схеме" : "Показать улицы"}
          </button>
          <small>
            {tileError
              ? "Не удалось загрузить часть карты. Можно вернуться к схеме."
              : "При показе улиц OpenStreetMap получает запросы на видимую область карты."}
          </small>
        </>
      )}
    </div>
  );
}

export function LifePlace({
  row,
  field,
  title,
}: {
  row: Row;
  field: string;
  title: string;
}) {
  const prefix = field === "birthPlace" ? "birth" : "death";
  const [value, setValue] = useState(row[field] || "");
  const [lat, setLat] = useState(row[prefix + "Lat"] || "");
  const [lon, setLon] = useState(row[prefix + "Lon"] || "");
  const [visible, toggle] = useState(false);
  const auto = resolvePlace(value);
  const manual = Boolean(lat && lon);
  function pick(a: string, b: string) {
    setLat(a);
    setLon(b);
  }
  return (
    <div className={"life-place" + (visible ? " expanded" : "")}>
      <label>
        {title}
        <span>
          <input
            name={field}
            value={value}
            onChange={(e) => {
              setValue(e.target.value);
              pick("", "");
            }}
          />
          <button
            type="button"
            aria-expanded={visible}
            title={"Уточнить на карте · " + title}
            onClick={() => toggle(!visible)}
          >
            <MapPin size={18} />
          </button>
        </span>
      </label>
      {(manual || row[prefix + "Lat"]) && (
        <>
          <input type="hidden" name={prefix + "Lat"} value={lat} />
          <input type="hidden" name={prefix + "Lon"} value={lon} />
        </>
      )}
      {visible && (
        <>
          <small>
            {manual
              ? "Точка указана вручную"
              : auto
                ? "Место найдено автоматически"
                : "Укажите точку на карте"}
          </small>
          <Picker
            lat={lat || String(auto?.[0] ?? "")}
            lon={lon || String(auto?.[1] ?? "")}
            pick={pick}
          />
          <div className="row">
            {manual && (
              <button type="button" onClick={() => pick("", "")}>
                Сбросить точку
              </button>
            )}
            <button type="button" onClick={() => toggle(false)}>
              Скрыть карту
            </button>
          </div>
        </>
      )}
    </div>
  );
}

export function PlaceFields({ row }: { row: Row }) {
  const [place, setPlace] = useState(row.place || "");
  const [lat, setLat] = useState(row.lat || ""),
    [lon, setLon] = useState(row.lon || "");
  const [visible, toggle] = useState(Boolean(row.lat && !row.id));
  const [options, suggest] = useState<Place[]>([]);
  const [hint, status] = useState("");
  const request = useRef<AbortController | null>(null);
  const automatic = useRef(Boolean(row.place && row.lat && row.lon));
  useEffect(() => () => request.current?.abort(), []);
  function mark(a: string, b: string, fromName = false) {
    automatic.current = fromName;
    request.current?.abort();
    setLat(a);
    setLon(b);
    suggest([]);
    status("");
  }
  function choose(p: Place) {
    mark(String(p.lat), String(p.lon), true);
    setPlace(label(p));
    status("Координаты центра населённого пункта. Их можно уточнить на карте.");
  }
  function change(text: string) {
    request.current?.abort();
    setPlace(text);
    const matches = lookup(text),
      match = exact(text, matches);
    if (match && (automatic.current || (!lat && !lon))) {
      mark(String(match.lat), String(match.lon), true);
      status("Координаты подставлены автоматически. " + label(match));
    } else {
      if (automatic.current) {
        setLat("");
        setLon("");
      }
      suggest(matches.slice(0, 6));
      status(
        !automatic.current && lat && lon
          ? "Оставлена выбранная точка. Чтобы заменить её, выберите место из списка."
          : matches.length
            ? "Выберите населённый пункт из списка."
            : "",
      );
    }
  }
  async function search() {
    request.current?.abort();
    const controller = new AbortController();
    request.current = controller;
    status("Поиск…");
    suggest([]);
    try {
      const response = await fetch(
        "https://geocoding-api.open-meteo.com/v1/search?language=ru&count=7&name=" +
          encodeURIComponent(place.trim()),
        {
          signal: controller.signal,
          credentials: "omit",
          referrerPolicy: "no-referrer",
        },
      );
      if (!response.ok) throw Error();
      const data = await response.json();
      if (controller.signal.aborted) return;
      const matches: Place[] = (data.results || [])
        .map(
          (p: {
            name: string;
            admin1?: string;
            country?: string;
            latitude: number;
            longitude: number;
          }) => ({
            name: p.name,
            region: [p.admin1, p.country].filter(Boolean).join(", "),
            lat: p.latitude,
            lon: p.longitude,
          }),
        )
        .filter(
          (p: Place) =>
            typeof p.name === "string" &&
            Number.isFinite(p.lat) &&
            Number.isFinite(p.lon),
        );
      if (matches.length === 1 && (automatic.current || (!lat && !lon)))
        choose(matches[0]);
      else {
        suggest(matches);
        status(
          matches.length
            ? "Выберите место из списка."
            : "Место не найдено. Выберите точку на карте.",
        );
      }
    } catch {
      if (!controller.signal.aborted)
        status("Поиск недоступен. Выберите точку на карте.");
    }
  }
  return (
    <div className="place-fields">
      <label>
        Место
        <input
          name="place"
          value={place}
          autoComplete="off"
          placeholder="Начните вводить название"
          onChange={(e) => change(e.target.value)}
        />
      </label>
      {hint && <small role="status">{hint}</small>}
      {!!options.length && (
        <div className="place-suggestions">
          {options.map((p, i) => (
            <button type="button" key={i} onClick={() => choose(p)}>
              {label(p)}
            </button>
          ))}
        </div>
      )}
      <div className="row">
        <button
          type="button"
          aria-expanded={visible}
          onClick={() => toggle(!visible)}
        >
          <MapPin size={16} />
          {visible ? "Скрыть карту" : "Выбрать на карте"}
        </button>
        {online && place.trim().length >= 2 && (
          <button type="button" onClick={search}>
            <Search size={16} />
            Поиск в мире
          </button>
        )}
      </div>
      {online && place.trim().length >= 2 && (
        <small>
          «Поиск в мире» отправит введённое название в{" "}
          <a
            href="https://open-meteo.com/en/docs/geocoding-api"
            target="_blank"
            rel="noreferrer"
          >
            Open-Meteo
          </a>{" "}
          · GeoNames.
        </small>
      )}
      {visible && <Picker lat={lat} lon={lon} pick={mark} />}
      <div className="coordinates">
        <label>
          Широта
          <input
            type="number"
            step="any"
            min="-90"
            max="90"
            name="lat"
            value={lat}
            onChange={(e) => mark(e.target.value, lon)}
          />
        </label>
        <label>
          Долгота
          <input
            type="number"
            step="any"
            min="-180"
            max="180"
            name="lon"
            value={lon}
            onChange={(e) => mark(lat, e.target.value)}
          />
        </label>
      </div>
    </div>
  );
}
