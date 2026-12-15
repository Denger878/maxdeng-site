import { useCallback, useEffect, useLayoutEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { countries } from "../data/countries.js";

const byId = Object.fromEntries(countries.map(c => [c.id, c]));

/*
 * Laid out like a world map. Each group (see build-countries.mjs) is drawn to one
 * shared scale, so neighbours meet exactly; MapShape trims both sides of every
 * land border, leaving the same gap all along it.
 *
 * GROUPS: x/y is the centre of the group as % of the area's width/height, u the
 * size units per map unit (1 unit = 1% of the area's height, less on narrow
 * windows; see --unit in App.css).
 * PLACES: k enlarges a shape about its own centre (tiny islands, Andorra), so it
 * stays in its real spot but is big enough to see and click; dx/dy (units) nudge it.
 * Order here is the paint order (later on top) and the order they fade in.
 */
const GROUPS = {
  na:     { x: 21.6, y: 50, u: 0.74 },
  europe: { x: 52.3, y: 31, u: 0.45 },
  asia:   { x: 84, y: 40, u: 0.55 },
};

const PLACES = [
  { id: "canada" },
  { id: "usa" },
  { id: "mexico" },
  { id: "cuba",        k: 1.4 },
  { id: "turks",       k: 6.5, dx: -3, dy: -2 },
  { id: "bermuda",     k: 30 },
  { id: "ireland",     dx: 2 },
  { id: "england" },
  { id: "france" },
  { id: "switzerland" },
  { id: "portugal" },
  { id: "spain" },
  { id: "andorra",     k: 4.5 },
  { id: "china" },
  { id: "japan" },
];

/*
 * The flag row along the bottom, west to east: North America, Central America and the
 * Caribbean, Europe, Asia. Clicking one opens its country just like clicking the shape.
 * Turks and Caicos and Bermuda get small drawn flags (below) instead of emoji.
 */
const FLAG_ROW = [
  ["canada", "🇨🇦"], ["usa", "🇺🇸"], ["bermuda"],
  ["mexico", "🇲🇽"], ["cuba", "🇨🇺"], ["turks"],
  ["ireland", "🇮🇪"], ["england", "🏴\u{E0067}\u{E0062}\u{E0065}\u{E006E}\u{E0067}\u{E007F}"], ["portugal", "🇵🇹"], ["spain", "🇪🇸"],
  ["andorra", "🇦🇩"], ["france", "🇫🇷"], ["switzerland", "🇨🇭"],
  ["china", "🇨🇳"], ["japan", "🇯🇵"],
];

/* Union Jack for a flag's top-left quarter (30×15 box). */
function UnionJack() {
  return (
    <g>
      <rect width="30" height="15" fill="#012169" />
      <path d="M0,0L30,15M30,0L0,15" stroke="#fff" strokeWidth="3" />
      <path d="M0,0L30,15M30,0L0,15" stroke="#C8102E" strokeWidth="1.2" />
      <path d="M15,0V15M0,7.5H30" stroke="#fff" strokeWidth="5" />
      <path d="M15,0V15M0,7.5H30" stroke="#C8102E" strokeWidth="3" />
    </g>
  );
}

/* Ensign flags drawn like the emoji ones: a gentle wave and a soft sheen. */
const WAVE = "M1,3.5Q8,0.5 16,2.5T31,2.5T46,2.5T59,2.5V27Q52,29.5 44,27.5T29,27.5T14,27.5T1,28Z";
function Ensign({ name, field, children }) {
  return (
    <svg className="flag-svg" viewBox="0 0 60 30" aria-hidden="true">
      <defs>
        <clipPath id={`ensign-${name}`}><path d={WAVE} /></clipPath>
        <linearGradient id={`sheen-${name}`} x1="0" y1="0" x2="1" y2="0">
          <stop offset="0" stopColor="#fff" stopOpacity="0.15" />
          <stop offset="0.3" stopColor="#000" stopOpacity="0.1" />
          <stop offset="0.6" stopColor="#fff" stopOpacity="0.18" />
          <stop offset="1" stopColor="#000" stopOpacity="0.12" />
        </linearGradient>
      </defs>
      <g clipPath={`url(#ensign-${name})`}>
        <rect width="60" height="30" fill={field} />
        <svg width="30" height="15" viewBox="0 0 30 15" overflow="hidden"><UnionJack /></svg>
        {children}
        <rect width="60" height="30" fill={`url(#sheen-${name})`} />
      </g>
    </svg>
  );
}

const DRAWN_FLAGS = {
  // Blue ensign with the yellow shield: conch, lobster and cactus.
  turks: (
    <Ensign name="turks" field="#012169">
      <path d="M38,8h14v9c0,5-3.5,8-7,9.5c-3.5-1.5-7-4.5-7-9.5z" fill="#FFCE00" stroke="#fff" strokeWidth="0.8" />
      <circle cx="42" cy="12.5" r="2" fill="#F08A8A" />
      <path d="M47,10.5q2,2 0,4.5q-2,-2.5 0,-4.5z" fill="#E86A2C" />
      <path d="M45,23v-5m0,2h-1.6v-2m1.6,1h1.6v-2" stroke="#2E7D32" strokeWidth="1.1" fill="none" strokeLinecap="round" />
    </Ensign>
  ),
  // Red ensign with the white shield and its red lion holding a ship.
  bermuda: (
    <Ensign name="bermuda" field="#CF142B">
      <path d="M38,8h14v9c0,5-3.5,8-7,9.5c-3.5-1.5-7-4.5-7-9.5z" fill="#fff" />
      <path d="M40,11h10v6.5c0,3-2.5,5-5,6.3c-2.5-1.3-5-3.3-5-6.3z" fill="#2E7D32" opacity="0.18" />
      <path d="M41.5,13.5q3.5,-3 7,0v4q-3.5,2.5-7,0z" fill="#CF142B" />
      <path d="M43,20.5h4l-0.8,1.6h-2.4z" fill="#5D3A1A" />
    </Ensign>
  ),
};

/* Land borders. Along each one both countries are trimmed, leaving an even gap. */
const NEIGHBOURS = [
  ["canada", "usa"], ["usa", "mexico"],
  ["spain", "portugal"], ["spain", "france"], ["spain", "andorra"],
  ["france", "andorra"], ["france", "switzerland"],
];
/* Width of the border gap in px: wide in North America, narrower in smaller-drawn Europe. */
const GAP = { na: 14, europe: 8 };
const gapOf = id => GAP[byId[id].group] ?? 14;
/* Narrower gap for some borders (px); these outlines fit point for point. */
const PAIR_GAP = { "spain|portugal": 5, "france|switzerland": 4 };
/* Small shapes kept whole along these borders: the whole gap is cut from the other side. */
const KEEP_WHOLE = { switzerland: ["france"] };
const keptWhole = (id, by) => KEEP_WHOLE[id]?.includes(by);
const pairGap = (a, b) => PAIR_GAP[`${a}|${b}`] ?? PAIR_GAP[`${b}|${a}`] ?? gapOf(a);

const neighboursOf = id => NEIGHBOURS.flatMap(([a, b]) => (a === id ? [b] : b === id ? [a] : []));
const kOf = Object.fromEntries(PLACES.map(p => [p.id, p.k ?? 1]));

const box = c => {
  const [x, y, w, h] = c.viewBox.split(" ").map(Number);
  return { x, y, w, h };
};

/* Union of a group's viewBoxes: its members are positioned around this centre. */
const groupCentre = Object.fromEntries(Object.keys(GROUPS).map(g => {
  const bs = countries.filter(c => c.group === g).map(box);
  const x0 = Math.min(...bs.map(b => b.x)), x1 = Math.max(...bs.map(b => b.x + b.w));
  const y0 = Math.min(...bs.map(b => b.y)), y1 = Math.max(...bs.map(b => b.y + b.h));
  return [g, { x: (x0 + x1) / 2, y: (y0 + y1) / 2 }];
}));

/* CSS position and size for one place: the box is sized so the svg's scale is
 * u (times k), and centred where the shape sits in its group's map. */
function placement(p) {
  const c = byId[p.id];
  const g = GROUPS[c.group], o = groupCentre[c.group], b = box(c);
  const dx = (b.x + b.w / 2 - o.x) * g.u + (p.dx ?? 0);
  const dy = (b.y + b.h / 2 - o.y) * g.u + (p.dy ?? 0);
  return {
    "--x": `calc(${g.x}% + ${dx.toFixed(2)} * var(--unit))`,
    "--y": `calc(${g.y}% + ${dy.toFixed(2)} * var(--unit))`,
    "--s": +(Math.max(b.w, b.h) * g.u * (p.k ?? 1)).toFixed(3),
  };
}

/* How big each country gets when clicked, relative to the default focus box. */
/* Extra space under the name for shapes that reach right up to it. */
const NAME_GAP = { andorra: 22 };
const FOCUS_SCALE = { bermuda: 1, switzerland: 1, mexico: 1, turks: 1, andorra: 1 };
const FOCUS_DEFAULT = 1.3;

const EASE = "cubic-bezier(0.22, 1, 0.36, 1)";
const DURATION = 450;
const REST_FILL = "#4a4844"; // keep in step with .travel-svg path in App.css

/* Transform that makes the `to` box look like it sits exactly on the `from` box. */
/* The element scales about its own centre (origin), which isn't always the shape's
 * centre, so the translate allows for the offset between the two. */
function flip(from, to, origin) {
  const s = from.width / to.width;
  const ox = origin.left + origin.width / 2, oy = origin.top + origin.height / 2;
  const dx = from.left + from.width / 2 - ox - s * (to.left + to.width / 2 - ox);
  const dy = from.top + from.height / 2 - oy - s * (to.top + to.height / 2 - oy);
  return `translate(${dx}px, ${dy}px) scale(${s})`;
}

/* The grid copy has no hover scale while focused (see .is-focused), so this is its resting box. */
function restRect(id) {
  return document.querySelector(`[data-country="${id}"] path`).getBoundingClientRect();
}

function Shape({ country, className, pathRef, svgRef, onClick, children }) {
  return (
    <svg ref={svgRef} viewBox={country.viewBox} className={className} aria-hidden={children ? undefined : "true"}>
      <path ref={pathRef} d={country.d} onClick={onClick} />
      {children}
    </svg>
  );
}

/*
 * Trims a country along its land borders: each neighbour is drawn on top in white
 * (fill plus a wide stroke), clipped to this country's own outline, so only the strip
 * along the shared border is cut away. Coasts stay untouched. An enlarged neighbour
 * (k) is drawn at its enlarged size, so the gap follows it. An enlarged country sits
 * on top of its neighbours and is not trimmed itself.
 */
function Trim({ country, clipId, clipD, groupRef, hidden }) {
  const near = kOf[country.id] === 1 ? neighboursOf(country.id).filter(n => !keptWhole(country.id, n)) : [];
  if (!near.length) return null;
  return (
    <>
      <defs><clipPath id={clipId}><path d={clipD} /></clipPath></defs>
      <g
        ref={groupRef}
        clipPath={`url(#${clipId})`}
        className="travel-gap"
        style={{ "--gap": `${gapOf(country.id)}px`, visibility: hidden ? "hidden" : undefined }}
      >
        {near.map(id => {
          const n = byId[id], b = box(n), k = kOf[id];
          const cx = b.x + b.w / 2, cy = b.y + b.h / 2;
          const t = k === 1 ? undefined : `translate(${cx} ${cy}) scale(${k}) translate(${-cx} ${-cy})`;
          // stroke is centred on the border, so a one-sided cut needs twice the width
          const ratio = (pairGap(country.id, id) * (keptWhole(id, country.id) ? 2 : 1)) / gapOf(country.id);
          const style = ratio === 1 ? undefined : { strokeWidth: `calc(var(--gap) * ${ratio})` };
          return <path key={id} d={n.d} transform={t} style={style} />;
        })}
      </g>
    </>
  );
}

/* Scattered little islands: a click a few px off their coast still counts. */
const HIT_PAD = { turks: true, bermuda: true };

/* A country on the map, trimmed along its land borders. */
function MapShape({ country, pathRef }) {
  return (
    <svg viewBox={country.viewBox} className="travel-svg" aria-hidden="true">
      <path ref={pathRef} d={country.d} />
      {HIT_PAD[country.id] && <path className="travel-hit" d={country.d} />}
      <Trim country={country} clipId={`clip-${country.id}`} clipD={country.d} />
    </svg>
  );
}

/* Viewbox units → screen pixels for an svg drawn with the default "meet" fit. */
function pxPerUnit(svg) {
  const { width, height } = svg.viewBox.baseVal;
  return Math.min(svg.clientWidth / width, svg.clientHeight / height);
}

/* Teardrop pin with its tip at (0, 0): round head of radius r centred h above the tip. */
function pinPath(r, h) {
  const k = 0.55 * r;
  return `M0,0 C${-0.35 * r},${-0.4 * h} ${-r},${-h + k} ${-r},${-h} ` +
    `A${r},${r} 0 1 1 ${r},${-h} C${r},${-h + k} ${0.35 * r},${-0.4 * h} 0,0 Z`;
}
const PIN_R = 9;
const PIN_H = 18;
const PIN = pinPath(PIN_R, PIN_H);

/*
 * A gold map pin per city, drawn in screen pixels with its tip on the city. Each sits in a group scaled from JS (about the city's
 * own point, so a pin's tip stays on it) so it * stays the same size on screen whatever the country's size. The invisible circle
 * around it is the click target, so a near miss still counts.
 */
function Markers({ cities, onPick, groupRef }) {
  return (
    <g className="markers" ref={groupRef}>
      {[...cities].sort((a, b) => a.y - b.y).map((c, i) => (
        <g key={c.name} transform={`translate(${c.x} ${c.y})`}>
          <g className="marker-fit">
            <g
              className="marker"
              role="button"
              tabIndex={0}
              aria-label={c.name}
              style={{ animationDelay: `${DURATION + i * 40}ms` }}
              onClick={e => { e.stopPropagation(); onPick(c.name); }}
              onKeyDown={e => (e.key === "Enter" || e.key === " ") && (e.preventDefault(), onPick(c.name))}
            >
              <circle className="marker-hit" cy={-PIN_H} r="24" />
              <path className="m-pin" d={PIN} />
              <circle className="m-eye" cy={-PIN_H} r="3.8" />
            </g>
          </g>
        </g>
      ))}
    </g>
  );
}

/* Full-page white card with the city's name; a click anywhere closes it. Photos go here later. */
function City({ name, onClose }) {
  return (
    <div className="city" role="dialog" aria-label={name} onClick={e => { e.stopPropagation(); onClose(); }}>
      <h2 className="city-name">{name}</h2>
    </div>
  );
}

function Focus({ country, fromRect, onClosed }) {
  const shapeRef = useRef(null);
  const pathRef = useRef(null);
  const backdropRef = useRef(null);
  const nameRef = useRef(null);
  const svgRef = useRef(null);
  const markersRef = useRef(null);
  const trimRef = useRef(null);
  const closing = useRef(false);
  const [city, setCity] = useState(null);
  const hasCities = country.cities.length > 0;

  // Keep the city dots a fixed size on screen.
  useLayoutEffect(() => {
    if (!hasCities) return;
    const svg = svgRef.current;
    const fit = () => {
      const px = pxPerUnit(svg);
      // Same order as Markers draws them. Pins crowded together get a little smaller,
      // and each click circle stops short of its neighbour's, so every pin can be hit.
      const pts = [...country.cities].sort((a, b) => a.y - b.y);
      const hits = svg.querySelectorAll(".marker-hit");
      svg.querySelectorAll(".marker-fit").forEach((g, i) => {
        const nearest = Math.min(Infinity, ...pts.filter((_, j) => j !== i).map(q => Math.hypot(q.x - pts[i].x, q.y - pts[i].y) * px));
        const size = Math.max(0.7, Math.min(1, nearest / 26));
        g.setAttribute("transform", `scale(${size / px})`);
        hits[i].setAttribute("r", Math.max(10, Math.min(24, nearest / 2 / size)).toFixed(1));
      });
    };
    fit();
    window.addEventListener("resize", fit);
    return () => window.removeEventListener("resize", fit);
  }, [hasCities, country.cities]);

  // Grow from the shape's spot in the grid to the centre.
  useLayoutEffect(() => {
    const to = pathRef.current.getBoundingClientRect();
    const anims = [
      shapeRef.current.animate(
        [{ transform: flip(fromRect, to, shapeRef.current.getBoundingClientRect()) }, { transform: "none" }],
        { duration: DURATION, easing: EASE }
      ),
      nameRef.current.animate(
        [{ opacity: 0, transform: "translateY(8px)" }, { opacity: 1, transform: "none" }],
        { duration: 400, delay: 150, easing: EASE, fill: "backwards" }
      ),
    ];
    // Cancel on cleanup: otherwise a re-run (React dev mode runs effects twice)
    // measures the shape mid-animation and replaces the grow with a no-op.
    return () => anims.forEach(a => a.cancel());
  }, [fromRect]);

  // Clicking the shape itself keeps it open; clicking anywhere else closes.
  // Shrink straight back to the shape's resting size and colour, then unmount.
  const close = useCallback(() => {
    if (closing.current) return;
    closing.current = true;
    const to = pathRef.current.getBoundingClientRect();
    const opts = { duration: 360, easing: EASE, fill: "forwards" };
    nameRef.current.style.visibility = "hidden";
    if (markersRef.current) markersRef.current.style.visibility = "hidden";
    // Shrink with the border gaps already cut, so it lands exactly on the map's version.
    // The svg's stroke widths don't see the shrink, so pre-scale them to end at the gap.
    const rest = restRect(country.id);
    const origin = shapeRef.current.getBoundingClientRect();
    if (trimRef.current) {
      trimRef.current.style.setProperty("--gap", `${gapOf(country.id) * to.width / rest.width}px`);
      trimRef.current.style.visibility = "visible";
    }
    backdropRef.current.animate([{ opacity: 1 }, { opacity: 0 }], opts);
    pathRef.current.animate([{ fill: REST_FILL }], opts);
    shapeRef.current
      .animate([{ transform: "none" }, { transform: flip(rest, to, origin) }], opts)
      .finished.then(onClosed);
  }, [country.id, onClosed]);

  useEffect(() => {
    const onKey = e => {
      if (e.key !== "Escape") return;
      if (city) setCity(null);
      else close();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [close, city]);

  return createPortal(
    <div className="focus" role="dialog" aria-label={country.name} onClick={close}>
      <div className="focus-backdrop" ref={backdropRef} />
      <div className="focus-stage">
        <p className="focus-name" ref={nameRef} style={{ marginBottom: NAME_GAP[country.id] }}>{country.name}</p>
        <div className="focus-shape" ref={shapeRef} style={{ "--f": FOCUS_SCALE[country.id] ?? FOCUS_DEFAULT }}>
          <Shape country={country} className="focus-svg" pathRef={pathRef} svgRef={svgRef} onClick={e => e.stopPropagation()}>
            <Trim country={country} clipId={`focus-clip-${country.id}`} clipD={country.d} groupRef={trimRef} hidden />
            {hasCities && <Markers cities={country.cities} onPick={setCity} groupRef={markersRef} />}
          </Shape>
        </div>
      </div>
      {city && <City name={city} onClose={() => setCity(null)} />}
    </div>,
    document.body
  );
}

/* Most a shape's edge may move on hover: 5px, or less next to a narrow border gap. */
const hoverPx = id => Math.min(5, ...neighboursOf(id).map(n => 0.4 * pairGap(id, n)));

function FlagRow({ onOpen, onHover }) {
  return (
    <div className="flags" role="list" aria-label="Countries">
      {FLAG_ROW.map(([id, emoji], i) => (
        <button
          key={id}
          role="listitem"
          className="flag"
          style={{ animationDelay: `${400 + i * 45}ms` }}
          onClick={() => onOpen(id)}
          onMouseEnter={() => onHover(id)}
          onMouseLeave={() => onHover(null)}
          onFocus={() => onHover(id)}
          onBlur={() => onHover(null)}
          aria-label={byId[id].name}
          title={byId[id].name}
        >
          {emoji ?? DRAWN_FLAGS[id]}
        </button>
      ))}
    </div>
  );
}

export default function Travel() {
  const [focus, setFocus] = useState(null); // { id, rect }
  const [hot, setHot] = useState(null); // country lit up by hovering its flag
  const paths = useRef({});

  // Hover growth per country: big shapes grow by a smaller factor, so every edge
  // moves at most hoverPx and a gap to the neighbour always remains.
  useLayoutEffect(() => {
    const fit = () => {
      for (const [id, path] of Object.entries(paths.current)) {
        const r = path.getBoundingClientRect();
        const grow = Math.min(1.07, 1 + hoverPx(id) / (Math.max(r.width, r.height) / 2 || 1));
        path.closest(".travel-cell").style.setProperty("--hover", grow.toFixed(4));
      }
    };
    fit();
    window.addEventListener("resize", fit);
    return () => window.removeEventListener("resize", fit);
  }, []);

  const open = id => setFocus({ id, rect: paths.current[id].getBoundingClientRect() });
  const onClosed = useCallback(() => setFocus(null), []);

  return (
    <div className="travel">
      {PLACES.map((p, i) => (
        <button
          key={p.id}
          data-country={p.id}
          className={`travel-cell ${focus?.id === p.id ? "is-focused" : ""} ${hot === p.id ? "is-hot" : ""}`}
          style={{ ...placement(p), animationDelay: `${i * 35}ms` }}
          onClick={() => open(p.id)}
          aria-label={byId[p.id].name}
        >
          <MapShape country={byId[p.id]} pathRef={el => (paths.current[p.id] = el)} />
        </button>
      ))}

      <FlagRow onOpen={open} onHover={setHot} />

      {focus && <Focus country={byId[focus.id]} fromRect={focus.rect} onClosed={onClosed} />}
    </div>
  );
}
