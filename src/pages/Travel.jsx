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

function Shape({ country, className, pathRef, onClick }) {
  return (
    <svg viewBox={country.viewBox} className={className} aria-hidden="true">
      <path ref={pathRef} d={country.d} onClick={onClick} />
    </svg>
  );
}

function Focus({ country, fromRect, onClosed }) {
  const shapeRef = useRef(null);
  const pathRef = useRef(null);
  const backdropRef = useRef(null);
  const nameRef = useRef(null);
  const closing = useRef(false);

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
    backdropRef.current.animate([{ opacity: 1 }, { opacity: 0 }], opts);
    pathRef.current.animate([{ fill: REST_FILL }], opts);
    shapeRef.current
      .animate([{ transform: "none" }, { transform: flip(restRect(country.id), to) }], opts)
      .finished.then(onClosed);
  }, [country.id, onClosed]);

  useEffect(() => {
    const onKey = e => e.key === "Escape" && close();
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [close]);

  return createPortal(
    <div className="focus" role="dialog" aria-label={country.name} onClick={close}>
      <div className="focus-backdrop" ref={backdropRef} />
      <div className="focus-stage">
        <p className="focus-name" ref={nameRef}>{country.name}</p>
        <div className="focus-shape" ref={shapeRef} style={{ "--f": FOCUS_SCALE[country.id] ?? FOCUS_DEFAULT }}>
          <Shape country={country} className="focus-svg" pathRef={pathRef} onClick={e => e.stopPropagation()} />
        </div>
      </div>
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
