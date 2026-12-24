import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import type { Clue, Direction, Puzzle } from "../types.ts";
import type { Progress } from "../lib/storage.ts";
import { parseClueRefs } from "../lib/clueRefs.ts";
import {
  getAdvanceAnywhere,
  getAutoAdvance,
  getAutocheck,
  getShowReveal,
  getBackfillGaps,
  getBackspacePrevWord,
  getSkipFilledClues,
  getSkipFilledSquares,
  getSpaceClears,
} from "../lib/theme.ts";
import { SOURCES } from "../lib/sources.ts";

export type RevealScope = "cell" | "word" | "puzzle";

/** The outcome of a hand-run check, surfaced so the Solver can confirm it —
 *  a check that finds nothing otherwise changes nothing on screen. `id`
 *  bumps on every check so repeat identical results still register. */
export interface CheckResult {
  id: number;
  scope: RevealScope;
  /** Filled cells in scope that don't match the solution. */
  wrong: number;
  /** Empty cells in scope. */
  blank: number;
}

export interface Pos {
  row: number;
  col: number;
}

/** One cell's worth of a local edit, as reported to a co-op session. */
export interface CellCommitDelta {
  row: number;
  col: number;
  value: string;
  revealed: boolean;
}

export type CellCommitCause = "type" | "delete" | "reveal" | "fill";

/** One cell's check verdict — `expect` is the value that was standing when
 *  the check ran, so a receiver can ignore the mark if the cell has since
 *  been edited out from under it. */
export interface MarkCommitDelta {
  row: number;
  col: number;
  expect: string;
  wrong: boolean;
}

/** Co-op session hooks. The engine stays protocol-ignorant: it reports
 *  every local mutation through these callbacks (never for remote applies)
 *  and takes already-merged remote state through applyRemoteCells/-Marks. */
export interface CoopOptions {
  onCellsCommitted?: (commit: { cells: CellCommitDelta[]; cause: CellCommitCause }) => void;
  onMarksCommitted?: (commit: { marks: MarkCommitDelta[] }) => void;
  /** Revealed cells become read-only instead of unlockable-by-typing —
   *  required for convergence, since the sync protocol treats a reveal as
   *  terminal. */
  readOnlyRevealed?: boolean;
}

const keyOf = (r: number, c: number) => `${r},${c}`;
const otherDir = (d: Direction): Direction =>
  d === "across" ? "down" : "across";

// Clue carries its direction once we attach it in the lookup.
type DirClue = Clue & { direction: Direction };

/** Cells covered by a clue, in order from its start. */
function clueCells(clue: DirClue): Pos[] {
  const cells: Pos[] = [];
  for (let i = 0; i < clue.len; i++) {
    cells.push({
      row: clue.direction === "down" ? clue.row + i : clue.row,
      col: clue.direction === "across" ? clue.col + i : clue.col,
    });
  }
  return cells;
}

/**
 * Crossword solving engine. Refs are the source of truth for the mutable
 * solve state (entries / cursor / direction / marks) so that a synchronous
 * burst of key events — fast typing, held keys, automated input — all read
 * the up-to-date value instead of a stale render closure. React state mirrors
 * the refs purely to trigger re-renders.
 */
