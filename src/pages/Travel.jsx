import { useCallback, useEffect, useLayoutEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { countries } from "../data/countries.js";

const byId = Object.fromEntries(countries.map(c => [c.id, c]));

/*
 * Arrangement, row by row. Big countries are kept apart (never side by side
 * or stacked). `size` is how much of its cell a shape fills: not to scale,
 * just enough that the small islands still read as shapes.
 */
const ROWS = [
  ["canada", "portugal", "japan", "bermuda", "china"],
  ["ireland", "usa", "switzerland", "mexico", "turks"],
  ["spain", "cuba", "england", "france"],
];

const SIZE = {
  canada: 1, usa: 0.95, china: 0.95, mexico: 0.9,
  japan: 0.8, cuba: 0.85, france: 0.72, spain: 0.72, england: 0.68,
  ireland: 0.58, portugal: 0.55, switzerland: 0.55, bermuda: 0.6, turks: 0.85,
};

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

  let n = 0;
  return (
    <div className="travel">
      {ROWS.map((row, r) => (
        <div className="travel-row" key={r}>
          {row.map(id => (
            <button
              key={id}
              className={`travel-cell ${focus?.id === id ? "is-focused" : ""}`}
              style={{ "--size": SIZE[id], animationDelay: `${n++ * 30}ms` }}
              onClick={() => open(id)}
              aria-label={byId[id].name}
            >
              <Shape country={byId[id]} className="travel-svg" pathRef={el => (paths.current[id] = el)} />
            </button>
          ))}
        </div>
      ))}

      {focus && <Focus country={byId[focus.id]} fromRect={focus.rect} onClosed={onClosed} />}
    </div>
  );
}
