import { useMemo } from "react";
import { LinkIcon } from "./icons.tsx";
import { clueMarkdownToHtml } from "../lib/clueFormat.ts";
import type { Cell, Clue, Direction } from "../types.ts";
import { ClueList, type ClueListModel } from "./ClueList.tsx";
import type { Builder } from "../hooks/useBuilder.ts";
import { slotKey, enumerationOf } from "../hooks/useBuilder.ts";
import { readWord, type WordStart } from "../lib/numbering.ts";

const dirShort = (d: Direction) => (d === "across" ? "A" : "D");

/** Manage the cross-references on the active clue: chips to remove, a dropdown
 *  to add a link to any other clue. */
function LinkEditor({
  b,
  sourceKey,
  byKey,
  all,
}: {
  b: Builder;
  sourceKey: string;
  byKey: Map<string, WordStart>;
  all: WordStart[];
}) {
  const linkedKeys = b.links.get(sourceKey) ?? [];
  const available = all.filter(
    (t) => slotKey(t) !== sourceKey && !linkedKeys.includes(slotKey(t)),
  );
  return (
    <div className="clue-links" onClick={(e) => e.stopPropagation()}>
      <span className="clue-links-label" role="img" aria-label="Links" title="Links">
        <LinkIcon />
      </span>
      {linkedKeys.map((k) => {
        const t = byKey.get(k);
        return (
          <button
            key={k}
            className="link-chip"
            onClick={() => b.unlinkClue(sourceKey, k)}
            title="Remove link"
          >
            {t ? `${t.number}${dirShort(t.direction)}` : "?"} ×
          </button>
        );
      })}
      <select
        className="text-input compact"
        value=""
        onChange={(e) => e.target.value && b.linkClue(sourceKey, e.target.value)}
      >
        <option value="">+ link…</option>
        {available.map((t) => (
          <option key={slotKey(t)} value={slotKey(t)}>
            {t.number}
            {dirShort(t.direction)}
            {readWord(b.grid, t) ? ` ${wordPattern(b.grid, t)}` : ""}
          </option>
        ))}
      </select>
    </div>
  );
}

/** The link editor for one clue on its own (the mobile clue bar). */
export function ClueLinks({ b, sourceKey }: { b: Builder; sourceKey: string }) {
  const all = [...b.acrossStarts, ...b.downStarts];
  const byKey = new Map(all.map((s) => [slotKey(s), s]));
  return <LinkEditor b={b} sourceKey={sourceKey} byKey={byKey} all={all} />;
}

/** One word's squares as they stand, a dot for each still blank — so the
 *  letters line up with their places in the grid ("·A··E"). */
function wordPattern(grid: Cell[][], s: Omit<WordStart, "number">): string {
  let out = "";
  for (let i = 0; i < s.len; i++) {
    const r = s.direction === "down" ? s.row + i : s.row;
    const c = s.direction === "across" ? s.col + i : s.col;
    out += grid[r][c].solution || "·";
  }
  return out;
}

/** The editor's clue columns: the solver's own list (ClueList), fed from the
 *  builder — each word with its clue so far and its letters underneath.
 *  Clues are written in the bar above the grid, one word at a time. */
export function BuilderClues({ b }: { b: Builder }) {
  const { grid, acrossStarts, downStarts, clueText, activeSlot, activeLinks, slotAt, selectSlot } = b;

  const clues = useMemo(() => {
    const toClue = (s: WordStart): Clue => ({
      number: s.number,
      clue: clueMarkdownToHtml(clueText.get(slotKey(s)) ?? ""),
      answer: readWord(grid, s),
      row: s.row,
      col: s.col,
      len: s.len,
      enumeration: enumerationOf(grid, s),
    });
    return { across: acrossStarts.map(toClue), down: downStarts.map(toClue) };
  }, [grid, acrossStarts, downStarts, clueText]);

  const model = useMemo<ClueListModel>(() => {
    const dirClue = (s: WordStart | undefined) => {
      const clue = s && clues[s.direction].find((c) => c.number === s.number);
      return s && clue ? { ...clue, direction: s.direction } : undefined;
    };
    const linked = { across: new Set<number>(), down: new Set<number>() };
    for (const s of [...acrossStarts, ...downStarts])
      if (activeLinks.includes(slotKey(s))) linked[s.direction].add(s.number);
    return {
      active: b.active,
      activeClue: dirClue(activeSlot),
      clueAt: (r, c, dir) => dirClue(slotAt(r, c, dir)),
      linkedNumbers: linked,
      // Never "done": the solver strikes a filled clue through, but here a
      // filled word may still be waiting for its clue.
      entries: grid.map((row) => row.map(() => "")),
      selectClue: (c) =>
        selectSlot({ number: c.number, row: c.row, col: c.col, len: c.len, direction: c.direction }),
    };
  }, [clues, grid, acrossStarts, downStarts, activeLinks, activeSlot, b.active, slotAt, selectSlot]);

  return (
    <ClueList
      puzzle={{ clues }}
      xw={model}
      emptyLabel="No clue yet"
      preview={(clue, direction) => wordPattern(grid, { ...clue, direction })}
    />
  );
}
