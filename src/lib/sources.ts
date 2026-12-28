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
  /** Coarse kind — drives the "Type" filter: Crossword, Midi, Mini, or Cryptic. */
  type: "Crossword" | "Midi" | "Mini" | "Cryptic";
}

export const SOURCES: Record<PuzzleSource, SourceMeta> = {
  nyt: { label: "NYT Crossword", paper: "NY Times", type: "Crossword" },
  latimes: { label: "LA Times Crossword", paper: "LA Times", type: "Crossword" },
  "st-large": {
    label: "Seattle Times Crossword",
    paper: "Seattle Times",
    type: "Crossword",
  },
  "st-midi": { label: "Seattle Times Midi", paper: "Seattle Times", type: "Midi" },
  "st-midi-modern": {
    label: "Seattle Times Modern Midi",
    paper: "Seattle Times",
    type: "Midi",
  },
  "st-mini": { label: "Seattle Times Mini", paper: "Seattle Times", type: "Mini" },
  "gdn-quick": { label: "Guardian Quick", paper: "Guardian", type: "Crossword" },
  "gdn-cryptic": { label: "Guardian Cryptic", paper: "Guardian", type: "Cryptic" },
  "gdn-quiptic": { label: "Guardian Quiptic", paper: "Guardian", type: "Cryptic" },
  "gdn-quick-cryptic": {
    label: "Guardian Quick Cryptic",
    paper: "Guardian",
    type: "Cryptic",
  },
  "gdn-mini": { label: "Guardian Mini", paper: "Guardian", type: "Mini" },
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
  "ind-mini": { label: "Independent Mini", paper: "Independent", type: "Mini" },
  "tny-crossword": {
    label: "New Yorker Crossword",
    paper: "New Yorker",
    type: "Crossword",
  },
  "tny-mini": { label: "New Yorker Mini", paper: "New Yorker", type: "Mini" },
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
 * appearance of each `type` here also sets the Type filter order, so the Midi
 * and a Mini source sit before the first Cryptic to give Crossword, Midi, Mini,
 * Cryptic. */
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
 * the same three display strings SourceMeta.type uses, so one Type filter
 * covers both worlds. */
export const TYPE_LABEL: Record<PuzzleType, SourceMeta["type"]> = {
  regular: "Crossword",
  mini: "Mini",
  cryptic: "Cryptic",
};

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
