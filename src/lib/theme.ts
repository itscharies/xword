import { brandMarkSvg } from "./brandMark.ts";
import { SIZES, TYPES } from "./sources.ts";
export type Mode = "light" | "dark" | "system";

/** Selectable bright accent colours (kept in sync with [data-accent] in CSS). */
export const ACCENTS = [
  { id: "red", label: "Red", swatch: "#ff4d4d" },
  { id: "orange", label: "Orange", swatch: "#ff7a00" },
  { id: "yellow", label: "Yellow", swatch: "#ffe500" },
  { id: "lime", label: "Lime", swatch: "#3cff52" },
  { id: "green", label: "Green", swatch: "#22c55e" },
  { id: "cyan", label: "Cyan", swatch: "#00e5ff" },
  { id: "blue", label: "Blue", swatch: "#3b82ff" },
  { id: "indigo", label: "Indigo", swatch: "#8a5cff" },
  { id: "violet", label: "Violet", swatch: "#cf5cff" },
  { id: "pink", label: "Pink", swatch: "#ff2d8e" },
] as const;

export type AccentId = (typeof ACCENTS)[number]["id"];

/** Swatch hex for an accent id — avatars and multiplayer cursors resolve a
 *  profile's stored accent through this. */
export function accentSwatch(id: AccentId): string {
  return ACCENTS.find((a) => a.id === id)?.swatch ?? ACCENTS[0].swatch;
}

const THEME_KEY = "xword:theme";
const ACCENT_KEY = "xword:accent";

const root = () => document.documentElement;

const prefersDark = () =>
  typeof matchMedia !== "undefined" &&
  matchMedia("(prefers-color-scheme: dark)").matches;

/** Resolve a mode preference to the concrete theme to apply to data-theme. */
const resolve = (mode: Mode): "light" | "dark" =>
  mode === "system" ? (prefersDark() ? "dark" : "light") : mode;

/** The stored preference: "light", "dark", or "system" (follow the OS). */
export function getMode(): Mode {
  try {
    const m = localStorage.getItem(THEME_KEY);
    if (m === "light" || m === "dark" || m === "system") return m;
  } catch {
    /* ignore */
  }
  return "dark";
}

export function setMode(mode: Mode): void {
  root().dataset.theme = resolve(mode);
  try {
    localStorage.setItem(THEME_KEY, mode);
  } catch {
    /* ignore */
  }
}

let themeWatched = false;
/** In "system" mode, track the OS colour scheme and re-apply when it flips. */
export function initTheme(): void {
  if (themeWatched || typeof matchMedia === "undefined") return;
  themeWatched = true;
  matchMedia("(prefers-color-scheme: dark)").addEventListener("change", (e) => {
    if (getMode() === "system") root().dataset.theme = e.matches ? "dark" : "light";
  });
}

export function getAccent(): AccentId {
  return (root().dataset.accent as AccentId) || "yellow";
}

/** Paint an accent (attribute + favicon) without touching the saved
 *  signed-out preference — profile-driven accents ride through here. */
export function applyAccent(accent: AccentId): void {
  root().dataset.accent = accent;
  updateFavicon();
}

/** The last accent saved locally — the signed-out settings choice or the
 *  most recently applied profile accent, whichever came last. index.html's
 *  pre-paint script reads the same key, so a signed-in user's first paint
 *  (hover states, favicon) already matches while their profile is still
 *  fetching; it's also what the page falls back to after signing out. */
export function getLocalAccent(): AccentId {
  try {
    const a = localStorage.getItem(ACCENT_KEY);
    if (ACCENTS.some((x) => x.id === a)) return a as AccentId;
  } catch {
    /* ignore */
  }
  return "yellow";
}

/** Paint an accent and persist it as the local accent (see getLocalAccent) —
 *  used by the signed-out settings picker and by the profile-accent paths,
 *  which keep the pre-paint cache in step with the profile. */
export function setAccent(accent: AccentId): void {
  applyAccent(accent);
  try {
    localStorage.setItem(ACCENT_KEY, accent);
  } catch {
    /* ignore */
  }
}

/** Redraw the favicon (lib/brandMark.ts) with its centre tile in the current
 * accent colour, read live from the applied CSS variables, as a data-URI. */
