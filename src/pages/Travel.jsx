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
 * Flags: flat PNGs rendered from flag-icons (MIT, github.com/lipis/flag-icons).
 */
const FLAG_ROW = [
  ["canada", "ca"], ["usa", "us"],
  ["mexico", "mx"], ["cuba", "cu"], ["bermuda", "bm"], ["turks", "tc"],
  ["ireland", "ie"], ["england", "gb-eng"], ["portugal", "pt"], ["spain", "es"],
  ["andorra", "ad"], ["france", "fr"], ["switzerland", "ch"],
  ["china", "cn"], ["japan", "jp"],
];
const flagUrls = import.meta.glob("../assets/flags/*.png", { eager: true, import: "default" });
const flagUrl = code => flagUrls[`../assets/flags/${code}.png`];
/* Full-size flags (SVG) that fill a country's shape on hover. */
const flagSvgs = import.meta.glob("../assets/flags-svg/*.svg", { eager: true, import: "default", query: "?url" });
const flagCode = Object.fromEntries(FLAG_ROW);
const flagSvg = id => flagSvgs[`../assets/flags-svg/${flagCode[id]}.svg`];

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
  return document.querySelector(`[data-country="${id}"] .travel-svg > g > path`).getBoundingClientRect();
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

/* Flag colours on the map: a touch more saturated, and whites turned a soft warm
 * off-white so they stand out from the white page. Shared by every MapShape. */
function FlagPop() {
  return (
    <svg width="0" height="0" style={{ position: "absolute" }} aria-hidden="true">
      <filter id="flag-pop" colorInterpolationFilters="sRGB">
        <feColorMatrix type="saturate" values="1.3" />
        <feComponentTransfer>
          <feFuncR type="table" tableValues="0 0.25 0.5 0.75 0.955" />
          <feFuncG type="table" tableValues="0 0.25 0.5 0.75 0.94" />
          <feFuncB type="table" tableValues="0 0.25 0.5 0.75 0.915" />
        </feComponentTransfer>
      </filter>
    </svg>
  );
}

/*
 * Colour blast on hover. Liquid blobs splash out from where the pointer came in and
 * merge (a "goo" filter melts them together), a bright flash settles into the flag's
 * colours, and a shimmer ring rolls out across it. Driven from JS so every blast
 * starts at the pointer and differs a little from the last.
 */
const BLOBS = 7;
const running = {}; // id -> animations of the current blast

