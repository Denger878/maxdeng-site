import Socials from "../components/Socials.jsx";

/*
 * ════════════════════════════════════════════════════════════
 *  EDIT YOUR HOME PAGE HERE
 *
 *  Each section is a list of lines. A line is either plain text
 *  ("something") or an object with a link:
 *
 *    { before: "analyst @ ", label: "RBCx", href: "https://...",
 *      icon: "https://www.rbc.com/favicon.ico", hover: "rbc" }
 *
 *  A section with no lines is hidden, so it's safe to leave one empty.
 * ════════════════════════════════════════════════════════════
 */
const sections = [
  {
    title: "now",
    lines: [
      {
        before: "incoming data analyst intern @ ",
        label: "RBC",
        href: "https://www.rbc.com/",
        icon: "https://www.rbc.com/favicon.ico",
        hover: "rbc",
      },
      {
        before: "data specialist @ ",
        label: "Mercor",
        href: "https://mercor.com/",
        icon: "https://www.google.com/s2/favicons?domain=mercor.com&sz=64",
        after: ", training ai models",
      },
    ],
  },
  {
    title: "at school",
    lines: [
      {
        before: "mathematics/cpa @ ",
        label: "UWaterloo",
        href: "https://uwaterloo.ca/future-students/programs/mathematics-accounting",
        icon: "https://uwaterloo.ca/favicon.ico",
        hover: "uwaterloo",
      },
      {
        before: "ml engineer @ ",
        label: "WAT.ai",
        href: "https://watai.ca/",
        icon: "https://www.google.com/s2/favicons?domain=watai.ca&sz=64",
        after: ", quantifying off-ball movement in soccer",
      },
    ],
  },
  {
    title: "previously",
    lines: [
      {
        before: "financial analyst intern @ ",
        label: "RBCx",
        href: "https://www.rbcx.com/",
        icon: "https://www.rbc.com/favicon.ico",
        hover: "rbc",
        after: ", fp&a",
      },
    ],
  },
];

/* Short blurb: what you find interesting and where you want to take your career. */
const blurb = [];

function Line({ line }) {
  if (typeof line === "string") return <span>{line}</span>;
  return (
    <span>
      {line.before}
      <a href={line.href} target="_blank" rel="noreferrer" className={`link link-${line.hover ?? "plain"}`}>
        {line.icon && (
          <img src={line.icon} alt="" className="site-favicon" onError={e => (e.target.style.display = "none")} />
        )}
        {line.label}
      </a>
      {line.after}
    </span>
  );
}

export default function Home() {
  return (
    <>
      <h1 className="name">Max Deng | 邓东垚</h1>
      <div className="divider" />

      {sections
        .filter(s => s.lines.length > 0)
        .map(s => (
          <section className="block" key={s.title}>
            <h2 className="section-label">{s.title}</h2>
            <ul className="info-list">
              {s.lines.map((line, i) => (
                <li key={i}>
                  <span className="bullet">—</span>
                  <Line line={line} />
                </li>
              ))}
            </ul>
          </section>
        ))}

      {blurb.length > 0 && (
        <section className="block">
          <h2 className="section-label">about</h2>
          {blurb.map((p, i) => (
            <p className="prose" key={i}>{p}</p>
          ))}
        </section>
      )}

      <Socials />
    </>
  );
}
