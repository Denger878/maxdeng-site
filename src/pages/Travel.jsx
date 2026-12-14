import { useCallback, useEffect, useLayoutEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { countries } from "../data/countries.js";

const byId = Object.fromEntries(countries.map(c => [c.id, c]));

/*
 * Laid out roughly like a world map: North America on the left, the Caribbean
 * next to it, Europe in the middle, China and Japan on the right.
 *
 * Lone countries: x/y is the centre of the shape as % of the window's width/height,
 * s the size of its box in units (1 unit = 1% of the window's height, less on
 * narrow windows so nothing collides; see --unit in App.css). Not to scale.
 *
 * Groups are drawn to one shared scale so their borders line up: x/y is the centre
 * of the whole group, u the units per map unit, and each member can be nudged by
 * dx/dy (in units) to leave a gap between borders.
 * Order here is also the order they fade in.
 */
const GROUPS = {
  na:     { x: 21, y: 53, u: 0.83 },
  iberia: { x: 61, y: 82, u: 0.32 },
};

const PLACES = [
  { id: "canada",      dy: -3 },
  { id: "usa" },
  { id: "mexico",      dy: 3 },
  { id: "bermuda",     x: 43, y: 29, s: 14 },
  { id: "turks",       x: 46, y: 58, s: 17 },
  { id: "cuba",        x: 41, y: 80, s: 22 },
  { id: "ireland",     x: 55.5, y: 21, s: 17 },
  { id: "england",     x: 63.5, y: 19, s: 20 },
  { id: "france",      x: 64, y: 46, s: 25 },
  { id: "switzerland", x: 73.5, y: 40, s: 12 },
  { id: "andorra",     x: 68, y: 63, s: 5 },
  { id: "portugal",    dx: -1.5 },
  { id: "spain" },
  { id: "japan",       x: 89, y: 29, s: 32 },
  { id: "china",       x: 84.5, y: 71, s: 37 },
];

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

/* CSS position and size for one place. Inside a group, the box is sized so the svg's
 * scale is exactly u, and centred where the shape sits in the group's map. */
function placement(p) {
  const c = byId[p.id];
  if (!c.group) return { "--x": `${p.x}%`, "--y": `${p.y}%`, "--s": p.s };
  const g = GROUPS[c.group], o = groupCentre[c.group], b = box(c);
  const dx = (b.x + b.w / 2 - o.x) * g.u + (p.dx ?? 0);
  const dy = (b.y + b.h / 2 - o.y) * g.u + (p.dy ?? 0);
  return {
    "--x": `calc(${g.x}% + ${dx.toFixed(2)} * var(--unit))`,
    "--y": `calc(${g.y}% + ${dy.toFixed(2)} * var(--unit))`,
    "--s": +(Math.max(b.w, b.h) * g.u).toFixed(2),
  };
}

/* How big each country gets when clicked, relative to the default focus box. */
const FOCUS_SCALE = { bermuda: 1, switzerland: 1, mexico: 1, turks: 1, andorra: 1 };
const FOCUS_DEFAULT = 1.3;

const EASE = "cubic-bezier(0.22, 1, 0.36, 1)";
const DURATION = 450;
const REST_FILL = "#4a4844"; // keep in step with .travel-svg path in App.css

/* Transform that makes the `to` box look like it sits exactly on the `from` box. */
function flip(from, to) {
  const s = from.width / to.width;
  const dx = from.left + from.width / 2 - (to.left + to.width / 2);
  const dy = from.top + from.height / 2 - (to.top + to.height / 2);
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
      {cities.map((c, i) => (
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
  const closing = useRef(false);
  const [city, setCity] = useState(null);
  const hasCities = country.cities.length > 0;

  // Keep the city dots a fixed size on screen.
  useLayoutEffect(() => {
    if (!hasCities) return;
    const svg = svgRef.current;
    const fit = () => {
      const s = `scale(${1 / pxPerUnit(svg)})`;
      svg.querySelectorAll(".marker-fit").forEach(g => g.setAttribute("transform", s));
    };
    fit();
    window.addEventListener("resize", fit);
    return () => window.removeEventListener("resize", fit);
  }, [hasCities]);

  // Grow from the shape's spot in the grid to the centre.
  useLayoutEffect(() => {
    const to = pathRef.current.getBoundingClientRect();
    const anims = [
      shapeRef.current.animate(
        [{ transform: flip(fromRect, to) }, { transform: "none" }],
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
    backdropRef.current.animate([{ opacity: 1 }, { opacity: 0 }], opts);
    pathRef.current.animate([{ fill: REST_FILL }], opts);
    shapeRef.current
      .animate([{ transform: "none" }, { transform: flip(restRect(country.id), to) }], opts)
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
        <p className="focus-name" ref={nameRef}>{country.name}</p>
        <div className="focus-shape" ref={shapeRef} style={{ "--f": FOCUS_SCALE[country.id] ?? FOCUS_DEFAULT }}>
          <Shape country={country} className="focus-svg" pathRef={pathRef} svgRef={svgRef} onClick={e => e.stopPropagation()}>
            {hasCities && <Markers cities={country.cities} onPick={setCity} groupRef={markersRef} />}
          </Shape>
        </div>
      </div>
      {city && <City name={city} onClose={() => setCity(null)} />}
    </div>,
    document.body
  );
}

export default function Travel() {
  const [focus, setFocus] = useState(null); // { id, rect }
  const paths = useRef({});

  const open = id => setFocus({ id, rect: paths.current[id].getBoundingClientRect() });
  const onClosed = useCallback(() => setFocus(null), []);

  return (
    <div className="travel">
      {PLACES.map((p, i) => (
        <button
          key={p.id}
          data-country={p.id}
          className={`travel-cell ${focus?.id === p.id ? "is-focused" : ""}`}
          style={{ ...placement(p), animationDelay: `${i * 35}ms` }}
          onClick={() => open(p.id)}
          aria-label={byId[p.id].name}
        >
          <Shape country={byId[p.id]} className="travel-svg" pathRef={el => (paths.current[p.id] = el)} />
        </button>
      ))}

      {focus && <Focus country={byId[focus.id]} fromRect={focus.rect} onClosed={onClosed} />}
    </div>
  );
}
