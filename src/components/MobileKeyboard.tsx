import { useEffect, useRef, useState, type MouseEvent, type PointerEvent } from "react";
import type { AnagramPool } from "../hooks/useAnagramPool.ts";
import { RebusIcon } from "./RebusIcon.tsx";
import { AnagramCircleIcon, BackspaceIcon } from "./icons.tsx";

const ROWS = ["QWERTYUIOP", "ASDFGHJKL", "ZXCVBNM"];

// Held backspace: the wait before it starts repeating, then the gap between
// repeats.
const REPEAT_DELAY_MS = 400;
const REPEAT_MS = 80;

/** The slice of the solver/builder engine the on-screen keyboard drives. Both
 *  `Crossword` and `Builder` satisfy this, so the keyboard is shared. */
export interface KeyboardEngine {
  typeLetter: (ch: string) => void;
  backspace: () => void;
  toggleRebus: () => void;
  rebus: boolean;
  isCryptic: boolean;
}

export function MobileKeyboard({
  xw,
  onAnagram,
  anagramPool,
}: {
  xw: KeyboardEngine;
  onAnagram: () => void;
  /** When the anagram overlay is open, keystrokes feed its letter pool. */
  anagramPool?: AnagramPool | null;
}) {
  const typeLetter = (ch: string) =>
    anagramPool ? anagramPool.add(ch) : xw.typeLetter(ch);
  const backspace = () =>
    anagramPool ? anagramPool.backspace() : xw.backspace();

  const actions: Record<string, () => void> = {
    anagram: onAnagram,
    rebus: () => xw.toggleRebus(),
    backspace,
  };
  const fire = (id: string) =>
    id in actions ? actions[id]() : typeLetter(id);

  // Keys commit on `pointerdown`, not `click`. A click needs the finger to
  // land and lift on the same key with no other touch in between, so it was
  // lost whenever a thumb slid a few pixels off the key or the next thumb
  // landed before the last one lifted (iOS synthesizes no click for
  // overlapping touches) — and even when it did arrive, it arrived only once
  // the finger had lifted. Pointerdown fires per finger, the instant it lands.
  //
  // One handler on the container resolves the key by coordinates — the key
  // under the finger, else the nearest one — so the gutters around and
  // between the keys (the half-key insets of the home row, the screen-edge
  // margins, the strip above the top row and the home-indicator zone below
  // the bottom one) all type the closest key instead of nothing.
  const rootRef = useRef<HTMLDivElement>(null);
  const keyAt = (x: number, y: number): string | null => {
    // Row first (vertical distance), then the nearest key within it: a touch
    // in the home row's inset belongs to A or L, not to the corner of Q or P
    // that happens to be a hair closer diagonally.
    let best: string | null = null;
    let bestDy = Infinity;
    let bestDx = Infinity;
    for (const el of rootRef.current?.querySelectorAll<HTMLElement>(".kb-key") ?? []) {
      const r = el.getBoundingClientRect();
      const dx = Math.max(r.left - x, 0, x - r.right);
      const dy = Math.max(r.top - y, 0, y - r.bottom);
      if (dy < bestDy || (dy === bestDy && dx < bestDx)) {
        bestDy = dy;
        bestDx = dx;
        best = el.dataset.key ?? null;
      }
    }
    return best;
  };

  // The held keys, by pointer, so two overlapping thumbs each light their own
  // key. State rather than `:active`: iOS Safari withholds `:active` for taps
  // near the bottom edge (home-indicator / toolbar zone), and state survives
  // the per-second timer re-renders that a raw class toggle would lose.
  const [held, setHeld] = useState<ReadonlyMap<number, string>>(new Map());
  const pressed = new Set(held.values());
  // Holding backspace repeats it, like a native keyboard: after a pause long
  // enough that an ordinary tap never triggers it, it deletes at a steady
  // clip until that finger lifts. The timer calls through a ref so each
  // repeat runs the current render's `fire` (the cursor has moved since).
  const fireRef = useRef(fire);
  fireRef.current = fire;
  const repeat = useRef<{ pointerId: number; timer: number } | null>(null);
  const stopRepeat = (pointerId?: number) => {
    const r = repeat.current;
    if (!r || (pointerId !== undefined && r.pointerId !== pointerId)) return;
    window.clearTimeout(r.timer);
    repeat.current = null;
  };
  const startRepeat = (pointerId: number) => {
    stopRepeat();
    const tick = () => {
      fireRef.current("backspace");
      repeat.current = { pointerId, timer: window.setTimeout(tick, REPEAT_MS) };
    };
    repeat.current = { pointerId, timer: window.setTimeout(tick, REPEAT_DELAY_MS) };
  };
  useEffect(() => () => stopRepeat(), []);

  const release = (pointerId: number) =>
    setHeld((h) => {
      if (!h.has(pointerId)) return h;
      const next = new Map(h);
      next.delete(pointerId);
      return next;
    });

  // Every pointer gesture that already typed its key still owes a synthesized
  // `click`, which must be swallowed rather than typed again. The debt is
  // dropped on pointercancel (no click follows) and shortly after pointerup
  // (the click, if any, follows at once), so a gesture whose click never
  // comes can't eat a later click-only tap.
  const owed = useRef(new Map<number, object>());

  const onPointerDown = (e: PointerEvent) => {
    if (e.pointerType === "mouse" && e.button !== 0) return;
    const id = keyAt(e.clientX, e.clientY);
    if (!id) return;
    owed.current.set(e.pointerId, {});
    setHeld((h) => new Map(h).set(e.pointerId, id));
    fire(id);
    if (id === "backspace") startRepeat(e.pointerId);
  };
  const onPointerUp = (e: PointerEvent) => {
    stopRepeat(e.pointerId);
    release(e.pointerId);
    const token = owed.current.get(e.pointerId);
    if (!token) return;
    const { pointerId } = e;
    window.setTimeout(() => {
      if (owed.current.get(pointerId) === token) owed.current.delete(pointerId);
    }, 400);
  };
  const onPointerCancel = (e: PointerEvent) => {
    stopRepeat(e.pointerId);
    release(e.pointerId);
    owed.current.delete(e.pointerId);
  };

  // `click` stays as the fallback for the two cases with no pointer stream:
  // keyboard / assistive-tech activation (detail 0), and Safari with its
  // chrome collapsed, where iOS swallows every pointer event for taps in the
  // bottom strip while it decides whether the tap re-expands the URL bar —
  // only the synthesized click ever arrives. Those taps get a one-shot flash
  // animation on the face in place of the held state.
  const onClick = (e: MouseEvent) => {
    const viaKeyboard = e.detail === 0;
    if (!viaKeyboard && owed.current.size > 0) {
      const [first] = owed.current.keys();
      owed.current.delete(first);
      return;
    }
    const button = viaKeyboard
      ? (e.target as Element).closest<HTMLElement>(".kb-key")
      : null;
    const id = button?.dataset.key ?? (viaKeyboard ? null : keyAt(e.clientX, e.clientY));
    if (!id) return;
    fire(id);
    const face = rootRef.current?.querySelector(`.kb-key[data-key="${id}"] .kb-face`);
    if (!face) return;
    face.classList.remove("kb-flash");
    void (face as HTMLElement).offsetWidth; // restart if still mid-animation
    face.classList.add("kb-flash");
  };

  const pc = (id: string) => (pressed.has(id) ? "kb-pressed" : "");

  return (
    <div
      ref={rootRef}
      className="keyboard"
      onPointerDown={onPointerDown}
      onPointerUp={onPointerUp}
      onPointerCancel={onPointerCancel}
      onClick={onClick}
      // A long press (held backspace) must not raise the browser's menu.
      onContextMenu={(e) => e.preventDefault()}
    >
      {ROWS.map((row, i) => (
        <div className="kb-row" key={i}>
          {i === 2 &&
            (xw.isCryptic ? (
              <button
                className={`kb-key wide ${anagramPool ? "active" : ""} ${pc("anagram")}`}
                data-key="anagram"
                aria-label="Anagram helper"
                aria-pressed={!!anagramPool}
              >
                <span className="kb-face">
                  <AnagramCircleIcon />
                </span>
              </button>
            ) : (
              <button
                className={`kb-key wide ${xw.rebus ? "active" : ""} ${pc("rebus")}`}
                data-key="rebus"
                aria-pressed={xw.rebus}
                aria-label="Rebus: type multiple letters in one square"
              >
                <span className="kb-face">
                  <RebusIcon />
                </span>
              </button>
            ))}
          {row.split("").map((ch) => (
            <button
              key={ch}
              className={`kb-key ${pc(ch)}`}
              data-key={ch}
            >
              <span className="kb-face">{ch}</span>
            </button>
          ))}
          {i === 2 && (
            <button
              className={`kb-key wide ${pc("backspace")}`}
              data-key="backspace"
              aria-label="Backspace"
            >
              <span className="kb-face">
                <BackspaceIcon />
              </span>
            </button>
          )}
        </div>
      ))}
    </div>
  );
}
