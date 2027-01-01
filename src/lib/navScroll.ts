/** Scroll handling for in-app navigation. The app swaps whole views on one
 *  document, so the browser's own restoration can't work: on Back it restores
 *  against whatever the returning view has rendered so far (on Android, that
 *  clamps to the bottom of a still-short archive). So restoration is manual:
 *  goTo records the offset it leaves on the history entry, and a Back/Forward
 *  onto that entry hands it back once the view has rendered. */

if ("scrollRestoration" in window.history) window.history.scrollRestoration = "manual";

/** The offset a Back/Forward is returning to, until the view applies it. */
let restoring: number | null = null;

/** Record the current offset on the history entry about to be left. */
export const saveScroll = () => {
  window.history.replaceState({ ...window.history.state, scrollY: window.scrollY }, "");
};

/** A new entry (goTo) starts at the top. */
export const resetScroll = () => {
  restoring = null;
  window.scrollTo(0, 0);
};

/** Back/Forward landed on an entry: pick up its recorded offset, if any. */
export const beginRestore = () => {
  const y = (window.history.state as { scrollY?: unknown } | null)?.scrollY;
  restoring = typeof y === "number" ? y : null;
  if (restoring === null) window.scrollTo(0, 0);
};

/** True while rendering the view a Back/Forward is returning to — the
 *  archive uses it to bring back the feed it had, so the offset still means
 *  the same place. */
export const isRestoring = () => restoring !== null;

/** Apply the recorded offset; call from a layout effect after the view renders. */
export const applyRestore = () => {
  if (restoring === null) return;
  window.scrollTo(0, restoring);
  restoring = null;
};