function blast(id, clientX, clientY) {
  const cell = document.querySelector(`[data-country="${id}"]`);
  const svg = cell?.querySelector(".travel-svg");
  const flag = svg?.querySelector(".travel-flag");
  if (!flag) return; // flags not loaded yet
  (running[id] ?? []).forEach(a => a.cancel());
  cell.classList.remove("is-lit");

  const b = box(byId[id]), S = Math.max(b.w, b.h);
  let ox = b.x + b.w / 2, oy = b.y + b.h / 2;
  if (clientX != null) {
    const m = svg.getScreenCTM();
    if (m) {
      const pt = new DOMPoint(clientX, clientY).matrixTransform(m.inverse());
      ox = pt.x; oy = pt.y;
    }
  }
  // far enough to reach every corner of the shape
  const reach = 1.08 * Math.max(...[[b.x, b.y], [b.x + b.w, b.y], [b.x, b.y + b.h], [b.x + b.w, b.y + b.h]]
    .map(([x, y]) => Math.hypot(x - ox, y - oy)));

  const anims = [];
  const grow = (el, keyframes, opts) => anims.push(el.animate(keyframes, { fill: "forwards", ...opts }));
  const blobs = svg.querySelectorAll(".blob");
  blobs.forEach((c, i) => {
    if (i === 0) {
      // the main wave fills the whole shape
      c.setAttribute("cx", ox); c.setAttribute("cy", oy); c.setAttribute("r", reach);
      grow(c, [{ transform: "scale(0)" }, { transform: "scale(0.18)", offset: 0.12 }, { transform: "scale(1)" }],
        { duration: 820, delay: 70, easing: "cubic-bezier(0.45, 0, 0.2, 1)" });
    } else {
      // splashes thrown ahead of it, each popping with a little overshoot
      const ang = Math.random() * Math.PI * 2, dist = S * (0.08 + Math.random() * 0.22);
      c.setAttribute("cx", ox + Math.cos(ang) * dist); c.setAttribute("cy", oy + Math.sin(ang) * dist);
      c.setAttribute("r", S * (0.07 + Math.random() * 0.13));
      grow(c, [{ transform: "scale(0)" }, { transform: "scale(1.25)", offset: 0.55 }, { transform: "scale(1)" }],
        { duration: 380 + Math.random() * 220, delay: i * 28, easing: "cubic-bezier(0.2, 0.9, 0.3, 1)" });
    }
  });
  // bright flash that settles into the real colours
  const flash = svg.querySelector(".blast-flash");
  grow(flash, [{ opacity: 0.75 }, { opacity: 0 }], { duration: 650, delay: 60, easing: "ease-out" });
  // shimmer ring rolling out over the flag
  const ring = svg.querySelector(".blast-ring");
  ring.setAttribute("cx", ox); ring.setAttribute("cy", oy); ring.setAttribute("r", reach);
  ring.setAttribute("stroke-width", S * 0.035);
  grow(ring, [{ transform: "scale(0.05)", opacity: 0.9 }, { transform: "scale(1)", opacity: 0 }],
    { duration: 900, delay: 160, easing: "cubic-bezier(0.25, 0.6, 0.3, 1)" });
  grow(flag, [{ opacity: 1 }, { opacity: 1 }], { duration: 1 });

  running[id] = anims;
  // once filled, the dark shape underneath steps aside so its edge can't show as a rim
  anims[0].finished.then(() => cell.classList.add("is-lit"), () => {});
}

function unblast(id) {
  const cell = document.querySelector(`[data-country="${id}"]`);
  const flag = cell?.querySelector(".travel-flag");
  if (!flag || !running[id]) return;
  cell.classList.remove("is-lit");
  const old = running[id];
  const out = flag.animate([{ opacity: 1 }, { opacity: 0 }], { duration: 260, easing: "ease-out", fill: "forwards" });
  running[id] = [...old, out];
  out.finished.then(() => { if (running[id]?.includes(out)) { running[id].forEach(a => a.cancel()); delete running[id]; } }, () => {});
}

/* A country on the map. Its land borders are cut out with a mask (rather than painted
 * over in white, which can leave a faint seam in some browsers), and on hover its flag
 * bursts in, cut to the outline (loaded once the page has settled: flagsReady). */
