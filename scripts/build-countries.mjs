/*
 * Builds src/data/countries.js: one simplified SVG outline per country.
 * The site ships only these path strings, no map library.
 *
 * To add a country:
 *   1. Download Natural Earth's 10m map units (England, Scotland etc. are separate there):
 *      curl -L -o map_units.geojson https://raw.githubusercontent.com/nvkelso/natural-earth-vector/master/geojson/ne_10m_admin_0_map_units.geojson
 *   2. Add it to COUNTRIES below (`ne` is the NAME field in that file).
 *   3. node scripts/build-countries.mjs path/to/map_units.geojson path/to/geoboundaries-dir
 *   4. Place it in PLACES in src/pages/Travel.jsx.
 *
 * To add cities, list them in CITIES as [name, longitude, latitude] and rebuild.
 *
 * Small places are drawn at much finer detail (the same outline on the map and when
 * clicked, so nothing jumps at the end of the zoom); see DETAIL below. Natural Earth
 * is too coarse for the tiniest ones, so those come from
 * geoBoundaries (CC BY 4.0, https://www.geoboundaries.org), one file per country:
 *   curl -L -o AND.geojson https://github.com/wmgeolab/geoBoundaries/raw/main/releaseData/gbOpen/AND/ADM0/geoBoundaries-AND-ADM0.geojson
 */
import { readFileSync, writeFileSync } from "node:fs";
import { geoMercator, geoConicConformal, geoPath, geoArea } from "d3-geo";
import polygonClipping from "polygon-clipping";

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
  // with: other map units merged in; minPart: keep smaller islands (Hainan)
  { id: "china",        name: "China",            ne: "China", with: ["Hong Kong", "Macao"], minPart: 0.002, group: "asia" },
  { id: "taiwan",       name: "Taiwan",           ne: "Taiwan", keep: [119, 21, 123, 26], group: "asia" },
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
  mexico: [
    ["Cancún",    -86.8515, 21.1619],
  ],
  england: [
    ["Manchester", -2.2426, 53.4808],
  ],
  ireland: [
    ["Dublin",    -6.2603, 53.3498],
  ],
  china: [
    ["Beijing",   116.4074, 39.9042],
    ["Taiyuan",   112.5489, 37.8706],
    ["Yunnan",    102.8329, 24.8801],
    ["Guangzhou", 113.2644, 23.1291],
    ["Hong Kong", 114.1694, 22.3193],
    ["Hainan",    109.8,    19.2],
  ],
  taiwan: [
    ["Taipei",    121.5654, 25.0330],
  ],
  japan: [
    ["Tokyo",     139.6917, 35.6895],
    ["Hakone",    139.1069, 35.2324],
    ["Kyoto",     135.7681, 35.0116],
    ["Osaka",     135.5023, 34.6937],
    ["Nara",      135.8048, 34.6851],
  ],
};

// Lambert conformal conic for North America: Canada's Arctic stays modest and the
// 49th parallel curves gently, like most maps of the continent.
const GROUPS = {
  na: () => geoConicConformal().parallels([33, 65]).rotate([98, 0]),
  europe: () => geoMercator(),
  asia: () => geoMercator(),
};

// Finer outlines for small places. true: Natural Earth at full detail;
// a code: that country's geoBoundaries file (the second argument's folder).
const DETAIL = { cuba: true, switzerland: "CHE", andorra: "AND", bermuda: "BMU", turks: "TCA" };
// Bermuda's source outline is stepped like pixels; round those steps off.
const SMOOTH = { bermuda: 2, andorra: 1 };
const DETAIL_STEP = 0.0025; // about 2px when the clicked view is ~800px across
// Finer point spacing for some places (fraction of the shape's size; default MIN_STEP).
const FULL_DETAIL = { andorra: 0.0003, taiwan: 0.002, portugal: 0.0025, spain: 0.003, france: 0.004 };
// Puzzle-fit borders: [a, b] makes a's side of the border follow b's outline point for
// point (after simplifying), so the two edges are identical and the gap is even.
const SNAP = [["france", "switzerland"], ["spain", "portugal"]];
// Turn a shape clockwise by this many degrees about its own centre.
const ROTATE = { bermuda: 30 };

const BOX = 100;          // every outline is fitted into a 100×100 viewBox
const MIN_PART = 0.004;   // drop islands smaller than 0.4% of the country's largest part
const MIN_STEP = 0.006;   // drop points closer than this (fraction of the shape's size) to the last kept one

const src = process.argv[2];
const gbDir = process.argv[3];
if (!src || !gbDir) throw new Error("usage: node scripts/build-countries.mjs map_units.geojson geoboundaries-dir");
const features = JSON.parse(readFileSync(src, "utf8")).features;

