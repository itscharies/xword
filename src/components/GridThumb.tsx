import { useMemo } from "react";

/** Side of the (always square) thumbnail, in CSS px. */
const SIZE = 54;

/** A puzzle's own grid, drawn small: the block pattern from lib/pattern.ts
 *  ("#" black, "_" void, "." open; rows joined by "/"). One path per kind of
 *  square rather than an element per cell — a 15x15 is a single <svg> with
 *  three paths, cheap enough to sit on every tile of the home feed. The
 *  thumbnail itself is always a square, so tiles line up whatever shape the
 *  puzzle is: a non-square grid sits centred inside it, and the room left
 *  over is filled in as black squares, so the icon still reads as one solid
 *  grid rather than a strip floating in an empty frame.
 *  Decorative: the tile's text already names the puzzle. */
export function GridThumb({ pattern }: { pattern: string }) {
  const art = useMemo(() => {
    const rows = pattern.split("/");
    const h = rows.length;
    const w = Math.max(...rows.map((r) => r.length));
    let blocks = "";
    let voids = "";
    rows.forEach((row, r) => {
      for (let c = 0; c < row.length; c++) {
        const sq = `M${c} ${r}h1v1h-1z`;
        if (row[c] === "#") blocks += sq;
        else if (row[c] === "_") voids += sq;
      }
    });
    let lines = "";
    for (let i = 1; i < w; i++) lines += `M${i} 0V${h}`;
    for (let i = 1; i < h; i++) lines += `M0 ${i}H${w}`;
    // A square viewBox as big as the grid's longer side, offset so the grid
    // sits in its middle.
    const side = Math.max(w, h);
    const x = (w - side) / 2;
    const y = (h - side) / 2;
    return { w, h, blocks, voids, lines, x, y, side };
  }, [pattern]);

  if (art.w === 0) return null;
  return (
    <svg
      className="grid-thumb"
      width={SIZE}
      height={SIZE}
      viewBox={`${art.x} ${art.y} ${art.side} ${art.side}`}
      aria-hidden="true"
    >
      {art.w !== art.h && (
        <rect className="grid-thumb-block" x={art.x} y={art.y} width={art.side} height={art.side} />
      )}
      <rect className="grid-thumb-cells" width={art.w} height={art.h} />
      {art.lines && <path className="grid-thumb-lines" d={art.lines} />}
      {art.voids && <path className="grid-thumb-void" d={art.voids} />}
      {art.blocks && <path className="grid-thumb-block" d={art.blocks} />}
    </svg>
  );
}
