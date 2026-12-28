// The puzzle collections the app pulls from. Each lives in its own folder
// under public/puzzles/<source>/ and carries a `source` tag in the index.

import type { PuzzleType } from "../types.ts";

// Seattle Times publishes several AmuseLabs sets. The non-"large" daily set
// (seattletimes-crossword) is deactivated upstream (errorCode 115), but large,
// midi, modern midi, and mini are live.
export type PuzzleSource =
  | "nyt"
  | "st-large"
  | "st-midi"
  | "st-midi-modern"
  | "st-mini"
  | "latimes"
  | "gdn-quick"
  | "gdn-cryptic"
  | "gdn-quiptic"
  | "gdn-quick-cryptic"
  | "gdn-mini"
  | "ind-daily"
  | "ind-sunday"
  | "ind-cryptic"
  | "ind-mini"
  | "tny-crossword"
  | "tny-mini";

export interface SourceMeta {
  /** Full name, shown in the solver header and archive cards. */
  label: string;
  /** Publisher — drives the "Paper" filter. */
  paper: string;
  /** How it's clued — drives the "Type" filter. How big it is is a separate
   *  axis (see PuzzleSize), read off each puzzle's own grid rather than its
   *  source, since one source can run several sizes (a 15x15 daily and a
   *  21x21 Sunday). */
  type: "Crossword" | "Cryptic";
}

export const SOURCES: Record<PuzzleSource, SourceMeta> = {
  nyt: { label: "NYT Crossword", paper: "NY Times", type: "Crossword" },
  latimes: { label: "LA Times Crossword", paper: "LA Times", type: "Crossword" },
  "st-large": {
    label: "Seattle Times Crossword",
    paper: "Seattle Times",
    type: "Crossword",
  },
  "st-midi": { label: "Seattle Times Midi", paper: "Seattle Times", type: "Crossword" },
  "st-midi-modern": {
    label: "Seattle Times Modern Midi",
    paper: "Seattle Times",
    type: "Crossword",
  },
  "st-mini": { label: "Seattle Times Mini", paper: "Seattle Times", type: "Crossword" },
  "gdn-quick": { label: "Guardian Quick", paper: "Guardian", type: "Crossword" },
  "gdn-cryptic": { label: "Guardian Cryptic", paper: "Guardian", type: "Cryptic" },
  "gdn-quiptic": { label: "Guardian Quiptic", paper: "Guardian", type: "Cryptic" },
  "gdn-quick-cryptic": {
    label: "Guardian Quick Cryptic",
    paper: "Guardian",
    type: "Cryptic",
  },
  "gdn-mini": { label: "Guardian Mini", paper: "Guardian", type: "Crossword" },
  "ind-daily": {
    label: "Independent Daily Crossword",
    paper: "Independent",
    type: "Crossword",
  },
  "ind-sunday": {
    label: "Independent Sunday Crossword",
    paper: "Independent",
    type: "Crossword",
  },
  "ind-cryptic": { label: "Independent Cryptic", paper: "Independent", type: "Cryptic" },
  "ind-mini": { label: "Independent Mini", paper: "Independent", type: "Crossword" },
  "tny-crossword": {
    label: "New Yorker Crossword",
    paper: "New Yorker",
    type: "Crossword",
  },
  "tny-mini": { label: "New Yorker Mini", paper: "New Yorker", type: "Crossword" },
};

/** What a puzzle is called once its paper is already named beside it — the
 * home page groups tiles under each paper's nameplate, where repeating
 * "Guardian" on every tile would be noise. */
export const SOURCE_SHORT: Record<PuzzleSource, string> = {
  nyt: "Crossword",
  latimes: "Crossword",
  "st-large": "Crossword",
  "st-midi": "Midi",
  "st-midi-modern": "Modern Midi",
  "st-mini": "Mini",
  "gdn-quick": "Quick",
  "gdn-cryptic": "Cryptic",
  "gdn-quiptic": "Quiptic",
  "gdn-quick-cryptic": "Quick Cryptic",
  "gdn-mini": "Mini",
  "ind-daily": "Daily Crossword",
  "ind-sunday": "Sunday Crossword",
  "ind-cryptic": "Cryptic",
  "ind-mini": "Mini",
  "tny-crossword": "Crossword",
  "tny-mini": "Mini",
};

