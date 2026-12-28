import { useEffect, useLayoutEffect, useRef, useState } from "react";
import type { Builder } from "../hooks/useBuilder.ts";
import { suggest, type Suggestion } from "../lib/wordlist.ts";
import { define, googleUrl, type Definition } from "../lib/define.ts";
import { Sk } from "./Skeleton.tsx";
import { AutofillStatus } from "./BuilderAutofill.tsx";
import { WandIcon } from "./icons.tsx";

const LINGER_MS = 250;
// Gap between the chip and the popover.
const GAP = 10;

/** Words from the list that match the active slot's letter pattern (crossing
 *  letters included), ranked by score. Shared by the desktop panel and the
 *  mobile strip above the keyboard. */
function useSuggestions(b: Builder) {
  const [items, setItems] = useState<Suggestion[]>([]);
  const [state, setState] = useState<"idle" | "loading" | "ready" | "error">(
    "idle",
  );
  const pattern = b.mode === "fill" ? b.activePattern : null;

  useEffect(() => {
    if (!pattern) {
      setItems([]);
      setState("idle");
      return;
    }
    let live = true;
    setState("loading");
    suggest(pattern, 300)
      .then((r) => {
        if (live) {
          setItems(r);
          setState("ready");
        }
      })
      .catch(() => live && setState("error"));
    return () => {
      live = false;
    };
  }, [pattern]);

  return { items, state, pattern };
}

/** Mobile take on the suggestions: one sideways-scrolling row of word chips
 *  at the top of the keyboard bar. Tap a word to fill the slot. */
export function BuilderSuggestStrip({ b }: { b: Builder }) {
  const { items, state, pattern } = useSuggestions(b);
  const listRef = useRef<HTMLDivElement>(null);
  // A new pattern is a new list: start it from its best words again.
  useEffect(() => {
    listRef.current?.scrollTo({ left: 0 });
  }, [pattern]);
  // The wand at the head of the row starts autofill, which then takes the
  // row over — progress, then the options — until it's closed (accepted,
  // dismissed or cancelled), when the words come back.
  const af = b.autofill;
  const afActive = af.status !== "idle";
  useEffect(() => {
    if (afActive) listRef.current?.scrollTo({ left: 0 });
  }, [afActive]);

  if (afActive) {
    return (
      <div className="builder-strip autofill" ref={listRef} aria-label="Autofill">
        <span className="builder-strip-wand" aria-hidden>
          <WandIcon />
        </span>
        <AutofillStatus af={af} />
      </div>
    );
  }

  return (
    <div className="builder-strip" ref={listRef} aria-label="Fill suggestions">
      <button
        className="builder-strip-wand"
        onClick={af.start}
        disabled={!af.canStart}
        aria-label="Fill it in for me"
      >
        <WandIcon />
      </button>
      {!pattern && <span className="builder-strip-msg">Select a word for suggestions</span>}
      {state === "loading" &&
        Array.from({ length: 6 }, (_, i) => <Sk key={i} w={78} h={32} />)}
      {state === "error" && (
        <span className="builder-strip-msg">Couldn't load the word list.</span>
      )}
      {state === "ready" && items.length === 0 && (
        <span className="builder-strip-msg">No matching words</span>
      )}
      {state !== "loading" &&
        items.map((s) => (
          <button key={s.word} onClick={() => b.fillSlot(s.word)}>
            {s.word}
          </button>
        ))}
    </div>
  );
}

/** Fill suggestions for the active slot, as a panel under the grid.
 *  Lingering on a word for 2s pops up a short definition. */
