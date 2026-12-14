/*
 * Builds src/data/countries.js: one simplified SVG outline per country.
 * The site ships only these path strings, no map library.
 *
 * To add a country:
 *   1. Download Natural Earth's 10m map units (England, Scotland etc. are separate there):
 *      curl -L -o map_units.geojson https://raw.githubusercontent.com/nvkelso/natural-earth-vector/master/geojson/ne_10m_admin_0_map_units.geojson
 *   2. Add it to COUNTRIES below (`ne` is the NAME field in that file).
 *   3. node scripts/build-countries.mjs path/to/map_units.geojson
 *   4. Place it in PLACES in src/pages/Travel.jsx.
 *
 * To add cities, list them in CITIES as [name, longitude, latitude] and rebuild.
 */
import { readFileSync, writeFileSync } from "node:fs";
import { geoMercator, geoConicConformal, geoPath, geoArea } from "d3-geo";

const COUNTRIES = [
  // keep: [minLon, minLat, maxLon, maxLat], parts outside are dropped (far-off territories)
  // group: countries drawn together with one projection and a shared scale, so their
  // borders line up when placed side by side (see GROUPS below).
  { id: "canada",       name: "Canada",           ne: "Canada", group: "na" },
  { id: "usa",          name: "United States",    ne: "United States of America", keep: [-125, 24, -66, 50], group: "na" },
  { id: "mexico",       name: "Mexico",           ne: "Mexico", group: "na" },
  { id: "cuba",         name: "Cuba",             ne: "Cuba", group: "na" },
  { id: "bermuda",      name: "Bermuda",          ne: "Bermuda", group: "na" },
  { id: "turks",        name: "Turks and Caicos", ne: "Turks and Caicos Is.", group: "na" },
  { id: "spain",        name: "Spain",            ne: "Spain",    keep: [-10, 36, 5, 44], group: "europe" },
  { id: "portugal",     name: "Portugal",         ne: "Portugal", keep: [-10, 36, -6, 43], group: "europe" },
  { id: "andorra",      name: "Andorra",          ne: "Andorra", group: "europe" },
  { id: "france",       name: "France",           ne: "France",   keep: [-6, 41, 10, 52], group: "europe" },
  { id: "england",      name: "England",          ne: "England",  keep: [-6.5, 49.8, 2, 56], group: "europe" },
  { id: "ireland",      name: "Ireland",          ne: "Ireland", group: "europe" },
  { id: "switzerland",  name: "Switzerland",      ne: "Switzerland", group: "europe" },
  { id: "china",        name: "China",            ne: "China", group: "asia" },
  { id: "japan",        name: "Japan",            ne: "Japan",    keep: [128, 30, 146, 46], group: "asia" },
];

// Markers shown when a country is clicked. Projected with the same map as the outline.
const CITIES = {
  spain: [
    ["Madrid",    -3.7038, 40.4168],
    ["Barcelona",  2.1734, 41.3851],
    ["Sevilla",   -5.9845, 37.3891],
    ["Zaragoza",  -0.8891, 41.6488],
    ["Toledo",    -4.0273, 39.8628],
    ["Salamanca", -5.6635, 40.9701],
    ["Girona",     2.8214, 41.9794],
    ["Segovia",   -4.1184, 40.9429],
    ["Ávila",     -4.7003, 40.6566],
  ],
  portugal: [
    ["Lisbon",    -9.1393, 38.7223],
    ["Cascais",   -9.4215, 38.6979],
    ["Lagos",     -8.6731, 37.1028],
  ],
};

// Lambert conformal conic for North America: Canada's Arctic stays modest and the
// 49th parallel curves gently, like most maps of the continent.
const GROUPS = {
  na: () => geoConicConformal().parallels([33, 65]).rotate([98, 0]),
  europe: () => geoMercator(),
  asia: () => geoMercator(),
};

