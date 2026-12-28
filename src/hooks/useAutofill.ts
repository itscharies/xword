import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import type { Cell } from "../types.ts";
import { slotCells, type WordStart } from "../lib/numbering.ts";
import type {
  FillRequest,
  FillResponse,
  FillSolution,
  SlotSpec,
  WorkerRequest,
} from "../lib/autofill.ts";

// Stop after this many fills: nobody cycles further than this, and on easy
// grids an uncapped enumeration would pile up options without end. It's the
// search's only limit — until it has fills to show it never gives up: it
// runs until it has covered every combination (a definitive "no fill"), the
// author cancels, or an edit invalidates it.
const SOLUTION_CAP = 200;

const keyOf = (r: number, c: number) => `${r},${c}`;

/** The grid as the fill sees it: per row, each cell's letters ("" when
 *  empty) or "#" for a square that isn't part of the puzzle. */
type GridSnapshot = string[][];

const snapshotOf = (grid: Cell[][]): GridSnapshot =>
  grid.map((row) => row.map((c) => (c.black || c.void ? "#" : (c.solution ?? ""))));

/** The squares filled in between two snapshots, as cellKey -> letters — or
 *  null if anything else changed (a letter erased or replaced, a black square
 *  moved, the grid resized): edits that fills found for `prev` can't survive. */
function lettersAdded(
  prev: GridSnapshot,
  next: GridSnapshot,
): Map<string, string> | null {
  if (prev.length !== next.length) return null;
  const added = new Map<string, string>();
  for (let r = 0; r < next.length; r++) {
    if (prev[r].length !== next[r].length) return null;
    for (let c = 0; c < next[r].length; c++) {
      const was = prev[r][c];
      const now = next[r][c];
      if (was === now) continue;
      if (was !== "" || now === "#") return null;
      added.set(keyOf(r, c), now);
    }
  }
  return added;
}

/** A fill's identity, whatever order its cells arrived in. */
const signatureOf = (fill: FillSolution) =>
  Object.keys(fill)
    .sort()
    .map((k) => k + fill[k])
    .join(" ");

export interface AutofillDeps {
  numbered: Cell[][];
  orderedStarts: WordStart[];
  /** The word under the cursor when the search starts: it's filled first, so
   *  the options each try a different word there and branch out from it. */
  activeSlot?: WordStart;
  gridRef: React.MutableRefObject<Cell[][]>;
  setGrid: (g: Cell[][]) => void;
}

/**
 * Background "fill it in for me" for the builder: ships the current slots to
 * a worker that searches the word list for complete fills. Options stream in
 * as the search finds them and are held as a ghost proposal (letters overlaid
 * on the grid) the author can cycle through and accept — even while the
 * search is still adding more.
 *
 * Typing a letter doesn't throw the proposal away: the options that agree
 * with it are kept (the shown one stays put if it's among them), the ones
 * that don't are dropped, and a search that was still running starts over
 * against the new letters. Any other edit — erasing or changing a letter,
 * moving a black square — invalidates everything, as the fills were found
 * for a grid that no longer exists.
 */