export function BuilderSuggestions({ b }: { b: Builder }) {
  const { items, state, pattern } = useSuggestions(b);

  // ---- hover-to-define popover -------------------------------------------
  const [hover, setHover] = useState<{
    word: string;
    x: number;
    chipTop: number;
    chipBottom: number;
  } | null>(null);
  // Resolved placement, measured against the popover's real height after render.
  const [pos, setPos] = useState<{ top: number; above: boolean } | null>(null);
  const popRef = useRef<HTMLDivElement>(null);
  const [def, setDef] = useState<{ loading: boolean; data: Definition | null }>({
    loading: false,
    data: null,
  });
  const lingerTimer = useRef<number | undefined>(undefined);
  const closeTimer = useRef<number | undefined>(undefined);

  const scheduleClose = () => {
    window.clearTimeout(closeTimer.current);
    closeTimer.current = window.setTimeout(() => setHover(null), 200);
  };
  const onChipEnter = (word: string, e: React.PointerEvent) => {
    if (e.pointerType !== "mouse") return; // hover is a desktop affordance
    window.clearTimeout(closeTimer.current);
    window.clearTimeout(lingerTimer.current);
    const rect = (e.currentTarget as HTMLElement).getBoundingClientRect();
    // Clamp to the right edge; vertical placement is resolved after render once
    // the popover's real height is known (see the layout effect below).
    const x = Math.min(rect.left, window.innerWidth - 272);
    lingerTimer.current = window.setTimeout(() => {
      setPos(null);
      setHover({ word, x, chipTop: rect.top, chipBottom: rect.bottom });
    }, LINGER_MS);
  };
  const onChipLeave = () => {
    window.clearTimeout(lingerTimer.current);
    scheduleClose();
  };

  // Fetch the definition whenever the popover targets a new word.
  useEffect(() => {
    if (!hover) return;
    let live = true;
    setDef({ loading: true, data: null });
    define(hover.word)
      .then((d) => live && setDef({ loading: false, data: d }))
      .catch(() => live && setDef({ loading: false, data: null }));
    return () => {
      live = false;
    };
  }, [hover?.word]);

  // Resolve above/below from the popover's real height so it never spills past
  // the window. Runs before paint (and again when the content resizes).
  useLayoutEffect(() => {
    if (!hover || !popRef.current) return;
    const h = popRef.current.offsetHeight;
    const vh = window.innerHeight;
    const fitsBelow = hover.chipBottom + GAP + h <= vh;
    const above =
      !fitsBelow &&
      (hover.chipTop - GAP - h >= 0 || hover.chipTop > vh - hover.chipBottom);
    const top = above
      ? Math.max(hover.chipTop - GAP, h + 4) // translateY(-100%): visual top ≥ 4
      : Math.min(hover.chipBottom + GAP, vh - h - 4);
    setPos((p) =>
      p && p.top === top && p.above === above ? p : { top, above },
    );
  }, [hover, def.loading, def.data]);

  useEffect(
    () => () => {
      window.clearTimeout(lingerTimer.current);
      window.clearTimeout(closeTimer.current);
    },
    [],
  );

  if (b.mode !== "fill") return null;

  return (
    <div className="builder-suggest">
      <div className="builder-suggest-head">
        <span>Suggestions</span>
        {pattern && (
          <span className="builder-suggest-pat">
            {pattern.replace(/\./g, "·")}
          </span>
        )}
      </div>
      {state === "loading" && (
        // Chip-shaped shimmers in the same grid the suggestion list uses, so
        // the loaded chips land in place; each stand-in matches a chip's
        // 31px box, and .sk-chips crops the overshoot at the list's height.
        <div className="sk-chips" aria-busy="true" aria-label="Loading word list">
          {Array.from({ length: 24 }, (_, i) => (
            <Sk key={i} w="100%" h={31} />
          ))}
        </div>
      )}
      {state === "error" && (
        <p className="builder-suggest-msg">Couldn't load the word list.</p>
      )}
      {state === "ready" && items.length === 0 && (
        <p className="builder-suggest-msg">No matching words.</p>
      )}
      {items.length > 0 && (
        <ul className="builder-suggest-list">
          {items.map((s) => (
            <li key={s.word}>
              <button
                onClick={() => b.fillSlot(s.word)}
                onPointerEnter={(e) => onChipEnter(s.word, e)}
                onPointerLeave={onChipLeave}
              >
                <span className="sug-word">{s.word}</span>
              </button>
            </li>
          ))}
        </ul>
      )}
      {hover && (
        <div
          ref={popRef}
          className={`def-popover ${pos?.above ? "above" : ""}`}
          style={{ left: hover.x, top: pos ? pos.top : hover.chipBottom + GAP }}
          onPointerEnter={() => window.clearTimeout(closeTimer.current)}
          onPointerLeave={scheduleClose}
        >
          {def.loading ? (
            // Mirrors the loaded markup (title, extract, source/link foot)
            // with its real classes, so the definition lands without the
            // popover changing shape around the pointer.
            <div aria-busy="true" aria-label={`Looking up ${hover.word}`}>
              <div className="def-title">
                <Sk w={110} h={13} lh={18} />
              </div>
              <p className="def-extract">
                <Sk w="100%" h={12} lh={18} />
                <Sk w="86%" h={12} lh={18} />
                <Sk w="60%" h={12} lh={18} />
              </p>
              <div className="def-foot">
                <Sk w={70} h={9} lh={15} />
                <Sk w={62} h={9} lh={15} />
              </div>
            </div>
          ) : def.data ? (
            <>
              <div className="def-title">{def.data.title}</div>
              <p className="def-extract">{def.data.extract}</p>
              <div className="def-foot">
                <span className="def-src">{def.data.source}</span>
                <a href={googleUrl(hover.word)} target="_blank" rel="noopener noreferrer">
                  Google ↗
                </a>
              </div>
            </>
          ) : (
            <>
              <p className="def-msg">No definition found.</p>
              <div className="def-foot">
                <span className="def-src" />
                <a href={googleUrl(hover.word)} target="_blank" rel="noopener noreferrer">
                  Search Google ↗
                </a>
              </div>
            </>
          )}
        </div>
      )}
    </div>
  );
}
