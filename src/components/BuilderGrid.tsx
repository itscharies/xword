import { useEffect, useRef, useState } from "react";
import type { Builder } from "../hooks/useBuilder.ts";

const keyOf = (r: number, c: number) => `${r},${c}`;

/** How long a finger rests on a square before it starts a multi-select. */
const LONG_PRESS_MS = 350;
/** Movement (px) that makes a resting finger a swipe, not a press. */
const PRESS_SLOP = 10;

interface Rect {
  left: number;
  top: number;
  width: number;
  height: number;
}

/**
 * Grid renderer for the builder. Every cell is interactive (black squares stay
 * clickable so they can be toggled back). Paint mode click/drag-paints with
 * the current brush (black squares, circles, shading, bars) with a crosshair
 * cursor; fill mode selects cells — click, shift-click
 * to multi-select, or drag a marquee (shift-drag extends). With a finger, a
 * tap selects and a long press starts the multi-select: hold, then drag for a
 * block, or lift to add (or remove) that one square. Reuses the solver's
 * `.grid`/`.cell` classes.
 */
export function BuilderGrid({ b }: { b: Builder }) {
  const { grid, width, height, mode } = b;
  const containerRef = useRef<HTMLDivElement>(null);

  // Paint-mode drag: set each cell dragged over to the first cell's target
  // value (on if the brush wasn't down there, off if it was).
  const painting = useRef(false);
  const paintBlack = useRef(false);
  // Last cell a drag visited (either mode) — dedupes the pointermove stream
  // and anchors gap-filling between paint strokes' move events.
  const lastCell = useRef<{ r: number; c: number } | null>(null);

  // Fill-mode marquee: track the drag origin, whether it became a drag, and the
  // shift state at press. Preview cells + rectangle are component state so they
  // render live; the preview ref is read on release to commit the selection.
  const dragging = useRef(false);
  const start = useRef<{ r: number; c: number } | null>(null);
  const moved = useRef(false);
  // How this marquee affects the selection, decided at drag start: plain drag
  // replaces; shift-drag adds, or removes when it started on a selected cell.
  const dragOp = useRef<"replace" | "add" | "remove">("replace");
  const previewRef = useRef<Set<string> | null>(null);
  const [preview, setPreview] = useState<Set<string> | null>(null);
  const [rect, setRect] = useState<Rect | null>(null);
  // Touch, fill mode: the pending long press (its timer and where the finger
  // came down), which becomes a marquee when it fires.
  const pressTimer = useRef<number | null>(null);
  const pressAt = useRef<{ x: number; y: number } | null>(null);
  const clearPress = () => {
    if (pressTimer.current !== null) window.clearTimeout(pressTimer.current);
    pressTimer.current = null;
    pressAt.current = null;
  };
  useEffect(() => clearPress, []);

  // A finger that came down on a square belongs to the grid until it lifts —
  // a tap, a stroke, or a long press that may become a marquee. iOS doesn't
  // reliably leave the page still on touch-action alone, and once a scroll
  // has started it can't be refused, so every touchmove of the gesture is
  // refused here from the first — which takes a non-passive listener, and
  // React's onTouchMove is passive.
  const touchHeld = useRef(false);
  useEffect(() => {
    const el = containerRef.current;
    if (!el) return;
    const hold = (e: TouchEvent) => {
      if (touchHeld.current && e.cancelable) e.preventDefault();
    };
    const lift = () => {
      touchHeld.current = false;
    };
    el.addEventListener("touchmove", hold, { passive: false });
    el.addEventListener("touchend", lift);
    el.addEventListener("touchcancel", lift);
    return () => {
      el.removeEventListener("touchmove", hold);
      el.removeEventListener("touchend", lift);
      el.removeEventListener("touchcancel", lift);
    };
  }, []);

  const cellsBetween = (
    a: { r: number; c: number },
    z: { r: number; c: number },
  ) => {
    const cells: Array<{ row: number; col: number }> = [];
    for (let r = Math.min(a.r, z.r); r <= Math.max(a.r, z.r); r++)
      for (let c = Math.min(a.c, z.c); c <= Math.max(a.c, z.c); c++)
        cells.push({ row: r, col: c });
    return cells;
  };

  // Cell-aligned rectangle (union of the two cells' boxes), relative to grid.
  const rectBetween = (
    a: { r: number; c: number },
    z: { r: number; c: number },
  ): Rect | null => {
    const el = containerRef.current;
    if (!el) return null;
    const q = (r: number, c: number) =>
      el.querySelector<HTMLElement>(`[data-r="${r}"][data-c="${c}"]`);
    const A = q(a.r, a.c);
    const Z = q(z.r, z.c);
    if (!A || !Z) return null;
    const cr = el.getBoundingClientRect();
    // Absolute children are positioned from the padding box, i.e. inside the
    // grid's border — offset the origin by the border width or the rectangle
    // sits shifted by a few px and overshoots on the far edges.
    const cs = getComputedStyle(el);
    const originX = cr.left + (parseFloat(cs.borderLeftWidth) || 0);
    const originY = cr.top + (parseFloat(cs.borderTopWidth) || 0);
    const ar = A.getBoundingClientRect();
    const zr = Z.getBoundingClientRect();
    const left = Math.min(ar.left, zr.left) - originX;
    const top = Math.min(ar.top, zr.top) - originY;
    return {
      left,
      top,
      width: Math.max(ar.right, zr.right) - originX - left,
      height: Math.max(ar.bottom, zr.bottom) - originY - top,
    };
  };

  const onCellDown = (r: number, c: number, e: React.PointerEvent) => {
    // A touch captures its pointer to the square it lands on, which makes
    // the browser report the finger as having left the grid the moment it
    // crosses that square's edge — ending the stroke or marquee after one
    // cell. Let go of the capture so a finger drag tracks like a mouse drag.
    const el = e.target as Element;
    if (el.hasPointerCapture?.(e.pointerId)) el.releasePointerCapture(e.pointerId);
    lastCell.current = { r, c };
    if (e.pointerType === "touch") touchHeld.current = true;
    if (mode === "paint") {
      painting.current = true;
      paintBlack.current = !b.isPainted(r, c);
      b.paint(r, c, paintBlack.current);
      return;
    }
    moved.current = false;
    start.current = { r, c };
    previewRef.current = null;
    setPreview(null);
    setRect(null);
    if (e.pointerType === "touch") {
      // A finger: a tap unless it rests long enough to start a multi-select,
      // which then builds on the selection — the way shift does for a mouse.
      clearPress();
      dragging.current = false;
      dragOp.current = b.selected.has(keyOf(r, c)) ? "remove" : "add";
      pressAt.current = { x: e.clientX, y: e.clientY };
      const pointerId = e.pointerId;
      pressTimer.current = window.setTimeout(() => {
        pressTimer.current = null;
        if (!start.current) return;
        dragging.current = true;
        // From here every move of this finger comes to the grid, wherever
        // it wanders — so the drag can't be dropped by crossing a square's
        // edge or the grid's.
        try {
          containerRef.current?.setPointerCapture(pointerId);
        } catch {
          // The finger already lifted; the release handler has it.
        }
        const set = new Set<string>();
        if (!grid[r][c].black) set.add(keyOf(r, c));
        previewRef.current = set;
        setPreview(set);
        setRect(rectBetween(start.current, start.current));
        navigator.vibrate?.(10);
      }, LONG_PRESS_MS);
      return;
    }
    // Mouse: start a possible marquee; resolve to click vs drag on release.
    dragging.current = true;
    dragOp.current = !e.shiftKey
      ? "replace"
      : b.selected.has(keyOf(r, c))
        ? "remove"
        : "add";
  };

  // Drags track the pointer by hit-testing its coordinates on each move, not
  // with per-cell pointerenter: a touch pointerdown implicitly captures the
  // pointer to the first cell, so enter events never fire on its neighbours
  // and drag-painting on a phone was impossible. Coordinates behave the same
  // for mouse and finger.
  const cellAt = (e: React.PointerEvent) => {
    const hit = document
      .elementFromPoint(e.clientX, e.clientY)
      ?.closest<HTMLElement>("[data-r]");
    if (!hit || !containerRef.current?.contains(hit)) return null;
    return { r: Number(hit.dataset.r), c: Number(hit.dataset.c) };
  };

  const onPointerMove = (e: React.PointerEvent) => {
    // A finger that wanders before the long press fires was a swipe.
    if (pressTimer.current !== null && pressAt.current) {
      const far =
        Math.hypot(e.clientX - pressAt.current.x, e.clientY - pressAt.current.y) > PRESS_SLOP;
      if (far) {
        clearPress();
        start.current = null;
      }
      return;
    }
    if (mode === "paint" ? !painting.current : !dragging.current) return;
    const p = cellAt(e);
    if (!p || (lastCell.current?.r === p.r && lastCell.current?.c === p.c))
      return;
    if (mode === "paint") {
      // Paint the whole path from the previous cell: a quick stroke can skip
      // squares between move events, which would leave gaps in the line.
      const from = lastCell.current ?? p;
      const steps = Math.max(Math.abs(p.r - from.r), Math.abs(p.c - from.c), 1);
      for (let i = 1; i <= steps; i++) {
        b.paint(
          from.r + Math.round(((p.r - from.r) * i) / steps),
          from.c + Math.round(((p.c - from.c) * i) / steps),
          paintBlack.current,
        );
      }
    } else if (start.current) {
      moved.current = true;
      const set = new Set<string>();
      for (const q of cellsBetween(start.current, p)) {
        if (!grid[q.row][q.col].black) set.add(keyOf(q.row, q.col));
      }
      previewRef.current = set;
      setPreview(set);
      setRect(rectBetween(start.current, p));
    }
    lastCell.current = p;
  };

  const endDrag = (e: React.PointerEvent) => {
    lastCell.current = null;
    if (mode === "paint") {
      painting.current = false;
      return;
    }
    if (pressTimer.current !== null && start.current) {
      // Lifted before the long press fired: a tap.
      clearPress();
      b.selectCell(start.current.r, start.current.c);
      start.current = null;
      return;
    }
    if (!dragging.current || !start.current) return;
    dragging.current = false;
    // A long press commits what it shows even if the finger never moved.
    if (previewRef.current && (moved.current || e.pointerType === "touch")) {
      const cells = [...previewRef.current].map((k) => {
        const [r, c] = k.split(",").map(Number);
        return { row: r, col: c };
      });
      b.selectCells(cells, dragOp.current);
    } else {
      b.selectCell(start.current.r, start.current.c, e.shiftKey);
    }
    start.current = null;
    previewRef.current = null;
    setPreview(null);
    setRect(null);
  };

  // The browser reclaimed the gesture (fill-mode drags stay scrollable on
  // touch — only paint mode sets touch-action: none). Abort outright: the
  // start of a page scroll must not count as a tap on its starting cell.
  const cancelDrag = () => {
    clearPress();
    lastCell.current = null;
    painting.current = false;
    dragging.current = false;
    start.current = null;
    previewRef.current = null;
    setPreview(null);
    setRect(null);
  };

  // Cells shown selected: the committed selection, adjusted by any live marquee
  // preview according to the drag op (replace shows just the block; add unions;
  // remove subtracts, so dragged-over cells visibly de-highlight).
  let selDisplay: Set<string>;
  if (preview) {
    if (dragOp.current === "replace") selDisplay = new Set(preview);
    else {
      selDisplay = new Set(b.selected);
      for (const k of preview)
        dragOp.current === "remove" ? selDisplay.delete(k) : selDisplay.add(k);
    }
  } else {
    selDisplay = new Set(b.selected);
  }

  return (
    <div
      ref={containerRef}
      className={`grid builder-grid ${mode === "paint" ? "paint-mode" : ""}`}
      style={
        {
          "--cols": width,
          "--rows": height,
        } as React.CSSProperties
      }
      role="grid"
      aria-label="Crossword builder grid"
      onPointerMove={onPointerMove}
      onPointerUp={endDrag}
      onPointerLeave={endDrag}
      onPointerCancel={cancelDrag}
      // A long press is ours, not the browser's menu.
      onContextMenu={(e) => e.preventDefault()}
    >
      {grid.map((row, r) =>
        row.map((cell, c) => {
          const k = keyOf(r, c);
          const showSel = mode === "fill";
          // In multi-select (or mid-marquee) only the selection is highlighted —
          // the active cell + across/down word + linked highlights step aside.
          const multi = selDisplay.size > 0;
          const isActive =
            showSel && !multi && b.active.row === r && b.active.col === c;
          const isSelected = showSel && selDisplay.has(k);
          const inWord = !multi && b.highlighted.has(k);
          const isLinked = !multi && b.linkedCells.has(k);
          const entry = cell.solution ?? "";
          // A pending autofill proposal paints its letter as a ghost. Squares
          // the found fills disagree on are badged with the shown letter's
          // share of the fills, e.g. "3/8".
          const ghost =
            !entry && !cell.black ? b.autofill.proposal?.get(k) : undefined;
          const tallies = ghost ? b.autofill.variants.get(k) : undefined;
          const share =
            ghost && tallies && tallies.size > 1
              ? `${tallies.get(ghost) ?? 0}/${b.autofill.count}`
              : null;
          const afterBar = c > 0 && !!row[c - 1].barRight;
          const cls = [
            "cell",
            cell.black ? "black" : "",
            cell.shaded ? "shaded" : "",
            b.unknownCells.has(k) ? "unknown" : "",
            b.shortSlotCells.has(k) ? "short-slot" : "",
            isActive
              ? "active"
              : isSelected
                ? "selected"
                : inWord
                  ? "word"
                  : isLinked
                    ? "linked"
                    : "",
            isActive && b.rebus ? "rebus-sel" : "",
            entry.length > 1 ? "multi" : "",
            cell.barRight ? "bar-r" : "",
            cell.barBottom ? "bar-b" : "",
            afterBar ? "after-bar-r" : "",
          ]
            .filter(Boolean)
            .join(" ");
          return (
            <div
              key={k}
              className={cls}
              role="gridcell"
              data-r={r}
              data-c={c}
              onPointerDown={(e) => onCellDown(r, c, e)}
            >
              {cell.number !== undefined && (
                <span className="num">{cell.number}</span>
              )}
              {cell.circled && <span className="circle" />}
              {cell.barRight && <span className="sep sep-r" />}
              {cell.barBottom && <span className="sep sep-b" />}
              {entry ? (
                <span className="cell-letter">{entry}</span>
              ) : ghost ? (
                <>
                  <span className="cell-letter ghost">{ghost}</span>
                  {share && <span className="variants">{share}</span>}
                </>
              ) : null}
            </div>
          );
        }),
      )}
      {rect && (
        <div
          className="builder-marquee"
          style={{
            left: rect.left,
            top: rect.top,
            width: rect.width,
            height: rect.height,
          }}
        />
      )}
    </div>
  );
}
