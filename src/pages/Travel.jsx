import { useCallback, useEffect, useLayoutEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { countries } from "../data/countries.js";

const byId = Object.fromEntries(countries.map(c => [c.id, c]));

/*
 * Collage over the whole window. x/y: centre of the shape as % of the window's
 * width/height; s: size of its box as % of the window's height (not to scale).
 * Positions came from a packing pass on the real outlines (largest size with an
 * even gap, big four kept apart, clear of the tab bar), then were checked by eye.
 * Order here is also the order they fade in.
 */
const PLACES = [
  { id: "canada",      x: 36.0, y: 35.0, s: 37 },
  { id: "switzerland", x: 55.6, y: 23.6, s: 18 },
  { id: "china",       x: 73.1, y: 80.1, s: 39 },
  { id: "portugal",    x: 7.9, y: 29.2, s: 22 },
  { id: "usa",         x: 77.8, y: 17.4, s: 34 },
  { id: "cuba",        x: 49.6, y: 90.9, s: 26 },
  { id: "ireland",     x: 90.0, y: 87.4, s: 18 },
  { id: "japan",       x: 89.7, y: 33.1, s: 30 },
  { id: "france",      x: 67.3, y: 49.5, s: 26 },
  { id: "spain",       x: 34.6, y: 77.8, s: 28 },
  { id: "bermuda",     x: 19.0, y: 22.5, s: 16 },
  { id: "england",     x: 53.3, y: 63.1, s: 23 },
  { id: "turks",       x: 10.8, y: 57.6, s: 22 },
  { id: "mexico",      x: 12.1, y: 83.9, s: 30 },
];

/* How big each country gets when clicked, relative to the default focus box. */
const FOCUS_SCALE = { bermuda: 1, switzerland: 1, mexico: 1, turks: 1 };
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

/*
 * Marker styles on trial: each city shows one so they can be compared side by side.
 * Once one is picked, everything uses it and this map goes away.
 */
const TRIAL = {
  Madrid: "classic",  Barcelona: "classic",
  Zaragoza: "pearl",  Girona: "pearl",
  Toledo: "slim",     Salamanca: "slim",
  Segovia: "line",
  "Ávila": "gem",
  Sevilla: "target",
};

/* Teardrop pin with its tip at (0, 0): round head of radius r centred h above the tip. */
function pinPath(r, h) {
  const k = 0.55 * r;
  return `M0,0 C${-0.35 * r},${-0.4 * h} ${-r},${-h + k} ${-r},${-h} ` +
    `A${r},${r} 0 1 1 ${r},${-h} C${r},${-h + k} ${0.35 * r},${-0.4 * h} 0,0 Z`;
}
const PIN = pinPath(7, 14);
const PIN_SLIM = pinPath(5.2, 15);

/* Drawn in screen pixels around (0, 0), the city's exact spot. */
function MarkerArt({ style }) {
  const shadow = <ellipse className="m-shadow" rx="3.2" ry="1.1" />;
  switch (style) {
    case "classic": // gold pin with a dark eye, the standard map pin
      return (<>{shadow}<path className="m-pin" d={PIN} /><circle className="m-eye" cy="-14" r="2.6" /></>);
    case "pearl":   // gold pin with a white centre
      return (<>{shadow}<path className="m-pin" d={PIN} /><circle className="m-pearl" cy="-14" r="2.8" /></>);
    case "slim":    // taller, narrower pin with a fine dark eye
      return (<>{shadow}<path className="m-pin" d={PIN_SLIM} /><circle className="m-eye" cy="-15" r="1.8" /></>);
    case "line":    // pin drawn as a gold outline with a gold dot inside
      return (<>{shadow}<path className="m-pin-line" d={PIN} /><circle className="m-gold" cy="-14" r="2.6" /></>);
    case "gem":     // pin with a soft light-to-deep gold sheen and a white centre
      return (<>{shadow}<path className="m-pin m-pin--gem" d={PIN} /><circle className="m-pearl" cy="-14" r="2.4" /></>);
    case "target":  // gold dot inside a solid gold ring
      return (<><circle className="m-ring-solid" r="9.5" /><circle className="m-gold" r="4" /></>);
    default:
      return null;
  }
}

/*
 * One marker per city. Each sits in a group scaled from JS (about the city's
 * own point, so a pin's tip stays on it) so it * stays the same size on screen whatever the country's size. The invisible circle
 * around it is the click target, so a near miss still counts.
 */
function Markers({ cities, onPick, groupRef }) {
  return (
    <g className="markers" ref={groupRef}>
      <defs>
        <linearGradient id="m-gem" x1="0" y1="0" x2="1" y2="1">
          <stop offset="0" stopColor="#ffd968" />
          <stop offset="1" stopColor="#d9a015" />
        </linearGradient>
      </defs>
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
              {/* centred on a pin's head, or on the dot for the target */}
              <circle className="marker-hit" cy={TRIAL[c.name] === "target" ? 0 : -12} r="22" />
              <MarkerArt style={TRIAL[c.name] ?? "ripple"} />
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
      {PLACES.map(({ id, x, y, s: size }, i) => (
        <button
          key={id}
          data-country={id}
          className={`travel-cell ${focus?.id === id ? "is-focused" : ""}`}
          style={{ "--x": `${x}%`, "--y": `${y}%`, "--s": size, animationDelay: `${i * 35}ms` }}
          onClick={() => open(id)}
          aria-label={byId[id].name}
        >
          <Shape country={byId[id]} className="travel-svg" pathRef={el => (paths.current[id] = el)} />
        </button>
      ))}

      {focus && <Focus country={byId[focus.id]} fromRect={focus.rect} onClosed={onClosed} />}
    </div>
  );
}