export function useAutofill({
  numbered,
  orderedStarts,
  activeSlot,
  gridRef,
  setGrid,
}: AutofillDeps) {
  const [status, setStatus] = useState<"idle" | "running" | "done">("idle");
  const [options, setOptions] = useState<FillSolution[]>([]);
  const [index, setIndex] = useState(0);
  const [nodes, setNodes] = useState(0);
  const [exhausted, setExhausted] = useState(false);
  const [error, setError] = useState<string | null>(null);
  // Per cell, how many of the found fills use each letter there. The grid
  // badges a ghost square the options disagree on with the shown letter's
  // share of the fills ("3/8"); squares every fill agrees on get no badge.
  const [variants, setVariants] = useState<Map<string, Map<string, number>>>(
    new Map(),
  );

  const workerRef = useRef<Worker | null>(null);
  const runIdRef = useRef(0);
  const statusRef = useRef(status);
  statusRef.current = status;
  const optionsRef = useRef(options);
  optionsRef.current = options;
  const indexRef = useRef(index);
  indexRef.current = index;
  // The grid the current options were found for (and filtered down to).
  const baseRef = useRef<GridSnapshot | null>(null);
  // Signatures of the options held, so a restarted search re-finding a fill
  // that survived the edit doesn't list it twice.
  const seenRef = useRef(new Set<string>());
  // Mutable tallies behind `variants`, snapshotted into state per solution —
  // O(cells) per streamed solution either way.
  const countsRef = useRef(new Map<string, Map<string, number>>());

  const clearVariants = useCallback(() => {
    countsRef.current = new Map();
    setVariants(new Map());
  }, []);

  /** Replace the options held (and everything derived from them). */
  const setHeld = useCallback((fills: FillSolution[], at: number) => {
    const tallies = new Map<string, Map<string, number>>();
    for (const fill of fills) {
      for (const [k, letter] of Object.entries(fill)) {
        let per = tallies.get(k);
        if (!per) tallies.set(k, (per = new Map()));
        per.set(letter, (per.get(letter) ?? 0) + 1);
      }
    }
    countsRef.current = tallies;
    setVariants(new Map([...tallies].map(([k, per]) => [k, new Map(per)])));
    seenRef.current = new Set(fills.map(signatureOf));
    setOptions(fills);
    setIndex(at);
  }, []);

  const ensureWorker = () => {
    if (!workerRef.current) {
      const w = new Worker(new URL("../workers/fill.worker.ts", import.meta.url), {
        type: "module",
      });
      w.onmessage = (e: MessageEvent<FillResponse>) => {
        const msg = e.data;
        if (msg.runId !== runIdRef.current) return; // stale run
        if (msg.type === "progress") {
          setNodes(msg.nodes);
        } else if (msg.type === "solution") {
          const sig = signatureOf(msg.solution);
          if (seenRef.current.has(sig)) return;
          seenRef.current.add(sig);
          for (const [k, letter] of Object.entries(msg.solution)) {
            let per = countsRef.current.get(k);
            if (!per) countsRef.current.set(k, (per = new Map()));
            per.set(letter, (per.get(letter) ?? 0) + 1);
          }
          setVariants(
            new Map(
              [...countsRef.current].map(([k, per]) => [k, new Map(per)]),
            ),
          );
          // Append without touching index: the author may be mid-cycle.
          setOptions((prev) => [...prev, msg.solution]);
          setNodes(msg.nodes);
        } else if (msg.type === "done") {
          setExhausted(msg.exhausted);
          setNodes(msg.nodes);
          setStatus("done");
        } else {
          setError(msg.message);
          setStatus("done");
        }
      };
      workerRef.current = w;
    }
    return workerRef.current;
  };
  useEffect(() => () => workerRef.current?.terminate(), []);

  // Anything for the fill to do? (An empty square that's part of a word.)
  const canStart = useMemo(
    () =>
      orderedStarts.some((s) =>
        slotCells(s).some((p) => !numbered[p.row][p.col].solution),
      ),
    [orderedStarts, numbered],
  );

  /** Start a search against the current grid, holding on to `kept` — fills
   *  from the previous search that still fit it. */
  const launch = (kept: FillSolution[], keptIndex: number) => {
    const slots: SlotSpec[] = orderedStarts.map((s) => ({
      cells: slotCells(s).map((p) => ({
        key: keyOf(p.row, p.col),
        letters: numbered[p.row][p.col].solution ?? "",
      })),
      // A fully-typed selection carries no preference — there's nothing to
      // enumerate there and the worker ignores closed slots anyway.
      ...(activeSlot &&
      s.row === activeSlot.row &&
      s.col === activeSlot.col &&
      s.direction === activeSlot.direction
        ? { preferred: true }
        : {}),
    }));
    runIdRef.current++;
    baseRef.current = snapshotOf(numbered);
    setStatus("running");
    setHeld(kept, keptIndex);
    setNodes(0);
    setError(null);
    setExhausted(false);
    const req: FillRequest = {
      type: "fill",
      runId: runIdRef.current,
      wordlistUrl: import.meta.env.BASE_URL + "wordlist.txt",
      slots,
      maxSolutions: SOLUTION_CAP - kept.length,
      seed: Math.floor(Math.random() * 0x7fffffff),
    };
    ensureWorker().postMessage(req);
  };
  const launchRef = useRef(launch);
  launchRef.current = launch;

  const start = useCallback(() => launchRef.current([], 0), []);

  // Cancels a running search and drops any proposal (also the Cancel button).
  const dismiss = useCallback(() => {
    runIdRef.current++; // anything still in flight is stale now
    const cancel: WorkerRequest = { type: "cancel" };
    workerRef.current?.postMessage(cancel);
    setStatus("idle");
    setOptions([]);
    setIndex(0);
    setError(null);
    clearVariants();
    seenRef.current = new Set();
    baseRef.current = null;
  }, [clearVariants]);

  const cycle = useCallback(
    (delta: number) =>
      setIndex((i) =>
        options.length ? (i + delta + options.length) % options.length : 0,
      ),
    [options.length],
  );

  // The squares of the word selected right now. Every option is a fill of
  // the whole grid, so taking just this word from one still leaves the rest
  // of the grid fillable.
  const wordKeys = useMemo(
    () =>
      activeSlot
        ? new Set(slotCells(activeSlot).map((p) => keyOf(p.row, p.col)))
        : null,
    [activeSlot],
  );

  // Set by "accept word": the next grid edit restarts the search whether or
  // not one was running.
  const researchRef = useRef(false);

  // Write the displayed proposal into the grid for real — all of it, or
  // ("word") only its letters for the selected word.
  const accept = useCallback((scope: "grid" | "word" = "grid") => {
    const fill = options[index];
    if (!fill) return;
    const only = scope === "word" ? wordKeys : null;
    if (scope === "word" && !only) return;
    const g = gridRef.current.map((row) => row.map((c) => ({ ...c })));
    for (const [k, letter] of Object.entries(fill)) {
      if (only && !only.has(k)) continue;
      const [r, c] = k.split(",").map(Number);
      const cell = g[r]?.[c];
      if (cell && !cell.black && !cell.solution) cell.solution = letter;
    }
    // Taking one word is an edit like typing it: leave the run alive and let
    // the edit effect below keep the fills that agree with the new letters
    // (the shown one among them) — and search again from the grid with that
    // word in it, even if the last search had finished: its fills were
    // spread over every word that could go there, so few of them survive.
    if (only) {
      researchRef.current = true;
      setGrid(g);
      return;
    }
    // Accepting mid-search: stop the worker before its next solution lands.
    runIdRef.current++;
    const cancel: WorkerRequest = { type: "cancel" };
    workerRef.current?.postMessage(cancel);
    // Reset before the grid change lands so the edit-invalidation effect
    // below sees an idle state and leaves it alone.
    setStatus("idle");
    setOptions([]);
    setIndex(0);
    clearVariants();
    setGrid(g);
  }, [options, index, wordKeys, gridRef, setGrid, clearVariants]);

  // Grid edits: keep what still fits, drop the rest (skip the mount-time run).
  const mounted = useRef(false);
  useEffect(() => {
    if (!mounted.current) {
      mounted.current = true;
      return;
    }
    if (statusRef.current === "idle") return;
    const next = snapshotOf(numbered);
    const added = baseRef.current && lettersAdded(baseRef.current, next);
    if (!added) {
      dismiss();
      return;
    }
    baseRef.current = next;
    if (added.size === 0) return; // circles, shading, bars: nothing to the fill

    // A fill survives if it had the same letter in every square just typed
    // (a square it doesn't cover isn't part of any word). Survivors shed
    // those squares: they're the grid's now, not the fill's.
    const options = optionsRef.current;
    const fits = (fill: FillSolution) => {
      for (const [k, letters] of added)
        if (fill[k] !== undefined && fill[k] !== letters) return false;
      return true;
    };
    const kept: FillSolution[] = [];
    // The shown option keeps its place; if it's gone, the next survivor
    // after it shows instead (or the last, if there's none after).
    let keptIndex = -1;
    options.forEach((fill, i) => {
      if (!fits(fill)) return;
      if (keptIndex < 0 && i >= indexRef.current) keptIndex = kept.length;
      kept.push(
        Object.fromEntries(Object.entries(fill).filter(([k]) => !added.has(k))),
      );
    });

    if (keptIndex < 0) keptIndex = Math.max(0, kept.length - 1);

    const wasRunning = statusRef.current === "running";
    const research = researchRef.current;
    researchRef.current = false;
    if ((wasRunning || research) && canStart && kept.length < SOLUTION_CAP) {
      // The search in flight is looking for fills of the old grid: start it
      // over against the new letters, holding on to the survivors.
      launchRef.current(kept, keptIndex);
    } else if (kept.length && canStart) {
      if (wasRunning) {
        runIdRef.current++;
        workerRef.current?.postMessage({ type: "cancel" } satisfies WorkerRequest);
        setStatus("done");
      }
      setHeld(kept, keptIndex);
    } else {
      // Nothing fits any more (or nothing is left to fill).
      dismiss();
    }
  }, [numbered, canStart, setHeld, dismiss]);

  // The displayed option as a cellKey -> letter map for the ghost overlay
  // (shown as soon as the first fill streams in, even mid-search).
  const proposal = useMemo<Map<string, string> | null>(() => {
    const fill = options[index];
    return fill ? new Map(Object.entries(fill)) : null;
  }, [options, index]);

  // The shown option has letters to give the selected word.
  const canAcceptWord = useMemo(
    () => !!proposal && !!wordKeys && [...wordKeys].some((k) => proposal.has(k)),
    [proposal, wordKeys],
  );

  return {
    status,
    count: options.length,
    canAcceptWord,
    index,
    nodes,
    exhausted,
    error,
    proposal,
    variants,
    canStart,
    start,
    dismiss,
    cycle,
    accept,
  };
}

export type Autofill = ReturnType<typeof useAutofill>;
