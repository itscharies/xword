import { useMemo } from "react";
import { MultiSelect } from "./Select.tsx";
import { LinkIcon } from "./icons.tsx";
import { clueMarkdownToHtml } from "../lib/clueFormat.ts";
import type { Cell, Clue, Direction } from "../types.ts";
import { ClueList, type ClueListModel } from "./ClueList.tsx";
import type { Builder } from "../hooks/useBuilder.ts";
import { slotKey, enumerationOf } from "../hooks/useBuilder.ts";
import { readWord, type WordStart } from "../lib/numbering.ts";

const dirShort = (d: Direction) => (d === "across" ? "A" : "D");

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

/** The clue bar's link button: a dropdown of every other clue, the linked
 *  ones checked — pick one to link it ("See 5-Down"), again to unlink. The
 *  button carries the number of links once there are any. */
export function ClueLinkMenu({ b, sourceKey }: { b: Builder; sourceKey: string }) {
  const linked = b.links.get(sourceKey) ?? [];
  const options = [...b.acrossStarts, ...b.downStarts]
    .filter((t) => slotKey(t) !== sourceKey)
    .map((t) => ({
      value: slotKey(t),
      label:
        `${t.number}${dirShort(t.direction)}` +
        (readWord(b.grid, t) ? ` ${wordPattern(b.grid, t)}` : ""),
    }));
  return (
    <MultiSelect
      className="builder-bar-links"
      triggerClassName={`builder-bar-link ${linked.length ? "on" : ""}`}
      label="Linked clues"
      values={linked}
      options={options}
      onToggle={(key, on) => (on ? b.linkClue(sourceKey, key) : b.unlinkClue(sourceKey, key))}
    >
      <LinkIcon />
      {linked.length > 0 && <span>{linked.length}</span>}
    </MultiSelect>
  );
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
