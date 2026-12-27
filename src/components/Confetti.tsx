import { useMemo, type CSSProperties } from "react";
import { createPortal } from "react-dom";

const COLORS = ["var(--accent)", "var(--accent-2)", "var(--accent-deep)", "var(--fg)"];
const PIECES = 80;

/** A single burst of paper confetti falling down the screen, for the
 *  completion dialog. Pure CSS: each piece gets a random column, size, drift,
 *  spin and timing once at mount, then falls and is gone. Portalled to <body>
 *  so the dialog's scroll box can't clip it; it never takes a tap. Hidden
 *  entirely for anyone who asks the OS for reduced motion. */
export function Confetti() {
  const pieces = useMemo(
    () =>
      Array.from({ length: PIECES }, (_, i) => {
        const size = 6 + Math.random() * 6;
        return {
          left: `${Math.random() * 100}%`,
          width: size,
          height: size * (0.5 + Math.random() * 0.9),
          background: COLORS[i % COLORS.length],
          animationDelay: `${Math.random() * 0.5}s`,
          animationDuration: `${1.2 + Math.random() * 0.9}s`,
          "--drift": `${(Math.random() - 0.5) * 30}vw`,
          "--spin": `${(Math.random() - 0.5) * 1440}deg`,
        } as CSSProperties;
      }),
    [],
  );
  return createPortal(
    <div className="confetti" aria-hidden="true">
      {pieces.map((style, i) => (
        <span key={i} style={style} />
      ))}
    </div>,
    document.body,
  );
}