function MapShape({ country, pathRef, flagsReady }) {
  const id = country.id;
  // A 4:3 flag box that covers the shape's box (cropping the flag, never leaving gaps).
  const b = box(country), S = Math.max(b.w, b.h);
  const w = Math.max(b.w, (b.h * 4) / 3), h = (w * 3) / 4;
  const fx = b.x + (b.w - w) / 2, fy = b.y + (b.h - h) / 2;
  const near = kOf[id] === 1 ? neighboursOf(id).filter(n => !keptWhole(id, n)) : [];
  const gapMask = near.length ? `url(#gap-${id})` : undefined;
  return (
    <svg viewBox={country.viewBox} className="travel-svg" aria-hidden="true">
      <defs>
        {near.length > 0 && (
          <mask id={`gap-${id}`} maskUnits="userSpaceOnUse" x={b.x - S} y={b.y - S} width={b.w + 2 * S} height={b.h + 2 * S}>
            <rect x={b.x - S} y={b.y - S} width={b.w + 2 * S} height={b.h + 2 * S} fill="#fff" />
            {near.map(n => {
              const nb = box(byId[n]), k = kOf[n];
              const cx = nb.x + nb.w / 2, cy = nb.y + nb.h / 2;
              const t = k === 1 ? undefined : `translate(${cx} ${cy}) scale(${k}) translate(${-cx} ${-cy})`;
              const gap = pairGap(id, n) * (keptWhole(n, id) ? 2 : 1);
              // --ppu (screen px per unit) is set in Travel, so the gap is in screen px
              // (÷ k: an enlarged neighbour's stroke is enlarged with it)
              return <path key={n} className="gap-cut" d={byId[n].d} transform={t} style={{ strokeWidth: `calc(${gap / k}px / var(--ppu, 1))` }} />;
            })}
          </mask>
        )}
        <clipPath id={`flag-clip-${id}`}><path d={country.d} /></clipPath>
        {flagsReady && (
          <>
            {/* blur then sharpen the alpha: overlapping blobs melt into one liquid shape */}
            <filter id={`goo-${id}`} x="-50%" y="-50%" width="200%" height="200%" colorInterpolationFilters="sRGB">
              <feGaussianBlur stdDeviation={S * 0.03} />
              <feColorMatrix values="1 0 0 0 0  0 1 0 0 0  0 0 1 0 0  0 0 0 22 -9" />
            </filter>
            <mask id={`reveal-${id}`} maskUnits="userSpaceOnUse" x={fx - S} y={fy - S} width={w + 2 * S} height={h + 2 * S}>
              <g filter={`url(#goo-${id})`}>
                {Array.from({ length: BLOBS }, (_, i) => <circle key={i} className="blob" r="0" fill="#fff" />)}
              </g>
            </mask>
          </>
        )}
      </defs>
      <g mask={gapMask}>
        <path ref={pathRef} d={country.d} />
        {flagsReady && (
          <g className="travel-flag" clipPath={`url(#flag-clip-${id})`}>
            <g mask={`url(#reveal-${id})`}>
              <g filter="url(#flag-pop)">
                {/* drawn at 640×480 and scaled down: Chrome rasterises an image at its own
                    size, and tiny places (Bermuda is 0.3 units wide) would come out as mush */}
                <image href={flagSvg(id)} width="640" height="480" transform={`translate(${fx} ${fy}) scale(${w / 640})`} />
              </g>
              <rect className="blast-flash" x={fx} y={fy} width={w} height={h} />
            </g>
            <circle className="blast-ring" r="0" />
          </g>
        )}
      </g>
      {HIT_PAD[id] && <path className="travel-hit" d={country.d} />}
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
      {FLAG_ROW.map(([id, code], i) => (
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
          <img className="flag-img" src={flagUrl(code)} alt="" />
        </button>
      ))}
    </div>
  );
}

export default function Travel() {
  const [focus, setFocus] = useState(null); // { id, rect }
  const [hot, setHot] = useState(null); // country lit up by hovering its flag
  const [flagsReady, setFlagsReady] = useState(false);
  useEffect(() => {
    const t = setTimeout(() => setFlagsReady(true), 1200);
    return () => clearTimeout(t);
  }, []);
  const paths = useRef({});

  // Hover growth per country: big shapes grow by a smaller factor, so every edge
  // moves at most hoverPx and a gap to the neighbour always remains.
  useLayoutEffect(() => {
    const fit = () => {
      for (const [id, path] of Object.entries(paths.current)) {
        const r = path.getBoundingClientRect();
        const grow = Math.min(1.07, 1 + hoverPx(id) / (Math.max(r.width, r.height) / 2 || 1));
        path.closest(".travel-cell").style.setProperty("--hover", grow.toFixed(4));
        const svg = path.closest("svg");
        svg.style.setProperty("--ppu", pxPerUnit(svg).toFixed(4));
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
          onMouseEnter={e => blast(p.id, e.clientX, e.clientY)}
          onMouseLeave={() => unblast(p.id)}
          onFocus={() => blast(p.id)}
          onBlur={() => unblast(p.id)}
          aria-label={byId[p.id].name}
        >
          <MapShape country={byId[p.id]} pathRef={el => (paths.current[p.id] = el)} flagsReady={flagsReady} />
        </button>
      ))}

      <FlagRow onOpen={open} onHover={id => { if (hot) unblast(hot); if (id) blast(id); setHot(id); }} />
      <FlagPop />

      {focus && <Focus country={byId[focus.id]} fromRect={focus.rect} onClosed={onClosed} />}
    </div>
  );
}
