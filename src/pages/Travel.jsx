import { useCallback, useEffect, useLayoutEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { countries } from "../data/countries.js";

const byId = Object.fromEntries(countries.map(c => [c.id, c]));

/*
 * Hand-placed collage. x/y: centre of the shape as % of the area's width/height.
 * s: size of the shape's box as % of the area's height (not to scale; small
 * islands are drawn big enough to read). Big countries are kept apart.
 * Order here is also the order they fade in.
 */
const PLACES = [
  { id: "canada",      x: 14, y: 31, s: 44 },
  { id: "portugal",    x: 31, y: 21, s: 20 },
  { id: "usa",         x: 50, y: 22, s: 34 },
  { id: "ireland",     x: 66, y: 13, s: 17 },
  { id: "china",       x: 84, y: 29, s: 36 },
  { id: "switzerland", x: 33, y: 52, s: 15 },
  { id: "cuba",        x: 49, y: 49, s: 26 },
  { id: "japan",       x: 67, y: 54, s: 30 },
  { id: "france",      x: 89, y: 64, s: 24 },
  { id: "spain",       x: 15, y: 73, s: 28 },
  { id: "bermuda",     x: 29, y: 87, s: 16 },
  { id: "england",     x: 43, y: 77, s: 22 },
  { id: "turks",       x: 57, y: 88, s: 21 },
  { id: "mexico",      x: 75, y: 82, s: 30 },
];

const EASE = "cubic-bezier(0.22, 1, 0.36, 1)";
const DURATION = 450;

/* Transform that makes the `to` box look like it sits exactly on the `from` box. */
function flip(from, to) {
  const s = from.width / to.width;
  const dx = from.left + from.width / 2 - (to.left + to.width / 2);
  const dy = from.top + from.height / 2 - (to.top + to.height / 2);
  return `translate(${dx}px, ${dy}px) scale(${s})`;
}

function Shape({ country, className, pathRef }) {
  return (
    <svg viewBox={country.viewBox} className={className} aria-hidden="true">
      <path ref={pathRef} d={country.d} />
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
    shapeRef.current.animate(
      [{ transform: flip(fromRect, to) }, { transform: "none" }],
      { duration: DURATION, easing: EASE }
    );
    backdropRef.current.animate([{ opacity: 0 }, { opacity: 1 }], { duration: 300, easing: "ease-out" });
    nameRef.current.animate(
      [{ opacity: 0, transform: "translateY(8px)" }, { opacity: 1, transform: "none" }],
      { duration: 400, delay: 150, easing: EASE, fill: "backwards" }
    );
  }, [fromRect]);

  // Shrink back into place, then unmount.
  const close = useCallback(() => {
    if (closing.current) return;
    closing.current = true;
    const to = pathRef.current.getBoundingClientRect();
    const opts = { duration: 360, easing: EASE, fill: "forwards" };
    nameRef.current.animate([{ opacity: 1 }, { opacity: 0 }], { duration: 150, fill: "forwards" });
    backdropRef.current.animate([{ opacity: 1 }, { opacity: 0 }], opts);
    shapeRef.current
      .animate([{ transform: "none" }, { transform: flip(fromRect, to) }], opts)
      .finished.then(onClosed);
  }, [fromRect, onClosed]);

  useEffect(() => {
    const onKey = e => e.key === "Escape" && close();
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [close]);

  return createPortal(
    <div className="focus" role="dialog" aria-label={country.name} onClick={close}>
      <div className="focus-backdrop" ref={backdropRef} />
      <div className="focus-stage">
        <div className="focus-shape" ref={shapeRef}>
          <Shape country={country} className="focus-svg" pathRef={pathRef} />
        </div>
        <p className="focus-name" ref={nameRef}>{country.name}</p>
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
