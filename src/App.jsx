import { useEffect, useState } from "react";
import Home from "./pages/Home.jsx";
import Work from "./pages/Work.jsx";
import Travel from "./pages/Travel.jsx";
import "./App.css";

/*
 * Tabs live in the URL hash (maxdeng.ca/#work) so links can be shared
 * and the back button works, with no server routing needed.
 */
const TABS = [
  { id: "home",   label: "home",   Page: Home   },
  { id: "work",   label: "work",   Page: Work   },
  { id: "travel", label: "travel", Page: Travel, wide: true },
];

function tabFromHash() {
  const id = window.location.hash.replace("#", "");
  return TABS.some(t => t.id === id) ? id : "home";
}

export default function App() {
  const [tab, setTab] = useState(tabFromHash);

  useEffect(() => {
    const onHash = () => {
      setTab(tabFromHash());
      window.scrollTo(0, 0);
    };
    window.addEventListener("hashchange", onHash);
    return () => window.removeEventListener("hashchange", onHash);
  }, []);

  const { Page, wide } = TABS.find(t => t.id === tab);

  return (
    <div className="site">
      <nav className="nav" aria-label="Main">
        {TABS.map(t => (
          <a
            key={t.id}
            href={t.id === "home" ? "#" : `#${t.id}`}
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
