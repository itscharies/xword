// The site's mark — favicon and app icon — drawn like a player avatar
// (components/Avatar.tsx): a 3x3 crossword on black whose outer ring shows
// as part-tiles, a tinted word through the middle, and the accent-coloured
// centre tile holding a letter. Here the letter is the masthead's blackletter
// "D" (for Daily), as a logotype.
//
// One string builder shared by the live favicon (lib/theme.ts, repainted in
// the reader's accent) and the static files (scripts/make-icons.ts), so they
// can't drift apart.

/** The "D" of Manufacturing Consent (OFL, Google Fonts) as an outline: an
 *  SVG used as an image can't load a web font, so the glyph has to travel as
 *  a path. Font size 1000, baseline at y=0; ink spans x 41..638, y -655..26. */
const D_PATH =
  "M65 26L41 26Q67-23 110-62Q154-101 214-118Q239-142 261-169Q283-196 283-242L283-392Q283-432 291-463Q299-493 320-515L293-515Q275-498 264-477Q253-457 253-422L253-357L253-272Q253-221 232-186Q211-151 176-130Q142-108 103-98L95-118Q130-138 138-177Q146-217 146-268L146-271L126-271Q100-271 88-257Q76-244 78-222L63-222Q49-246 49-272Q49-320 78-339Q107-358 146-364L146-384Q146-422 160-440Q175-457 198-472L263-515L148-515Q114-515 100-538Q87-561 87-593Q88-626 96-655L113-654Q118-633 134-625Q150-617 175-617L403-617Q489-617 541-580Q593-544 616-482Q638-419 638-339Q638-274 623-214Q607-153 584-107L376 8Q311-38 232-38Q186-38 142-22Q98-5 65 26M430-507Q417-512 403-513Q388-515 374-515L374-347L512-416Q501-449 481-473Q461-497 430-507M298-130Q324-130 350-125L350-511Q325-492 316-463Q307-434 307-392L307-242Q307-202 292-175Q277-148 256-127Q277-130 298-130M518-392L374-320L374-256L525-332Q523-365 518-392M479-69Q500-122 513-181Q526-239 526-306L374-229L374-120Q433-105 479-69";
const D_CX = (41 + 638) / 2;
const D_CY = (-655 + 26) / 2;
const D_HEIGHT = 655 + 26;

const OPEN = "#ededed";
const BLACK = "#000";

/** A hex colour mixed into white — the same light tint the avatars give
 *  their highlighted word. Anything that isn't #rrggbb passes through. */
function tint(hex: string, ratio: number): string {
  if (!/^#[0-9a-f]{6}$/i.test(hex)) return hex;
  const n = parseInt(hex.slice(1), 16);
  const mix = (ch: number) => Math.round(255 * (1 - ratio) + ch * ratio);
  return `rgb(${mix((n >> 16) & 255)},${mix((n >> 8) & 255)},${mix(n & 255)})`;
}

// Geometry on a 100-unit square: a 3-unit frame and gridlines around strips
// of 18 / 52 / 18. The avatars show half of each outer tile; the mark is
// zoomed in further, cutting off 65% of them (30% more), so the centre tile
// — and the D — stays legible at 16px.
const START = [3, 24, 79];
const SPAN = [18, 52, 18];

/** The mark as a standalone SVG document. */
export function brandMarkSvg(accent = "#ffe500", size?: number): string {
  const word = tint(accent, 0.35);
  // Rows of the grid: "#" black, "." open, "w" the tinted word, "D" the tile.
  const rows = ["#..", "wDw", "..#"];
  let cells = "";
  rows.forEach((row, r) => {
    [...row].forEach((ch, c) => {
      if (ch === "#") return;
      const fill = ch === "D" ? accent : ch === "w" ? word : OPEN;
      cells += `<rect x="${START[c]}" y="${START[r]}" width="${SPAN[c]}" height="${SPAN[r]}" fill="${fill}"/>`;
    });
  });
  const s = (SPAN[1] * 0.82) / D_HEIGHT;
  const dims = size ? ` width="${size}" height="${size}"` : "";
  return (
    `<svg xmlns="http://www.w3.org/2000/svg"${dims} viewBox="0 0 100 100">` +
    `<rect width="100" height="100" fill="${BLACK}"/>` +
    cells +
    `<path transform="translate(${(50 - D_CX * s).toFixed(2)} ${(50 - D_CY * s).toFixed(2)}) scale(${s.toFixed(5)})" d="${D_PATH}" fill="${BLACK}"/>` +
    `</svg>`
  );
}
