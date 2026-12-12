import { useEffect, useState } from "react";
import Home from "./pages/Home.jsx";
import Work from "./pages/Work.jsx";
import Travel from "./pages/Travel.jsx";
import "./App.css";

/*
 * Tabs live in the URL path (maxdeng.ca/work) so links can be shared and the
 * back button works. vercel.json sends every path to index.html.
 */
const TABS = [
  { id: "home",   label: "home",   Page: Home   },
  { id: "work",   label: "work",   Page: Work   },
  { id: "travel", label: "travel", Page: Travel, wide: true },
];

const pathFor = id => (id === "home" ? "/" : `/${id}`);

function tabFromUrl() {
  // Old #work / #travel links still land on the right tab.
  const id = window.location.pathname.replace(/^\/+|\/+$/g, "") || window.location.hash.slice(1);
  return TABS.some(t => t.id === id) ? id : "home";
}

export default function App() {
  const [tab, setTab] = useState(tabFromUrl);

  useEffect(() => {
    // Tidy the address bar: drop old hashes and unknown paths.
    if (window.location.pathname + window.location.hash !== pathFor(tab)) {
      window.history.replaceState(null, "", pathFor(tab));
    }
    const onPop = () => {
      setTab(tabFromUrl());
      window.scrollTo(0, 0);
    };
    window.addEventListener("popstate", onPop);
    return () => window.removeEventListener("popstate", onPop);
  }, []); // eslint-disable-line react-hooks/exhaustive-deps

  const go = (e, id) => {
    // Let cmd/ctrl-click open a new tab as usual.
    if (e.metaKey || e.ctrlKey || e.shiftKey || e.button !== 0) return;
    e.preventDefault();
    if (id !== tab) window.history.pushState(null, "", pathFor(id));
    setTab(id);
    window.scrollTo(0, 0);
  };

  const { Page, wide } = TABS.find(t => t.id === tab);

  return (
    <div className="site">
      <nav className="nav" aria-label="Main">
        {TABS.map(t => (
          <a
            key={t.id}
            href={pathFor(t.id)}
            onClick={e => go(e, t.id)}
            className={`nav-link ${t.id === tab ? "active" : ""}`}
            aria-current={t.id === tab ? "page" : undefined}
          >
            <span className="nav-label" data-label={t.label}>{t.label}</span>
          </a>
        ))}
      </nav>

      <div className={`layout ${wide ? "layout--wide" : ""}`}>
        {/* key={tab} remounts the page so its entrance animation replays on every switch */}
        <main className="content" key={tab}>
          <Page />
        </main>
        {/* Reserved for the hand-painted icons later. */}
        {!wide && <aside className="art-rail" aria-hidden="true" />}
      </div>
    </div>
  );
}
