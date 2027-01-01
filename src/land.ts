import { feature } from "topojson-client";
import countries from "world-atlas/countries-110m.json";
import type { GeometryCollection, Topology } from "topojson-specification";

export const land = feature(
  countries as unknown as Topology,
  countries.objects.countries as unknown as GeometryCollection,
);
// Keep polygons crossing the date line together on Leaflet's flat map.
for (const { geometry } of land.features) {
  const polygons =
    geometry.type === "MultiPolygon"
      ? geometry.coordinates
      : geometry.type === "Polygon"
        ? [geometry.coordinates]
        : [];
  for (const polygon of polygons)
    for (const ring of polygon) {
      for (let i = 1; i < ring.length; i++) {
        const delta = ring[i][0] - ring[i - 1][0];
        if (Math.abs(delta) > 180) ring[i][0] -= 360 * Math.sign(delta);
      }
    }
}