export function updateFavicon(): void {
  const accent = getComputedStyle(root()).getPropertyValue("--accent").trim() || "#ffe500";
  const svg = brandMarkSvg(accent);
  let link = document.querySelector<HTMLLinkElement>('link[rel="icon"]');
  if (!link) {
    link = document.createElement("link");
    link.rel = "icon";
    document.head.appendChild(link);
  }
  link.type = "image/svg+xml";
  link.href = "data:image/svg+xml," + encodeURIComponent(svg);
}

const ADVANCE_KEY = "xword:autoAdvance";

/** When on, finishing the last letter of a word jumps to the next open clue. */
export function getAutoAdvance(): boolean {
  try {
    return localStorage.getItem(ADVANCE_KEY) === "1";
  } catch {
    return false;
  }
}

export function setAutoAdvance(on: boolean): void {
  try {
    localStorage.setItem(ADVANCE_KEY, on ? "1" : "0");
  } catch {
    /* ignore */
  }
}

// Navigation rules that used to be hard-coded in useCrossword.ts — each
// defaults to the old behaviour (on), so existing solvers notice nothing
// until they opt out.

const SKIP_FILLED_KEY = "xword:skipFilledSquares";

/** When on (default), typing hops over squares that already have a letter. */
export function getSkipFilledSquares(): boolean {
  try {
    return localStorage.getItem(SKIP_FILLED_KEY) !== "0";
  } catch {
    return true;
  }
}

export function setSkipFilledSquares(on: boolean): void {
  try {
    localStorage.setItem(SKIP_FILLED_KEY, on ? "1" : "0");
  } catch {
    /* ignore */
  }
}

const BACKFILL_KEY = "xword:backfillGaps";

/** When on (default), running out of empty squares ahead of the cursor jumps
 *  back to the word's first blank instead of parking on filled letters. */
export function getBackfillGaps(): boolean {
  try {
    return localStorage.getItem(BACKFILL_KEY) !== "0";
  } catch {
    return true;
  }
}

export function setBackfillGaps(on: boolean): void {
  try {
    localStorage.setItem(BACKFILL_KEY, on ? "1" : "0");
  } catch {
    /* ignore */
  }
}

const SKIP_DONE_CLUES_KEY = "xword:skipFilledClues";

/** When on (default), moving between clues (Tab, the banner arrows, and the
 *  auto-advance jump) passes over clues whose every square is filled. */
export function getSkipFilledClues(): boolean {
  try {
    return localStorage.getItem(SKIP_DONE_CLUES_KEY) !== "0";
  } catch {
    return true;
  }
}

export function setSkipFilledClues(on: boolean): void {
  try {
    localStorage.setItem(SKIP_DONE_CLUES_KEY, on ? "1" : "0");
  } catch {
    /* ignore */
  }
}

// Some settings need to reach React beyond the modal that flipped them (the
// timer readout, the clue lists, an autocheck sweep) — setters made with
// boolPref(..., { notify: true }) ping these listeners; App.tsx subscribes.
const prefListeners = new Set<() => void>();

export function subscribePrefs(fn: () => void): () => void {
  prefListeners.add(fn);
  return () => prefListeners.delete(fn);
}

/** Build a get/set pair for one boolean preference. Prefs that default on
 *  store "0" to opt out; prefs that default off store "1" to opt in — either
 *  way an absent key means the default. */
function boolPref(key: string, dflt: boolean, opts?: { notify?: boolean }) {
  return {
    get: (): boolean => {
      try {
        const v = localStorage.getItem(key);
        return v === null ? dflt : v === "1";
      } catch {
        return dflt;
      }
    },
    set: (on: boolean): void => {
      try {
        localStorage.setItem(key, on ? "1" : "0");
      } catch {
        /* ignore */
      }
      if (opts?.notify) prefListeners.forEach((fn) => fn());
    },
  };
}

/** Space clears the active square and steps forward (NYT-style) instead of
 *  switching direction. Enter always switches. */
export const { get: getSpaceClears, set: setSpaceClears } = boolPref(
  "xword:spaceClears",
  false,
);

/** Backspacing at the first cell of a word hops to the previous clue's last
 *  cell and clears it, instead of stopping at the word boundary. */
export const { get: getBackspacePrevWord, set: setBackspacePrevWord } = boolPref(
  "xword:backspacePrevWord",
  false,
);

/** With auto-advance on: jump to the next clue whenever a word becomes
 *  fully filled, wherever in the word the cursor is — not only when the
 *  finishing letter lands on its last square. Linked sub-option of
 *  auto-advance; it has no effect while that is off. */