const inside = ([lon, lat], k) => lon >= k[0] && lat >= k[1] && lon <= k[2] && lat <= k[3];

function polygonsOf(geom) {
  return geom.type === "Polygon" ? [geom.coordinates] : geom.coordinates;
}

/* Signed areas from d3 are on the sphere; good enough to rank island sizes. */
function keepParts(c, geom) {
  let polys = polygonsOf(geom);
  const minPart = c.minPart ?? MIN_PART;
  if (c.keep) polys = polys.filter(p => inside(p[0][0], c.keep));
  const areas = polys.map(p => geoArea({ type: "Polygon", coordinates: p }));
  const max = Math.max(...areas);
  return { type: "MultiPolygon", coordinates: polys.filter((_, i) => areas[i] >= max * minPart) };
}

/* Chaikin corner cutting on every ring of a path: rounds off stair steps. */
function smoothPath(d, times) {
  return d.replace(/M([^Z]*)Z/g, (_, body) => {
    let pts = body.split("L").map(s => s.split(",").map(Number));
    for (let t = 0; t < times; t++) {
      pts = pts.flatMap((p, i) => {
        const q = pts[(i + 1) % pts.length];
        return [[0.75 * p[0] + 0.25 * q[0], 0.75 * p[1] + 0.25 * q[1]], [0.25 * p[0] + 0.75 * q[0], 0.25 * p[1] + 0.75 * q[1]]];
      });
    }
    return "M" + pts.map(p => p.join(",")).join("L") + "Z";
  });
}

/* d3 reads a ring wound the "wrong" way as the whole globe minus the shape; flip those. */
function rewind(geom) {
  const polys = polygonsOf(geom).map(p =>
    geoArea({ type: "Polygon", coordinates: p }) > 2 * Math.PI ? p.map(r => [...r].reverse()) : p);
  return { type: "MultiPolygon", coordinates: polys };
}

/* Thin out points, then round so the strings stay short (finer for small shapes in a group). */
function simplifyPath(d, size, minStep = MIN_STEP) {
  const step = minStep * size;
  // enough decimals for about step-sized detail (tiny islands in a big group need more)
  const dp = Math.max(1, Math.ceil(-Math.log10(step)) + 1);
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
  let geom = f.geometry;
  if (c.with) {
    const extra = c.with.map(n => features.find(f => f.properties.NAME === n).geometry);
    // polygon-clipping winds rings the opposite way to d3-geo; rewind fixes that.
    geom = rewind({ type: "MultiPolygon", coordinates: polygonClipping.union(...[geom, ...extra].map(polygonsOf)) });
  }
  return [c.id, keepParts(c, geom)];
}));

/* Turn every point of a path by deg (clockwise on screen) about (cx, cy). */
function rotatePath(d, deg, cx, cy) {
  const a = (deg * Math.PI) / 180, cos = Math.cos(a), sin = Math.sin(a);
  return d.replace(/(-?[\d.]+(?:e-?\d+)?),(-?[\d.]+(?:e-?\d+)?)/g, (_, x, y) => {
    const dx = x - cx, dy = y - cy;
    return `${cx + dx * cos - dy * sin},${cy + dx * sin + dy * cos}`;
  });
}

/* Bounding box of a path's points. */
function pathBounds(d) {
  const xs = [], ys = [];
  for (const m of d.matchAll(/(-?[\d.]+(?:e-?\d+)?),(-?[\d.]+(?:e-?\d+)?)/g)) { xs.push(+m[1]); ys.push(+m[2]); }
  return [[Math.min(...xs), Math.min(...ys)], [Math.max(...xs), Math.max(...ys)]];
}

function detailGeom(c) {
  if (DETAIL[c.id] === true) return geoms[c.id];
  const gb = JSON.parse(readFileSync(`${gbDir}/${DETAIL[c.id]}.geojson`, "utf8"));
  return keepParts(c, rewind(gb.features[0].geometry));
}

/* A lone country is fitted to the frame by itself; a group is fitted as a whole. */
function projectionFor(c) {
  if (!c.group) return geoMercator().fitExtent([[0, 0], [BOX, BOX]], geoms[c.id]);
  const members = COUNTRIES.filter(o => o.group === c.group).map(o => ({ type: "Feature", geometry: geoms[o.id] }));
  return GROUPS[c.group]().fitExtent([[0, 0], [BOX, BOX]], { type: "FeatureCollection", features: members });
}