/** Display + tie-break order when several puzzles share a date. The first
 * appearance of each `type` here also sets the Type filter order: Crossword,
 * then Cryptic. */
export const SOURCE_ORDER: PuzzleSource[] = [
  "nyt",
  "latimes",
  "st-large",
  "st-midi",
  "st-midi-modern",
  "st-mini",
  "gdn-quick",
  "gdn-cryptic",
  "gdn-quiptic",
  "gdn-quick-cryptic",
  "gdn-mini",
  "ind-daily",
  "ind-sunday",
  "ind-cryptic",
  "ind-mini",
  "tny-crossword",
  "tny-mini",
];

/** Community puzzles carry a PuzzleType instead of a source — map it onto
 * the same display strings SourceMeta.type uses, so one Type filter covers
 * both worlds. A community "mini" is a size, not a way of cluing: it's a
 * Crossword here and a Mini under the Size filter. */
export const TYPE_LABEL: Record<PuzzleType, SourceMeta["type"]> = {
  regular: "Crossword",
  mini: "Crossword",
  cryptic: "Cryptic",
};

/** How big a grid is, by its longer side. The keys are what the feed query
 * filters on — puzzle_size() in supabase/migrations is the SQL twin and the
 * two must stay in lockstep. */
export type PuzzleSize = "xl" | "large" | "midi" | "mini";

/** Display + filter order, biggest first. */
export const SIZE_ORDER: PuzzleSize[] = ["xl", "large", "midi", "mini"];

export const SIZE_LABEL: Record<PuzzleSize, string> = {
  xl: "Extra Large",
  large: "Large",
  midi: "Midi",
  mini: "Mini",
};

/** The Size filter's chips, in display order. */
export const SIZES: string[] = SIZE_ORDER.map((s) => SIZE_LABEL[s]);

/** Mini up to 7 (5x5 to 7x7), Midi up to 12 (9x9 to 11x11), Large up to 18
 * (the 13x13 and 15x15 dailies), Extra Large beyond (the 21x21 Sundays). */
export function sizeOfDims(width: number, height: number): PuzzleSize {
  const side = Math.max(width, height);
  return side <= 7 ? "mini" : side <= 12 ? "midi" : side <= 18 ? "large" : "xl";
}

/** A puzzle's size from its feed thumbnail pattern (lib/pattern.ts: rows
 * joined by "/", one character per cell). Null when the feed sent none. */
export function sizeOfPattern(pattern: string | null | undefined): PuzzleSize | null {
  if (!pattern) return null;
  const rows = pattern.split("/");
  return sizeOfDims(Math.max(...rows.map((r) => r.length)), rows.length);
}

/** Distinct papers / types in display order, for the archive filters. */
export const PAPERS: string[] = [
  ...new Set(SOURCE_ORDER.map((s) => SOURCES[s].paper)),
];
export const TYPES: string[] = [
  ...new Set(SOURCE_ORDER.map((s) => SOURCES[s].type)),
];

export function isSource(s: string): s is PuzzleSource {
  return (SOURCE_ORDER as string[]).includes(s);
}

/** A syndicated puzzle's theme name, when its title carries one. NYT bakes
 * it into a long title after the year ("NY Times, Sun, Jun 21, 2026 Double
 * Meanings" -> "Double Meanings"); the AmuseLabs sets use the theme as the
 * title outright (date-only titles were already replaced with the source
 * label at parse time, so a title that still differs from the label is a
 * real theme — e.g. midi). */
export function puzzleTheme(source: PuzzleSource, title: string): string | null {
  if (source === "nyt") {
    const m = title.match(/\b\d{4}\b\s+(.+)$/);
    return m ? m[1] : null;
  }
  return title !== SOURCES[source].label ? title : null;
}