export const { get: getAdvanceAnywhere, set: setAdvanceAnywhere } = boolPref(
  "xword:advanceAnywhere",
  false,
);

/** Check letters against the solution as they're typed, marking wrong ones. */
export const { get: getAutocheck, set: setAutocheck } = boolPref(
  "xword:autocheck",
  false,
  { notify: true },
);

/** Offer Reveal while solving — the toolbar button and its Ctrl+B/R/G
 *  shortcuts. On by default; turning it off keeps an answer from being one
 *  stray tap away. Check stays available either way. */
export const { get: getShowReveal, set: setShowReveal } = boolPref(
  "xword:showReveal",
  true,
  { notify: true },
);

/** Show the elapsed-time readout while solving (timing continues regardless). */
export const { get: getShowTimer, set: setShowTimer } = boolPref(
  "xword:showTimer",
  true,
  { notify: true },
);

/** Strike through clues whose every square is filled in the clue lists. */
export const { get: getStrikeFilledClues, set: setStrikeFilledClues } = boolPref(
  "xword:strikeFilledClues",
  true,
  { notify: true },
);

const GRID_FIT_KEY = "xword:gridFit";

/** "width" (default) sizes the grid to fit the screen, like today. "canvas"
 *  keeps cells at their full --min-cell size and turns the grid area into a
 *  pan/zoomable canvas — see GridCanvas.tsx and the `[data-grid-fit="canvas"]`
 *  rules in index.css. ("fixed", the old scroll-the-board mode canvas
 *  replaces, reads back as "canvas"; index.html's pre-paint script does the
 *  same mapping.) */
export type GridFit = "width" | "canvas";

/** Unlike the other settings (pure CSS via the dataset), grid fit swaps which
 *  component the solver renders, so changes need to reach React — see
 *  useGridFit.ts. */
const gridFitListeners = new Set<() => void>();

export function subscribeGridFit(fn: () => void): () => void {
  gridFitListeners.add(fn);
  return () => gridFitListeners.delete(fn);
}

export function getGridFit(): GridFit {
  try {
    const v = localStorage.getItem(GRID_FIT_KEY);
    return v === "canvas" || v === "fixed" ? "canvas" : "width";
  } catch {
    return "width";
  }
}

export function setGridFit(fit: GridFit): void {
  root().dataset.gridFit = fit;
  try {
    localStorage.setItem(GRID_FIT_KEY, fit);
  } catch {
    /* ignore */
  }
  gridFitListeners.forEach((fn) => fn());
}

const FILTER_KEY = "xword:filters";

export interface Filters {
  /** The Sources row: paper names from lib/sources.ts's PAPERS plus the
   *  community chips (Archive.tsx's FOLLOWING_CHIP / MINE_CHIP) —
   *  multi-select; empty means no filter (everything shows). Still keyed
   *  "papers" so selections persisted before the community chips joined
   *  the row keep working. */
  papers: string[];
  /** Same idea for lib/sources.ts's TYPES (Crossword/Cryptic). */
  types: string[];
  /** Same idea for lib/sources.ts's SIZES (Extra Large/Large/Midi/Mini). */
  sizes: string[];
  /** "Complete" / "In progress" / "Not started" — multi-select. */
  progress: string[];
}

/** The archive's last-used filters, so they survive navigation. */
export function getFilters(): Filters {
  try {
    const raw = localStorage.getItem(FILTER_KEY);
    const f = raw ? (JSON.parse(raw) as Partial<Filters>) : {};
    return {
      papers: Array.isArray(f.papers) ? f.papers : [],
      // Mini and Midi used to be types; they're sizes now. Drop any value
      // the Type row no longer offers, so a selection saved before the split
      // can't silently hide everything.
      types: Array.isArray(f.types) ? f.types.filter((t) => TYPES.includes(t)) : [],
      sizes: Array.isArray(f.sizes) ? f.sizes.filter((z) => SIZES.includes(z)) : [],
      progress: Array.isArray(f.progress) ? f.progress : [],
    };
  } catch {
    return { papers: [], types: [], sizes: [], progress: [] };
  }
}

export function setFilters(f: Filters): void {
  try {
    localStorage.setItem(FILTER_KEY, JSON.stringify(f));
  } catch {
    /* ignore */
  }
}