const result = COUNTRIES.map(c => {
  const geom = DETAIL[c.id] ? detailGeom(c) : geoms[c.id];
  const projection = projectionFor(c);
  let raw = geoPath(projection)(geom);
  if (SMOOTH[c.id]) raw = smoothPath(raw, SMOOTH[c.id]);
  if (ROTATE[c.id]) {
    const [[a0, b0], [a1, b1]] = pathBounds(raw);
    raw = rotatePath(raw, ROTATE[c.id], (a0 + a1) / 2, (b0 + b1) / 2);
  }
  const [[x0, y0], [x1, y1]] = pathBounds(raw);
  return {
    id: c.id,
    name: c.name,
    ...(c.group && { group: c.group }),
    // tight box around the shape, used as its viewBox (members of a group share units)
    viewBox: [x0, y0, x1 - x0, y1 - y0].map(n => +n.toFixed(4)).join(" "),
    d: simplifyPath(raw, Math.max(x1 - x0, y1 - y0), FULL_DETAIL[c.id] ?? (DETAIL[c.id] ? DETAIL_STEP : MIN_STEP)),
    cities: (CITIES[c.id] ?? []).map(([name, lon, lat]) => {
      const [x, y] = projection([lon, lat]);
      return { name, x: +x.toFixed(2), y: +y.toFixed(2) };
    }),
  };
});

/* Rings of a path as arrays of [x, y]. */
const ringsOf = d => [...d.matchAll(/M([^Z]*)Z/g)].map(m => m[1].split("L").map(s => s.split(",").map(Number)));
const pathOf = rings => rings.map(r => "M" + r.map(p => p.join(",")).join("L") + "Z").join("");

function segDist([px, py], [ax, ay], [bx, by]) {
  const dx = bx - ax, dy = by - ay, l = dx * dx + dy * dy;
  const t = l ? Math.max(0, Math.min(1, ((px - ax) * dx + (py - ay) * dy) / l)) : 0;
  return Math.hypot(px - ax - t * dx, py - ay - t * dy);
}
const ringLen = pts => pts.slice(1).reduce((s, p, i) => s + Math.hypot(p[0] - pts[i][0], p[1] - pts[i][1]), 0);

/* Replace each stretch of a's outline lying along b's outline with b's own points. */
function snap(a, b, tol) {
  const bRings = ringsOf(b.d);
  const near = p => {
    let best = null;
    bRings.forEach((r, ri) => r.forEach((q, i) => {
      const dist = segDist(p, q, r[(i + 1) % r.length]);
      if (!best || dist < best.dist) best = { dist, ri };
    }));
    return best;
  };
  const nearestVertex = (r, p) => r.reduce((bi, q, i) => (Math.hypot(q[0] - p[0], q[1] - p[1]) < Math.hypot(r[bi][0] - p[0], r[bi][1] - p[1]) ? i : bi), 0);
  let changed = 0;
  const rings = ringsOf(a.d).map(ring => {
    const hits = ring.map(p => near(p));
    const isNear = hits.map(h => h.dist < tol);
    if (!isNear.some(Boolean) || isNear.every(Boolean)) return ring;
    const start = isNear.findIndex(n => !n);
    const R = [...ring.slice(start), ...ring.slice(0, start)], N = [...isNear.slice(start), ...isNear.slice(0, start)];
    const H = [...hits.slice(start), ...hits.slice(0, start)];
    const out = [];
    for (let i = 0; i < R.length;) {
      if (!N[i]) { out.push(R[i++]); continue; }
      let e = i;
      while (e + 1 < R.length && N[e + 1]) e++;
      if (e === i) { out.push(R[i++]); continue; }
      const br = bRings[H[i].ri], n = br.length;
      const js = nearestVertex(br, R[i]), je = nearestVertex(br, R[e]);
      const fwd = [], bwd = [];
      for (let j = js; ; j = (j + 1) % n) { fwd.push(br[j]); if (j === je) break; }
      for (let j = js; ; j = (j - 1 + n) % n) { bwd.push(br[j]); if (j === je) break; }
      const L = ringLen(R.slice(i, e + 1));
      out.push(...(Math.abs(ringLen(fwd) - L) < Math.abs(ringLen(bwd) - L) ? fwd : bwd));
      changed += e - i + 1;
      i = e + 1;
    }
    return out;
  });
  a.d = pathOf(rings);
  console.log(`snapped ${changed} points of ${a.id} to ${b.id}`);
}

const byId = Object.fromEntries(result.map(r => [r.id, r]));
for (const [a, b] of SNAP) snap(byId[a], byId[b], 0.12);

const out = `// Generated by scripts/build-countries.mjs from Natural Earth (public domain); finer outlines
// for Switzerland, Andorra, Bermuda and Turks and Caicos from geoBoundaries (CC BY 4.0). Don't edit by hand.
export const countries = ${JSON.stringify(result, null, 2)};
`;
writeFileSync(new URL("../src/data/countries.js", import.meta.url), out);
for (const r of result) console.log(r.id.padEnd(12), String(r.d.length).padStart(6), "chars");
