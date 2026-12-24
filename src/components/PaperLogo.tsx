import type { CSSProperties } from "react";
import nyt from "../assets/logos/nyt.svg";
import lat from "../assets/logos/lat.svg";
import st from "../assets/logos/st.svg";
import gdn from "../assets/logos/gdn.svg";
import tny from "../assets/logos/tny.svg";

/** Each paper's own wordmark (assets/logos, sourced from Wikimedia Commons —
 *  see the README there). Drawn as a CSS mask over currentColor rather than
 *  an <img>, so one file serves both themes and follows the text colour
 *  wherever it sits (a hovered card, the solver header, an admin table).
 *  `ratio` is the artwork's width / height; `height` is in em, so the mark
 *  scales with the text it stands in for. */
const LOGOS: Record<string, { name: string; src: string; ratio: number; height: number }> = {
  "NY Times": { name: "The New York Times", src: nyt, ratio: 185 / 25, height: 1.55 },
  "LA Times": { name: "Los Angeles Times", src: lat, ratio: 892.913 / 112.323, height: 1.6 },
  "Seattle Times": { name: "The Seattle Times", src: st, ratio: 637.291 / 94.867, height: 1.7 },
  Guardian: { name: "The Guardian", src: gdn, ratio: 295 / 97, height: 2.5 },
  "New Yorker": { name: "The New Yorker", src: tny, ratio: 334.3 / 37.7, height: 1.2 },
};

/** Papers with no logo file: the name typeset in a face of its own (styles
 *  under .paper-logo in index.css, glyph subset from scripts/fetch-fonts.ts). */
const WORDMARKS: Record<string, { text: string; cls: string }> = {
  Independent: { text: "Independent", cls: "paper-logo-ind" },
};

/** A paper's nameplate. Anything that is neither a known logo nor a known
 *  wordmark (the community groups) renders as plain text. */
export function PaperLogo({ paper }: { paper: string }) {
  const logo = LOGOS[paper];
  if (logo) {
    const style = {
      "--logo": `url("${logo.src}")`,
      height: `${logo.height}em`,
      aspectRatio: String(logo.ratio),
    } as CSSProperties;
    return <span className="paper-logo paper-logo-img" role="img" aria-label={logo.name} style={style} />;
  }
  const mark = WORDMARKS[paper];
  if (!mark) return <span>{paper}</span>;
  return <span className={`paper-logo ${mark.cls}`}>{mark.text}</span>;
}