export function useCrossword(puzzle: Puzzle, saved: Progress | null, coop?: CoopOptions) {
  const { grid, width, height, clues } = puzzle;

  // Read through a ref so the mutating callbacks below stay stable while
  // always seeing the caller's latest handlers.
  const coopRef = useRef(coop);
  coopRef.current = coop;

  // (row,col) -> the across/down clue covering it.
  const lookup = useMemo(() => {
    const map = new Map<string, { across?: DirClue; down?: DirClue }>();
    const add = (clue: Clue, direction: Direction) => {
      const dc: DirClue = { ...clue, direction };
      for (const { row, col } of clueCells(dc)) {
        const k = keyOf(row, col);
        const entry = map.get(k) ?? {};
        entry[direction] = dc;
        map.set(k, entry);
      }
    };
    clues.across.forEach((c) => add(c, "across"));
    clues.down.forEach((c) => add(c, "down"));
    return map;
  }, [clues]);

  // Flat clue order for Tab navigation: across list, then down list.
  const orderedClues = useMemo<DirClue[]>(
    () => [
      ...clues.across.map((c) => ({ ...c, direction: "across" as const })),
      ...clues.down.map((c) => ({ ...c, direction: "down" as const })),
    ],
    [clues],
  );

  // number+direction -> clue, for resolving cross-references in clue text.
  const byNumber = useMemo(() => {
    const map = new Map<string, DirClue>();
    for (const c of orderedClues) map.set(`${c.number}-${c.direction}`, c);
    return map;
  }, [orderedClues]);

  const isOpen = useCallback(
    (r: number, c: number) =>
      r >= 0 && c >= 0 && r < height && c < width && !grid[r][c].black,
    [grid, width, height],
  );

  const firstOpen = useMemo<Pos>(() => {
    for (let r = 0; r < height; r++)
      for (let c = 0; c < width; c++)
        if (!grid[r][c].black) return { row: r, col: c };
    return { row: 0, col: 0 };
  }, [grid, width, height]);

  // All non-black cells in reading order (for the clue-bar scrubber).
  const openCells = useMemo<Pos[]>(() => {
    const out: Pos[] = [];
    for (let r = 0; r < height; r++)
      for (let c = 0; c < width; c++)
        if (!grid[r][c].black) out.push({ row: r, col: c });
    return out;
  }, [grid, width, height]);

  // ---- state (mirrored by refs) ------------------------------------------

  const blank = () => grid.map((row) => row.map(() => ""));
  // Saved progress can predate a grid resize (e.g. an admin's "Fix parsing"
  // edit, or a puzzle re-synced with different dimensions) — a shape
  // mismatch here would otherwise crash Grid.tsx indexing a row/cell that no
  // longer exists, so fall back to blank rather than trust it blindly.
  const [entries, setEntriesState] = useState<string[][]>(() => {
    const e = saved?.entries;
    const valid = !!e && e.length === height && e.every((row) => row.length === width);
    return valid ? e! : blank();
  });
  const [active, setActiveState] = useState<Pos>(firstOpen);
  const [direction, setDirectionState] = useState<Direction>("across");
  const [revealed, setRevealedState] = useState<Set<string>>(
    () => new Set(saved?.revealed ?? []),
  );
  const [wrong, setWrongState] = useState<Set<string>>(() => new Set());
  const [lastCheck, setLastCheck] = useState<CheckResult | null>(null);
  // Rebus mode: typed letters accumulate in the active cell instead of
  // advancing, so a whole word can be entered into one square.
  const [rebus, setRebusState] = useState(false);

  const entriesRef = useRef(entries);
  const activeRef = useRef(active);
  const directionRef = useRef(direction);
  const revealedRef = useRef(revealed);
  const wrongRef = useRef(wrong);
  const rebusRef = useRef(rebus);
  // Mirrors `completed` (defined further down) so the mutating actions below
  // can check it without needing to be declared after it. Once true, the
  // grid is locked — an accidental keystroke shouldn't be able to re-arm the
  // autosave/push effects on a puzzle that's already done. `reset` and
  // `loadExternal` (an explicit "load the other device's copy") bypass this
  // on purpose; they're deliberate actions, not incidental input.
  const completedRef = useRef(false);

  const setEntries = (g: string[][]) => {
    entriesRef.current = g;
    setEntriesState(g);
  };
  const setActive = (p: Pos) => {
    activeRef.current = p;
    setActiveState(p);
    // Keep `direction` naming a word that really runs through the cursor.
    // Moves that deliberately preserve orientation (the banner's drag
    // scrubber, gap-filling advances) can land on a cell with no word in
    // the current direction; everything *looks* right anyway because
    // clueThrough falls back to the other word — but the stale direction
    // re-asserts itself at the first cell that has both words, snapping
    // the cursor to the cross word mid-type. Normalizing here, on every
    // cursor move, closes that gap for all paths at once.
    const here = lookup.get(keyOf(p.row, p.col));
    if (here && !here[directionRef.current]) {
      setDirection(otherDir(directionRef.current));
    }
  };
  const setDirection = (d: Direction) => {
    directionRef.current = d;
    setDirectionState(d);
  };
  const setRevealed = (s: Set<string>) => {
    revealedRef.current = s;
    setRevealedState(s);
  };
  const setWrong = (s: Set<string>) => {
    wrongRef.current = s;
    setWrongState(s);
  };
  const setRebus = (v: boolean) => {
    rebusRef.current = v;
    setRebusState(v);
  };
  const toggleRebus = useCallback(() => setRebus(!rebusRef.current), []);

  // ---- derived helpers (operate on current refs) -------------------------

  const clueThrough = useCallback(
    (pos: Pos, dir: Direction): DirClue | undefined => {
      const here = lookup.get(keyOf(pos.row, pos.col));
      return here?.[dir] ?? here?.[otherDir(dir)];
    },
    [lookup],
  );

  const clueAt = useCallback(
    (r: number, c: number, dir: Direction): DirClue | undefined =>
      lookup.get(keyOf(r, c))?.[dir],
    [lookup],
  );

  const solutionAt = useCallback(
    (r: number, c: number): string => grid[r][c].solution ?? "",
    [grid],
  );

  // Active clue for rendering (derived from render state).
  const activeClue = useMemo<DirClue | undefined>(
    () => clueThrough(active, direction),
    [clueThrough, active, direction],
  );

  const highlighted = useMemo<Set<string>>(() => {
    const set = new Set<string>();
    // Rebus mode targets a single square — don't light up the rest of the word,
    // so it's clear that only the active cell is being edited.
    if (rebus) return set;
    if (activeClue)
      for (const p of clueCells(activeClue)) set.add(keyOf(p.row, p.col));
    return set;
  }, [activeClue, rebus]);

  // "Starred" theme clues (text begins with "*"), e.g. the LA Times sets a
  // revealer pointing at "the answers to the starred clues".
  const starredClues = useMemo<DirClue[]>(
    () => orderedClues.filter((c) => c.clue.trim().startsWith("*")),
    [orderedClues],
  );

  // Clues cross-referenced by the active clue's text ("17-, 22- and 33-Across"),
  // plus — when the active clue is a revealer that mentions the starred clues —
  // every starred clue, so selecting the revealer lights up the theme answers.
  const linkedClues = useMemo<DirClue[]>(() => {
    if (!activeClue) return [];
    const refs = parseClueRefs(activeClue.clue, activeClue)
      .map((r) => byNumber.get(`${r.number}-${r.direction}`))
      .filter((c): c is DirClue => Boolean(c));
    if (/starred/i.test(activeClue.clue)) refs.push(...starredClues);
    return refs;
  }, [activeClue, byNumber, starredClues]);

  const linked = useMemo<Set<string>>(() => {
    const set = new Set<string>();
    if (rebus) return set;
    for (const c of linkedClues)
      for (const p of clueCells(c)) set.add(keyOf(p.row, p.col));
    return set;
  }, [linkedClues, rebus]);

  // Quick lookup for clue lists: which numbers are linked, per direction.
  const linkedNumbers = useMemo(() => {
    const across = new Set<number>();
    const down = new Set<number>();
    for (const c of linkedClues)
      (c.direction === "across" ? across : down).add(c.number);
    return { across, down };
  }, [linkedClues]);

  // ---- navigation ---------------------------------------------------------

  const selectCell = useCallback(
    (r: number, c: number) => {
      if (!isOpen(r, c)) return;
      const cur = activeRef.current;
      if (cur.row === r && cur.col === c) {
        const here = lookup.get(keyOf(r, c));
        if (here?.across && here?.down) setDirection(otherDir(directionRef.current));
        return;
      }
      const here = lookup.get(keyOf(r, c));
      if (here && !here[directionRef.current]) {
        setDirection(otherDir(directionRef.current));
      }
      setActive({ row: r, col: c });
    },
    [isOpen, lookup],
  );

  // Move the cursor without changing the across/down orientation (scrubber).
  const moveTo = useCallback(
    (r: number, c: number) => {
      if (isOpen(r, c)) setActive({ row: r, col: c });
    },
    [isOpen],
  );

  const toggleDirection = useCallback(() => {
    const { row, col } = activeRef.current;
    const here = lookup.get(keyOf(row, col));
    if (here?.across && here?.down) setDirection(otherDir(directionRef.current));
  }, [lookup]);

  const selectClue = useCallback((clue: DirClue) => {
    setRebus(false);
    setDirection(clue.direction);
    setActive({ row: clue.row, col: clue.col });
  }, []);

  /** First empty cell in a clue, or its start if all filled. */
  const firstEmpty = useCallback((clue: DirClue): Pos => {
    for (const p of clueCells(clue)) {
      if (!entriesRef.current[p.row][p.col]) return p;
    }
    return { row: clue.row, col: clue.col };
  }, []);

  /** A clue is "done" once every one of its cells has a letter. */
  const isClueFilled = useCallback(
    (clue: DirClue): boolean =>
      clueCells(clue).every((p) => entriesRef.current[p.row][p.col]),
    [],
  );

  const moveToClue = useCallback(
    (delta: number) => {
      const cur = clueThrough(activeRef.current, directionRef.current);
      if (!cur) return;
      const n = orderedClues.length;
      const idx = orderedClues.findIndex(
        (c) => c.number === cur.number && c.direction === cur.direction,
      );
      if (idx < 0) return;
      // Walk in the requested direction, skipping clues that are completely
      // filled, and stop on the first one that still has an empty cell. If
      // every other clue is full, just step one clue over so the buttons still
      // do something. (With the setting off, always take the adjacent clue.)
      let target = (idx + delta + n) % n;
      if (getSkipFilledClues()) {
        for (let k = 1; k <= n; k++) {
          const j = (idx + delta * k + n) % n;
          if (j === idx) break; // came full circle — nothing open elsewhere
          if (!isClueFilled(orderedClues[j])) {
            target = j;
            break;
          }
        }
      }
      const next = orderedClues[target];
      setRebus(false);
      setDirection(next.direction);
      setActive(firstEmpty(next));
    },
    [clueThrough, orderedClues, firstEmpty, isClueFilled],
  );

  const step = useCallback(
    (dr: number, dc: number) => {
      let r = activeRef.current.row + dr;
      let c = activeRef.current.col + dc;
      while (r >= 0 && c >= 0 && r < height && c < width) {
        if (isOpen(r, c)) {
          setActive({ row: r, col: c });
          return;
        }
        r += dr;
        c += dc;
      }
    },
    [isOpen, width, height],
  );

  /** Advance after typing a letter:
   *  1. word now full — jump to the next open clue if "auto-advance" is on
   *     and the letter landed on the last cell (or anywhere, with the
   *     "from anywhere in the word" sub-setting);
   *  2. else next empty cell after the cursor — or, with "skip filled
   *     squares" off, simply the next cell, filled or not;
   *  3. else the first empty cell earlier in the word (fill the gaps),
   *     unless "jump back to the first blank" is off;
   *  4. else step one cell forward to re-write, anchored at the end. */
  const advanceInWord = useCallback(() => {
    const clue = clueThrough(activeRef.current, directionRef.current);
    if (!clue) return;
    const cells = clueCells(clue);
    const empty = (p: Pos) => !entriesRef.current[p.row][p.col];
    const cur = activeRef.current;
    const i = cells.findIndex((p) => p.row === cur.row && p.col === cur.col);
    const lastCell = i === cells.length - 1;

    if (
      getAutoAdvance() &&
      (lastCell || getAdvanceAnywhere()) &&
      !cells.some(empty)
    ) {
      return moveToClue(1);
    }
    if (getSkipFilledSquares()) {
      for (let j = i + 1; j < cells.length; j++) {
        if (empty(cells[j])) return setActive(cells[j]);
      }
    } else if (i + 1 < cells.length) {
      return setActive(cells[i + 1]);
    }
    if (getBackfillGaps()) {
      const firstGap = cells.find(empty);
      if (firstGap) return setActive(firstGap);
    }
    if (i + 1 < cells.length) setActive(cells[i + 1]);
  }, [clueThrough, moveToClue]);

  // ---- editing ------------------------------------------------------------

  const clearWrongAt = (r: number, c: number) => {
    if (!wrongRef.current.has(keyOf(r, c))) return;
    const next = new Set(wrongRef.current);
    next.delete(keyOf(r, c));
    setWrong(next);
  };

  // Editing a revealed cell drops its "revealed" marker so it's no longer
  // treated as locked help.
  const clearRevealedAt = (r: number, c: number) => {
    if (!revealedRef.current.has(keyOf(r, c))) return;
    const next = new Set(revealedRef.current);
    next.delete(keyOf(r, c));
    setRevealed(next);
  };

  const writeCell = (r: number, c: number, ch: string) => {
    const g = entriesRef.current.map((row) => row.slice());
    g[r][c] = ch;
    setEntries(g);
  };

  const clearAt = (r: number, c: number) => {
    writeCell(r, c, "");
    clearWrongAt(r, c);
    clearRevealedAt(r, c);
  };

  /** Co-op: a revealed cell can't be edited (solo mode lets typing unlock
   *  it — see clearRevealedAt — but the sync protocol needs reveals to be
   *  terminal, or two players fighting over a revealed square would
   *  oscillate forever). */
  const lockedRevealed = (r: number, c: number) =>
    !!coopRef.current?.readOnlyRevealed && revealedRef.current.has(keyOf(r, c));

  /** Autocheck: mark the cell wrong right after a letter lands if it doesn't
   *  match the solution. Correct letters need no work here — the write path's
   *  clearWrongAt has already dropped any stale mark. */
  const autocheckAt = (r: number, c: number) => {
    if (!getAutocheck()) return;
    const entry = entriesRef.current[r][c];
    const sol = grid[r][c].solution;
    if (!entry || !sol || entry === sol) return;
    const k = keyOf(r, c);
    if (wrongRef.current.has(k)) return;
    const next = new Set(wrongRef.current);
    next.add(k);
    setWrong(next);
    coopRef.current?.onMarksCommitted?.({
      marks: [{ row: r, col: c, expect: entry, wrong: true }],
    });
  };

  /** Report a local mutation to the co-op layer. Remote applies never come
   *  through here — applyRemoteCells writes state directly. */
  const emitCells = (cells: CellCommitDelta[], cause: CellCommitCause) => {
    if (cells.length > 0) coopRef.current?.onCellsCommitted?.({ cells, cause });
  };

  const typeLetter = useCallback(
    (ch: string) => {
      if (completedRef.current) return;
      const { row, col } = activeRef.current;
      if (!isOpen(row, col)) return;
      if (lockedRevealed(row, col)) {
        // Skip the letter but keep the cursor moving, so typing across a
        // word with a revealed square in it isn't interrupted.
        if (!rebusRef.current) advanceInWord();
        return;
      }
      if (rebusRef.current) {
        // Accumulate letters in the cell; stay put so a word can be entered.
        const next = entriesRef.current[row][col] + ch.toUpperCase();
        writeCell(row, col, next);
        clearWrongAt(row, col);
        clearRevealedAt(row, col);
        emitCells([{ row, col, value: next, revealed: false }], "type");
        autocheckAt(row, col);
        return;
      }
      writeCell(row, col, ch.toUpperCase());
      clearWrongAt(row, col);
      clearRevealedAt(row, col);
      emitCells([{ row, col, value: ch.toUpperCase(), revealed: false }], "type");
      autocheckAt(row, col);
      advanceInWord();
    },
    [isOpen, advanceInWord],
  );

  const backspace = useCallback(() => {
    if (completedRef.current) return;
    const { row, col } = activeRef.current;
    const cur = entriesRef.current[row][col];
    // In rebus mode, peel one letter off a multi-letter cell.
    if (rebusRef.current && cur.length > 1) {
      if (lockedRevealed(row, col)) return;
      const next = cur.slice(0, -1);
      writeCell(row, col, next);
      clearWrongAt(row, col);
      emitCells([{ row, col, value: next, revealed: false }], "delete");
      return;
    }
    if (cur && !lockedRevealed(row, col)) {
      clearAt(row, col);
      emitCells([{ row, col, value: "", revealed: false }], "delete");
      return;
    }
    // Empty (or locked) cell: step back within the word and clear that one.
    const clue = clueThrough(activeRef.current, directionRef.current);
    if (!clue) return;
    const cells = clueCells(clue);
    const i = cells.findIndex((p) => p.row === row && p.col === col);
    if (i > 0) {
      const prev = cells[i - 1];
      setActive(prev);
      if (lockedRevealed(prev.row, prev.col)) return;
      clearAt(prev.row, prev.col);
      emitCells([{ row: prev.row, col: prev.col, value: "", revealed: false }], "delete");
    } else if (i === 0 && getBackspacePrevWord()) {
      // At the word's first cell: hop to the previous clue's last cell and
      // clear it. Deliberately the raw previous clue — no skip-filled-clues
      // walk — since erasing backwards should track entry order, not hunt
      // for open words.
      const idx = orderedClues.findIndex(
        (c) => c.number === clue.number && c.direction === clue.direction,
      );
      if (idx > 0) {
        const prevClue = orderedClues[idx - 1];
        const prevCells = clueCells(prevClue);
        const last = prevCells[prevCells.length - 1];
        setRebus(false);
        setDirection(prevClue.direction);
        setActive(last);
        if (lockedRevealed(last.row, last.col)) return;
        clearAt(last.row, last.col);
        emitCells([{ row: last.row, col: last.col, value: "", revealed: false }], "delete");
      }
    }
  }, [clueThrough, orderedClues]);

  const deleteCell = useCallback(() => {
    if (completedRef.current) return;
    const { row, col } = activeRef.current;
    if (lockedRevealed(row, col)) return;
    clearAt(row, col);
    emitCells([{ row, col, value: "", revealed: false }], "delete");
  }, []);

  /** Space with the "space clears" setting on: blank the square and step to
   *  the word's next cell — like typing an eraser. Never skips filled cells
   *  (that would make them un-erasable) and never leaves the word. */
  const spaceClear = useCallback(() => {
    if (completedRef.current) return;
    const { row, col } = activeRef.current;
    if (!isOpen(row, col)) return;
    if (entriesRef.current[row][col] && !lockedRevealed(row, col)) {
      clearAt(row, col);
      emitCells([{ row, col, value: "", revealed: false }], "delete");
    }
    const clue = clueThrough(activeRef.current, directionRef.current);
    if (!clue) return;
    const cells = clueCells(clue);
    const i = cells.findIndex((p) => p.row === row && p.col === col);
    if (i >= 0 && i + 1 < cells.length) setActive(cells[i + 1]);
  }, [isOpen, clueThrough]);

  // ---- check / reveal -----------------------------------------------------

  const scopeCells = useCallback(
    (scope: RevealScope): Pos[] => {
      if (scope === "cell") return [activeRef.current];
      if (scope === "word") {
        const clue = clueThrough(activeRef.current, directionRef.current);
        return clue ? clueCells(clue) : [activeRef.current];
      }
      const all: Pos[] = [];
      for (let r = 0; r < height; r++)
        for (let c = 0; c < width; c++)
          if (isOpen(r, c)) all.push({ row: r, col: c });
      return all;
    },
    [clueThrough, width, height, isOpen],
  );

  /** `quiet` is for automatic sweeps (autocheck) — they mark cells but
   *  don't publish a CheckResult, so they never raise a toast. */
  const check = useCallback(
    (scope: RevealScope, opts?: { quiet?: boolean }) => {
      const cells = scopeCells(scope);
      const next = new Set(wrongRef.current);
      const marks: MarkCommitDelta[] = [];
      let wrongCount = 0;
      let blank = 0;
      for (const { row, col } of cells) {
        const entry = entriesRef.current[row][col];
        const sol = grid[row][col].solution;
        const k = keyOf(row, col);
        if (!entry) blank++;
        if (entry && sol && entry !== sol) {
          if (!next.has(k)) marks.push({ row, col, expect: entry, wrong: true });
          next.add(k);
          wrongCount++;
        } else {
          if (next.has(k)) marks.push({ row, col, expect: entry, wrong: false });
          next.delete(k);
        }
      }
      setWrong(next);
      if (marks.length > 0) coopRef.current?.onMarksCommitted?.({ marks });
      if (!opts?.quiet) {
        setLastCheck((prev) => ({ id: (prev?.id ?? 0) + 1, scope, wrong: wrongCount, blank }));
      }
    },
    [scopeCells, grid],
  );

  const reveal = useCallback(
    (scope: RevealScope) => {
      if (completedRef.current) return;
      const cells = scopeCells(scope);
      const g = entriesRef.current.map((row) => row.slice());
      const rev = new Set(revealedRef.current);
      const wr = new Set(wrongRef.current);
      const deltas: CellCommitDelta[] = [];
      for (const { row, col } of cells) {
        const sol = grid[row][col].solution;
        if (!sol) continue;
        // Leave cells the solver already answered correctly untouched — only
        // fill and flag the ones they hadn't got, so reveal marks just those.
        if (g[row][col] === sol) continue;
        g[row][col] = sol;
        rev.add(keyOf(row, col));
        wr.delete(keyOf(row, col));
        deltas.push({ row, col, value: sol, revealed: true });
      }
      setEntries(g);
      setRevealed(rev);
      setWrong(wr);
      emitCells(deltas, "reveal");
    },
    [scopeCells, grid],
  );

  const reset = useCallback(() => {
    setEntries(blank());
    setRevealed(new Set());
    setWrong(new Set());
    setActive(firstOpen);
    setDirection("across");
  }, [firstOpen]);

  /** Overwrites the current answers with a synced copy from elsewhere (e.g.
   *  another tab or device's newer progress) — validated the same way the
   *  initial load is, since it can equally predate a grid resize. */
  const loadExternal = useCallback(
    (nextEntries: string[][], revealedKeys: string[]) => {
      const valid =
        nextEntries.length === height && nextEntries.every((row) => row.length === width);
      setEntries(valid ? nextEntries : blank());
      setRevealed(new Set(revealedKeys));
      setWrong(new Set());
    },
    [height, width],
  );

  /** Write `text` across the active word's cells (used by the anagram helper). */
  const fillWord = useCallback(
    (text: string) => {
      if (completedRef.current) return;
      const clue = clueThrough(activeRef.current, directionRef.current);
      if (!clue) return;
      const letters = text.toUpperCase().replace(/[^A-Z]/g, "").split("");
      const g = entriesRef.current.map((row) => row.slice());
      const wr = new Set(wrongRef.current);
      const rev = new Set(revealedRef.current);
      const deltas: CellCommitDelta[] = [];
      clueCells(clue).forEach((p, i) => {
        if (i < letters.length) {
          if (lockedRevealed(p.row, p.col)) return;
          g[p.row][p.col] = letters[i];
          wr.delete(keyOf(p.row, p.col));
          rev.delete(keyOf(p.row, p.col));
          deltas.push({ row: p.row, col: p.col, value: letters[i], revealed: false });
        }
      });
      setEntries(g);
      setWrong(wr);
      setRevealed(rev);
      emitCells(deltas, "fill");
      for (const d of deltas) autocheckAt(d.row, d.col);
    },
    [clueThrough],
  );

  // ---- remote applies (co-op) ----------------------------------------------

  /** Apply already-merge-approved remote cell ops in one batch: one clone,
   *  one render, cursor untouched, no onCellsCommitted. Deliberately not
   *  gated on completedRef — that lock guards accidental *input*; the co-op
   *  layer stops calling this once the session is done. */
  const applyRemoteCells = useCallback(
    (ops: CellCommitDelta[]) => {
      const g = entriesRef.current.map((row) => row.slice());
      const rev = new Set(revealedRef.current);
      const wr = new Set(wrongRef.current);
      let any = false;
      for (const { row, col, value, revealed: isRev } of ops) {
        if (row < 0 || col < 0 || row >= height || col >= width) continue;
        any = true;
        g[row][col] = value;
        const k = keyOf(row, col);
        if (isRev) rev.add(k);
        else rev.delete(k);
        // A value change invalidates any standing wrong mark, same as solo.
        wr.delete(k);
      }
      if (!any) return;
      setEntries(g);
      setRevealed(rev);
      setWrong(wr);
    },
    [height, width],
  );

  /** Apply remote check verdicts (already expect-guarded by the co-op layer). */
  const applyRemoteMarks = useCallback(
    (marks: { row: number; col: number; wrong: boolean }[]) => {
      if (marks.length === 0) return;
      const wr = new Set(wrongRef.current);
      for (const { row, col, wrong: isWrong } of marks) {
        if (isWrong) wr.add(keyOf(row, col));
        else wr.delete(keyOf(row, col));
      }
      setWrong(wr);
    },
    [],
  );

  // Cryptic puzzles get the anagram helper instead of the rebus toggle. An
  // authored puzzle states it outright; otherwise infer from the source type.
  const isCryptic =
    puzzle.cryptic ?? (puzzle.source ? SOURCES[puzzle.source].type === "Cryptic" : false);

  // ---- completion ---------------------------------------------------------

  const completed = useMemo(() => {
    let hasSolution = false;
    for (let r = 0; r < height; r++)
      for (let c = 0; c < width; c++) {
        const sol = grid[r][c].solution;
        if (!sol) continue;
        hasSolution = true;
        if (entries[r][c] !== sol) return false;
      }
    // A puzzle with no solution data anywhere (e.g. a Guardian Prize
    // crossword fetched before its embargo lifts) has nothing to check
    // against — don't call that "complete" on load.
    return hasSolution;
  }, [entries, grid, width, height]);

  useEffect(() => {
    completedRef.current = completed;
  }, [completed]);

  // ---- key handling -------------------------------------------------------

  const handleKeyDown = useCallback(
    (e: KeyboardEvent) => {
      const k = e.key;
      // Check / reveal shortcuts (matching the Seattle Times bindings):
      //   Ctrl+B/R/G reveal box/word/grid; Ctrl+X/C/E check box/word/grid.
      if (e.ctrlKey && !e.metaKey && !e.altKey) {
        // The reveal bindings go with the Reveal button: hidden in Settings,
        // they're left to the browser rather than giving an answer away.
        const combos: Record<string, () => void> = {
          ...(getShowReveal() && {
            b: () => reveal("cell"),
            r: () => reveal("word"),
            g: () => reveal("puzzle"),
          }),
          x: () => check("cell"),
          c: () => check("word"),
          e: () => check("puzzle"),
        };
        const act = combos[k.toLowerCase()];
        if (act) {
          e.preventDefault();
          act();
        }
        return;
      }
      if (k === "ArrowLeft") {
        e.preventDefault();
        if (directionRef.current !== "across") setDirection("across");
        else step(0, -1);
      } else if (k === "ArrowRight") {
        e.preventDefault();
        if (directionRef.current !== "across") setDirection("across");
        else step(0, 1);
      } else if (k === "ArrowUp") {
        e.preventDefault();
        if (directionRef.current !== "down") setDirection("down");
        else step(-1, 0);
      } else if (k === "ArrowDown") {
        e.preventDefault();
        if (directionRef.current !== "down") setDirection("down");
        else step(1, 0);
      } else if (k === "Backspace") {
        e.preventDefault();
        backspace();
      } else if (k === "Delete") {
        e.preventDefault();
        deleteCell();
      } else if (k === "Tab") {
        e.preventDefault();
        moveToClue(e.shiftKey ? -1 : 1);
      } else if (k === " ") {
        e.preventDefault();
        if (getSpaceClears()) spaceClear();
        else toggleDirection();
      } else if (k === "Enter") {
        e.preventDefault();
        toggleDirection();
      } else if (/^[a-zA-Z]$/.test(k)) {
        e.preventDefault();
        typeLetter(k);
      }
    },
    [step, backspace, deleteCell, moveToClue, toggleDirection, spaceClear, typeLetter, check, reveal],
  );

  return {
    // state (for rendering)
    entries,
    active,
    direction,
    activeClue,
    revealed,
    wrong,
    highlighted,
    linked,
    linkedNumbers,
    rebus,
    completed,
    openCells,
    isCryptic,
    lastCheck,
    // derived helpers
    clueAt,
    solutionAt,
    // actions
    selectCell,
    selectClue,
    moveTo,
    toggleDirection,
    setDirection,
    toggleRebus,
    moveToClue,
    typeLetter,
    backspace,
    handleKeyDown,
    check,
    reveal,
    reset,
    fillWord,
    loadExternal,
    applyRemoteCells,
    applyRemoteMarks,
  };
}

export type Crossword = ReturnType<typeof useCrossword>;
