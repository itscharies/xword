// A puzzle's block layout as one short string — what the home page's tile
// thumbnails draw (components/GridThumb.tsx). Rows are joined by "/", one
// character per cell: "#" a black square, "_" a void (outside the puzzle),
// "." an open square. The home feed carries this per puzzle instead of the
// grid itself; puzzle_pattern() in supabase/migrations is the SQL twin and
// the two must stay in lockstep.

import type { Puzzle } from "../types.ts";

export function patternOf(puzzle: Pick<Puzzle, "grid">): string | null {
  if (!Array.isArray(puzzle.grid) || puzzle.grid.length === 0) return null;
  return puzzle.grid
    .map((row) => row.map((cell) => (cell?.black ? "#" : cell?.void ? "_" : ".")).join(""))
    .join("/");
}