const BOX = 100;          // every outline is fitted into a 100×100 viewBox
const MIN_PART = 0.004;   // drop islands smaller than 0.4% of the country's largest part
const MIN_STEP = 0.006;   // drop points closer than this (fraction of the shape's size) to the last kept one

const src = process.argv[2];
if (!src) throw new Error("usage: node scripts/build-countries.mjs map_units.geojson");
const features = JSON.parse(readFileSync(src, "utf8")).features;

const inside = ([lon, lat], k) => lon >= k[0] && lat >= k[1] && lon <= k[2] && lat <= k[3];

function polygonsOf(geom) {
  return geom.type === "Polygon" ? [geom.coordinates] : geom.coordinates;
}

/* Signed areas from d3 are on the sphere; good enough to rank island sizes. */
function keepParts(c, geom) {
  let polys = polygonsOf(geom);
  if (c.keep) polys = polys.filter(p => inside(p[0][0], c.keep));
  const areas = polys.map(p => geoArea({ type: "Polygon", coordinates: p }));
  const max = Math.max(...areas);
  return { type: "MultiPolygon", coordinates: polys.filter((_, i) => areas[i] >= max * MIN_PART) };
}

/* Thin out points, then round so the strings stay short (finer for small shapes in a group). */
function simplifyPath(d, size) {
  const step = MIN_STEP * size;
  // enough decimals for about 1/1000 of the shape's size (tiny islands in a big group need more)
  const dp = Math.max(1, Math.ceil(3 - Math.log10(size)));
  return d.replace(/M([^Z]*)Z/g, (_, body) => {
    const pts = body.split("L").map(s => s.split(",").map(Number));
    const out = [pts[0]];
    for (const p of pts.slice(1)) {
      const q = out[out.length - 1];
      if (Math.hypot(p[0] - q[0], p[1] - q[1]) >= step) out.push(p);
    }
    if (out.length < 3) return "";
    return "M" + out.map(([x, y]) => `${+x.toFixed(dp)},${+y.toFixed(dp)}`).join("L") + "Z";
  });
}

const geoms = Object.fromEntries(COUNTRIES.map(c => {
  const f = features.find(f => f.properties.NAME === c.ne);
  if (!f) throw new Error(`not found: ${c.ne}`);
  return [c.id, keepParts(c, f.geometry)];
}));

/* A lone country is fitted to the frame by itself; a group is fitted as a whole. */
function projectionFor(c) {
  if (!c.group) return geoMercator().fitExtent([[0, 0], [BOX, BOX]], geoms[c.id]);
  const members = COUNTRIES.filter(o => o.group === c.group).map(o => ({ type: "Feature", geometry: geoms[o.id] }));
  return GROUPS[c.group]().fitExtent([[0, 0], [BOX, BOX]], { type: "FeatureCollection", features: members });
}

const result = COUNTRIES.map(c => {
  const geom = geoms[c.id];
  const projection = projectionFor(c);
  const raw = geoPath(projection)(geom);
  const [[x0, y0], [x1, y1]] = geoPath(projection).bounds(geom);
  return {
    id: c.id,
    name: c.name,
    ...(c.group && { group: c.group }),
    // tight box around the shape, used as its viewBox (members of a group share units)
    viewBox: [x0, y0, x1 - x0, y1 - y0].map(n => +n.toFixed(4)).join(" "),
    d: simplifyPath(raw, Math.max(x1 - x0, y1 - y0)),
    cities: (CITIES[c.id] ?? []).map(([name, lon, lat]) => {
      const [x, y] = projection([lon, lat]);
      return { name, x: +x.toFixed(2), y: +y.toFixed(2) };
    }),
  };
});

const out = `// Generated by scripts/build-countries.mjs from Natural Earth (public domain). Don't edit by hand.
export const countries = ${JSON.stringify(result, null, 2)};
`;
writeFileSync(new URL("../src/data/countries.js", import.meta.url), out);
for (const r of result) console.log(r.id.padEnd(12), String(r.d.length).padStart(6), "chars");
