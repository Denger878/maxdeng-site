/*
 * ════════════════════════════════════════════════════════════
 *  EDIT YOUR HOME PAGE HERE
 *
 *  Each paragraph is a list of pieces. A piece is plain text
 *  ("some words ") or a link: { label: "RBC", href: "https://..." }.
 *  Add a paragraph by adding another [ ... ] to the list.
 * ════════════════════════════════════════════════════════════
 */
const program = {
  label: "Mathematics at the University of Waterloo",
  href: "https://uwaterloo.ca/future-students/programs/mathematics-accounting",
};

const paragraphs = [
  [
    "I’m an incoming data analyst intern at ",
    { label: "RBC", href: "https://www.rbc.com/" },
    " and a data specialist at ",
    { label: "Mercor", href: "https://mercor.com/" },
    ", where I help train AI models. Previously I was a financial analyst intern at ",
    { label: "RBCx", href: "https://www.rbcx.com/" },
    ", working in FP&A.",
  ],
  [
    "At school I’m a machine learning engineer on ",
    { label: "WAT.ai", href: "https://watai.ca/" },
    ", quantifying off-ball movement in soccer. Off the computer, I play intramural soccer.",
  ],
];

const socials = [
  { label: "Email",     href: "mailto:m36deng@uwaterloo.ca" },
  { label: "LinkedIn",  href: "https://www.linkedin.com/in/max-deng-9683b7309/" },
  { label: "GitHub",    href: "https://github.com/Denger878" },
  { label: "Instagram", href: "https://www.instagram.com/maxdeng07/" },
];

function ExternalLink({ href, className, children }) {
  const external = !href.startsWith("mailto:");
  return (
    <a href={href} className={className} {...(external ? { target: "_blank", rel: "noreferrer" } : {})}>
      {children}
    </a>
  );
}

export default function Home() {
  return (
    <>
      <h1 className="name">Max Deng</h1>
      <p className="program">
        <ExternalLink href={program.href} className="program-link">{program.label}</ExternalLink>
      </p>

      {paragraphs.map((pieces, i) => (
        <p className="prose" key={i}>
          {pieces.map((piece, j) =>
            typeof piece === "string" ? (
              piece
            ) : (
              <ExternalLink key={j} href={piece.href} className="inline-link">{piece.label}</ExternalLink>
            )
          )}
        </p>
      ))}

      <p className="socials">
        {socials.map((s, i) => (
          <span key={s.label}>
            {i > 0 && <span className="dot-sep">·</span>}
            <ExternalLink href={s.href} className="social-link">{s.label}</ExternalLink>
          </span>
        ))}
      </p>
    </>
  );
}
